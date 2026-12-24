// Groupe 10 — Banc d'essai local de borrowAsset, version sans ZKP.
// Lancement depuis ethereum-v1 : npx hardhat run scripts/benchmark-v1.js --network localV1
import { network } from "hardhat";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as attendre } from "node:timers/promises";
import { createHash } from "node:crypto";
import os from "node:os";
import assert from "node:assert/strict";

const horloge = () => performance.now();
const rss = () => process.memoryUsage.rss() / 1048576;
const moyenne = a => a.length ? a.reduce((s, n) => s + n, 0) / a.length : null;
const arrondi = n => n == null ? null : Number(n.toFixed(4));
function quantile(a, q) {
  if (!a.length) return null;
  return [...a].sort((u,v) => u - v)[Math.ceil(q * a.length)-1];
}
function option(nom, defaut, max) {
  const n = Number(process.env[nom] ?? defaut);
  if (!Number.isInteger(n) || n <= 0 || n > max)
    throw new Error(nom + " doit être un entier compris entre 1 et " + max);
  return n;
}
// Par défaut, 25 puis 50 demandes. Chaque lancement utilise un dossier différent.
const paliers = process.env.PALIER ? [option("PALIER", 5, 50)] : [5, 10];
const duree = option("DUREE", 5, 60);
const repetition = option("REPETITION", 1, 99);
const identifiant = new Date().toISOString().replace(/[:.]/g, "-");
const dossier = join("resultats-v1", identifiant);
const comptes = 8;
// A001 à A999, puis B001, etc. Identifiants de quatre caractères comme dans la démo.
const actif = i => String.fromCharCode(65 + Math.floor(i/999)) + String(i%999 + 1).padStart(3, "0");
function csv(nom, lignes) {
  const cles = Object.keys(lignes[0]);
  function cellule(v) {
    if (v == null) return "";
    if (typeof v === "number") return String(arrondi(v));
    return '"' + String(v).replaceAll('"', '""') + '"';
  }
  const contenu = [cles.join(","), ...lignes.map(l => cles.map(c => cellule(l[c])).join(","))];
  writeFileSync(join(dossier, nom), contenu.join("\n") + "\n", {flag:"wx"});
}

async function essai(cible) {
  const connexion = await network.create();
  try {
    assert.equal(connexion.networkName, "localV1", "Utiliser --network localV1");
    assert.equal(connexion.networkConfig.type, "edr-simulated", "Réseau local simulé uniquement");
    const { ethers } = connexion;
    assert.equal((await ethers.provider.getNetwork()).chainId, 31337n);
    const [admin, ...etudiants] = await ethers.getSigners();
    assert.ok(etudiants.length >= comptes);
    const contrat = await ethers.deployContract("AssetLending", [], admin);
    await contrat.waitForDeployment();
    const clients = [];
    const total = cible * duree;
    console.log("\nPréparation de " + total + " actifs pour " + cible + " demandes/s...");
    // Le déploiement, les autorisations et la création des actifs ne sont pas chronométrés.
    for (const etudiant of etudiants.slice(0, comptes)) {
      const code = "DEMO-" + String(clients.length+1).padStart(5,"0");
      const digest = ethers.sha256(ethers.toUtf8Bytes(code));
      await (await contrat.setAuthorization(etudiant.address, digest)).wait();
      clients.push({ api: contrat.connect(etudiant), code, adresse: etudiant.address });
    }
    for (let i = 0; i < total; i++) {
      await (await contrat.addAsset(actif(i), "Ordinateur portable")).wait();
    }
    // Un prêt d'échauffement distinct par compte avant la fenêtre de mesure.
    for (const [k, client] of clients.entries()) {
      const id = "WARM-" + k;
      await (await contrat.addAsset(id, "Echauffement")).wait();
      await (await client.api.borrowAsset(id, client.code, 0)).wait();
    }
    const lignes = new Array(total);
    const files = clients.map(() => Promise.resolve());
    const mesurerMs = 1000 * duree;
    const rssDepart = rss();
    let picRSS = rssDepart;
    const observer = () => { picRSS = Math.max(picRSS, rss()); };
    const minuterie = setInterval(observer, 20);
    const cpu0 = process.cpuUsage();
    const debut = horloge();
    const relatif = () => horloge() - debut;
    async function attendreJusqua(ms) {
      for (let reste = ms - relatif(); reste > 0; reste = ms - relatif())
        await attendre(Math.ceil(reste));
    }
    async function envoyer(i, index, prevu) {
      const client = clients[index];
      const numero = Math.floor(i / comptes) + 1;
      let gaz = null, hash = "", erreur = "", ok = false;
      const depart = relatif();
      try {
        const tx = await client.api.borrowAsset(actif(i), client.code, numero);
        hash = tx.hash;
        const recu = await tx.wait();
        if (recu?.status !== 1) throw new Error("Reçu sans confirmation valide");
        gaz = Number(recu.gasUsed);
        ok = true;
      } catch (e) {
        erreur = "Echec " + String(e.code ?? e.name ?? "inconnu").replace(/[^a-zA-Z0-9_-]/g,"");
        if (i < 3) console.warn(e.shortMessage ?? e.message);
      }
      const fin = relatif();
      observer();
      lignes[i] = {
        repetition, cible_par_s:cible, actif:actif(i), compte:index+1, demande:numero,
        arrivee_prevue_ms:prevu, envoi_ms:depart, fin_ms:fin,
        attente_locale_ms:depart-prevu, delai_appel_ms:fin-depart,
        latence_totale_ms:fin-prevu, succes:Number(ok), dans_fenetre:Number(ok && fin<mesurerMs),
        gas_utilise:gaz, transaction:hash, erreur
      };
    }
    try {
      // Cadence planifiée. Un seul appel en vol par compte pour gérer les nonces.
      for (let i=0; i<total; i++) {
        const prevu = 1000*i/cible;
        await attendreJusqua(prevu);
        const index = i % comptes;
        files[index] = files[index].then(() => envoyer(i, index, prevu));
      }
      await Promise.all([...files, attendreJusqua(mesurerMs)]);
    } finally {
      clearInterval(minuterie);
    }
    const ecoule = relatif();
    const cpu = process.cpuUsage(cpu0);
    observer();
    const valides = lignes.filter(l => l.succes);
    const latences = valides.map(l => l.latence_totale_ms);
    const gaz = valides.map(l => l.gas_utilise);
    const confirmes = valides.filter(l => l.dans_fenetre).length;
    const resume = {
      configuration:"Ethereum_Hardhat_sans_ZKP", operation:"borrowAsset", repetition,
      cible_par_s:cible, fenetre_s:duree, demandes:total, confirmees_fenetre:confirmes,
      confirmees_final:valides.length, echecs:total-valides.length, succes_pct:100*valides.length/total,
      debit_fenetre_tps:confirmes/duree, duree_avec_attente_s:ecoule/1000,
      latence_moy_ms:moyenne(latences), latence_mediane_ms:quantile(latences,0.5),
      latence_p95_ms:quantile(latences,0.95), delai_appel_moy_ms:moyenne(valides.map(l=>l.delai_appel_ms)),
      gas_moyen:moyenne(gaz), rss_depart_mio:rssDepart, rss_pic_observe_mio:picRSS,
      cpu_equivalent_un_coeur_pct:(cpu.user+cpu.system)/(ecoule*10)
    };
    csv("prets-" + cible + ".csv", lignes);
    const fmt = x => x == null ? "N/D" : x.toFixed(2);
    console.log("Prêts confirmés : " + valides.length + "/" + total +
      " | débit dans la fenêtre : " + fmt(resume.debit_fenetre_tps) + " TPS");
    console.log("Latence moyenne : " + fmt(resume.latence_moy_ms) + " ms | p95 : " +
      fmt(resume.latence_p95_ms) + " ms | gas moyen : " + fmt(resume.gas_moyen));
    console.log("Processus local : pic RSS observé " + fmt(picRSS) + " Mio | CPU " +
      fmt(resume.cpu_equivalent_un_coeur_pct) + " % d’un cœur");
    return resume;
  } finally {
    await connexion.close();
  }
}
mkdirSync("resultats-v1", {recursive:true});
mkdirSync(dossier);
console.log("Groupe 10 | Prêts sans ZKP | Hardhat localV1 | " + duree + " s par palier");
const contexte = {
  dateUTC:identifiant, node:process.version, plateforme:process.platform, noyau:os.release(),
  processeur:os.cpus()[0]?.model, coeurs_logiques:os.cpus().length,
  hardhat:JSON.parse(readFileSync("package.json","utf8")).devDependencies.hardhat,
  chaine:31337, comptes, duree, paliers, repetition,
  mesure:"Processus Node avec simulateur Hardhat intégré, envoi à cadence planifiée",
  contrat_sha256:createHash("sha256").update(readFileSync("contracts/AssetLending.sol")).digest("hex")
};
writeFileSync(join(dossier, "contexte.json"), JSON.stringify(contexte, null, 2)+"\n");
const resultats = [];
for (const cible of paliers) resultats.push(await essai(cible));
csv("resume.csv",resultats);
console.log("\nFichier récapitulatif : " + join(dossier,"resume.csv"));
if (resultats.some(r => r.echecs > 0)) {
  console.error("Des demandes ont échoué. Consulter la colonne erreur des fichiers prets.");
  process.exitCode = 1;
}
