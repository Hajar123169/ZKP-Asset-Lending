# Groupe 10 | Le prêt d’actifs sur Ethereum, sans ZKP

Hajar et Imane disposent ici de la version témoin du projet. Le scénario utilise le matériel fictif d’une université. La règle est simple. Une personne autorisée peut emprunter un actif libre. Seule cette personne peut le rendre.

Le dossier est autonome. Il a son propre package.json, son fichier de verrouillage npm et sa configuration Hardhat 3. Il peut cohabiter avec les fichiers du prototype de vote. Les commandes se lancent dans ethereum-v1, sans modifier les contrats de vote.

## 1. Ouvrir la copie locale du dépôt depuis Ubuntu

Dans le terminal Ubuntu de WSL, si le dépôt est déjà présent, exécuter les commandes suivantes.

```bash
cd ~/ZKP-Asset-Lending
git status -sb
nvm use
code .
```

L’archive doit être extraite une seule fois à la racine du dépôt. Le résultat attendu est `~/ZKP-Asset-Lending/ethereum-v1/contracts/AssetLending.sol`. S’il existe déjà un dossier de ce nom, le comparer au contenu de l’archive avant toute copie.

## 2. Installer et compiler dans le terminal Ubuntu de VS Code

```bash
cd ~/ZKP-Asset-Lending/ethereum-v1
node -v
npm ci
npm run compile
```

Environnement vérifié sous Linux avec Node.js 22.24.0 et npm 10.9.9. Le compilateur Solidity 0.8.39 est installé par npm ci. La première compilation produit les fichiers de déploiement dans artifacts. Le message « No contracts to compile » est normal lors des exécutions suivantes si le code n’a pas changé.

## 3. Comprendre le code dans contracts/AssetLending.sol

| Bloc | Ce qu’il faut repérer |
|---|---|
| Asset et assets | Le nom et le compte emprunteur décrivent un actif. L’adresse zéro indique qu’il est disponible. Un nom vide signale un actif inconnu. |
| constructor et onlyAdmin | Le déployeur devient administrateur. msg.sender désigne le compte qui appelle la fonction. |
| addAsset | L’administration ajoute A001 et refuse un identifiant déjà inscrit. |
| setAuthorization | L’administration associe une empreinte SHA-256 à une adresse de test. L’empreinte zéro retire le droit aux futurs prêts. |
| borrowAsset | Le contrat vérifie la disponibilité, le numéro de demande, le compte et le code soumis. Il mémorise le prêt et marque la demande comme utilisée. |
| returnAsset | Le contrat vérifie l’identité de l’emprunteur, puis libère le matériel. |
| getAsset | Cette lecture renvoie le nom, la disponibilité et l’adresse de l’emprunteur. |

Les conditions require interrompent la transaction si une règle échoue. Les événements permettent de suivre les prêts et les restitutions. Un numéro de demande identifie une opération d’un compte, tous actifs confondus. Hajar et Imane peuvent chacune soumettre leur première demande avec le numéro 1.

### Pourquoi est-ce une version sans ZKP ?

Le compte est autorisé par l’administration. Le client donne au contrat un code fictif dont l’empreinte est comparée à l’empreinte enregistrée pour ce compte. Le code apparaît en clair dans les données de la transaction. Le hachage ne le rend donc pas confidentiel. Utiliser uniquement les données de démonstration.

Pour la future version avec preuve, conserver les règles de disponibilité, de restitution et de demande unique. Remplacer le contrôle direct par la vérification d’une preuve liée au compte, à l’actif et au numéro de demande. Cette V1 ne contient encore ni ZoKrates ni Fabric.

## 4. Tester les règles

```bash
npm test
```

Les 11 tests de test/AssetLending.js vérifient notamment les permissions, un actif inconnu, une autorisation invalide, le double prêt, le retour par une autre personne et la réutilisation d’une demande après le retour. Le résultat attendu est « 11 passing ».

## 5. Lancer la démonstration locale

```bash
npm run demo
```

Le script scripts/demo.js déploie le contrat sur une blockchain Ethereum simulée par Hardhat. Les comptes sont locaux et le réseau est réinitialisé à chaque lancement. Aucun portefeuille, service payant, jeton GitHub ni ETH réel n’est nécessaire.

1. L’administration ajoute A001 et autorise deux comptes fictifs.
2. Hajar emprunte A001. Le terminal affiche le reçu et la consommation de gas.
3. Imane essaie de l’emprunter pendant le prêt. La simulation de cet appel est refusée.
4. Hajar rend A001. Le terminal affiche le gas du retour.
5. Hajar essaie de reprendre le même numéro de demande. Cette seconde simulation est refusée alors que l’actif est libre.
6. Imane emprunte A001 avec sa propre demande.

Le script attend les refus avec des assertions. Les deux refus utilisent staticCall et ne génèrent pas de reçu de transaction. Les valeurs de gas des opérations confirmées illustrent une seule exécution locale. Pour le rapport, répéter les essais dans des conditions comparables. Le contrat n’a pas fait l’objet d’un audit pour un déploiement public.

## 6. Premier exercice à deux

Dans scripts/demo.js, juste après l’ajout de l’ordinateur, ajouter ces deux lignes et enregistrer.

```js
await (await contrat.addAsset("A002", "Vidéoprojecteur")).wait();
console.log("A002 disponible ?", (await contrat.getAsset("A002")).available);
```

Relancer npm run demo. Le terminal doit afficher « A002 disponible ? true ». Pour revenir à la démonstration initiale, supprimer uniquement ces deux lignes d’exercice.

## 7. Enregistrer sur une branche de travail

Depuis la racine du dépôt, travailler sur une branche dédiée. Si la branche existe déjà, la sélectionner avec git switch au lieu de la recréer. Avant le commit, relire la liste des fichiers et vérifier qu’aucun travail sans rapport n’est déjà indexé.

```bash
cd ~/ZKP-Asset-Lending
git status -sb
git add -- ethereum-v1
git diff --cached --name-only
git commit -m "Ajout du contrat local de prêt Ethereum sans ZKP et de ses tests" -- ethereum-v1
```

Les dossiers node_modules, artifacts et cache sont exclus. Si l’un d’eux apparaît dans la liste, vérifier la présence de ethereum-v1/.gitignore avant le commit. Pour partager la branche avec Imane une fois le contenu validé, lancer git push -u origin HEAD depuis cette branche de travail. Ne jamais coller de jeton dans le code ou dans une URL.

## Dépannage

- **nvm introuvable**. Dans Ubuntu, exécuter `source ~/.bashrc` puis `nvm use` à la racine du dépôt.
- **Missing script ou erreur de configuration Hardhat**. Vérifier `pwd` et `npm run`. Le dossier doit être ethereum-v1 et les scripts compile, test et demo doivent être proposés.
- **Avertissements npm**. L’audit de cette installation a signalé une alerte concernant Zod dans la chaîne d’outils de développement Hardhat. Rester sur le réseau local avec des données de test. Examiner les mises à jour compatibles avant un usage plus large. Éviter npm audit fix --force, qui peut changer les versions majeures.
