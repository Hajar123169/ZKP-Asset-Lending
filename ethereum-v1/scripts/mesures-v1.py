"""Groupe 10. Lancer le pilote ou les essais complets et regrouper les résultats."""
import argparse
import csv
import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path
import re
import statistics
import subprocess
import sys

BASE = Path(__file__).resolve().parent.parent
OUT = Path("resultats-v1")
HARDHAT = Path("node_modules/.bin/hardhat")
SCRIPT = Path("scripts/benchmark-v1.js")
CHARGES = (1, 5, 10, 25, 50)
SHA = "5e903f789677b79b83da685986a69cd196077e196b3c991f4a5da11e4745b96c"


def verifier():
    os.chdir(BASE)
    if not Path("contracts/AssetLending.sol").is_file():
        raise ValueError("Lance ce kit depuis le dossier ethereum-v1 qui contient le contrat.")
    if not HARDHAT.is_file():
        raise ValueError("Lance npm ci dans ethereum-v1, puis npm test avant de continuer.")
    if not SCRIPT.is_file() or hashlib.sha256(SCRIPT.read_bytes().replace(b"\r\n", b"\n")).hexdigest() != SHA:
        raise ValueError("Le script de mesure diffère de celui du kit. Vérifie les fichiers avant de poursuivre.")


def lignes(f):
    with f.open(encoding="utf-8", newline="") as flux:
        return list(csv.DictReader(flux))


def essai(cible=None, secondes=5, numero=1):
    env = os.environ.copy()
    env.pop("PALIER", None)
    if cible is not None:
        env["PALIER"] = str(cible)
    env.update(DUREE=str(secondes), REPETITION=str(numero), NO_COLOR="1")
    cmd = [str(HARDHAT), "run", str(SCRIPT), "--network", "localV1"]
    resume = None
    with subprocess.Popen(cmd, env=env, stdout=subprocess.PIPE, text=True,
                          encoding="utf-8", errors="replace") as processus:
        for ligne in processus.stdout:
            print(ligne, end="", flush=True)
            match = re.search(r"resultats-v1/([0-9TZ-]+)/resume\.csv", ligne)
            if match:
                resume = OUT / match[1] / "resume.csv"
    if resume is None or not resume.is_file():
        raise RuntimeError("Aucun résumé produit. Consulte la sortie de Hardhat ci-dessus.")
    info = json.loads((resume.parent / "contexte.json").read_text(encoding="utf-8"))
    attendus = [cible] if cible is not None else [5, 10]
    rows = lignes(resume)
    if [int(r["cible_par_s"]) for r in rows] != attendus or info["chaine"] != 31337:
        raise ValueError("Réseau ou paliers inattendus.")
    for r in rows:
        n, charge = int(r["demandes"]), int(r["cible_par_s"])
        if (int(r["fenetre_s"]) != secondes or int(r["repetition"]) != numero
                or charge * secondes != n or r["operation"] != "borrowAsset"):
            raise ValueError("Paramètres d’essai incohérents.")
        prets = lignes(resume.parent / f"prets-{charge}.csv")
        ok = sum(int(a["succes"]) for a in prets)
        dans = sum(int(a["dans_fenetre"]) for a in prets)
        if not (len(prets) == n and ok == int(r["confirmees_final"])
                and n-ok == int(r["echecs"]) and dans == int(r["confirmees_fenetre"])
                and 0 <= dans <= ok <= n):
            raise ValueError("Le détail et le résumé ne concordent pas.")
        r["attente_locale_moy_ms"] = (round(statistics.mean(
            float(a["attente_locale_ms"]) for a in prets if a["succes"] == "1"), 4)
            if ok else "")
        r["dossier_brut"] = str(resume.parent)
        r["contrat_sha256"] = info["contrat_sha256"]
        r["node"] = info["node"]
        r["hardhat"] = info["hardhat"]
        print(f"Contrôle à {charge}/s : {dans} dans la fenêtre, {ok-dans} tardifs, {n-ok} échecs.")
    if processus.returncode and not (processus.returncode == 1 and any(int(r["echecs"]) for r in rows)):
        raise RuntimeError("Hardhat s’est arrêté avec une erreur. Les fichiers bruts sont conservés.")
    return rows


def synthese(rows):
    """Une ligne par charge. Médianes des statistiques par répétition, sans fusion des p95."""
    for c in sorted(set(int(r["cible_par_s"]) for r in rows)):
        groupe = [r for r in rows if int(r["cible_par_s"]) == c]
        def total(col):
            return sum(int(r[col]) for r in groupe)
        rapport = {
            "cible_par_s": c, "essais": len(groupe),
            "demandes": total("demandes"), "confirmees_final": total("confirmees_final"),
            "echecs": total("echecs"),
            "tardives": total("confirmees_final")-total("confirmees_fenetre"),
            "succes_global_pct": round(100*total("confirmees_final")/total("demandes"), 4)
        }
        for k in ("debit_fenetre_tps","latence_moy_ms","latence_p95_ms",
                  "attente_locale_moy_ms","delai_appel_moy_ms","gas_moyen",
                  "rss_depart_mio","rss_pic_observe_mio","cpu_equivalent_un_coeur_pct"):
            valeurs = [float(r[k]) for r in groupe if r[k] != ""]
            rapport["mediane_des_essais_"+k] = round(statistics.median(valeurs), 4) if valeurs else ""
        yield rapport


def campagne(charges=CHARGES, secondes=60, repetitions=3):
    ref = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    dossier = OUT / ("campagne-" + ref)
    dossier.mkdir(parents=True, exist_ok=False)
    print(f"Campagne enregistrée dans {dossier}", flush=True)
    rows = []
    for numero in range(1, repetitions+1):
        for c in charges:
            print(f"\nEssai {len(rows)+1}/{len(charges)*repetitions} | {c} demandes/s | répétition {numero}", flush=True)
            ligne = essai(c, secondes, numero)[0]
            if rows and any(ligne[k] != rows[0][k] for k in ("node", "hardhat", "contrat_sha256")):
                raise ValueError("Le contrat ou l’environnement a changé pendant la campagne.")
            with (dossier / "essais.csv").open("a", encoding="utf-8", newline="") as flux:
                writer = csv.DictWriter(flux, fieldnames=list(ligne))
                if not rows:
                    writer.writeheader()
                writer.writerow(ligne)
            rows.append(ligne)
    synth = list(synthese(rows))
    with (dossier / "synthese.csv").open("x", encoding="utf-8", newline="") as flux:
        writer = csv.DictWriter(flux, fieldnames=list(synth[0]))
        writer.writeheader()
        writer.writerows(synth)
    print(f"\nEssais individuels : {dossier}/essais.csv\nBilan par charge : {dossier}/synthese.csv")
    return rows


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("mode", choices=("pilote","campagne"))
    option = ap.parse_args()
    verifier()
    rows = essai() if option.mode == "pilote" else campagne()
    if any(int(r["echecs"]) for r in rows):
        print("Des prêts ont échoué. Conserve les relevés et vérifie la colonne erreur des CSV détaillés.")
        return 1
    print("Tous les prêts sont confirmés. Vérifie aussi les retards et la latence p95.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit("Arrêt demandé. Les essais déjà enregistrés restent disponibles.")
    except (OSError, RuntimeError, ValueError, KeyError) as err:
        sys.exit("Arrêt du benchmark. " + str(err))
