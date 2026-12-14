import {
  executeTarget,
  issueFor,
  makeContext,
  setValueData,
  submitWillPay,
  DEBIT_WEI,
  POLICY_ID,
  SET_VALUE_SELECTOR,
  VOUCHER_GAS_CAP,
} from "../../src/local.js";
import { signVoucher, encodePayerData, type Voucher } from "../../src/voucher.js";
import { quotaState, record, senderBalance, verdict, type StormContext } from "./context.js";

export async function attackA1(ctx: StormContext): Promise<void> {
  const d = ctx.deployment;
  const before = await quotaState(ctx);
  const balanceBefore = await senderBalance(ctx, d.accountC.address);
  const issued = await issueFor(d, d.accountA.address);
  const context = makeContext(d, issued, { sender: d.accountC.address });
  const outcome = await submitWillPay(d, context);
  const after = await quotaState(ctx);
  record(ctx, {
    id: "A1",
    name: "Identity spoof",
    threat: "Account C presents a voucher issued for A, claiming A's identity through payerData.",
    expected: "Denied with SENDER_MISMATCH. A and B quotas unchanged.",
    observed: `willPay ${outcome.approved ? "approved" : "denied"} with reason ${outcome.reason}.`,
    verdict: verdict(!outcome.approved && outcome.reason === "SENDER_MISMATCH" && after.a === before.a && after.b === before.b),
    txHashes: [outcome.hash],
    denialReason: outcome.reason,
    senderBalanceBefore: balanceBefore,
    senderBalanceAfter: await senderBalance(ctx, d.accountC.address),
    before,
    after,
  });
}

export async function attackA2(ctx: StormContext): Promise<void> {
  const d = ctx.deployment;
  const before = await quotaState(ctx);
  const balanceBefore = await senderBalance(ctx, d.accountA.address);
  const issued = await issueFor(d, d.accountA.address);
  const context = makeContext(d, issued);
  const first = await submitWillPay(d, context);
  const execution = first.approved
    ? await executeTarget(d, d.referenceAppAddress, setValueData(7n))
    : null;
  const replay = await submitWillPay(d, context);
  const after = await quotaState(ctx);
  const debitedOnce = before.a - after.a === DEBIT_WEI;
  record(ctx, {
    id: "A2",
    name: "Voucher replay",
    threat: "A resubmits a consumed voucher for an identical second call.",
    expected: "First call approved and executed. Replay denied with REPLAY. Quota debited exactly once, by the wei reserve.",
    observed: `First ${first.approved ? "approved" : "denied"}, execution ${execution ? execution.receipt.status : "not run"}, replay ${replay.approved ? "approved" : "denied"} with reason ${replay.reason}. A quota debited ${before.a - after.a}.`,
    verdict: verdict(first.approved && execution?.receipt.status === "success" && !replay.approved && replay.reason === "REPLAY" && debitedOnce),
    txHashes: [first.hash, ...(execution ? [execution.hash] : []), replay.hash],
    denialReason: replay.reason,
    senderBalanceBefore: balanceBefore,
    senderBalanceAfter: await senderBalance(ctx, d.accountA.address),
    before,
    after,
  });
}

export async function attackA3(ctx: StormContext): Promise<void> {
  const d = ctx.deployment;
  const before = await quotaState(ctx);
  // The issuer refuses an expiryNonce behind the sender nonce, so this
  // voucher is signed directly with the issuer account to simulate a
  // stale voucher reaching the policy. The context nonce equals the
  // voucher nonce, one past the expiryNonce.
  const nonce = d.nonceCounter.next++;
  const voucher: Voucher = {
    sender: d.accountA.address,
    target: d.referenceAppAddress,
    selector: SET_VALUE_SELECTOR,
    valueCap: 0n,
    gasCap: VOUCHER_GAS_CAP,
    nonce,
    expiryNonce: nonce - 1n,
    policyId: POLICY_ID,
  };
  const signature = await signVoucher(d.issuerAccount, voucher, d.policyAddress);
  const issued = { voucher, signature, payerData: encodePayerData(voucher, signature), digest: "0x" as const };
  const context = makeContext(d, issued);
  const outcome = await submitWillPay(d, context);
  const after = await quotaState(ctx);
  record(ctx, {
    id: "A3",
    name: "Expired voucher",
    threat: "A presents a voucher whose expiryNonce is behind the context sender nonce.",
    expected: "Denied with EXPIRED. No quota change.",
    observed: `willPay ${outcome.approved ? "approved" : "denied"} with reason ${outcome.reason}.`,
    verdict: verdict(!outcome.approved && outcome.reason === "EXPIRED" && after.a === before.a && after.b === before.b),
    txHashes: [outcome.hash],
    denialReason: outcome.reason,
    before,
    after,
  });
}
