# Benchmark de performance — Hyperledger Fabric V1 sans ZKP

Session : formal-20261224T172334188Z-43f849. Protocole confirmé par Hajar et transmis par Imane.

## Comptes réels

- Expériences : 15 / 15.
- Requêtes envoyées : 16380 ; total théorique : 16380.
- Validations finales : 16380 ; échecs/non confirmés : 0.
- Confirmations dans la fenêtre : 16311.
- Confirmations pendant le drain : 69.
- Envois hors fenêtre : 0.
- Chauffe : 8 réussites par expérience, 8 utilisateurs distincts, soit 120 transactions exclues.

## Agrégats par charge

| TPS demandés | TPS soumis moyens | TPS confirmés dans la fenêtre moyens | TPS ajustés au drain moyens | Moyenne groupée ms | Médiane groupée ms | p95 groupé ms | Succès % |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 1,000 | 0,983 | 0,999 | 664,155 | 1 040,964 | 1 053,109 | 100,00 |
| 5 | 5,000 | 4,967 | 4,975 | 580,069 | 643,509 | 1 052,119 | 100,00 |
| 10 | 10,000 | 10,000 | 10,000 | 502,841 | 539,663 | 950,490 | 100,00 |
| 25 | 25,000 | 24,833 | 24,994 | 229,630 | 239,217 | 408,281 | 100,00 |
| 50 | 50,000 | 49,833 | 49,971 | 148,159 | 147,748 | 238,953 | 100,00 |

## Méthode et limites

Les statistiques individuelles, écarts-types et distributions groupées sont exportés dans experiments.csv et aggregate-results.csv. La figure de latence montre la moyenne des statistiques des trois répétitions, avec leur dispersion ; son p95 moyen est distinct du p95 groupé du tableau.

Latence côté client jusqu’à la réponse du statut de commit, vérifiée ensuite par le code ledger 0. Chauffe, création des actifs et vérifications après expérience exclues. Aucune génération ni vérification de preuve ZKP.

Fenêtre monotone exacte de 60 secondes ; le drain est séparé et le dénominateur de son débit couvre au moins 60 secondes. CPU : un cœur logique = 100 %. RAM : maximum des échantillons d’environ une seconde, sans garantie de pic instantané.

Huit identités supplémentaires de chauffe sont authentifiées par le MSP Org1 existant. Les utilisateurs mesurés restent Hajar et Imane. Les clés et certificats historiques sont inchangés. Caliper conserve sa pause inter-rondes de cinq secondes ; l’intervalle réel apparaît dans measurement-window.json.

BatchTimeout reste 1s et MaxMessageCount reste 10. Un hôte WSL partagé, des bases persistantes et trois répétitions décrivent des conditions locales, sans démontrer une capacité maximale de production. Aucune mesure Ethereum n’est inventée.

## Artefacts

- dashboard.html : tableau de bord français autonome, filtre par charge et exports.
- charts/*.png : six graphiques de 3600 pixels, fond blanc, métadonnées 300 dpi.
- charts/*.svg : versions vectorielles.
- experiments.csv / loads.csv / aggregate-results.csv : résultats individuels et agrégés.
- resources-experiments.csv / resources-aggregate.csv : six composants.
- tps-*/transactions.jsonl et ledger-validation.json : traces et validation indépendante.
- AUDIT.json : audit final.

## Reproduction

Depuis fabric-v1/benchmark : npm run bootstrap ; npm test ; npm run formal. Puis : npm run formal:report -- results/<session> ; node scripts/formal-audit.cjs results/<session>. Un répertoire distinct est créé à chaque collecte ; les exports existants ne sont pas remplacés.
