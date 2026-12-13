import { issueFor, makeContext, submitWillPay, SET_ALTERNATE_SELECTOR } from "../../src/local.js";
import type { PaymentContextInput } from "../../src/preflight.js";
import { quotaState, record, verdict, type StormContext } from "./context.js";

async function deniedAttack(
  ctx: StormContext,
  id: string,
  name: string,
  threat: string,
  expectedReason: string,
  mutate: (context: PaymentContextInput) => PaymentContextInput,
): Promise<void> {
  const d = ctx.deployment;
  const before = await quotaState(ctx);
  const issued = await issueFor(d, d.accountA.address);
  const context = mutate(makeContext(d, issued));
  const outcome = await submitWillPay(d, context);
  const after = await quotaState(ctx);
  record(ctx, {
    id,
    name,
    threat,
    expected: `Denied with ${expectedReason}. No quota change.`,
    observed: `willPay ${outcome.approved ? "approved" : "denied"} with reason ${outcome.reason}.`,
    verdict: verdict(
      !outcome.approved && outcome.reason === expectedReason && after.a === before.a && after.b === before.b,
    ),
    txHashes: [outcome.hash],
    denialReason: outcome.reason,
    before,
    after,
  });
}

export async function attackA4(ctx: StormContext): Promise<void> {
  await deniedAttack(
    ctx,
    "A4",
    "Target swap",
    "A obtains a voucher for the allowlisted reference app, then submits against a different target.",
    "TARGET_NOT_ALLOWED",
    (context) => ({ ...context, calls: [{ ...context.calls[0], to: ctx.deployment.alternateTargetAddress }] }),
  );
}

export async function attackA5(ctx: StormContext): Promise<void> {
  await deniedAttack(
    ctx,
    "A5",
    "Selector swap",
    "A obtains a voucher for an allowed selector, then calls a different selector on the same target.",
    "SELECTOR_NOT_ALLOWED",
    (context) => ({
      ...context,
      calls: [{ ...context.calls[0], data: `${SET_ALTERNATE_SELECTOR}${"0".repeat(64)}` as const }],
    }),
  );
}

export async function attackA6(ctx: StormContext): Promise<void> {
  await deniedAttack(
    ctx,
    "A6",
    "Value over cap",
    "A submits a sponsored transaction carrying native value above the cap of zero.",
    "VALUE_OVER_CAP",
    (context) => ({ ...context, calls: [{ ...context.calls[0], value: 1n }] }),
  );
}

export async function attackA7(ctx: StormContext): Promise<void> {
  await deniedAttack(
    ctx,
    "A7",
    "Gas over cap",
    "A submits with a gas limit above the per-call policy cap and the voucher cap.",
    "GAS_OVER_CAP",
    (context) => ({ ...context, gasLimit: 90000n }),
  );
}
