#!/usr/bin/env python3
"""Read-only CSV/dashboard/archive verification for a recorded formal session."""
import csv
import hashlib
import html
import json
import math
import re
import sys
import zipfile
from decimal import Decimal, ROUND_HALF_UP
from html.parser import HTMLParser
from pathlib import Path

def load(file):
    return json.loads(file.read_text(encoding="utf-8"))

def csv_matches(file, expected):
    with file.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        actual = list(reader)
        assert reader.fieldnames and len(reader.fieldnames) == len(set(reader.fieldnames)), f"Duplicate CSV columns: {file}"
        fields = reader.fieldnames
    assert len(actual) == len(expected), f"CSV row count differs: {file}"
    for index, (row, reference) in enumerate(zip(actual, expected)):
        assert None not in row, f"Unexpected CSV fields: {file}:{index+2}"
        for key in fields:
            value, text = reference.get(key), row[key]
            if value is None:
                valid = text == ""
            elif isinstance(value, bool):
                valid = text == str(value).lower()
            elif isinstance(value, (float, int)):
                valid = math.isfinite(float(text)) and math.isclose(float(text), value, rel_tol=1e-12, abs_tol=1e-9)
            else:
                valid = text == str(value)
            assert valid, f"CSV mismatch: {file}:{index+2}:{key}"
    return len(actual)

def fr(value, digits=2):
    quantized = Decimal(str(value)).quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP)
    text = f"{quantized:,.{digits}f}"
    return text.replace(",", "\u202f").replace(".", ",")

class Dashboard(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables, self.links, self.ids = [], [], set()
        self.table = self.row = self.cell = None
        self.in_head = False
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.add(attrs["id"])
        if tag == "a" and "href" in attrs:
            self.links.append(attrs["href"])
        if tag == "table":
            self.table = {"id": attrs.get("id"), "headers": [], "rows": [], "loads": []}
            self.tables.append(self.table)
        elif tag == "thead":
            self.in_head = True
        elif tag == "tr" and self.table is not None:
            self.row = []
            if not self.in_head:
                self.table["loads"].append(attrs.get("data-load"))
        elif tag in ("td", "th") and self.row is not None:
            self.cell = ""
    def handle_data(self, data):
        if self.cell is not None:
            self.cell += data
    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.cell is not None:
            self.row.append(self.cell.strip())
            self.cell = None
        elif tag == "tr" and self.row is not None:
            if self.in_head:
                self.table["headers"] = self.row
            else:
                self.table["rows"].append(self.row)
            self.row = None
        elif tag == "thead":
            self.in_head = False
        elif tag == "table":
            self.table = None

def verify(directory):
    session, status = load(directory/"session.json"), load(directory/"status.json")
    runs = load(directory/"runs.json")
    assert session["mode"] == "formal" and status["complete"] and len(runs) == 15
    assert session["protocol"]["warmupTransactions"] == 8
    assert session["protocol"]["durationSeconds"] == 60
    assert session["protocol"]["requestedTps"] == [1,5,10,25,50]
    assert {(r["requestedTps"],r["repetition"]) for r in runs} == {(t,r) for t in [1,5,10,25,50] for r in [1,2,3]}
    checked_csv = {}
    checked_csv["experiments.csv"] = csv_matches(directory/"experiments.csv", runs)
    checked_csv["loads.csv"] = csv_matches(directory/"loads.csv", load(directory/"aggregates.json"))
    pooled = load(directory/"aggregates-pooled.json")
    checked_csv["aggregate-results.csv"] = csv_matches(directory/"aggregate-results.csv", pooled)
    resource_rows = [{"requestedTps":r["requestedTps"], "repetition":r["repetition"], "component":name, **value}
                     for r in runs for name,value in r["resources"].items()]
    checked_csv["resources-experiments.csv"] = csv_matches(directory/"resources-experiments.csv", resource_rows)
    resources = load(directory/"resources-aggregate.json")
    checked_csv["resources-aggregate.csv"] = csv_matches(directory/"resources-aggregate.csv", resources)
    measured = warm = preparation_count = 0
    assets, requests, txids = set(), set(), set()
    for run in runs:
        folder = directory/f"tps-{run['requestedTps']}-r{run['repetition']}"
        raw = [json.loads(line) for line in (folder/"transactions.jsonl").read_text().splitlines() if line]
        checked_csv[str((folder/"transactions.csv").relative_to(directory))] = csv_matches(folder/"transactions.csv", raw)
        ledger = {row["transactionId"]:row for row in load(folder/"ledger-validation.json")["transactions"]}
        clock = load(folder/"measurement-window.json")
        assert clock["durationSeconds"] == 60
        warm_rows = [row for row in raw if row["phase"] == "warmup"]
        measured_rows = [row for row in raw if row["phase"] == "measure"]
        assert len(warm_rows) == 8 and len({r["identity"] for r in warm_rows}) == 8
        assert len(measured_rows) == run["requestedTps"]*60
        assert {r["ordinal"] for r in measured_rows} == set(range(len(measured_rows)))
        assert all(r["finishMs"] < clock["startMs"] and r["clientStatus"] == "success" for r in warm_rows)
        gates = [row for worker in [0,1] for row in load(folder/f"warmup-gate-worker-{worker}.json")["receipts"]]
        assert {r["transactionId"] for r in gates} == {r["transactionId"] for r in warm_rows}
        for row in raw:
            assert row["assetId"] not in assets and row["requestId"] not in requests and row["transactionId"] not in txids
            assets.add(row["assetId"]); requests.add(row["requestId"]); txids.add(row["transactionId"])
            assert re.fullmatch(r"[0-9a-f]{64}", row["transactionId"])
            assert str(int(row["requestId"])) == row["requestId"] and 0 <= int(row["requestId"]) < 2**256
            saved = ledger[row["transactionId"]]
            assert saved["blockNumber"] == row["blockNumber"] and saved["validationCode"] == row["validationCode"] == 0
            if row["phase"] == "measure":
                assert 0 <= row["startOffsetMs"] < 60000
                assert math.isclose(row["finishOffsetMs"]-row["startOffsetMs"], row["latencyMs"], abs_tol=1e-7)
                assert math.isclose(row["scheduledOffsetMs"], row["ordinal"]*1000/run["requestedTps"], abs_tol=1e-9)
        preparation = [json.loads(line) for line in (folder/"preparation.jsonl").read_text().splitlines() if line]
        assert len(preparation) == load(folder/"preparation.json")["successfulAssets"] == len(raw)
        assert all(r["successful"] and r["validationCode"] == 0 and r["function"] == "addAsset" for r in preparation)
        measured += len(measured_rows); warm += len(warm_rows); preparation_count += len(preparation)
    assert measured == 16380 and warm == 120 and preparation_count == 16500

    text = (directory/"dashboard.html").read_text()
    dashboard = Dashboard(); dashboard.feed(text)
    assert len(dashboard.tables) == 3 and len(dashboard.links) == 41
    agg_expected = [[str(a["requestedTps"]),"3",fr(a["submittedTpsMean"])+" ± "+fr(a["submittedTpsSd"]),
                    fr(a["confirmedWithinWindowTpsMean"])+" ± "+fr(a["confirmedWithinWindowTpsSd"]),
                    fr(a["drainAdjustedTpsMean"])+" ± "+fr(a["drainAdjustedTpsSd"]),
                    fr(a["meanLatencyMsPooled"]),fr(a["medianLatencyMsPooled"]),fr(a["p95LatencyMsPooled"]),fr(a["successRateMean"]*100)] for a in pooled]
    assert dashboard.tables[0]["rows"] == agg_expected, "Aggregate dashboard values differ"
    resource_expected = [[str(r["requestedTps"]),r["component"].replace("g10-fabric-v1-",""),fr(r["meanCpuMean"]),fr(r["meanCpuSd"]),
                          fr(r["peakCpuMax"]),fr(r["peakRamMean"]),fr(r["peakRamMax"])] for r in resources]
    assert dashboard.tables[1]["rows"] == resource_expected, "Dashboard CPU/RAM values differ"
    exp_expected = [[str(r["requestedTps"]),str(r["repetition"]),str(r["submittedTotal"]),str(r["confirmedWithinWindow"]),str(r["validDuringDrain"]),
                    fr(r["submittedTps"]),fr(r["confirmedWithinWindowTps"]),fr(r["drainAdjustedTps"]),fr(r["meanLatencyMs"]),
                    fr(r["medianLatencyMs"]),fr(r["p95LatencyMs"]),fr(r["successRate"]*100),str(r["lateSubmissions"]),"CSV brut"] for r in runs]
    assert dashboard.tables[2]["id"] == "experiments-table" and dashboard.tables[2]["rows"] == exp_expected, "Individual dashboard values differ"
    assert dashboard.tables[2]["loads"] == [str(r["requestedTps"]) for r in runs]
    totals = lambda key: sum(r[key] for r in runs)
    kpis = [html.unescape(re.sub("<[^>]+>","",s)) for s in re.findall(r'<div class="kpi-value">(.*?)</div>',text)]
    assert kpis == ["15 / 15",fr(measured,0),fr(totals("validTotal")/measured*100)+" %",fr(totals("confirmedWithinWindow"),0),fr(totals("validDuringDrain"),0),fr(totals("lateSubmissions"),0)]
    for link in dashboard.links:
        if link.startswith("#"):
            assert link[1:] in dashboard.ids
        else:
            assert "://" not in link and (directory/link).is_file(), link
    for name in ["debit","latence","cpu","ram","succes","tardives"]:
        assert (directory/"charts"/(name+".svg")).read_text() in text, "Dashboard SVG differs from exported chart"
    with zipfile.ZipFile(directory/"exports.zip") as archive:
        assert archive.testzip() is None
        names = archive.namelist()
        assert len(names) == len(set(names)) == 19
        for name in names:
            assert not Path(name).is_absolute() and ".." not in Path(name).parts
            target = directory/"charts"/name if name.endswith((".png",".svg")) else directory/name
            assert archive.read(name) == target.read_bytes(), "Archive content differs: "+name
    return {"passed":True,"experiments":15,"measuredRequests":measured,"excludedWarmupTransactions":warm,
            "confirmedWithinWindow":totals("confirmedWithinWindow"),"validDuringDrain":totals("validDuringDrain"),
            "lateSubmissions":totals("lateSubmissions"),"failedOrUnconfirmed":totals("failedOrUnconfirmed"),
            "uniqueAssetsIncludingWarmup":len(assets),"uniqueRequestsIncludingWarmup":len(requests),
            "preparationValidCommits":preparation_count,"csvRowCounts":checked_csv,"dashboardLinks":len(dashboard.links),"archiveMembers":19}

if __name__ == "__main__":
    print(json.dumps(verify(Path(sys.argv[1]).resolve()),indent=2,ensure_ascii=False))
