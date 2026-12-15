
# ZKP-Asset-Lending — Groupe 10

## Master 2IAD — Projet Blockchain 2026/2027

Réalisé par :
- KHOMSSI Hajar
- SAMADI Imane

## Objectif du projet

Étudier l'impact des preuves à divulgation nulle
de connaissance (ZKP) sur les performances
d'Ethereum et Hyperledger Fabric dans un système
de prêt d'actifs.

## Projet de référence

https://github.com/advaita-saha/zk-Voting

Cette première phase consiste à exécuter le
prototype de vote anonyme basé sur les zk-SNARKs.

## Prérequis

- Ubuntu sous WSL 2 ou Ubuntu Linux x86_64
- Git
- Connexion Internet
- Droits sudo

## 1. Récupération du projet

```bash
git clone https://github.com/Hajar123169/ZKP-Asset-Lending.git
cd ZKP-Asset-Lending
```

## 2. Installation automatisée

```bash
bash install.sh
source ~/.bashrc
nvm use
```

Le script configure NVM, Node.js, Circom
et les dépendances du projet.

Versions utilisées :
- Node.js : 22.24.0
- npm : 10.9.9
- Circom : 2.1.5
- SnarkJS : 0.6.10

## 3. Initialisation cryptographique

```bash
bash setup.sh
```

Ce script compile le circuit, génère les clés
Groth16, exporte le vérificateur Solidity
et prépare les données des électeurs.

Il corrige le problème de compatibilité rencontré
avec la commande originale npm run start-poll.

À exécuter une seule fois sur une copie neuve.

## 4. Génération du ticket

```bash
npm run download-ticket
```

Adresse de test autorisée :

0x1f9090aaE28b8a3dCeaDf281B0F12828e676c326

Résultat attendu :

ticket Successfully Downloaded

## 5. Exécution du vote

```bash
npm run vote
```

Choisir a ou b.

Résultats attendus :

Verification OK

Vote casted successfully

## 6. Consultation des résultats

```bash
python3 -m json.tool result.json
```

## 7. Test de réutilisation du ticket

Relancer :

```bash
npm run vote
```

Le deuxième vote avec le même ticket doit être
refusé.

## État d'avancement

- [x] Exécution du prototype zk-Voting
- [x] Génération et vérification des preuves
- [x] Test anti-réutilisation du ticket
- [x] Automatisation de l'installation
- [x] Automatisation de l'initialisation
- [ ] Adaptation au prêt d'actifs
- [ ] Implémentation Ethereum et ZoKrates
- [ ] Implémentation Hyperledger Fabric
- [ ] Benchmark comparatif
- [ ] Analyse des performances

## Limites

Le prototype actuel fonctionne localement.
Il ne réalise pas encore de transactions blockchain.

Les anciennes dépendances présentent des
vulnérabilités. Utiliser uniquement des données
fictives dans un environnement de test.

L'installation automatisée a été testée sur
l'environnement de Hajar. Elle reste à valider
sur un environnement entièrement neuf.
