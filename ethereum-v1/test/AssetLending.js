import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { network } from "hardhat";

const { ethers } = await network.create();
const [admin, hajar, imane, autre] = await ethers.getSigners();
const hash = (s) => ethers.sha256(ethers.toUtf8Bytes(s));
const codeH = "DEMO-HAJAR";
const codeI = "DEMO-IMANE";
const id = "A001";
let contrat;

async function confirmer(tx) {
  const recu = await (await tx).wait();
  assert.equal(recu.status, 1);
  return recu;
}
async function emprunter() {
  return confirmer(contrat.connect(hajar).borrowAsset(id, codeH, 1));
}

describe("AssetLending | sans ZKP", () => {
  beforeEach(async () => {
    contrat = await ethers.deployContract("AssetLending", [], admin);
    await contrat.waitForDeployment();
    await confirmer(contrat.addAsset(id, "Ordinateur portable"));
    await confirmer(contrat.setAuthorization(hajar.address, hash(codeH)));
    await confirmer(contrat.setAuthorization(imane.address, hash(codeI)));
  });

  it("enregistre un ordinateur disponible", async () => {
    const a = await contrat.getAsset(id);
    assert.equal(await contrat.admin(), admin.address);
    assert.equal(a.name, "Ordinateur portable");
    assert.equal(a.available, true);
    assert.equal(a.borrower, ethers.ZeroAddress);
  });

  it("réserve à l’administration les ajouts et les autorisations", async () => {
    await assert.rejects(contrat.connect(hajar).addAsset("A002", "Tablette"), /Admin uniquement/);
    await assert.rejects(contrat.connect(autre).setAuthorization(autre.address, hash("abc")), /Admin uniquement/);
  });

  it("refuse une référence vide, un doublon et une adresse nulle", async () => {
    await assert.rejects(contrat.addAsset("", "Tablette"), /Identifiant ou nom vide/);
    await assert.rejects(contrat.addAsset(id, "Tablette"), /Actif deja enregistre/);
    await assert.rejects(contrat.setAuthorization(ethers.ZeroAddress, hash("abc")), /Adresse invalide/);
  });

  it("refuse le prêt d’un actif inconnu", async () => {
    await assert.rejects(contrat.connect(hajar).borrowAsset("INCONNU", codeH, 1), /Actif inconnu/);
  });

  it("refuse un compte non inscrit, même avec le code de Hajar", async () => {
    await assert.rejects(contrat.connect(autre).borrowAsset(id, codeH, 1), /Compte non autorise/);
    assert.equal((await contrat.getAsset(id)).available, true);
  });

  it("refuse un code incorrect sans consommer la demande", async () => {
    await assert.rejects(contrat.connect(hajar).borrowAsset(id, codeI, 1), /Autorisation invalide/);
    assert.equal(await contrat.usedRequests(hajar.address, 1), false);
    await emprunter();
  });

  it("valide un prêt, inscrit son titulaire et émet un événement", async () => {
    const recu = await emprunter();
    const a = await contrat.getAsset(id);
    assert.equal(a.available, false);
    assert.equal(a.borrower, hajar.address);
    assert.equal(await contrat.usedRequests(hajar.address, 1), true);
    assert.equal(recu.logs[0].fragment.name, "AssetBorrowed");
    assert.equal(recu.logs[0].args.borrower, hajar.address);
    assert.ok(recu.gasUsed > 0n);
  });

  it("empêche le double prêt, puis permet le prêt à une autre personne après retour", async () => {
    await emprunter();
    await assert.rejects(contrat.connect(imane).borrowAsset(id, codeI, 1), /Actif deja emprunte/);
    assert.equal((await contrat.getAsset(id)).borrower, hajar.address);
    await confirmer(contrat.connect(hajar).returnAsset(id));
    await confirmer(contrat.connect(imane).borrowAsset(id, codeI, 1));
    assert.equal((await contrat.getAsset(id)).borrower, imane.address);
  });

  it("réserve le retour à la personne qui a emprunté", async () => {
    await emprunter();
    await assert.rejects(contrat.connect(imane).returnAsset(id), /Retour reserve/);
    await confirmer(contrat.connect(hajar).returnAsset(id));
    assert.equal((await contrat.getAsset(id)).available, true);
    assert.equal((await contrat.getAsset(id)).borrower, ethers.ZeroAddress);
  });

  it("refuse la demande déjà validée après retour, puis accepte un nouveau numéro", async () => {
    await emprunter();
    await confirmer(contrat.connect(hajar).returnAsset(id));
    await assert.rejects(contrat.connect(hajar).borrowAsset(id, codeH, 1), /Demande deja utilisee/);
    await confirmer(contrat.connect(hajar).borrowAsset(id, codeH, 2));
  });

  it("autorise le retour après révocation et empêche tout nouveau prêt", async () => {
    await emprunter();
    await confirmer(contrat.setAuthorization(hajar.address, ethers.ZeroHash));
    await confirmer(contrat.connect(hajar).returnAsset(id));
    await assert.rejects(contrat.connect(hajar).borrowAsset(id, codeH, 2), /Compte non autorise/);
  });
});
