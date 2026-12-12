import type { Hex } from "viem";
import { fetchTxEvidence } from "../../src/evidence.js";
import {
  chainNowSeconds,
  executeTarget,
  issueFor,
  makeContext,
  setValueData,
  submitWillPay,
  GAS_LIMIT,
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

  // Sponsored B call, approved and executed by the simulated protocol payer.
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

  // Self-paid direct willPay call by B, denied for unauthorized caller.
  const bDirectIssued = await issueFor(d, d.accountB.address);
  const bDirect = await submitWillPay(d, makeContext(d, bDirectIssued), d.accountB);
  hashes.push(bDirect.hash);

  const evidence = [];
  for (const hash of hashes) {
    evidence.push(await fetchTxEvidence(d.publicClient, d.policyAddress, hash));
  }
  const rows = reconcileAll(evidence);
  const after = await quotaState(ctx);
  const quotaDeltaSum = rows.reduce((sum, row) => sum + BigInt(row.quotaDelta), 0n);
  const expectedDelta = -GAS_LIMIT; // Only the sponsored B approval debits quota.
  const allAttributed = rows.every((row) => row.verdict === "ATTRIBUTED");
  record(ctx, {
    id: "A11",
    name: "Interleaved attribution",
    threat: "Sponsored, self-paid, and rejected requests from A and B are interleaved. Every fee must be attributed and quota deltas must sum exactly.",
    expected: "Reconciler attributes every fee, quota deltas sum to one B debit, B reserved quota intact apart from its own sponsored call.",
    observed: `${rows.length} transactions reconciled, all attributed: ${allAttributed}. Quota delta sum ${quotaDeltaSum}, expected ${expectedDelta}. B quota ${before.b} to ${after.b}. Rejected A reason ${rejected.reason}, direct B reason ${bDirect.reason}.`,
    verdict: verdict(allAttributed && quotaDeltaSum === expectedDelta && before.b - after.b === GAS_LIMIT && after.a === before.a),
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
  const now = await chainNowSeconds(d);
  const hashes: string[] = [];
  const reasons: string[] = [];

  const baseVoucher: Voucher = {
    sender: d.accountC.address,
    target: d.referenceAppAddress,
    selector: SET_VALUE_SELECTOR,
    valueCap: 0n,
    gasCap: VOUCHER_GAS_CAP,
    nonce: d.nonceCounter.next++,
    expiry: BigInt(now + 300),
    policyId: POLICY_ID,
  };

  // No payerData, garbage payerData, and a voucher C signed itself.
  const selfSigned = await signVoucher(d.accountC, baseVoucher, d.policyAddress);
  const attempts: Hex[] = ["0x", "0x1234", encodePayerData(baseVoucher, selfSigned)];
  for (const payerData of attempts) {
    const outcome = await submitWillPay(d, {
      sender: d.accountC.address,
      target: d.referenceAppAddress,
      selector: SET_VALUE_SELECTOR,
      value: 0n,
      gasLimit: GAS_LIMIT,
      gasPrice: 1n,
      payerData,
      nonce: baseVoucher.nonce,
    });
    hashes.push(outcome.hash);
    reasons.push(outcome.reason);
    if (outcome.approved) break;
  }

  // Direct self-paid attempt by C, so C bears its own fee.
  const direct = await submitWillPay(
    d,
    {
      sender: d.accountC.address,
      target: d.referenceAppAddress,
      selector: SET_VALUE_SELECTOR,
      value: 0n,
      gasLimit: GAS_LIMIT,
      gasPrice: 1n,
      payerData: "0x",
      nonce: baseVoucher.nonce,
    },
    d.accountC,
  );
  hashes.push(direct.hash);
  reasons.push(direct.reason);

  const after = await quotaState(ctx);
  const balanceAfter = await senderBalance(ctx, d.accountC.address);
  record(ctx, {
    id: "A12",
    name: "Unauthorised account",
    threat: "C has zero quota and no valid voucher, and tries empty payerData, garbage payerData, a self-signed voucher, and a direct call.",
    expected: "All denied with BAD_VOUCHER. No A or B quota consumed. C bears its direct call fee.",
    observed: `Denial reasons: ${reasons.join(", ")}. C balance fell by ${BigInt(balanceBefore) - BigInt(balanceAfter)} wei from its direct call.`,
    verdict: verdict(
      reasons.length === 4 &&
        reasons.every((r) => r === "BAD_VOUCHER") &&
        after.a === before.a &&
        after.b === before.b &&
        BigInt(balanceAfter) < BigInt(balanceBefore),
    ),
    txHashes: hashes,
    denialReason: "BAD_VOUCHER",
    senderBalanceBefore: balanceBefore,
    senderBalanceAfter: balanceAfter,
    before,
    after,
  });
}

export async function attackA13(ctx: StormContext, deployMicroPolicy: () => Promise<LocalDeployment>): Promise<void> {
  const d = ctx.deployment;
  const before = await quotaState(ctx);
  const micro = await deployMicroPolicy();
  const aIssued = await issueFor(micro, micro.accountA.address);
  const bIssued = await issueFor(micro, micro.accountB.address);
  const protocolNonce = await micro.publicClient.getTransactionCount({ address: micro.protocol.address });
  // Concurrent submission for the last sponsorship slot in the micro pool.
  const [aOutcome, bOutcome] = await Promise.all([
    submitWillPay(micro, makeContext(micro, aIssued), micro.protocol, protocolNonce),
    submitWillPay(micro, makeContext(micro, bIssued), micro.protocol, protocolNonce + 1),
  ]);
  const outcomes = [aOutcome, bOutcome].sort(
    (x, y) =>
      Number(x.receipt.blockNumber - y.receipt.blockNumber) ||
      x.receipt.transactionIndex - y.receipt.transactionIndex,
  );
  const approvedCount = outcomes.filter((o) => o.approved).length;
  const loser = outcomes.find((o) => !o.approved);
  const after = await quotaState(ctx);
  record(ctx, {
    id: "A13",
    name: "Concurrent last-slot race (bonus)",
    threat: "Two authorised accounts race for one remaining sponsorship slot in a dedicated micro pool.",
    expected: "Exactly one approved. The other denied predictably. In-block order reconstructed from receipts. Base quotas untouched.",
    observed: `Approved count ${approvedCount}. Order by block and index: ${outcomes
      .map((o) => `${o.hash.slice(0, 10)} block ${o.receipt.blockNumber} index ${o.receipt.transactionIndex} ${o.approved ? "approved" : `denied ${o.reason}`}`)
      .join("; ")}.`,
    verdict: verdict(
      approvedCount === 1 && loser !== undefined && loser.reason === "POOL_CEILING" && after.a === before.a && after.b === before.b,
    ),
    txHashes: outcomes.map((o) => o.hash),
    denialReason: loser?.reason,
    before,
    after,
    notes: `Micro policy ${micro.policyAddress} with a one-slot pool ceiling, separate from the base policy. Local ordering is Anvil automine order, not Atlantic ordering.`,
  });
}
