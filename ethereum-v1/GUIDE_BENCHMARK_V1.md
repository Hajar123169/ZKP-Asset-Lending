# Groupe 10 • Benchmark Ethereum V1 sans ZKP

Le but est de mesurer le coût d’un emprunt accepté avec le contrôle direct du code. Ce sera la référence pour la future version avec preuve. Le réseau localV1 simule Ethereum dans Hardhat, sur la chaîne 31337. Le script utilise uniquement des comptes de démonstration.

## 1. Vérifier le terminal et la V1

Si le terminal de VS Code commence par PS, ouvre Ubuntu en tapant `wsl -d Ubuntu`. Les commandes suivantes sont destinées au terminal Ubuntu. Tape uniquement les commandes, sans l’invite.

```bash
cd ~/ZKP-Asset-Lending
source ~/.bashrc
nvm use
node -v
git branch --show-current
git status --short
cd ethereum-v1
pwd
npm test
```

Sur le poste de Hajar, les repères sont Node.js v22.24.0, la branche feature/pret-ethereum-v1, le dossier ethereum-v1 et 11 passing. Une modification antérieure de GUIDE_INSTALLATION.md peut encore apparaître. Conserve-la. Si le dossier du prêt est absent, vérifie la branche avant de poursuivre. Si Hardhat manque sur une copie neuve, lance `npm ci` dans ethereum-v1 puis `npm test`.

## 2. Installer uniquement le kit de mesure

Enregistre l’archive dans Téléchargements sur Windows. Depuis ethereum-v1 dans Ubuntu, lance les commandes suivantes.

```bash
unzip -n /mnt/c/Users/LENOVO/Downloads/Benchmark_V1_Hajar.zip
ls scripts/benchmark-v1.js scripts/mesures-v1.py
python3 --version
```

Si le chemin ne correspond pas, repère le nom exact du ZIP téléchargé sur ton PC. Sous Ubuntu, tu peux aussi utiliser `python3 -m zipfile -e` dans un dossier neuf puis copier les deux scripts dans scripts sans remplacer des fichiers de travail. L’option -n de la commande unzip conserve les fichiers existants. Si un ancien script présent est différent, compare les versions avant de choisir celle à utiliser.

Le kit fournit le script original benchmark-v1.js et un lanceur Python 3 qui vérifie les fichiers puis regroupe les mesures. Le lanceur utilise uniquement la bibliothèque standard et le Hardhat local déjà installé. Il ne modifie ni le contrat ni les tests. Aucune commande Git de publication n’est exécutée.

## 3. Commencer par dix secondes de mesures

```bash
python3 scripts/mesures-v1.py pilote
```

Le lanceur exécute le script Hardhat sur localV1 et fait un contrôle des compteurs. Pour comprendre la commande sous-jacente, son équivalent direct pour la mesure est `npx hardhat run scripts/benchmark-v1.js --network localV1`. Inutile d’exécuter les deux.

| Demandes par seconde | Intervalle prévu | Durée | Total à vérifier |
|---:|---:|---:|---:|
| 5 | 200 ms | 5 s | 25 |
| 10 | 100 ms | 5 s | 50 |

Le temps de préparation s’ajoute aux dix secondes. Le script crée un contrat neuf par palier, autorise huit comptes, enregistre un ordinateur par demande et réalise un prêt d’échauffement par compte. Ces opérations ont lieu avant le chronométrage. Les demandes mesurées sont réparties entre les huit comptes, avec au plus une demande en cours par compte. Chaque demande vise un actif distinct afin d’éviter que le refus d’un double prêt fausse la mesure.

Le script chronomètre borrowAsset jusqu’au reçu. Il exclut le déploiement, les autorisations, la création des équipements, l’échauffement et la restitution. Les prêts refusés sont comptés comme échecs et exclus des moyennes de latence et de gas.

**Point de contrôle.** Sur ces deux petites charges, vise 25/25 puis 50/50. Garde une capture. Vérifie séparément le nombre de confirmations tardives. Si le script signale un échec, ouvre la colonne erreur dans les fichiers prets-5.csv ou prets-10.csv. Un retard sans erreur est une observation à conserver.

## 4. Lire les mesures

Chaque lancement imprime le chemin du fichier resume.csv dans resultats-v1, sous un dossier daté. Dans VS Code, ouvre ce dossier depuis l’explorateur. Les CSV sont au format UTF-8 avec virgule de séparation et point décimal.

| Colonne | Ce que l’on mesure |
|---|---|
| cible_par_s, fenetre_s, demandes | Cadence prévue, durée en secondes et nombre total prévu. |
| confirmees_fenetre | Nombre de prêts réussis dont le reçu arrive avant la fin de la fenêtre. |
| confirmees_final, echecs | Succès et échecs après attente de toutes les réponses, y compris les réponses tardives. |
| succes_pct | 100 × succès finaux / demandes. |
| debit_fenetre_tps | Nombre de prêts confirmés dans la fenêtre / durée prévue en secondes. TPS signifie transactions par seconde. |
| duree_avec_attente_s | Durée du palier, y compris l’attente des dernières réponses après la fenêtre. |
| latence_moy_ms | Temps moyen entre l’instant planifié d’une demande et son reçu, attente locale comprise, sur les succès. |
| latence_mediane_ms | Au moins la moitié des prêts réussis ont obtenu leur reçu en ce délai ou moins. |
| latence_p95_ms | Au moins 95 % des prêts réussis ont obtenu leur reçu en ce délai ou moins. Valeur utile pour suivre les opérations lentes. |
| delai_appel_moy_ms | Temps moyen entre le début de l’appel au contrat et le reçu. Inclut le client et l’exécution locale. |
| attente_locale_ms | Dans le détail de chaque prêt, temps entre l’instant prévu et l’envoi. Si un compte attend la fin de sa demande précédente, ce délai peut augmenter. |
| gas_moyen | Moyenne de gasUsed des reçus réussis, en unités de gas par prêt. La démo d’origine a donné 75 303 pour un emprunt. La valeur peut varier selon les données. Les 26 913 du retour sont hors de ce benchmark. |
| rss_depart_mio, rss_pic_observe_mio | Mémoire physique résidente du processus juste avant le palier et maximum observé pendant les mesures. Un Mio vaut 1 048 576 octets. Échantillonnage environ toutes les 20 ms et après les appels. Un pic très bref peut échapper au relevé. |
| cpu_equivalent_un_coeur_pct | Temps CPU du processus rapporté au temps écoulé. 100 % équivaut à un cœur occupé en permanence. La valeur peut dépasser 100 % si plusieurs cœurs travaillent. |

**Exemple fictif.** Sur 50 demandes en 5 secondes, 48 reçus arrivent dans la fenêtre et 2 juste après. Le taux de succès final atteint 100 %, mais le débit dans la fenêtre vaut 48 / 5 = 9,6 TPS. Les deux chiffres sont cohérents.

**Autre exemple fictif.** Une demande prévue à 200 ms part à 203 ms. Le reçu arrive à 211 ms. L’attente locale vaut 3 ms, l’appel dure 8 ms et la latence totale vaut 11 ms. Mesurer les deux composantes aide à voir si l’attente provient surtout d’une file locale.

La mémoire et le CPU incluent Node.js et le simulateur Hardhat. Le pic dépend également du nombre d’actifs préparés. Conserve le niveau de départ et le pic. Leur différence décrit une variation observée et ne représente pas la mémoire d’un seul prêt. Les deux paliers du pilote partagent le processus. Pour les relevés du rapport, la campagne redémarre Hardhat pour chaque essai.

## 5. Lancer la campagne après le pilote

Cette grille est une proposition du groupe. Utilise la même machine branchée, ferme les applications lourdes et évite de lancer une autre expérience en même temps. Note les conditions de l’essai.

```bash
python3 scripts/mesures-v1.py campagne
```

| Demandes/s | Durée par essai | Prêts planifiés par essai |
|---:|---:|---:|
| 1 | 60 s | 60 |
| 5 | 60 s | 300 |
| 10 | 60 s | 600 |
| 25 | 60 s | 1 500 |
| 50 | 60 s | 3 000 |

Trois répétitions de la grille donnent 15 essais, soit 16 380 emprunts planifiés et au moins 15 minutes, en plus de la préparation des actifs et des éventuels retards. Une pause pendant « Préparation de 3000 actifs » est possible. Le script prépare chacun des actifs avant de mesurer. Un arrêt avec Ctrl+C laisse les essais terminés sur disque. Chaque nouvelle campagne crée son propre dossier.

## 6. Conserver les résultats

Dans `resultats-v1/<date>/`, chaque essai conserve ses fichiers bruts.

- `resume.csv` décrit les mesures par palier.
- `prets-<charge>.csv` indique le compte, l’actif, les temps, le statut, le gas et la transaction de chaque prêt.
- `contexte.json` conserve les versions, les paliers, le processeur et l’empreinte du contrat.

Dans `resultats-v1/campagne-<date>/`, le lanceur crée deux fichiers pour le rapport.

- `essais.csv` contient les 15 lignes, l’attente moyenne avant envoi et le chemin vers chaque dossier brut. Ce tableau est alimenté à chaque essai terminé.
- `synthese.csv` contient cinq lignes, une par charge. Les succès sont calculés à partir des totaux. Les mesures de chaque charge sont résumées par la médiane des trois valeurs disponibles, en ignorant les cellules vides. La médiane des trois p95 reste une synthèse de trois essais et ne constitue pas le p95 de toutes les transactions réunies.

Privilégie les résultats de la campagne pour le rapport. Conserve aussi les erreurs et les répétitions individuelles. Ne mélange pas les données du pilote avec les 15 essais. Avant de publier, sélectionne explicitement les scripts souhaités avec Git pour éviter de publier les CSV bruts par inadvertance.

## 7. Interpréter la montée en charge

Compare la charge demandée au débit obtenu, puis suis le p95, les retards et les échecs. Une hausse de la file locale peut limiter le débit. Si la cible est atteinte jusqu’à 50 demandes/s sans dégradation importante, indique seulement que la limite n’a pas été observée dans cette plage.

Ces essais caractérisent la configuration locale à huit comptes. Ils ne permettent pas de conclure à la capacité d’Ethereum public. La V1 fournit une référence. Quand la V2 sera disponible, conserve les mêmes règles, comptes, actifs, durées et charges. Chronomètre également la génération de preuve dans le parcours complet et relève séparément le temps de l’appel au contrat.
