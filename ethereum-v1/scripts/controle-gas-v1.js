// Contrôle facultatif sur Hardhat localV1. Aucun résultat de latence n'est collecté ici.
// Même ordinateur, même code et même compte à chaque fois. Seul le numéro change.
import { network } from "hardhat";
import assert from "node:assert/strict";
const connexion = await network.create();
try {
  assert.equal(connexion.networkName, "localV1");
  assert.equal(connexion.networkConfig.type, "edr-simulated");
  const { ethers } = connexion;
  assert.equal((await ethers.provider.getNetwork()).chainId, 31337n);
  const [admin, etudiant] = await ethers.getSigners();
  const contrat = await ethers.deployContract("AssetLending", [], admin);
  await contrat.waitForDeployment();
  const code = "DEMO-00001";
  await (await contrat.setAuthorization(etudiant.address, ethers.sha256(ethers.toUtf8Bytes(code)))).wait();
  await (await contrat.addAsset("A001", "Ordinateur portable")).wait();
  const client = contrat.connect(etudiant);
  const mesures = new Map();
  for (const numero of [1, 255, 256, 257, 375]) {
    const recu = await (await client.borrowAsset("A001", code, numero)).wait();
    const octets = ethers.getBytes(ethers.toBeHex(numero, 32)).filter(o=>o!==0).length;
    console.log("Demande", numero, "| octets non nuls du numéro",octets,"| gas du prêt", String(recu.gasUsed));
    mesures.set(numero, Number(recu.gasUsed));
    await (await client.returnAsset("A001")).wait();
  }
  // Le banc distribue 3 000 prêts sur huit comptes, à raison de 375 numéros par compte.
  const valeurA = mesures.get(1);
  const valeurB = mesures.get(257);
  assert.equal(mesures.get(255),valeurA);
  assert.equal(mesures.get(256),valeurA);
  assert.equal(mesures.get(375),valeurB);
  console.log("Estimation pour la grille V1 à 50 demandes/s", (2048*valeurA+952*valeurB)/3000);
} finally {
  await connexion.close();
}
