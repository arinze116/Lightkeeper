// Fee attribution reconciler (FR-31 to FR-33).
// Payer determination uses receipt fields, policy events, claimed payer, and
// balance deltas where supplied. Conflicting evidence yields AMBIGUOUS.
// The reconciler never guesses.

export interface PolicyEventEvidence {
  kind: "Approved" | "Denied";
  sender: string;
  reason: string;
  quotaBefore: string;
  quotaAfter: string;
}

export interface TxEvidence {
  hash: string;
  txSender: string;
  to: string | null;
  status: "success" | "reverted";
  gasUsed: string;
  effectiveGasPrice: string;
  valueWei?: string;
  /** Who the submitter claims paid the fee, for example the sponsor pool. */
  claimedPayer?: string;
  policyEvent?: PolicyEventEvidence;
  /** Observed balance change per address in wei, signed, as decimal strings. */
  balanceDeltas?: Record<string, string>;
}

export interface AttributionRow {
  hash: string;
  sender: string;
  target: string | null;
  status: "success" | "reverted";
  gasUsed: string;
  feeWei: string;
  payer: string | null;
  payerBasis: string;
  quotaDelta: string;
  reason: string;
  verdict: "ATTRIBUTED" | "AMBIGUOUS";
  notes: string[];
}

function lower(address: string): string {
  return address.toLowerCase();
}

export function reconcileOne(evidence: TxEvidence): AttributionRow {
  const fee = BigInt(evidence.gasUsed) * BigInt(evidence.effectiveGasPrice);
  const value = BigInt(evidence.valueWei ?? "0");
  const notes: string[] = [];
  let verdict: "ATTRIBUTED" | "AMBIGUOUS" = "ATTRIBUTED";
  let payer: string | null = evidence.txSender;
  let payerBasis = "transaction sender paid the fee in the receipt";

  if (evidence.claimedPayer && lower(evidence.claimedPayer) !== lower(evidence.txSender)) {
    // A sponsor claim needs balance evidence: the claimed payer balance must
    // fall by at least the fee, and the sender must not have paid it.
    const deltas = evidence.balanceDeltas ?? {};
    const claimedDelta = deltas[lower(evidence.claimedPayer)] ?? deltas[evidence.claimedPayer];
    const senderDelta = deltas[lower(evidence.txSender)] ?? deltas[evidence.txSender];
    if (claimedDelta !== undefined && BigInt(claimedDelta) <= -fee) {
      payer = evidence.claimedPayer;
      payerBasis = "claimed payer balance fell by at least the fee";
    } else if (senderDelta !== undefined && BigInt(senderDelta) <= -(fee + value)) {
      verdict = "AMBIGUOUS";
      notes.push(
        `claimed payer ${evidence.claimedPayer} but sender balance fell by ${senderDelta}, covering fee plus value`,
      );
      payerBasis = "conflicting evidence, see notes";
    } else {
      verdict = "AMBIGUOUS";
      notes.push(
        `claimed payer ${evidence.claimedPayer} differs from transaction sender ${evidence.txSender} with no balance evidence to settle it`,
      );
      payerBasis = "conflicting evidence, see notes";
    }
  }

  if (evidence.balanceDeltas && payer && lower(payer) === lower(evidence.txSender)) {
    const delta = evidence.balanceDeltas[lower(payer)] ?? evidence.balanceDeltas[payer];
    if (delta !== undefined && BigInt(delta) > -(fee + value)) {
      verdict = "AMBIGUOUS";
      notes.push(`sender balance delta ${delta} does not cover fee plus value ${fee + value}`);
    }
  }

  let quotaDelta = "0";
  let reason = "-";
  if (evidence.policyEvent) {
    quotaDelta = (BigInt(evidence.policyEvent.quotaAfter) - BigInt(evidence.policyEvent.quotaBefore)).toString();
    reason = evidence.policyEvent.kind === "Approved" ? "NONE (approved)" : evidence.policyEvent.reason;
    if (evidence.policyEvent.kind === "Denied" && quotaDelta !== "0") {
      verdict = "AMBIGUOUS";
      notes.push(`denied request still moved quota by ${quotaDelta}`);
    }
  }

  return {
    hash: evidence.hash,
    sender: evidence.txSender,
    target: evidence.to,
    status: evidence.status,
    gasUsed: evidence.gasUsed,
    feeWei: fee.toString(),
    payer,
    payerBasis,
    quotaDelta,
    reason,
    verdict,
    notes,
  };
}

export function reconcileAll(evidence: TxEvidence[]): AttributionRow[] {
  return evidence.map(reconcileOne);
}

export function renderAttributionMarkdown(rows: AttributionRow[], title: string): string {
  const lines: string[] = [];
  lines.push(`# ${title}`);
  lines.push("");
  lines.push("| Transaction | Sender | Status | Gas used | Fee (wei) | Payer | Quota delta | Reason | Verdict |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const row of rows) {
    lines.push(
      `| ${row.hash} | ${row.sender} | ${row.status} | ${row.gasUsed} | ${row.feeWei} | ${row.payer ?? "unknown"} | ${row.quotaDelta} | ${row.reason} | ${row.verdict} |`,
    );
  }
  lines.push("");
  for (const row of rows) {
    lines.push(`- ${row.hash}: payer basis, ${row.payerBasis}.`);
    for (const note of row.notes) lines.push(`  Note: ${note}`);
  }
  lines.push("");
  const totalFees = rows.reduce((sum, row) => sum + BigInt(row.feeWei), 0n);
  const totalQuota = rows.reduce((sum, row) => sum + BigInt(row.quotaDelta), 0n);
  lines.push(`Total fees: ${totalFees} wei across ${rows.length} transactions.`);
  lines.push(`Total quota delta: ${totalQuota}.`);
  lines.push("");
  return lines.join("\n");
}
