# Benchmark formel Fabric V1 — protocole confirmé, sans ZKP

Le protocole communiqué par Imane après confirmation officielle de Hajar est enregistré dans `formal-protocol.json`. Il remplace uniquement la proposition formelle précédente ; les mesures pilotes historiques restent intactes.

## Protocole exécuté

| Paramètre | Valeur |
|---|---|
| Charges demandées | 1, 5, 10, 25 et 50 TPS |
| Fenêtre de mesure | 60 secondes monotones |
| Répétitions | 3 par charge, soit 15 expériences |
| Chauffe | exactement 8 emprunts réussis par expérience |
| Utilisateurs de chauffe | 8 identités supplémentaires distinctes, authentifiées par Org1MSP |
| Attente de chauffe | les 8 commits sont attendus avant la fenêtre |
| Utilisateurs mesurés | Hajar et Imane, 2 workers Caliper |
| Total théorique mesuré | 16 380 emprunts, hors chauffe |
| Chauffe totale | 120 emprunts, exclus des mesures |
| BatchTimeout / MaxMessageCount | valeurs initiales conservées : 1s / 10 |
| Infrastructure | réseau Fabric existant, volumes persistants, aucun redéploiement |

Les huit certificats supplémentaires sont signés par l’autorité de test déjà reconnue par le canal. Les nouvelles clés et autorisations sont dédiées au benchmark. Aucun certificat existant, aucune clé existante, aucune configuration MSP et aucun actif historique ne sont remplacés.

Les profils de chauffe restent sous `.runtime/` et sont ignorés par Git. Les codes sont fictifs et apparaissent dans les arguments de transaction comme dans toute la V1 sans ZKP.

## Reproduction dans WSL

Prérequis : utilisateur imane, branche feature/pret-fabric-v1, réseau initial déjà opérationnel, Node.js 22, Docker, Bash, Python 3 et OpenSSL. Aucune installation système privilégiée n’est nécessaire.

~~~bash
cd /home/imane/ZKP-Asset-Lending/fabric-v1/benchmark
npm run bootstrap
npm test
npm run formal
~~~

La commande formelle crée un nouveau répertoire `results/formal-<horodatage>-<suffixe>`. Elle ne remplace aucun résultat existant. Noter son chemin affiché après `SESSION`.

Après la collecte, générer les tableaux de bord et l’audit :

~~~bash
npm run formal:report -- results/<session-formelle>
npm run formal:audit -- results/<session-formelle>
~~~

Pour l’exécution présente :

~~~bash
npm run formal:report -- results/formal-20261224T172334188Z-43f849
npm run formal:audit -- results/formal-20261224T172334188Z-43f849
~~~

Ces générateurs refusent d’écraser des exports déjà produits. Pour répéter la campagne, relancer `npm run formal` : un nouvel identifiant est créé.

Le lanceur `formal-launch.cjs` protège tous les fichiers historiques et prend une copie distincte du manifeste de préservation avant chaque campagne. Le collecteur vérifie à nouveau ce manifeste après les expériences. Une exécution concurrente est refusée par un verrou local.

La première campagne de cette conversation a lancé directement le même collecteur après création du manifeste initial ; le lanceur automatise cette préparation pour les reproductions.

## Préparation, chauffe et ordonnancement

Pour chaque expérience, l’administration précrée suffisamment d’actifs disponibles pour la chauffe et la totalité des requêtes mesurées. Les transactions de préparation sont séparées, confirmées et exclues de la mesure.

Une ronde Caliper à nombre fixe envoie huit transactions de chauffe, réparties sur les huit nouveaux utilisateurs. Les deux workers attendent leurs reçus et produisent des preuves locales de complétion. Le contrôleur de mesure vérifie que les huit utilisateurs sont distincts et que toutes les réponses sont des commits réussis.

La pause de cinq secondes entre rondes, propre à Caliper 0.7.1, est conservée. Les opérations de coordination ajoutent également une marge de départ de 1,5 seconde ; l’écart réel entre le dernier commit de chauffe et le départ mesuré est enregistré dans `measurement-window.json`.

La mesure utilise une ronde à nombre fixe et un contrôleur personnalisé. Les requêtes sont distribuées uniformément sur 60 secondes via une horloge monotone commune aux deux workers. Cela évite les requêtes supplémentaires aux frontières des anciennes rondes à durée fixe. Les retards effectifs d’ordonnancement restent enregistrés, sans les réécrire.

Les actifs et les demandes sont uniques entre phases, expériences et répétitions. Les actifs empruntés restent sur le ledger ; aucun volume ni état historique n’est effacé.

## Mesures et définitions

- **TPS soumis** : invocations effectivement commencées dans [0 ; 60 s[, divisées par 60.
- **TPS confirmés dans la fenêtre** : réponses de statut de commit réussi reçues avant 60 secondes, vérifiées ensuite avec le code de validation ledger 0, divisées par 60.
- **Commits valides pendant le drain** : réponses de commits valides reçues après 60 secondes pour des requêtes commencées dans la fenêtre.
- **Débit ajusté au drain** : cohorte valide divisée par le temps écoulé jusqu’à sa dernière réponse, avec un dénominateur d’au moins 60 secondes.
- **Latence** : temps monotone de l’appel client jusqu’à la réponse du statut de commit. Endossement, ordonnancement et notification sont inclus ; il ne s’agit pas de la finalisation simultanée de tous les pairs.
- **Moyenne, médiane et p95** : calculs sur les reçus réussis retrouvés valides dans les blocs. Médiane par valeurs centrales et p95 au rang supérieur.
- **Succès** : envois retrouvés valides, divisés par tous les envois de l’expérience.
- **Envois tardifs** : invocations commencées hors de la fenêtre ; cette mesure est distincte des confirmations pendant le drain.
- **CPU** : deltas Docker ; un cœur logique = 100 %. Le client additionne les ticks de son arbre de processus.
- **Pic RAM** : maximum observé dans les échantillons d’environ une seconde, en MiB. Ce n’est pas un maximum instantané garanti.

Les fichiers bruts permettent de distinguer les envois, les réponses client, les blocs et les codes de validation. Aucune durée de preuve n’est présentée : il n’existe ni génération ni vérification ZKP dans cette V1.

## Résultats et graphiques

Chaque campagne produit :

~~~text
results/formal-.../
  session.json                  protocole, environnement, images et hashes initiaux
  runs.json                     15 résultats individuels
  experiments.csv               comptes, débits, latences et retards par expérience
  loads.csv                     moyennes et variabilité par charge
  aggregate-results.csv         agrégats et statistiques de latence groupées
  resources-experiments.csv     CPU et RAM par expérience et composant
  resources-aggregate.csv        variabilité CPU/RAM par charge
  dashboard.html                tableau de bord autonome en français
  RESULTS.md                    résultats réels et limites
  AUDIT.json                    audit final et empreintes des artefacts
  exports.zip                   graphiques et CSV pour le rapport
  charts/*.png                  3600 pixels de large, fond blanc, 300 dpi
  charts/*.svg                  graphiques vectoriels
  tps-<charge>-r<répétition>/    traces Caliper, reçus, validation ledger, ressources
~~~

Ouvrir `dashboard.html` dans Chrome, Edge ou Firefox. Les figures sont intégrées au HTML et ne nécessitent ni serveur, ni connexion Internet. Les boutons PNG/SVG et le ZIP permettent l’insertion dans Word et PowerPoint.

Les barres et bandes représentent la dispersion réelle des trois répétitions. La courbe de p95 est la moyenne des p95 individuels, avec leur écart-type ; le tableau agrégé montre aussi le p95 de la distribution groupée. Ces deux statistiques sont identifiées séparément.

Le rendu utilise Vega 6.2.0 et Sharp 0.34.5/libvips, installés localement et verrouillés. La génération des PNG a lieu après les mesures.

## Audit et limites

L’audit recompte les 16 380 requêtes, les 120 chauffes, les 15 fenêtres, les identités, les actifs et les demandes uniques. Il recompose les statistiques depuis les traces, contrôle les validations dans les blocs, la couverture CPU/RAM et les métadonnées des PNG.

Il vérifie que les anciens résultats pilotes et fonctionnels, les fichiers Ethereum/vote, les clés et certificats initiaux, A001 et le bloc de configuration du canal sont inchangés. Les clés, certificats et dépendances restent exclus de Git. Aucun commit ni push n’est effectué.

Les composants et Caliper partagent un hôte WSL. Les ledgers et caches persistent entre expériences ; les charges sont exécutées par ordre croissant et les répétitions successivement. Ces conditions limitent l’interprétation causale et ne démontrent pas une capacité maximale de production. Aucune mesure Ethereum n’est inventée.

Les diagnostics antérieurs restent dans des répertoires distincts. Un premier certificat de diagnostic utilisait un profil EKU TLS incompatible avec les certificats d’enrôlement Fabric ; ce profil a été corrigé avant la campagne. Ces diagnostics ne sont pas inclus dans les 15 expériences formelles.

Les mesures pilotes et formelles utilisent des chauffes et des contrôleurs de rythme différents. Leur comparaison directe doit tenir compte de ce changement de protocole ; aucun résultat pilote n’a été réécrit pour les rendre identiques.

## Vérification avant commit sans réécrire les mesures

~~~bash
npm run formal:audit -- results/formal-20261224T172334188Z-43f849 --verify-only
python3 scripts/verify-exports.py results/formal-20261224T172334188Z-43f849
node scripts/verify-ledger.cjs results/formal-20261224T172334188Z-43f849
~~~

Le mode --verify-only conserve le fichier AUDIT.json existant. Le vérificateur des exports compare tous les CSV aux JSON et aux valeurs du tableau de bord, puis contrôle les liens et le ZIP. Le vérificateur ledger relit les blocs réels avec une identité authentifiée pour contrôler les 16 500 transactions mesurées et de chauffe, sans en soumettre de nouvelles.

Le rapport de pré-commit est séparé des mesures historiques : PRECOMMIT_AUDIT.md et PRECOMMIT_AUDIT.json. Les modifications préexistantes des deux rapports fonctionnels hors benchmark restent non indexées.
