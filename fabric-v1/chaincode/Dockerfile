FROM node:22.22.1-bookworm-slim@sha256:4f77a690f2f8946ab16fe1e791a3ac0667ae1c3575c3e4d0d4589e9ed5bfaf3d
USER root
WORKDIR /usr/local/chaincode
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY index.js ./
COPY lib ./lib
USER node
ENV CHAINCODE_SERVER_ADDRESS=0.0.0.0:9999
EXPOSE 9999
CMD ["sh", "-c", "exec ./node_modules/.bin/fabric-chaincode-node server --chaincode-address \"$CHAINCODE_SERVER_ADDRESS\" --chaincode-id \"$CHAINCODE_ID\""]
