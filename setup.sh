
#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "Initialisation du projet ZKP"

command -v circom >/dev/null || {
    echo "Circom est introuvable."
    exit 1
}

if [ -d circuits/build ] || [ -f result.json ] || [ -f ticket.json ]; then
    echo "Le projet contient deja des fichiers generes."
    echo "Initialisation annulee pour conserver les resultats."
    exit 1
fi

echo "[1/5] Compilation du circuit"
npm run build

echo "[2/5] Generation des cles Groth16"
mkdir -p circuits/build/keys

node <<'NODE'
const snarkjs = require("snarkjs");

async function setup() {
    const result = await snarkjs.zKey.newZKey(
        "circuits/build/circuit.r1cs",
        "powersOfTau28_hez_final_12.ptau",
        "circuits/build/keys/circuit_0000.zkey",
        console
    );

    if (!(result instanceof Uint8Array)) {
        throw new Error("Echec du setup Groth16");
    }
}

setup()
    .then(() => process.exit(0))
    .catch(error => {
        console.error(error);
        process.exit(1);
    });
NODE

echo "[3/5] Exportation de la cle de verification"
npx snarkjs zkey export verificationkey \
    circuits/build/keys/circuit_0000.zkey \
    circuits/build/keys/verification_key.json

echo "[4/5] Generation du verificateur Solidity"
npm run generate-solidity

echo "[5/5] Chargement des electeurs"
npm run load-voter-data

echo "Initialisation terminee avec succes."
echo "Executer : npm run download-ticket"
echo "Puis : npm run vote"
