import type { Address, Hex } from "viem";
import { balanceOf, quotas, type LocalDeployment } from "../../src/local.js";
import type { AttackRecord, Verdict } from "../../src/report.js";

export interface StormContext {
  deployment: LocalDeployment;
  records: AttackRecord[];
  allHashes: Hex[];
}

export interface QuotaState {
  a: bigint;
  b: bigint;
  pool: bigint;
}

export async function quotaState(ctx: StormContext): Promise<QuotaState> {
  return quotas(ctx.deployment);
}

export function record(
  ctx: StormContext,
  partial: Omit<
    AttackRecord,
    "quotaABefore" | "quotaAAfter" | "quotaBBefore" | "quotaBAfter" | "poolQuotaBefore" | "poolQuotaAfter" | "explorerLinks"
  > & { before: QuotaState; after: QuotaState },
): AttackRecord {
  const { before, after, ...rest } = partial;
  const full: AttackRecord = {
    ...rest,
    quotaABefore: before.a.toString(),
    quotaAAfter: after.a.toString(),
    quotaBBefore: before.b.toString(),
    quotaBAfter: after.b.toString(),
    poolQuotaBefore: before.pool.toString(),
    poolQuotaAfter: after.pool.toString(),
    // Local hashes have no Atlantic explorer page. Links stay empty on purpose.
    explorerLinks: [],
  };
  ctx.records.push(full);
  ctx.allHashes.push(...(full.txHashes as Hex[]));
  return full;
}

export function verdict(condition: boolean): Verdict {
  return condition ? "PASS" : "FAIL";
}

export async function senderBalance(ctx: StormContext, address: Address): Promise<string> {
  return (await balanceOf(ctx.deployment, address)).toString();
}
