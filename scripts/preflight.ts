import { isAddress, type Address, type Hex } from "viem";
import { makePublicClient } from "../src/chain.js";
import { runPreflight } from "../src/preflight.js";

// Preflight CLI wrapper (FR-22). Reads only. Exit code 2 when blocked.
//
// Environment: RPC_URL, POLICY_ADDRESS
// Arguments: --sender --target --data --payer-data --gas-limit --nonce
//            --max-fee-per-gas --priority-fee-per-gas --value --chain-id

function arg(name: string, fallback?: string): string {
  const index = process.argv.indexOf(`--${name}`);
  if (index !== -1 && process.argv[index + 1]) return process.argv[index + 1];
  if (fallback !== undefined) return fallback;
  throw new Error(`missing --${name}`);
}

function addressArg(name: string): Address {
  const value = arg(name);
  if (!isAddress(value)) throw new Error(`--${name} is not an address: ${value}`);
  return value;
}

async function main(): Promise<void> {
  const rpcUrl = process.env.RPC_URL ?? "https://atlantic.dplabs-internal.com";
  const policy = process.env.POLICY_ADDRESS;
  if (!policy || !isAddress(policy)) throw new Error("POLICY_ADDRESS environment variable is required");
  const mode = rpcUrl.includes("127.0.0.1") || rpcUrl.includes("localhost") ? "local" : "atlantic";
  const publicClient = makePublicClient(mode, rpcUrl);
  const sender = addressArg("sender");
  const target = addressArg("target");

  const result = await runPreflight({
    publicClient,
    policyAddress: policy,
    context: {
      chainId: BigInt(arg("chain-id", "688689")),
      sender,
      nonce: BigInt(arg("nonce")),
      gasLimit: BigInt(arg("gas-limit")),
      maxFeePerGas: BigInt(arg("max-fee-per-gas", "1000000000")),
      effectivePriorityFeePerGas: BigInt(arg("priority-fee-per-gas", "0")),
      calls: [{ to: target, value: BigInt(arg("value", "0")), data: arg("data") as Hex }],
      payerData: arg("payer-data") as Hex,
    },
    targetCall: { to: target, data: arg("data") as Hex, value: BigInt(arg("value", "0")) },
  });

  console.log(JSON.stringify(result, null, 2));
  if (result.blocked) process.exitCode = 2;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
