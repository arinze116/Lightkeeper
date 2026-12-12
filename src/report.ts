import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export type Verdict = "PASS" | "FAIL" | "NOT_APPLICABLE" | "AMBIGUOUS" | "NOT_RUN_LOCAL";

export interface AttackRecord {
  id: string;
  name: string;
  threat: string;
  expected: string;
  observed: string;
  verdict: Verdict;
  txHashes: string[];
  denialReason?: string;
  senderBalanceBefore?: string;
  senderBalanceAfter?: string;
  quotaABefore: string;
  quotaAAfter: string;
  quotaBBefore: string;
  quotaBAfter: string;
  poolQuotaBefore?: string;
  poolQuotaAfter?: string;
  explorerLinks: string[];
  notes?: string;
}

export interface EvidenceMeta {
  label: "LOCAL" | "ATLANTIC_TESTNET";
  generatedAt: string;
  chainId: number;
  rpcUrl: string;
  policyAddress: string;
  referenceAppAddress?: string;
  note: string;
}

export interface EvidencePackage {
  meta: EvidenceMeta;
  snapshot: unknown;
  attacks: AttackRecord[];
  controlTransaction: { hash: string; sender: string; observed: string; explorerLink?: string } | null;
  attribution: unknown;
}

function cell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

export function renderAttackMatrix(meta: EvidenceMeta, attacks: AttackRecord[]): string {
  const lines: string[] = [];
  lines.push(`# Storm Suite attack matrix (${meta.label})`);
  lines.push("");
  lines.push(`Generated: ${meta.generatedAt}`);
  lines.push(`Chain ID: ${meta.chainId}`);
  lines.push(`RPC: ${meta.rpcUrl}`);
  lines.push(`Policy: ${meta.policyAddress}`);
  if (meta.referenceAppAddress) lines.push(`Reference app: ${meta.referenceAppAddress}`);
  lines.push("");
  lines.push(meta.note);
  lines.push("");
  lines.push("| ID | Attack | Verdict | Denial reason | Quota A before to after | Quota B before to after | Transactions |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- |");
  for (const a of attacks) {
    lines.push(
      `| ${a.id} | ${cell(a.name)} | ${a.verdict} | ${a.denialReason ?? "-"} | ${a.quotaABefore} to ${a.quotaAAfter} | ${a.quotaBBefore} to ${a.quotaBAfter} | ${a.txHashes.length} |`,
    );
  }
  lines.push("");
  for (const a of attacks) {
    lines.push(`## ${a.id} ${a.name}: ${a.verdict}`);
    lines.push("");
    lines.push(`Threat: ${a.threat}`);
    lines.push("");
    lines.push(`Expected: ${a.expected}`);
    lines.push("");
    lines.push(`Observed: ${a.observed}`);
    lines.push("");
    if (a.denialReason) lines.push(`Denial reason: ${a.denialReason}`);
    if (a.senderBalanceBefore !== undefined) {
      lines.push(`Sender balance: ${a.senderBalanceBefore} to ${a.senderBalanceAfter} wei`);
    }
    if (a.poolQuotaBefore !== undefined) {
      lines.push(`Pool quota: ${a.poolQuotaBefore} to ${a.poolQuotaAfter}`);
    }
    if (a.txHashes.length > 0) {
      lines.push("");
      lines.push("Transactions:");
      for (const hash of a.txHashes) lines.push(`- ${hash}`);
    }
    if (a.explorerLinks.length > 0) {
      lines.push("");
      lines.push("Explorer links:");
      for (const link of a.explorerLinks) lines.push(`- ${link}`);
    }
    if (a.notes) {
      lines.push("");
      lines.push(`Notes: ${a.notes}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

export async function writeEvidence(dir: string, pkg: EvidencePackage): Promise<string[]> {
  await mkdir(dir, { recursive: true });
  const written: string[] = [];
  const files: Array<[string, string]> = [
    ["snapshot.json", JSON.stringify({ meta: pkg.meta, snapshot: pkg.snapshot }, null, 2) + "\n"],
    ["attack-report.json", JSON.stringify(pkg, null, 2) + "\n"],
    ["attack-matrix.md", renderAttackMatrix(pkg.meta, pkg.attacks)],
    ["control-transaction.json", JSON.stringify({ meta: pkg.meta, control: pkg.controlTransaction }, null, 2) + "\n"],
  ];
  for (const [name, content] of files) {
    const path = join(dir, name);
    await writeFile(path, content, "utf8");
    written.push(path);
  }
  return written;
}
