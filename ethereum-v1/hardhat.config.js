import { createRequire } from "node:module";
import { defineConfig } from "hardhat/config";
import hardhatEthers from "@nomicfoundation/hardhat-ethers";
import nodeTestRunner from "@nomicfoundation/hardhat-node-test-runner";

const require = createRequire(import.meta.url);
export default defineConfig({
  plugins: [hardhatEthers, nodeTestRunner],
  solidity: {
    version: "0.8.39",
    // Le compilateur est déjà fourni par npm ci.
    path: require.resolve("solc/soljson.js"),
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "cancun" },
  },
  networks: {
    localV1: {
      type: "edr-simulated", chainType: "l1",
      chainId: 31337, hardfork: "cancun",
    },
  },
});
