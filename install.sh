
#!/usr/bin/env bash
set -eo pipefail

cd "$(dirname "$0")"

echo "Installation du projet ZKP-Asset-Lending"

if [ "$(uname -s)" != "Linux" ] || [ "$(uname -m)" != "x86_64" ]; then
    echo "Ce script est prevu pour Ubuntu Linux x86_64."
    exit 1
fi

echo "[1/5] Verification des outils systeme"

if ! command -v curl >/dev/null || \
   ! command -v git >/dev/null || \
   ! command -v unzip >/dev/null; then
    sudo apt update
    sudo apt install -y curl git unzip ca-certificates
fi

echo "[2/5] Installation de NVM"

export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"

if [ ! -s "$NVM_DIR/nvm.sh" ]; then
    curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
fi

source "$NVM_DIR/nvm.sh"

echo "[3/5] Installation de Node.js"

nvm install
nvm use

echo "[4/5] Installation de Circom"

if ! command -v circom >/dev/null; then
    tmp=$(mktemp)
    trap 'rm -f "$tmp"' EXIT

    curl -L --fail https://github.com/iden3/circom/releases/download/v2.1.5/circom-linux-amd64 -o "$tmp"

    sudo install -m 755 "$tmp" /usr/local/bin/circom
fi

if [ "$(circom --version)" != "circom compiler 2.1.5" ]; then
    echo "Une version differente de Circom est installee."
    exit 1
fi

echo "[5/5] Installation des dependances"

npm ci

echo "Versions installees :"
node -v
npm -v
circom --version
npm ls snarkjs

echo "Installation terminee avec succes."
echo "Executer ensuite : source ~/.bashrc"
echo "Puis : nvm use"
echo "Puis : bash setup.sh"
