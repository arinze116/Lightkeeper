import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { isAddress, type Address } from "viem";
import { makePublicClient } from "../src/chain.js";
import { takeSnapshot } from "../src/snapshot.js";

// Snapshot CLI (FR-26).
// Environment: RPC_URL, POLICY_ADDRESS, ACCOUNT_A, ACCOUNT_B, ACCOUNT_C
// Optional: SNAPSHOT_OUT (default evidence/snapshot.json)

function envAddress(name: string): Address {
  const value = process.env[name];
  if (!value || !isAddress(value)) throw new Error(`${name} environment variable must be an address`);
  return value;
}

async function main(): Promise<void> {
  const rpcUrl = process.env.RPC_URL ?? "https://atlantic.dplabs-internal.com";
  const mode = rpcUrl.includes("127.0.0.1") || rpcUrl.includes("localhost") ? "local" : "atlantic";
  const publicClient = makePublicClient(mode, rpcUrl);
  const snapshot = await takeSnapshot(
    publicClient,
    envAddress("POLICY_ADDRESS"),
    [
      { label: "A", address: envAddress("ACCOUNT_A") },
      { label: "B", address: envAddress("ACCOUNT_B") },
      { label: "C", address: envAddress("ACCOUNT_C") },
    ],
    mode === "local" ? "local-simulated" : "unknown",
  );
  const out = process.env.SNAPSHOT_OUT ?? "evidence/snapshot.json";
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify(snapshot, null, 2) + "\n", "utf8");
  console.log(JSON.stringify(snapshot, null, 2));
  console.log(`Snapshot written to ${out}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
