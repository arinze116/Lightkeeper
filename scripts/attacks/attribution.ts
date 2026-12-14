import type { Hex } from "viem";
import { fetchTxEvidence } from "../../src/evidence.js";
import {
  executeTarget,
  quotas,
  issueFor,
  makeContext,
  setValueData,
  submitWillPay,
  DEBIT_WEI,
  GAS_LIMIT,
  MAX_FEE_PER_GAS,
  POLICY_ID,
  SET_VALUE_SELECTOR,
  VOUCHER_GAS_CAP,
  type LocalDeployment,
} from "../../src/local.js";
import { reconcileAll } from "../../src/reconcile.js";
import { encodePayerData, signVoucher, type Voucher } from "../../src/voucher.js";
import { quotaState, record, senderBalance, verdict, type StormContext } from "./context.js";

export async function attackA11(ctx: StormContext): Promise<void> {
  const d = ctx.deployment;
  const before = await quotaState(ctx);
  const hashes: Hex[] = [];

  // Sponsored B call, approved and executed by the simulated execution payer.
  const bIssued = await issueFor(d, d.accountB.address);
  const bApproval = await submitWillPay(d, makeContext(d, bIssued));
  hashes.push(bApproval.hash);
  const bExecution = await executeTarget(d, d.referenceAppAddress, setValueData(21n));
  hashes.push(bExecution.hash);

  // Self-paid direct call by A.
  const selfPaidHash = await d.wallets.accountA.sendTransaction({
    account: d.accountA,
    chain: d.publicClient.chain,
    to: d.referenceAppAddress,
    data: setValueData(22n),
  });
  await d.publicClient.waitForTransactionReceipt({ hash: selfPaidHash });
  hashes.push(selfPaidHash);

  // Rejected sponsored request from A, whose quota is exhausted after A10.
  const aIssued = await issueFor(d, d.accountA.address);
  const rejected = await submitWillPay(d, makeContext(d, aIssued));
  hashes.push(rejected.hash);

  // Self-paid direct willPay call by C naming B, denied for caller mismatch.
  const bDirectIssued = await issueFor(d, d.accountB.address);
  const bDirect = await submitWillPay(d, makeContext(d, bDirectIssued), { caller: d.accountC });
  hashes.push(bDirect.hash);

  const evidence = [];
  for (const hash of hashes) {
    evidence.push(await fetchTxEvidence(d.publicClient, d.policyAddress, hash));
  }
  const rows = reconcileAll(evidence);
  const after = await quotaState(ctx);
  const quotaDeltaSum = rows.reduce((sum, row) => sum + BigInt(row.quotaDelta), 0n);
  const expectedDelta = -DEBIT_WEI; // Only the sponsored B approval debits quota, by the wei reserve.
  const allAttributed = rows.every((row) => row.verdict === "ATTRIBUTED");
  record(ctx, {
    id: "A11",
    name: "Interleaved attribution",
    threat: "Sponsored, self-paid, and rejected requests from A and B are interleaved. Every fee must be attributed and quota deltas must sum exactly.",
    expected: "Reconciler attributes every fee, quota deltas sum to one B debit, B reserved quota intact apart from its own sponsored call.",
    observed: `${rows.length} transactions reconciled, all attributed: ${allAttributed}. Quota delta sum ${quotaDeltaSum}, expected ${expectedDelta}. B quota ${before.b} to ${after.b}. Rejected A reason ${rejected.reason}, direct C naming B reason ${bDirect.reason}.`,
    verdict: verdict(allAttributed && quotaDeltaSum === expectedDelta && before.b - after.b === DEBIT_WEI && after.a === before.a),
    txHashes: hashes,
    denialReason: rejected.reason,
    before,
    after,
    notes: "Full attribution table is in evidence/attribution.md, generated from these receipts.",
  });
}

export async function attackA12(ctx: StormContext): Promise<void> {
  const d = ctx.deployment;
  const before = await quotaState(ctx);
  const balanceBefore = await senderBalance(ctx, d.accountC.address);
  const hashes: string[] = [];
  const reasons: string[] = [];

  const baseNonce = d.nonceCounter.next++;
  const baseVoucher: Voucher = {
    sender: d.accountC.address,
    target: d.referenceAppAddress,
    selector: SET_VALUE_SELECTOR,
    valueCap: 0n,
    gasCap: VOUCHER_GAS_CAP,
    nonce: baseNonce,
    expiryNonce: baseNonce + 50n,
    policyId: POLICY_ID,
  };

  // No payerData, garbage payerData, and a voucher C signed itself.
  const selfSigned = await signVoucher(d.accountC, baseVoucher, d.policyAddress);
  const attempts: Hex[] = ["0x", "0x1234", encodePayerData(baseVoucher, selfSigned)];
  for (const payerData of attempts) {
    const outcome = await submitWillPay(d, {
      chainId: 688689n,
      sender: d.accountC.address,
      nonce: baseVoucher.nonce,
      gasLimit: GAS_LIMIT,
      maxFeePerGas: MAX_FEE_PER_GAS,
      effectivePriorityFeePerGas: 0n,
      calls: [{ to: d.referenceAppAddress, value: 0n, data: `${SET_VALUE_SELECTOR}${"0".repeat(64)}` }],
      payerData,
    });
    hashes.push(outcome.hash);
    reasons.push(outcome.reason);
    if (outcome.approved) break;
  }

  // Direct self-paid attempt by C naming A, denied for caller mismatch.
  const direct = await submitWillPay(
    d,
    {
      chainId: 688689n,
      sender: d.accountA.address,
      nonce: baseVoucher.nonce,
      gasLimit: GAS_LIMIT,
      maxFeePerGas: MAX_FEE_PER_GAS,
      effectivePriorityFeePerGas: 0n,
      calls: [{ to: d.referenceAppAddress, value: 0n, data: `${SET_VALUE_SELECTOR}${"0".repeat(64)}` }],
      payerData: "0x",
    },
    { caller: d.accountC },
  );
  hashes.push(direct.hash);
  reasons.push(direct.reason);

  const after = await quotaState(ctx);
  const balanceAfter = await senderBalance(ctx, d.accountC.address);
  record(ctx, {
    id: "A12",
    name: "Unauthorised account",
    threat: "C has zero quota and no valid voucher, and tries empty payerData, garbage payerData, a self-signed voucher, and a direct call naming A.",
    expected: "First three denied with BAD_VOUCHER, direct call denied with CALLER_MISMATCH. No A or B quota consumed. C bears its own fees locally.",
    observed: `Denial reasons: ${reasons.join(", ")}. C balance fell by ${BigInt(balanceBefore) - BigInt(balanceAfter)} wei from its direct call.`,
    verdict: verdict(
      reasons.length === 4 &&
        reasons.slice(0, 3).every((r) => r === "BAD_VOUCHER") &&
        reasons[3] === "CALLER_MISMATCH" &&
        after.a === before.a &&
        after.b === before.b &&
        BigInt(balanceAfter) < BigInt(balanceBefore),
    ),
    txHashes: hashes,
    denialReason: reasons.join(", "),
    senderBalanceBefore: balanceBefore,
    senderBalanceAfter: balanceAfter,
    before,
    after,
  });
}

export async function attackA13(ctx: StormContext, deployMicroPolicy: () => Promise<LocalDeployment>): Promise<void> {
  const before = await quotaState(ctx);
  const micro = await deployMicroPolicy();
  // Each sender has exactly one sponsorship slot of its own quota left.
  // There is no shared pool slot to race for: approvals write only
  // sender-keyed and voucher-nonce-keyed slots, so concurrent approvals
  // for different senders must both succeed and debit only their own
  // budgets. The pool total is the sum of Approved event debits,
  // aggregated off-chain.
  const microBefore = await quotas(micro);
  const aIssued = await issueFor(micro, micro.accountA.address);
  const bIssued = await issueFor(micro, micro.accountB.address);
  const [aNonce, bNonce] = await Promise.all([
    micro.publicClient.getTransactionCount({ address: micro.accountA.address }),
    micro.publicClient.getTransactionCount({ address: micro.accountB.address }),
  ]);
  // Concurrent submission. Each sender submits its own willPay, as the
  // node would call it.
  const [aOutcome, bOutcome] = await Promise.all([
    submitWillPay(micro, makeContext(micro, aIssued), { nonce: aNonce }),
    submitWillPay(micro, makeContext(micro, bIssued), { nonce: bNonce }),
  ]);
  const outcomes = [aOutcome, bOutcome].sort(
    (x, y) =>
      Number(x.receipt.blockNumber - y.receipt.blockNumber) ||
      x.receipt.transactionIndex - y.receipt.transactionIndex,
  );
  const approvedCount = outcomes.filter((o) => o.approved).length;
  const approvedEventTotal = outcomes
    .filter((o) => o.approved)
    .reduce((sum, o) => sum + o.debitWei, 0n);
  const microAfter = await quotas(micro);
  const after = await quotaState(ctx);
  record(ctx, {
    id: "A13",
    name: "Concurrent approvals, no shared slot (bonus)",
    threat: "Two authorised accounts submit sponsored requests at the same time, each with exactly one slot of its own quota left. A shared pool counter would serialise them on one storage slot and deny one of them.",
    expected: "Both approved. Each sender debits exactly its own budget to zero. The off-chain pool total from Approved events equals the sum of both debits. Base quotas untouched.",
    observed: `Approved count ${approvedCount}. Order by block and index: ${outcomes
      .map((o) => `${o.hash.slice(0, 10)} block ${o.receipt.blockNumber} index ${o.receipt.transactionIndex} ${o.approved ? "approved" : `denied ${o.reason}`}`)
      .join("; ")}. Micro quota A ${microBefore.a} to ${microAfter.a}, B ${microBefore.b} to ${microAfter.b}. Approved event debit total ${approvedEventTotal} wei.`,
    verdict: verdict(
      approvedCount === 2 &&
        microBefore.a === DEBIT_WEI &&
        microBefore.b === DEBIT_WEI &&
        microAfter.a === 0n &&
        microAfter.b === 0n &&
        approvedEventTotal === DEBIT_WEI * 2n &&
        aOutcome.quotaBefore - aOutcome.quotaAfter === DEBIT_WEI &&
        bOutcome.quotaBefore - bOutcome.quotaAfter === DEBIT_WEI &&
        after.a === before.a &&
        after.b === before.b,
    ),
    txHashes: outcomes.map((o) => o.hash),
    before,
    after,
    notes: `Micro policy ${micro.policyAddress} with one slot of quota per sender and no shared pool ceiling, separate from the base policy. Pool totals come from Approved events off-chain. Local ordering is Anvil automine order, not Atlantic ordering.`,
  });
}
