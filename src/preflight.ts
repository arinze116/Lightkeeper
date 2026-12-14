import type { Address, Hex, PublicClient } from "viem";
import { denialReason, policyAbi, type DenialReason } from "./abi.js";
import { decodePayerData } from "./voucher.js";

export interface SponsoredCallInput {
  to: Address;
  value: bigint;
  data: Hex;
}

/** The real Pharos PaymentContext, as the node passes it to willPay. */
export interface PaymentContextInput {
  chainId: bigint;
  sender: Address;
  nonce: bigint;
  gasLimit: bigint;
  maxFeePerGas: bigint;
  effectivePriorityFeePerGas: bigint;
  calls: SponsoredCallInput[];
  payerData: Hex;
}

/** Upfront quota reserve in wei: gasLimit * maxFeePerGas. */
export function debitWei(context: PaymentContextInput): bigint {
  return context.gasLimit * context.maxFeePerGas;
}

export type CheckStatus = "pass" | "fail" | "warn" | "unknown";

export interface PreflightCheck {
  name: string;
  status: CheckStatus;
  detail: string;
  fix?: string;
}

export interface PreflightResult {
  ok: boolean;
  blocked: boolean;
  checks: PreflightCheck[];
  denialReason?: DenialReason;
  predictedRevert?: string;
}

export interface PreflightInput {
  publicClient: PublicClient;
  policyAddress: Address;
  context: PaymentContextInput;
  /** The actual target call the sponsored transaction would execute. */
  targetCall: { to: Address; data: Hex; value?: bigint };
  /**
   * Activation check for the sender. Without a checker the guard reports
   * activation as unknown instead of guessing.
   */
  activationChecker?: (sender: Address) => Promise<boolean>;
}

function revertText(error: unknown): string {
  const e = error as { shortMessage?: string; message?: string; cause?: unknown };
  const cause = e?.cause as { shortMessage?: string; message?: string } | undefined;
  return cause?.shortMessage ?? e?.shortMessage ?? e?.message ?? String(error);
}

/**
 * Preflight guard (FR-20 to FR-23). Simulates the target call and the policy
 * decision before anything is submitted, so a predicted revert never reaches
 * chain and never burns sponsor quota. The guard never signs or submits.
 */
export async function runPreflight(input: PreflightInput): Promise<PreflightResult> {
  const { publicClient, policyAddress, context, targetCall } = input;
  const checks: PreflightCheck[] = [];
  let denial: DenialReason | undefined;
  let predictedRevert: string | undefined;

  // 1. Activation status.
  if (input.activationChecker) {
    const active = await input.activationChecker(context.sender);
    checks.push({
      name: "activation",
      status: active ? "pass" : "fail",
      detail: active ? `sender ${context.sender} is activated` : `sender ${context.sender} is not activated`,
      fix: active ? undefined : "activate the address once on-chain before sending sponsored transactions",
    });
  } else {
    checks.push({
      name: "activation",
      status: "unknown",
      detail: "no activation checker configured for this sender",
      fix: "pass activationChecker, or check activation on the explorer before submitting",
    });
  }

  // 2. Voucher validity window, measured in sender nonces. The policy
  // compares expiryNonce with the context nonce, never with a clock.
  try {
    const { voucher } = decodePayerData(context.payerData);
    if (context.nonce > voucher.expiryNonce) {
      checks.push({
        name: "voucher-window",
        status: "fail",
        detail: `voucher expired at sender nonce ${voucher.expiryNonce}, context nonce ${context.nonce}`,
        fix: "request a fresh voucher from the issuer",
      });
    } else {
      checks.push({
        name: "voucher-window",
        status: "pass",
        detail: `voucher valid for another ${voucher.expiryNonce - context.nonce} sender nonces`,
      });
    }
    if (voucher.sender.toLowerCase() !== context.sender.toLowerCase()) {
      checks.push({
        name: "voucher-sender",
        status: "fail",
        detail: `voucher sender ${voucher.sender} does not match context sender ${context.sender}`,
        fix: "use a voucher issued for this sender",
      });
    }
  } catch {
    checks.push({
      name: "voucher-window",
      status: "fail",
      detail: "payerData does not decode as a voucher plus signature",
      fix: "request a properly encoded voucher from the issuer",
    });
  }

  // 3. Policy decision preview.
  try {
    // Preview applies the caller rule, so simulate the protocol path by
    // calling from the sender, exactly as the node calls willPay.
    const [approved, reasonIndex] = await publicClient.readContract({
      address: policyAddress,
      abi: policyAbi,
      functionName: "preview",
      args: [context],
      account: context.sender,
    });
    denial = denialReason(Number(reasonIndex));
    checks.push({
      name: "policy-preview",
      status: approved ? "pass" : "fail",
      detail: approved ? "policy would approve" : `policy would deny with ${denial}`,
      fix: approved ? undefined : fixForDenial(denial),
    });
  } catch (error) {
    checks.push({
      name: "policy-preview",
      status: "fail",
      detail: `preview call failed: ${revertText(error)}`,
      fix: "check the policy address and RPC endpoint",
    });
  }

  // 4. Quota remaining.
  try {
    const remaining = await publicClient.readContract({
      address: policyAddress,
      abi: policyAbi,
      functionName: "remainingQuotaAt",
      args: [context.sender, context.nonce],
    });
    const reserve = debitWei(context);
    const enough = remaining >= reserve;
    checks.push({
      name: "quota",
      status: enough ? "pass" : "fail",
      detail: `remaining quota ${remaining} wei, upfront reserve ${reserve} wei (gas limit ${context.gasLimit} at max fee ${context.maxFeePerGas} wei)`,
      fix: enough ? undefined : "wait until the sender nonce enters the next quota epoch, or ask the operator to raise the sender quota",
    });
  } catch (error) {
    checks.push({ name: "quota", status: "fail", detail: `quota read failed: ${revertText(error)}` });
  }

  // 5. Target call simulation. This is the revert burn protection.
  try {
    await publicClient.call({
      account: context.sender,
      to: targetCall.to,
      data: targetCall.data,
      value: targetCall.value ?? 0n,
    });
    checks.push({ name: "target-simulation", status: "pass", detail: "target call simulates cleanly" });
  } catch (error) {
    predictedRevert = revertText(error);
    checks.push({
      name: "target-simulation",
      status: "fail",
      detail: `target call would revert: ${predictedRevert}`,
      fix: "fix the call arguments; submitting anyway would burn sponsor quota on a revert",
    });
  }

  // 6. Gas sizing.
  try {
    const estimate = await publicClient.estimateGas({
      account: context.sender,
      to: targetCall.to,
      data: targetCall.data,
      value: targetCall.value ?? 0n,
    });
    const sized = context.gasLimit >= estimate;
    checks.push({
      name: "gas-sizing",
      status: sized ? "pass" : "warn",
      detail: `estimated gas ${estimate}, context gas limit ${context.gasLimit}`,
      fix: sized ? undefined : "raise the gas limit, within the voucher and policy caps",
    });
  } catch {
    checks.push({
      name: "gas-sizing",
      status: "warn",
      detail: "gas estimation failed, usually because the call would revert",
    });
  }

  const blocked = checks.some((c) => c.status === "fail");
  return { ok: !blocked, blocked, checks, denialReason: denial, predictedRevert };
}

export function fixForDenial(reason: DenialReason): string {
  switch (reason) {
    case "PAUSED":
      return "sponsorship is paused by the operator; retry after unpause";
    case "POOL_CEILING":
      return "the cumulative pool ceiling is reached; it does not reset, so ask the operator to raise it";
    case "BAD_VOUCHER":
      return "request a fresh, correctly signed voucher from the issuer";
    case "EXPIRED":
      return "request a fresh voucher; expiry is a sender nonce inside the policy nonce window";
    case "SENDER_MISMATCH":
      return "use a voucher issued for this sender";
    case "TARGET_NOT_ALLOWED":
      return "the target is not allowlisted; ask the operator to allowlist it";
    case "SELECTOR_NOT_ALLOWED":
      return "the selector is not allowlisted for this target";
    case "VALUE_OVER_CAP":
      return "reduce the transaction value to within the cap";
    case "GAS_OVER_CAP":
      return "reduce the gas limit to within the voucher and policy caps";
    case "REPLAY":
      return "this voucher nonce is consumed; request a new voucher";
    case "COOLDOWN":
      return "advance the sender nonce past the cooldown spacing, for example with a self-paid transaction, or ask the operator to lower the cooldown";
    case "QUOTA_EXHAUSTED":
      return "wait until the sender nonce enters the next quota epoch, or ask the operator to raise the sender quota";
    case "CALLER_MISMATCH":
      return "willPay must be called by the sender; a direct caller naming someone else is always denied";
    case "WRONG_CHAIN":
      return "the context chain ID must be 688689, Pharos Atlantic Testnet";
    case "BATCH_NOT_ALLOWED":
      return "sponsorship covers exactly one call; split the batch into separate sponsored transactions";
    default:
      return "no fix needed";
  }
}

/**
 * FR-23: bypassing the guard must be explicit. Callers that submit a blocked
 * transaction pass bypassPreflight: true, so quota-burning submissions are
 * always deliberate and labelled in code.
 */
export function assertPreflight(result: PreflightResult, options: { bypassPreflight?: boolean } = {}): void {
  if (result.blocked && options.bypassPreflight !== true) {
    const failed = result.checks.filter((c) => c.status === "fail").map((c) => c.name).join(", ");
    throw new Error(`preflight blocked submission (${failed}). Pass bypassPreflight: true to submit anyway.`);
  }
}
