import type { Address, PublicClient } from "viem";
import { policyAbi } from "./abi.js";

export interface AccountSnapshot {
  label: string;
  address: Address;
  balanceWei: string;
  nonce: number;
  remainingQuota: string | null;
  activation: "unknown" | "local-simulated" | "active" | "inactive";
}

export interface Snapshot {
  takenAt: string;
  chainId: number;
  policyAddress: Address;
  poolRemainingQuota: string;
  policyPaused: boolean;
  accounts: AccountSnapshot[];
  note: string;
}

export async function takeSnapshot(
  publicClient: PublicClient,
  policyAddress: Address,
  accounts: Array<{ label: string; address: Address }>,
  activation: AccountSnapshot["activation"] = "unknown",
): Promise<Snapshot> {
  const chainId = await publicClient.getChainId();
  const [poolRemainingQuota, paused] = await Promise.all([
    publicClient.readContract({ address: policyAddress, abi: policyAbi, functionName: "remainingPoolQuota" }),
    publicClient.readContract({ address: policyAddress, abi: policyAbi, functionName: "paused" }),
  ]);
  const rows: AccountSnapshot[] = [];
  for (const account of accounts) {
    const [balance, nonce] = await Promise.all([
      publicClient.getBalance({ address: account.address }),
      publicClient.getTransactionCount({ address: account.address }),
    ]);
    // Quota for the account's next transaction nonce, so an epoch that
    // has already rolled over by nonce reads fresh.
    const quota = await publicClient.readContract({
      address: policyAddress,
      abi: policyAbi,
      functionName: "remainingQuotaAt",
      args: [account.address, BigInt(nonce)],
    });
    rows.push({
      label: account.label,
      address: account.address,
      balanceWei: balance.toString(),
      nonce,
      remainingQuota: quota.toString(),
      activation,
    });
  }
  return {
    takenAt: new Date().toISOString(),
    chainId,
    policyAddress,
    poolRemainingQuota: poolRemainingQuota.toString(),
    policyPaused: paused,
    accounts: rows,
    note:
      activation === "unknown"
        ? "Activation status unknown: the Atlantic activation lookup is not public yet."
        : "Local simulation. Activation is simulated, not an Atlantic reading.",
  };
}
