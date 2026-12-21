// Exécution dans le réseau local éphémère de Hardhat.
import assert from "node:assert/strict";
import { network } from "hardhat";
const { ethers } = await network.create();
const { chainId } = await ethers.provider.getNetwork();
assert.equal(chainId, 31337n, "Exécuter cette démonstration uniquement sur localV1.");
const [admin, hajar, imane] = await ethers.getSigners();
const id = "A001";
const codeH = "DEMO-HAJAR";  // Fictif. Cette valeur est visible dans la transaction.
const codeI = "DEMO-IMANE";
const empreinte = (code) => ethers.sha256(ethers.toUtf8Bytes(code));

// 1. Le premier compte devient administrateur au déploiement.
const contrat = await ethers.deployContract("AssetLending", [], admin);
await contrat.waitForDeployment();
console.log("Ethereum local | chainId =", chainId.toString());
console.log("Contrat AssetLending :", await contrat.getAddress());
console.log("Les codes des comptes sont fictifs et transmis en clair.");

// 2. L'administrateur déclare l'ordinateur et autorise deux comptes.
await (await contrat.addAsset(id, "Ordinateur portable")).wait();
await (await contrat.setAuthorization(hajar.address, empreinte(codeH))).wait();
await (await contrat.setAuthorization(imane.address, empreinte(codeI))).wait();
assert.equal((await contrat.getAsset(id)).available, true);
console.log("1. A001 | Ordinateur portable | Disponible");

// 3. On attend le reçu de la transaction avant de lire son coût.
const emprunt = await contrat.connect(hajar).borrowAsset(id, codeH, 1);
const recu = await emprunt.wait();
assert.equal((await contrat.getAsset(id)).borrower, hajar.address);
console.log("2. Prêt accepté pour Hajar | A001 emprunté");
console.log("   Transaction :", recu.hash);
console.log("   Gas de l’emprunt :", recu.gasUsed.toString());

// Les refus sont simulés par eth_call. Aucun gas de refus n'est compté.
await assert.rejects(
  contrat.connect(imane).borrowAsset.staticCall(id, codeI, 1),
  /Actif deja emprunte/
);
console.log("3. Demande d’Imane refusée | A001 déjà emprunté");

const retour = await contrat.connect(hajar).returnAsset(id);
const recuRetour = await retour.wait();
assert.equal((await contrat.getAsset(id)).available, true);
console.log("4. Retour par Hajar | A001 disponible");
console.log("   Gas du retour :", recuRetour.gasUsed.toString());

await assert.rejects(
  contrat.connect(hajar).borrowAsset.staticCall(id, codeH, 1),
  /Demande deja utilisee/
);
console.log("5. Ancienne demande de Hajar refusée | numéro 1 déjà utilisé");
await (await contrat.connect(imane).borrowAsset(id, codeI, 1)).wait();
assert.equal((await contrat.getAsset(id)).borrower, imane.address);
console.log("6. Prêt accepté pour Imane | A001 emprunté");
console.log("Démonstration V1 terminée.");
