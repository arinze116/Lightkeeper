import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isAddress, type Hex } from "viem";
import { makePublicClient } from "../src/chain.js";
import { fetchTxEvidence } from "../src/evidence.js";
import { reconcileAll, renderAttributionMarkdown } from "../src/reconcile.js";

// Reconciler CLI (FR-31 to FR-33).
// Environment: RPC_URL, POLICY_ADDRESS, optional CLAIMED_PAYER
// Arguments: transaction hashes, or --hashes-file path with one hash per line
// Output: evidence/attribution.md and evidence/attribution.json

async function main(): Promise<void> {
  const rpcUrl = process.env.RPC_URL ?? "https://atlantic.dplabs-internal.com";
  const policy = process.env.POLICY_ADDRESS;
  if (!policy || !isAddress(policy)) throw new Error("POLICY_ADDRESS environment variable is required");
  const mode = rpcUrl.includes("127.0.0.1") || rpcUrl.includes("localhost") ? "local" : "atlantic";
  const publicClient = makePublicClient(mode, rpcUrl);

  let hashes = process.argv.slice(2).filter((a) => a.startsWith("0x")) as Hex[];
  const fileIndex = process.argv.indexOf("--hashes-file");
  if (fileIndex !== -1) {
    const { readFile } = await import("node:fs/promises");
    const text = await readFile(process.argv[fileIndex + 1], "utf8");
    hashes = text.split(/\s+/).filter((a) => a.startsWith("0x")) as Hex[];
  }
  if (hashes.length === 0) throw new Error("pass transaction hashes as arguments or --hashes-file");

  const evidence = [];
  for (const hash of hashes) {
    evidence.push(await fetchTxEvidence(publicClient, policy, hash, process.env.CLAIMED_PAYER));
  }
  const rows = reconcileAll(evidence);
  const label = mode === "local" ? "LOCAL" : "ATLANTIC_TESTNET";
  await mkdir("evidence", { recursive: true });
  await writeFile(join("evidence", "attribution.md"), renderAttributionMarkdown(rows, `Fee attribution (${label})`), "utf8");
  await writeFile(join("evidence", "attribution.json"), JSON.stringify({ label, rows }, null, 2) + "\n", "utf8");
  console.log(renderAttributionMarkdown(rows, `Fee attribution (${label})`));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
