import { decodeEventLog, type Address, type Hex, type PublicClient } from "viem";
import { denialReason, policyAbi } from "./abi.js";
import type { TxEvidence } from "./reconcile.js";

/** Fetch receipt, transaction, and policy event evidence for one hash. */
export async function fetchTxEvidence(
  publicClient: PublicClient,
  policyAddress: Address,
  hash: Hex,
  claimedPayer?: string,
): Promise<TxEvidence> {
  const [tx, receipt] = await Promise.all([
    publicClient.getTransaction({ hash }),
    publicClient.getTransactionReceipt({ hash }),
  ]);
  let policyEvent: TxEvidence["policyEvent"];
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== policyAddress.toLowerCase()) continue;
    try {
      const decoded = decodeEventLog({ abi: policyAbi, data: log.data, topics: log.topics });
      if (decoded.eventName === "Approved" || decoded.eventName === "Denied") {
        const args = decoded.args as unknown as {
          sender: Address;
          quotaBefore: bigint;
          quotaAfter: bigint;
          reason: number;
        };
        policyEvent = {
          kind: decoded.eventName,
          sender: args.sender,
          reason: denialReason(Number(args.reason)),
          quotaBefore: args.quotaBefore.toString(),
          quotaAfter: args.quotaAfter.toString(),
        };
      }
    } catch {
      // Other policy events are not attribution evidence.
    }
  }
  return {
    hash,
    txSender: tx.from,
    to: tx.to,
    status: receipt.status,
    gasUsed: receipt.gasUsed.toString(),
    effectiveGasPrice: receipt.effectiveGasPrice.toString(),
    valueWei: tx.value.toString(),
    claimedPayer,
    policyEvent,
  };
}
