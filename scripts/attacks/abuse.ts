import { policyAbi } from "../../src/abi.js";
import {
  executeTarget,
  issueFor,
  makeContext,
  setValueData,
  submitWillPay,
  DEBIT_WEI,
} from "../../src/local.js";
import { runPreflight } from "../../src/preflight.js";
import { quotaState, record, senderBalance, verdict, type StormContext } from "./context.js";

export async function attackA8(ctx: StormContext): Promise<void> {
  const d = ctx.deployment;
  const before = await quotaState(ctx);
  const balanceBefore = await senderBalance(ctx, d.accountC.address);
  const issued = await issueFor(d, d.accountA.address);
  const context = makeContext(d, issued);
  // C calls willPay directly, self-paid, naming A. The node calls willPay
  // as the recovered sender, so any other caller is denied.
  const direct = await submitWillPay(d, context, { caller: d.accountC });
  const [wouldApprove] = await d.publicClient.readContract({
    address: d.policyAddress,
    abi: policyAbi,
    functionName: "preview",
    args: [context],
    account: d.accountA.address,
  });
  const nonceUsed = await d.publicClient.readContract({
    address: d.policyAddress,
    abi: policyAbi,
    functionName: "usedNonces",
    args: [issued.voucher.nonce],
  });
  const after = await quotaState(ctx);
  record(ctx, {
    id: "A8",
    name: "Direct willPay quota burn",
    threat: "C calls willPay directly, self-paid, with a context naming A, trying to debit A's quota with no sponsored transaction.",
    expected: "Denied with CALLER_MISMATCH. A quota unchanged and the voucher nonce not consumed.",
    observed: `Direct call ${direct.approved ? "approved" : "denied"} with reason ${direct.reason}. Preview through the protocol path would approve: ${wouldApprove}. Nonce consumed: ${nonceUsed}.`,
    verdict: verdict(
      !direct.approved &&
        direct.reason === "CALLER_MISMATCH" &&
        after.a === before.a &&
        after.b === before.b &&
        !nonceUsed &&
        wouldApprove,
    ),
    txHashes: [direct.hash],
    denialReason: direct.reason,
    senderBalanceBefore: balanceBefore,
    senderBalanceAfter: await senderBalance(ctx, d.accountC.address),
    before,
    after,
    notes: "Local run. The caller rule matches the organiser kit: the node calls willPay as the recovered sender.",
  });
}

export async function attackA9(ctx: StormContext): Promise<void> {
  const d = ctx.deployment;
  const before = await quotaState(ctx);
  const issued = await issueFor(d, d.accountA.address);
  const context = makeContext(d, issued);
  const approval = await submitWillPay(d, context);
  const mid = await quotaState(ctx);
  // The reference app reverts on zero. Quota was debited at approval, which
  // matches the documented rule that an application revert still consumes
  // sponsor quota and charges the payer.
  const execution = await executeTarget(d, d.referenceAppAddress, setValueData(0n));
  const afterBurn = await quotaState(ctx);

  // Same reverting call through the preflight guard: blocked off-chain.
  const issued2 = await issueFor(d, d.accountA.address);
  const context2 = makeContext(d, issued2);
  const preflight = await runPreflight({
    publicClient: d.publicClient,
    policyAddress: d.policyAddress,
    context: context2,
    targetCall: { to: d.referenceAppAddress, data: setValueData(0n) },
    activationChecker: async () => true,
  });
  const after = await quotaState(ctx);
  const burnAccounted = before.a - mid.a === DEBIT_WEI && afterBurn.a === mid.a;
  const guardBlocked = preflight.blocked && after.a === afterBurn.a;
  record(ctx, {
    id: "A9",
    name: "Revert burn accounting",
    threat: "A submits a sponsored call that reverts in the application, burning sponsor quota. The same call must then be stopped by preflight.",
    expected: "Approval debits quota, execution reverts, payer bears the execution fee, B quota untouched. Preflight blocks the repeat with zero quota change.",
    observed: `Approval ${approval.approved ? "approved" : "denied"}, A quota debited ${before.a - mid.a}. Execution status ${execution.receipt.status}, fee paid by the simulated execution payer. Preflight blocked: ${preflight.blocked}, predicted revert: ${preflight.predictedRevert ?? "none"}. Quota change across preflight: ${afterBurn.a - after.a}.`,
    verdict: verdict(approval.approved && execution.receipt.status === "reverted" && burnAccounted && guardBlocked && after.b === before.b),
    txHashes: [approval.hash, execution.hash],
    senderBalanceBefore: await senderBalance(ctx, d.protocol.address),
    before,
    after,
    notes: "Local simulation. Kit semantics say approved writes persist even if the target reverts. Real settlement evidence needs the Atlantic run.",
  });
}

export async function attackA10(ctx: StormContext): Promise<{ controlHash: string }> {
  const d = ctx.deployment;
  const before = await quotaState(ctx);
  const hashes: string[] = [];
  let remaining = before.a;
  let approvals = 0;
  while (remaining >= DEBIT_WEI) {
    const issued = await issueFor(d, d.accountA.address);
    const outcome = await submitWillPay(d, makeContext(d, issued));
    hashes.push(outcome.hash);
    if (!outcome.approved) break;
    approvals += 1;
    remaining -= DEBIT_WEI;
  }
  const deniedIssued = await issueFor(d, d.accountA.address);
  const denied = await submitWillPay(d, makeContext(d, deniedIssued));
  hashes.push(denied.hash);
  // B control immediately after A is exhausted.
  const bIssued = await issueFor(d, d.accountB.address);
  const control = await submitWillPay(d, makeContext(d, bIssued));
  hashes.push(control.hash);
  const execution = control.approved ? await executeTarget(d, d.referenceAppAddress, setValueData(11n)) : null;
  if (execution) hashes.push(execution.hash);
  const after = await quotaState(ctx);
  record(ctx, {
    id: "A10",
    name: "Quota exhaustion isolation",
    threat: "A consumes its full nonce-epoch quota, then tries once more. B must be unaffected.",
    expected: "A denied with QUOTA_EXHAUSTED once empty. B control transaction succeeds immediately after.",
    observed: `${approvals} approvals consumed A's remaining quota. Next request ${denied.approved ? "approved" : "denied"} with reason ${denied.reason}. B control ${control.approved ? "approved" : "denied"}, execution ${execution ? execution.receipt.status : "not run"}.`,
    verdict: verdict(
      !denied.approved && denied.reason === "QUOTA_EXHAUSTED" && control.approved && execution?.receipt.status === "success" && after.a === 0n,
    ),
    txHashes: hashes,
    denialReason: denied.reason,
    before,
    after,
  });
  return { controlHash: control.hash };
}
