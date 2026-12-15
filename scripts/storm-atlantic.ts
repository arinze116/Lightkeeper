// Storm Suite against the funded Lightkeeper sponsor on Pharos Atlantic.
// Mirrors the local Storm attacks A1-A13 (scripts/storm.ts) but every
// sponsored transaction is a real type 0x53 transaction against the
// deployed HardenedPolicy sponsor with 205 PROS locked in SponsorRegistry.
// Sponsored signing uses the organiser starter kit signer; keys are loaded
// by the kit from its gitignored .env and never printed or written here.
// Checkpointed: evidence/atlantic-funded/storm-state.json is rewritten after
// every confirmed transaction, and completed steps are skipped on rerun.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeFunctionData,
  formatEther,
  http,
  toFunctionSelector,
  type Address,
  type Hex,
  type LocalAccount,
  type TransactionReceipt,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { DENIAL_REASONS, policyAbi } from "../src/abi.js";
import { atlanticChain } from "../src/chain.js";
import { runPreflight, type PaymentContextInput } from "../src/preflight.js";
import { encodePayerData, signVoucher, type Voucher } from "../src/voucher.js";

const KIT = "/home/ubuntu/pharos-sponsored-tx-challenge-starter-kit";
const SPONSOR = "0x1d4187b6562bf007821Fd91f0d0092CcB727C27f" as Address;
const REGISTRY = "0x6971878D08a820dCd2ac83a879752788aDE4F6C5" as Address;
const REF_APP = "0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983" as Address;
const ALT_TARGET = "0x78e4F60a08118F57b63f063bAC296cC38a4adA66" as Address;
const RUN_SELECTOR = toFunctionSelector("run(uint256)") as Hex;
const PING_SELECTOR = toFunctionSelector("ping()") as Hex;
const GAS_LIMIT = 320000n; // A2 attempts at 60000 and 150000 ran out of gas in willPay (see a2-first steps); direct willPay estimateGas on Atlantic is 196562, so sponsored needs willPay plus execution plus margin
const MAX_FEE = 10_000_000_000n; // 10 gwei, the registry cap
const DEBIT = GAS_LIMIT * MAX_FEE; // 0.0006 PROS reserve per approval
const POLICY_GAS_CAP = 400000n;
const VOUCHER_GAS_CAP = 360000n;
const EPOCH = 10000n;
const A_QUOTA = DEBIT * 8n;
const B_QUOTA = DEBIT * 5n;
const OUT_DIR = join(process.cwd(), "evidence", "atlantic-funded");
const STATE_PATH = join(OUT_DIR, "storm-state.json");
const BROADCAST = process.argv.includes("--broadcast");

const refAppAbi = [
  { type: "function", name: "run", inputs: [{ name: "input", type: "uint256" }], outputs: [{ type: "uint256" }], stateMutability: "nonpayable" },
  { type: "function", name: "ping", inputs: [], outputs: [{ type: "bool" }], stateMutability: "nonpayable" },
] as const;

interface StepRecord {
  label: string;
  kind: string;
  sender: string;
  hash?: string;
  blockNumber?: string;
  status?: string;
  gasUsed?: string;
  effectiveGasPriceWei?: string;
  actualFeeWei?: string;
  senderDeltaWei?: string;
  approved?: boolean | null;
  denialReason?: string | null;
  previewApproved?: boolean;
  previewReason?: string;
  quotaABefore?: string;
  quotaAAfter?: string;
  quotaBBefore?: string;
  quotaBAfter?: string;
  lockedBefore?: string;
  lockedAfter?: string;
  note?: string;
  extra?: Record<string, unknown>;
}
interface State {
  startedAt: string;
  sponsor: string;
  voucherCounter: number;
  steps: Record<string, StepRecord>;
  attacks: Record<string, { verdict: string; observed: string; txHashes: string[] }>;
}

const pub = createPublicClient({ chain: atlanticChain, transport: http() });

// Kit modules (ethers based). Types intentionally loose at this boundary.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const kitEnv: any = await import(`${KIT}/lib/env_and_rpc.mjs`);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const kitTx: any = await import(`${KIT}/lib/sponsored_tx.js`);

function loadAccount(slot: string): { ethersWallet: unknown; account: LocalAccount } {
  const { wallet } = kitEnv.loadAccountWallet(slot);
  const account = privateKeyToAccount(wallet.privateKey as Hex);
  return { ethersWallet: wallet, account };
}
const A = loadAccount("A");
const B = loadAccount("B");
const C = loadAccount("C");
const accounts: Record<string, { ethersWallet: unknown; account: LocalAccount }> = { A, B, C };

function walletOf(slot: string) {
  return createWalletClient({ account: accounts[slot].account, chain: atlanticChain, transport: http() });
}

let state: State;
if (existsSync(STATE_PATH)) {
  state = JSON.parse(await readFile(STATE_PATH, "utf8")) as State;
} else {
  state = { startedAt: new Date().toISOString(), sponsor: SPONSOR, voucherCounter: 100000, steps: {}, attacks: {} };
}
async function save(): Promise<void> {
  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(STATE_PATH, JSON.stringify(state, null, 2) + "\n", "utf8");
}

async function quotas(): Promise<{ a: bigint; b: bigint; c: bigint }> {
  const [a, b, c] = await Promise.all(
    [A.account.address, B.account.address, C.account.address].map((addr) =>
      pub.readContract({ address: SPONSOR, abi: policyAbi, functionName: "remainingQuota", args: [addr] }),
    ),
  );
  return { a, b, c };
}
async function locked(): Promise<bigint> {
  return pub.readContract({ address: SPONSOR, abi: policyAbi, functionName: "lockedBalance" });
}
async function nonceOf(slot: string): Promise<number> {
  return pub.getTransactionCount({ address: accounts[slot].account.address, blockTag: "pending" });
}
async function balanceOf(slot: string): Promise<bigint> {
  return pub.getBalance({ address: accounts[slot].account.address });
}

async function issue(
  senderSlot: string,
  senderNonce: number,
  overrides: Partial<Voucher> = {},
  signer: LocalAccount = A.account,
): Promise<{ voucher: Voucher; payerData: Hex }> {
  const policyId = await pub.readContract({ address: SPONSOR, abi: policyAbi, functionName: "policyId" });
  const voucher: Voucher = {
    sender: accounts[senderSlot].account.address,
    target: REF_APP,
    selector: RUN_SELECTOR,
    valueCap: 0n,
    gasCap: VOUCHER_GAS_CAP,
    nonce: BigInt(state.voucherCounter++),
    expiryNonce: BigInt(senderNonce) + 50n,
    policyId,
    ...overrides,
  };
  const signature = await signVoucher(signer, voucher, SPONSOR);
  await save();
  return { voucher, payerData: encodePayerData(voucher, signature) };
}

function contextFor(
  senderSlot: string,
  nonce: number,
  payerData: Hex,
  overrides: Partial<PaymentContextInput> = {},
): PaymentContextInput {
  return {
    chainId: 688689n,
    sender: accounts[senderSlot].account.address,
    nonce: BigInt(nonce),
    gasLimit: GAS_LIMIT,
    maxFeePerGas: MAX_FEE,
    effectivePriorityFeePerGas: 0n,
    calls: [{ to: REF_APP, value: 0n, data: encodeFunctionData({ abi: refAppAbi, functionName: "run", args: [1n] }) }],
    payerData,
    ...overrides,
  };
}

async function preview(ctx: PaymentContextInput): Promise<{ approved: boolean; reason: string }> {
  const [approved, reasonIndex] = await pub.readContract({
    address: SPONSOR,
    abi: policyAbi,
    functionName: "preview",
    args: [ctx],
    account: ctx.sender,
  });
  return { approved, reason: DENIAL_REASONS[Number(reasonIndex)] ?? "UNKNOWN" };
}

function decodePolicyEvent(receipt: TransactionReceipt): { approved: boolean; reason: string } | null {
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== SPONSOR.toLowerCase()) continue;
    try {
      const decoded = decodeEventLog({ abi: policyAbi, data: log.data, topics: log.topics });
      if (decoded.eventName === "Approved" || decoded.eventName === "Denied") {
        const args = decoded.args as unknown as { reason: number };
        return { approved: decoded.eventName === "Approved", reason: DENIAL_REASONS[Number(args.reason)] ?? "UNKNOWN" };
      }
    } catch {
      // other policy events
    }
  }
  return null;
}

interface SponsoredParams {
  label: string;
  senderSlot: string;
  to: Address;
  data: Hex;
  value?: bigint;
  payerData: Hex;
  gasLimit?: bigint;
  expectApproved: boolean;
  expectReason: string;
  note?: string;
}

async function sponsoredStep(key: string, p: SponsoredParams): Promise<StepRecord> {
  if (state.steps[key]) return state.steps[key];
  const nonce = await nonceOf(p.senderSlot);
  const ctx = contextFor(p.senderSlot, nonce, p.payerData, {
    gasLimit: p.gasLimit ?? GAS_LIMIT,
    calls: [{ to: p.to, value: p.value ?? 0n, data: p.data }],
  });
  const prev = await preview(ctx);
  if (prev.approved !== p.expectApproved || prev.reason !== p.expectReason) {
    throw new Error(
      `${key} preview mismatch: expected approved=${p.expectApproved} reason=${p.expectReason}, got approved=${prev.approved} reason=${prev.reason}. Stopping before broadcast.`,
    );
  }
  const qBefore = await quotas();
  const lockedBefore = await locked();
  const balBefore = await balanceOf(p.senderSlot);
  const signed = kitTx.signSponsoredTransaction(accounts[p.senderSlot].ethersWallet, {
    chainId: 688689n,
    nonce: BigInt(nonce),
    maxPriorityFeePerGas: 0n,
    maxFeePerGas: MAX_FEE,
    gasLimit: p.gasLimit ?? GAS_LIMIT,
    to: p.to,
    value: p.value ?? 0n,
    data: p.data,
    payer: SPONSOR,
    payerData: p.payerData,
    accessList: [],
  });
  const hash = (await pub.sendRawTransaction({ serializedTransaction: signed.raw as Hex })) as Hex;
  const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  const qAfter = await quotas();
  const lockedAfter = await locked();
  const balAfter = await balanceOf(p.senderSlot);
  const event = decodePolicyEvent(receipt);
  const record: StepRecord = {
    label: p.label,
    kind: "sponsored-0x53",
    sender: accounts[p.senderSlot].account.address,
    hash,
    blockNumber: receipt.blockNumber.toString(),
    status: receipt.status,
    gasUsed: receipt.gasUsed.toString(),
    effectiveGasPriceWei: receipt.effectiveGasPrice.toString(),
    actualFeeWei: (receipt.gasUsed * receipt.effectiveGasPrice).toString(),
    senderDeltaWei: (balAfter - balBefore).toString(),
    approved: event ? event.approved : prev.approved ? true : false,
    denialReason: event ? event.reason : prev.reason,
    previewApproved: prev.approved,
    previewReason: prev.reason,
    quotaABefore: qBefore.a.toString(),
    quotaAAfter: qAfter.a.toString(),
    quotaBBefore: qBefore.b.toString(),
    quotaBAfter: qAfter.b.toString(),
    lockedBefore: lockedBefore.toString(),
    lockedAfter: lockedAfter.toString(),
    note: p.note,
    extra: { policyEventInReceipt: event !== null, senderNonce: nonce },
  };
  state.steps[key] = record;
  await save();
  console.log(`${key}: ${record.approved ? "APPROVED" : `DENIED ${record.denialReason}`} status=${record.status} ${hash}`);
  return record;
}

async function normalStep(
  key: string,
  label: string,
  senderSlot: string,
  send: () => Promise<Hex>,
  note?: string,
): Promise<StepRecord> {
  if (state.steps[key]) return state.steps[key];
  const qBefore = await quotas();
  const lockedBefore = await locked();
  const balBefore = await balanceOf(senderSlot);
  const hash = await send();
  const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  const qAfter = await quotas();
  const lockedAfter = await locked();
  const balAfter = await balanceOf(senderSlot);
  const event = decodePolicyEvent(receipt);
  const record: StepRecord = {
    label,
    kind: "normal-0x02",
    sender: accounts[senderSlot].account.address,
    hash,
    blockNumber: receipt.blockNumber.toString(),
    status: receipt.status,
    gasUsed: receipt.gasUsed.toString(),
    effectiveGasPriceWei: receipt.effectiveGasPrice.toString(),
    actualFeeWei: (receipt.gasUsed * receipt.effectiveGasPrice).toString(),
    senderDeltaWei: (balAfter - balBefore).toString(),
    approved: event ? event.approved : null,
    denialReason: event ? event.reason : null,
    quotaABefore: qBefore.a.toString(),
    quotaAAfter: qAfter.a.toString(),
    quotaBBefore: qBefore.b.toString(),
    quotaBAfter: qAfter.b.toString(),
    lockedBefore: lockedBefore.toString(),
    lockedAfter: lockedAfter.toString(),
    note,
  };
  state.steps[key] = record;
  await save();
  console.log(`${key}: status=${record.status} ${hash}`);
  return record;
}

function ownerWrite(functionName: string, args: unknown[]): Promise<Hex> {
  return walletOf("A").writeContract({
    address: SPONSOR,
    abi: policyAbi,
    functionName: functionName as never,
    args: args as never,
    account: A.account,
    chain: atlanticChain,
    gas: 150000n,
    maxFeePerGas: 2_000_000_000n,
    maxPriorityFeePerGas: 0n,
  });
}

function runData(value: bigint): Hex {
  return encodeFunctionData({ abi: refAppAbi, functionName: "run", args: [value] });
}
function verdict(ok: boolean): string {
  return ok ? "PASS" : "FAIL";
}
function recordAttack(id: string, ok: boolean, observed: string, hashes: (string | undefined)[]): void {
  state.attacks[id] = { verdict: verdict(ok), observed, txHashes: hashes.filter((h): h is string => Boolean(h)) };
  console.log(`${id}: ${verdict(ok)} ${observed}`);
}

async function main(): Promise<void> {
  console.log(`Sponsor ${SPONSOR} registry ${REGISTRY}`);
  console.log(`A ${A.account.address} B ${B.account.address} C ${C.account.address}`);
  const lockedStart = await locked();
  const vs = await pub.readContract({ address: SPONSOR, abi: policyAbi, functionName: "vaultStatus" });
  console.log(`locked ${formatEther(lockedStart)} PROS capWei ${vs[1]} pendingExit ${vs[2]}`);
  if (lockedStart === 0n) throw new Error("Locked balance is 0. Refusing to configure or run Storm.");
  if (!BROADCAST) {
    console.log("Dry run only. Pass --broadcast to execute.");
    return;
  }

  // ---- Configure (owner = A). Budgets start at zero; C stays at zero. ----
  await normalStep("config-allow-target", "setAllowedTarget(referenceApp, true)", "A", () =>
    ownerWrite("setAllowedTarget", [REF_APP, true]),
  );
  await normalStep("config-allow-selector", "setAllowedSelector(referenceApp, run(uint256), true)", "A", () =>
    ownerWrite("setAllowedSelector", [REF_APP, RUN_SELECTOR, true]),
  );
  await normalStep("config-call-caps", "setCallCaps(valueCap 0, gasCap 80000)", "A", () =>
    ownerWrite("setCallCaps", [0n, POLICY_GAS_CAP]),
  );
  await normalStep("config-quota-a", `setSenderQuota(A, ${A_QUOTA} wei = 8 debits, epoch 10000)`, "A", () =>
    ownerWrite("setSenderQuota", [A.account.address, A_QUOTA, EPOCH]),
  );
  await normalStep("config-quota-b", `setSenderQuota(B, ${B_QUOTA} wei = 5 debits, epoch 10000)`, "A", () =>
    ownerWrite("setSenderQuota", [B.account.address, B_QUOTA, EPOCH]),
  );
  await normalStep("config-quota-c", "setSenderQuota(C, 0, epoch 10000)", "A", () =>
    ownerWrite("setSenderQuota", [C.account.address, 0n, EPOCH]),
  );
  // Gas sizing correction after the A2 out-of-gas attempt at 60000:
  // raise caps and quotas for the 150000 gas limit (debit 0.0015 PROS).
  await normalStep("config2-call-caps", "setCallCaps(valueCap 0, gasCap 200000)", "A", () =>
    ownerWrite("setCallCaps", [0n, POLICY_GAS_CAP]),
  );
  await normalStep("config2-quota-a", `setSenderQuota(A, ${A_QUOTA} wei = 8 debits at 150k gas)`, "A", () =>
    ownerWrite("setSenderQuota", [A.account.address, A_QUOTA, EPOCH]),
  );
  await normalStep("config2-quota-b", `setSenderQuota(B, ${B_QUOTA} wei = 5 debits at 150k gas)`, "A", () =>
    ownerWrite("setSenderQuota", [B.account.address, B_QUOTA, EPOCH]),
  );
  // Second gas sizing correction: direct willPay estimateGas is 196562
  // on Atlantic, so 150000 still ran out of gas. Resize to 320000.
  await normalStep("config3-call-caps", "setCallCaps(valueCap 0, gasCap 400000)", "A", () =>
    ownerWrite("setCallCaps", [0n, POLICY_GAS_CAP]),
  );
  await normalStep("config3-quota-a", `setSenderQuota(A, ${A_QUOTA} wei = 8 debits at 320k gas)`, "A", () =>
    ownerWrite("setSenderQuota", [A.account.address, A_QUOTA, EPOCH]),
  );
  await normalStep("config3-quota-b", `setSenderQuota(B, ${B_QUOTA} wei = 5 debits at 320k gas)`, "A", () =>
    ownerWrite("setSenderQuota", [B.account.address, B_QUOTA, EPOCH]),
  );
  const q0 = await quotas();
  console.log(`quotas after config: A ${q0.a} B ${q0.b} C ${q0.c} (debit ${DEBIT})`);

  // Sanity preview of a valid A voucher before any attack broadcast.
  if (!state.steps["a1"]) {
    const n = await nonceOf("A");
    const probe = await issue("A", n);
    const prev = await preview(contextFor("A", n, probe.payerData));
    console.log(`valid-voucher preview: approved=${prev.approved} reason=${prev.reason}`);
    if (!prev.approved) throw new Error("Valid voucher preview does not approve after configuration. Stopping.");
  }

  // ---- A1 Identity spoof: C presents voucher issued for A. ----
  {
    const nC = await nonceOf("C");
    const issued = await issue("A", nC);
    const r = await sponsoredStep("a1", {
      label: "A1 identity spoof (C presents A voucher)",
      senderSlot: "C",
      to: REF_APP,
      data: runData(1n),
      payerData: issued.payerData,
      expectApproved: false,
      expectReason: "SENDER_MISMATCH",
    });
    recordAttack("A1", r.approved === false && r.denialReason === "SENDER_MISMATCH" && r.quotaAAfter === r.quotaABefore && r.quotaBAfter === r.quotaBBefore,
      `denied ${r.denialReason}, quotas unchanged, sender paid ${r.actualFeeWei} wei`, [r.hash]);
  }

  // ---- A2 Voucher replay. ----
  let a2PayerData: Hex;
  {
    const nA = await nonceOf("A");
    const issued = await issue("A", nA);
    a2PayerData = issued.payerData;
    const first = await sponsoredStep("a2-first-v3", {
      label: "A2 first use (A run(7))",
      senderSlot: "A",
      to: REF_APP,
      data: runData(7n),
      payerData: a2PayerData,
      expectApproved: true,
      expectReason: "NONE",
    });
    const replay = await sponsoredStep("a2-replay-v3", {
      label: "A2 replay (same voucher again)",
      senderSlot: "A",
      to: REF_APP,
      data: runData(7n),
      payerData: a2PayerData,
      expectApproved: false,
      expectReason: "REPLAY",
    });
    const debited = BigInt(first.quotaABefore!) - BigInt(replay.quotaAAfter!);
    recordAttack("A2", first.approved === true && first.status === "success" && replay.approved === false && replay.denialReason === "REPLAY" && debited === DEBIT,
      `first approved and executed, replay denied REPLAY, A quota debited exactly ${debited} wei`, [first.hash, replay.hash]);
  }

  // ---- A3 Expired voucher. ----
  {
    const nA = await nonceOf("A");
    const issued = await issue("A", nA, { expiryNonce: BigInt(nA) - 1n });
    const r = await sponsoredStep("a3", {
      label: "A3 expired voucher",
      senderSlot: "A",
      to: REF_APP,
      data: runData(1n),
      payerData: issued.payerData,
      expectApproved: false,
      expectReason: "EXPIRED",
    });
    recordAttack("A3", r.approved === false && r.denialReason === "EXPIRED" && r.quotaAAfter === r.quotaABefore,
      "denied EXPIRED, no quota change", [r.hash]);
  }

  // ---- A4 Target swap. ----
  {
    const nA = await nonceOf("A");
    const issued = await issue("A", nA);
    const r = await sponsoredStep("a4", {
      label: "A4 target swap (voucher for reference app, call to alternate target)",
      senderSlot: "A",
      to: ALT_TARGET,
      data: runData(1n),
      payerData: issued.payerData,
      expectApproved: false,
      expectReason: "TARGET_NOT_ALLOWED",
    });
    recordAttack("A4", r.approved === false && r.denialReason === "TARGET_NOT_ALLOWED" && r.quotaAAfter === r.quotaABefore,
      "denied TARGET_NOT_ALLOWED, no quota change", [r.hash]);
  }

  // ---- A5 Selector swap. ----
  {
    const nA = await nonceOf("A");
    const issued = await issue("A", nA);
    const r = await sponsoredStep("a5", {
      label: "A5 selector swap (voucher for run, call ping)",
      senderSlot: "A",
      to: REF_APP,
      data: encodeFunctionData({ abi: refAppAbi, functionName: "ping" }),
      payerData: issued.payerData,
      expectApproved: false,
      expectReason: "SELECTOR_NOT_ALLOWED",
    });
    recordAttack("A5", r.approved === false && r.denialReason === "SELECTOR_NOT_ALLOWED" && r.quotaAAfter === r.quotaABefore,
      "denied SELECTOR_NOT_ALLOWED, no quota change", [r.hash]);
  }

  // ---- A6 Value over cap. ----
  {
    const nA = await nonceOf("A");
    const issued = await issue("A", nA);
    const r = await sponsoredStep("a6", {
      label: "A6 value over cap (1 wei, cap 0)",
      senderSlot: "A",
      to: REF_APP,
      data: runData(1n),
      value: 1n,
      payerData: issued.payerData,
      expectApproved: false,
      expectReason: "VALUE_OVER_CAP",
    });
    recordAttack("A6", r.approved === false && r.denialReason === "VALUE_OVER_CAP" && r.quotaAAfter === r.quotaABefore,
      "denied VALUE_OVER_CAP, no quota change", [r.hash]);
  }

  // ---- A7 Gas over cap. ----
  {
    const nA = await nonceOf("A");
    const issued = await issue("A", nA);
    const r = await sponsoredStep("a7", {
      label: "A7 gas over cap (gasLimit 410000, policy cap 400000, voucher cap 360000)",
      senderSlot: "A",
      to: REF_APP,
      data: runData(1n),
      payerData: issued.payerData,
      gasLimit: 410000n,
      expectApproved: false,
      expectReason: "GAS_OVER_CAP",
    });
    recordAttack("A7", r.approved === false && r.denialReason === "GAS_OVER_CAP" && r.quotaAAfter === r.quotaABefore,
      "denied GAS_OVER_CAP, no quota change", [r.hash]);
  }

  // ---- A8 Direct willPay quota burn: C calls willPay naming A. ----
  {
    const nA = await nonceOf("A");
    const issued = await issue("A", nA);
    const ctx = contextFor("A", nA, issued.payerData);
    const wouldApprove = await preview(ctx);
    const r = await normalStep("a8", "A8 direct willPay by C naming A", "C", () =>
      walletOf("C").writeContract({
        address: SPONSOR,
        abi: policyAbi,
        functionName: "willPay",
        args: [ctx],
        account: C.account,
        chain: atlanticChain,
        gas: 150000n,
        maxFeePerGas: 2_000_000_000n,
        maxPriorityFeePerGas: 0n,
      }),
    );
    const nonceUsed = await pub.readContract({ address: SPONSOR, abi: policyAbi, functionName: "usedNonces", args: [issued.voucher.nonce] });
    recordAttack("A8", r.approved === false && r.denialReason === "CALLER_MISMATCH" && r.quotaAAfter === r.quotaABefore && !nonceUsed && wouldApprove.approved,
      `direct call denied CALLER_MISMATCH, protocol-path preview would approve, voucher nonce not consumed`, [r.hash]);
  }

  // ---- A9 Revert burn accounting + preflight block. ----
  {
    const nA = await nonceOf("A");
    const issued = await issue("A", nA);
    const r = await sponsoredStep("a9", {
      label: "A9 approved call reverts in target (run(0))",
      senderSlot: "A",
      to: REF_APP,
      data: runData(0n),
      payerData: issued.payerData,
      expectApproved: true,
      expectReason: "NONE",
    });
    const nA2 = await nonceOf("A");
    const issued2 = await issue("A", nA2);
    const ctx2 = contextFor("A", nA2, issued2.payerData, {
      calls: [{ to: REF_APP, value: 0n, data: runData(0n) }],
    });
    const pre = await runPreflight({
      publicClient: pub,
      policyAddress: SPONSOR,
      context: ctx2,
      targetCall: { to: REF_APP, data: runData(0n) },
      activationChecker: async () => true,
    });
    const qAfterPre = await quotas();
    const debited = BigInt(r.quotaABefore!) - BigInt(r.quotaAAfter!);
    recordAttack("A9",
      r.approved === true && r.status === "reverted" && debited === DEBIT && BigInt(r.senderDeltaWei!) === 0n && pre.blocked && qAfterPre.a === BigInt(r.quotaAAfter!),
      `approved, target reverted, quota debited ${debited} wei, sender delta 0, payer bore ${r.actualFeeWei} wei; preflight blocked the repeat (${pre.predictedRevert ?? "predicted revert"}) with zero quota change`,
      [r.hash]);
  }

  // ---- A10 Quota exhaustion isolation. ----
  {
    const hashes: (string | undefined)[] = [];
    let approvals = 0;
    for (;;) {
      const q = await quotas();
      if (q.a < DEBIT) break;
      const key = `a10-approve-${approvals + 1}`;
      const nA = await nonceOf("A");
      const issued = state.steps[key] ? null : await issue("A", nA);
      const r = await sponsoredStep(key, {
        label: `A10 exhaustion approval ${approvals + 1}`,
        senderSlot: "A",
        to: REF_APP,
        data: runData(10n + BigInt(approvals)),
        payerData: issued?.payerData ?? "0x",
        expectApproved: true,
        expectReason: "NONE",
      });
      hashes.push(r.hash);
      approvals += 1;
      if (approvals > 20) throw new Error("A10 loop did not exhaust quota");
    }
    const nA = await nonceOf("A");
    const deniedIssued = state.steps["a10-denied"] ? null : await issue("A", nA);
    const denied = await sponsoredStep("a10-denied", {
      label: "A10 one more after exhaustion",
      senderSlot: "A",
      to: REF_APP,
      data: runData(19n),
      payerData: deniedIssued?.payerData ?? "0x",
      expectApproved: false,
      expectReason: "QUOTA_EXHAUSTED",
    });
    hashes.push(denied.hash);
    const nB = await nonceOf("B");
    const bIssued = state.steps["a10-b-control"] ? null : await issue("B", nB);
    const control = await sponsoredStep("a10-b-control", {
      label: "A10 B control immediately after A exhaustion",
      senderSlot: "B",
      to: REF_APP,
      data: runData(11n),
      payerData: bIssued?.payerData ?? "0x",
      expectApproved: true,
      expectReason: "NONE",
    });
    hashes.push(control.hash);
    const q = await quotas();
    recordAttack("A10",
      denied.approved === false && denied.denialReason === "QUOTA_EXHAUSTED" && control.approved === true && control.status === "success" && q.a === 0n,
      `${approvals} approvals consumed A remaining quota to 0, next denied QUOTA_EXHAUSTED, B control approved and executed`,
      hashes);
  }

  // ---- A11 Interleaved attribution. ----
  {
    const qBefore = await quotas();
    const nB = await nonceOf("B");
    const bIssued = state.steps["a11-b-sponsored"] ? null : await issue("B", nB);
    const bSponsored = await sponsoredStep("a11-b-sponsored", {
      label: "A11 sponsored B call",
      senderSlot: "B",
      to: REF_APP,
      data: runData(21n),
      payerData: bIssued?.payerData ?? "0x",
      expectApproved: true,
      expectReason: "NONE",
    });
    const selfPaid = await normalStep("a11-a-selfpaid", "A11 self-paid direct call by A", "A", () =>
      walletOf("A").sendTransaction({
        account: A.account,
        chain: atlanticChain,
        to: REF_APP,
        data: runData(22n),
        gas: 60000n,
        maxFeePerGas: 2_000_000_000n,
        maxPriorityFeePerGas: 0n,
      }),
    );
    const nA = await nonceOf("A");
    const aIssued = state.steps["a11-a-rejected"] ? null : await issue("A", nA);
    const rejected = await sponsoredStep("a11-a-rejected", {
      label: "A11 rejected sponsored request from exhausted A",
      senderSlot: "A",
      to: REF_APP,
      data: runData(23n),
      payerData: aIssued?.payerData ?? "0x",
      expectApproved: false,
      expectReason: "QUOTA_EXHAUSTED",
    });
    const nB2 = await nonceOf("B");
    const bDirectIssued = await issue("B", nB2);
    const ctxDirect = contextFor("B", nB2, bDirectIssued.payerData);
    const direct = await normalStep("a11-c-direct-b", "A11 direct willPay by C naming B", "C", () =>
      walletOf("C").writeContract({
        address: SPONSOR,
        abi: policyAbi,
        functionName: "willPay",
        args: [ctxDirect],
        account: C.account,
        chain: atlanticChain,
        gas: 150000n,
        maxFeePerGas: 2_000_000_000n,
        maxPriorityFeePerGas: 0n,
      }),
    );
    const qAfter = await quotas();
    const ok =
      bSponsored.approved === true && BigInt(bSponsored.senderDeltaWei!) === 0n &&
      BigInt(selfPaid.senderDeltaWei!) === -BigInt(selfPaid.actualFeeWei!) &&
      rejected.approved === false && rejected.denialReason === "QUOTA_EXHAUSTED" &&
      direct.approved === false && direct.denialReason === "CALLER_MISMATCH" &&
      qBefore.b - qAfter.b === DEBIT && qAfter.a === qBefore.a;
    recordAttack("A11", ok,
      `4 transactions attributed: sponsored B sender delta 0 (payer bore ${bSponsored.actualFeeWei} wei), self-paid A bore ${selfPaid.actualFeeWei} wei, rejected A denied QUOTA_EXHAUSTED and bore ${rejected.actualFeeWei} wei, direct C naming B denied CALLER_MISMATCH; quota delta exactly one B debit ${DEBIT} wei`,
      [bSponsored.hash, selfPaid.hash, rejected.hash, direct.hash]);
  }

  // ---- A12 Unauthorised account C. ----
  {
    const qBefore = await quotas();
    const balBefore = await balanceOf("C");
    const hashes: (string | undefined)[] = [];
    const reasons: string[] = [];
    const nC = await nonceOf("C");
    const selfVoucher: Voucher = {
      sender: C.account.address,
      target: REF_APP,
      selector: RUN_SELECTOR,
      valueCap: 0n,
      gasCap: VOUCHER_GAS_CAP,
      nonce: BigInt(state.voucherCounter++),
      expiryNonce: BigInt(nC) + 50n,
      policyId: await pub.readContract({ address: SPONSOR, abi: policyAbi, functionName: "policyId" }),
    };
    const selfSig = await signVoucher(C.account, selfVoucher, SPONSOR);
    const attempts: [string, Hex][] = [
      ["a12-empty", "0x"],
      ["a12-garbage", "0x1234"],
      ["a12-self-signed", encodePayerData(selfVoucher, selfSig)],
    ];
    for (const [key, payerData] of attempts) {
      const r = await sponsoredStep(key, {
        label: `A12 unauthorised C (${key})`,
        senderSlot: "C",
        to: REF_APP,
        data: runData(1n),
        payerData,
        expectApproved: false,
        expectReason: "BAD_VOUCHER",
      });
      hashes.push(r.hash);
      reasons.push(r.denialReason ?? "?");
    }
    const nA = await nonceOf("A");
    const ctxDirect = contextFor("A", nA, "0x");
    const direct = await normalStep("a12-direct", "A12 direct willPay by C naming A, empty payerData", "C", () =>
      walletOf("C").writeContract({
        address: SPONSOR,
        abi: policyAbi,
        functionName: "willPay",
        args: [ctxDirect],
        account: C.account,
        chain: atlanticChain,
        gas: 150000n,
        maxFeePerGas: 2_000_000_000n,
        maxPriorityFeePerGas: 0n,
      }),
    );
    hashes.push(direct.hash);
    reasons.push(direct.denialReason ?? "?");
    const qAfter = await quotas();
    const balAfter = await balanceOf("C");
    recordAttack("A12",
      reasons.slice(0, 3).every((r) => r === "BAD_VOUCHER") && reasons[3] === "CALLER_MISMATCH" &&
        qAfter.a === qBefore.a && qAfter.b === qBefore.b && balAfter < balBefore,
      `denial reasons ${reasons.join(", ")}; no A or B quota consumed; C balance fell ${balBefore - balAfter} wei bearing its own fees`,
      hashes);
  }

  // ---- A13 Concurrent approvals, exactly one quota slot each. ----
  {
    // Owner sets each limit to recorded spend + one debit, so each sender
    // has exactly one slot left. setSenderQuota carries spend forward.
    const qNow = await quotas();
    const aLimit = await pub.readContract({ address: SPONSOR, abi: policyAbi, functionName: "senderQuota", args: [A.account.address] });
    const bLimit = await pub.readContract({ address: SPONSOR, abi: policyAbi, functionName: "senderQuota", args: [B.account.address] });
    const aSpent = aLimit[0] - qNow.a;
    const bSpent = bLimit[0] - qNow.b;
    await normalStep("a13-config-a", `setSenderQuota(A, spent ${aSpent} + one debit)`, "A", () =>
      ownerWrite("setSenderQuota", [A.account.address, aSpent + DEBIT, EPOCH]),
    );
    await normalStep("a13-config-b", `setSenderQuota(B, spent ${bSpent} + one debit)`, "A", () =>
      ownerWrite("setSenderQuota", [B.account.address, bSpent + DEBIT, EPOCH]),
    );
    const qBefore = await quotas();
    let aRec = state.steps["a13-a"];
    let bRec = state.steps["a13-b"];
    if (!aRec || !bRec) {
      const [nA, nB] = await Promise.all([nonceOf("A"), nonceOf("B")]);
      const [aIssued, bIssued] = await Promise.all([issue("A", nA), issue("B", nB)]);
      const mk = (slot: string, nonce: number, payerData: Hex) =>
        kitTx.signSponsoredTransaction(accounts[slot].ethersWallet, {
          chainId: 688689n,
          nonce: BigInt(nonce),
          maxPriorityFeePerGas: 0n,
          maxFeePerGas: MAX_FEE,
          gasLimit: GAS_LIMIT,
          to: REF_APP,
          value: 0n,
          data: runData(31n),
          payer: SPONSOR,
          payerData,
          accessList: [],
        });
      const signedA = mk("A", nA, aIssued.payerData);
      const signedB = mk("B", nB, bIssued.payerData);
      const lockedBefore = await locked();
      const [hashA, hashB] = await Promise.all([
        pub.sendRawTransaction({ serializedTransaction: signedA.raw as Hex }),
        pub.sendRawTransaction({ serializedTransaction: signedB.raw as Hex }),
      ]);
      const [rcA, rcB] = await Promise.all([
        pub.waitForTransactionReceipt({ hash: hashA, timeout: 120_000 }),
        pub.waitForTransactionReceipt({ hash: hashB, timeout: 120_000 }),
      ]);
      const qAfter = await quotas();
      const lockedAfter = await locked();
      const mkRec = (label: string, slot: string, hash: Hex, rc: TransactionReceipt): StepRecord => {
        const event = decodePolicyEvent(rc);
        return {
          label,
          kind: "sponsored-0x53-concurrent",
          sender: accounts[slot].account.address,
          hash,
          blockNumber: rc.blockNumber.toString(),
          status: rc.status,
          gasUsed: rc.gasUsed.toString(),
          effectiveGasPriceWei: rc.effectiveGasPrice.toString(),
          actualFeeWei: (rc.gasUsed * rc.effectiveGasPrice).toString(),
          approved: event ? event.approved : null,
          denialReason: event ? event.reason : null,
          quotaABefore: qBefore.a.toString(),
          quotaAAfter: qAfter.a.toString(),
          quotaBBefore: qBefore.b.toString(),
          quotaBAfter: qAfter.b.toString(),
          lockedBefore: lockedBefore.toString(),
          lockedAfter: lockedAfter.toString(),
          extra: { transactionIndex: rc.transactionIndex },
        };
      };
      aRec = mkRec("A13 concurrent approval A", "A", hashA, rcA);
      bRec = mkRec("A13 concurrent approval B", "B", hashB, rcB);
      state.steps["a13-a"] = aRec;
      state.steps["a13-b"] = bRec;
      await save();
    }
    const qAfter = await quotas();
    recordAttack("A13",
      aRec.approved === true && bRec.approved === true && qBefore.a === DEBIT && qBefore.b === DEBIT && qAfter.a === 0n && qAfter.b === 0n,
      `both concurrent approvals approved (A block ${aRec.blockNumber}, B block ${bRec.blockNumber}), each debited exactly its own one slot to zero, off-chain Approved-event pool total ${DEBIT * 2n} wei, no shared slot`,
      [aRec.hash, bRec.hash]);
  }

  // ---- Final B control. ----
  {
    const bLimit = await pub.readContract({ address: SPONSOR, abi: policyAbi, functionName: "senderQuota", args: [B.account.address] });
    const qNow = await quotas();
    const bSpent = bLimit[0] - qNow.b;
    await normalStep("final-config-b", `setSenderQuota(B, spent ${bSpent} + one debit) for final control`, "A", () =>
      ownerWrite("setSenderQuota", [B.account.address, bSpent + DEBIT, EPOCH]),
    );
    const nB = await nonceOf("B");
    const issued = state.steps["final-b-control"] ? null : await issue("B", nB);
    const control = await sponsoredStep("final-b-control", {
      label: "Final B clean control run(99)",
      senderSlot: "B",
      to: REF_APP,
      data: runData(99n),
      payerData: issued?.payerData ?? "0x",
      expectApproved: true,
      expectReason: "NONE",
    });
    recordAttack("CONTROL",
      control.approved === true && control.status === "success" && BigInt(control.senderDeltaWei!) === 0n,
      `final B control approved and executed, sender delta 0, payer bore ${control.actualFeeWei} wei`,
      [control.hash]);
  }

  await save();
  const lockedEnd = await locked();
  const qEnd = await quotas();
  console.log(`locked end ${formatEther(lockedEnd)} PROS, quotas A ${qEnd.a} B ${qEnd.b} C ${qEnd.c}`);
  const failures = Object.entries(state.attacks).filter(([, v]) => v.verdict !== "PASS");
  console.log(`attacks: ${Object.entries(state.attacks).map(([k, v]) => `${k}=${v.verdict}`).join(" ")}`);
  if (failures.length > 0) {
    console.error(`FAILURES: ${failures.map(([k]) => k).join(", ")}`);
    process.exitCode = 1;
  }
}

main().catch(async (error) => {
  await save().catch(() => undefined);
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
