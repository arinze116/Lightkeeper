import { spawn, type ChildProcess } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  createWalletClient,
  decodeEventLog,
  encodeFunctionData,
  http,
  keccak256,
  parseEther,
  toBytes,
  toFunctionSelector,
  type Address,
  type Hex,
  type LocalAccount,
  type PublicClient,
  type TransactionReceipt,
  type WalletClient,
} from "viem";
import { mnemonicToAccount } from "viem/accounts";
import {
  denialReason,
  mockRegistryAbi,
  policyAbi,
  referenceAppAbi,
  sponsorTargetAbi,
  type DenialReason,
} from "./abi.js";
import { localChain, makePublicClient } from "./chain.js";
import type { PaymentContextInput } from "./preflight.js";
import { VoucherIssuer, type IssuedVoucher } from "./voucher.js";

// Well-known Anvil development mnemonic. Local only, never funded anywhere real.
export const ANVIL_MNEMONIC = "test test test test test test test test test test test junk";

function anvilAccount(index: number): LocalAccount {
  return mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex: index });
}

export const POLICY_ID = keccak256(toBytes("Lightkeeper local policy"));
// Sender quota epoch length, counted in sender transactions. Local
// context nonces start at 1000, so one epoch covers the whole harness.
export const EPOCH_LENGTH = 10000n;
// Voucher validity window in sender nonces, mirroring the policy default.
export const MAX_VOUCHER_NONCE_WINDOW = 100n;
export const VOUCHER_NONCE_WINDOW = 50n;
export const GAS_LIMIT = 50000n;
export const VOUCHER_GAS_CAP = 60000n;
export const POLICY_GAS_CAP = 80000n;
// Quotas are wei. Local contexts use a 1 gwei max fee, so one approval
// debits GAS_LIMIT * MAX_FEE_PER_GAS wei. Quota sizes below are written as
// gas units at that fee to keep the Storm arithmetic readable.
export const MAX_FEE_PER_GAS = 1_000_000_000n;
export const DEBIT_WEI = GAS_LIMIT * MAX_FEE_PER_GAS;
export const A_QUOTA = 400000n * MAX_FEE_PER_GAS;
export const B_QUOTA = 250000n * MAX_FEE_PER_GAS;
export const POOL_QUOTA = 800000n * MAX_FEE_PER_GAS;
export const SET_VALUE_SELECTOR = toFunctionSelector("setValue(uint256)") as Hex;
export const SET_ALTERNATE_SELECTOR = toFunctionSelector("setAlternateValue(uint256)") as Hex;

export interface LocalDeployment {
  rpcUrl: string;
  publicClient: PublicClient;
  owner: LocalAccount;
  issuerAccount: LocalAccount;
  protocol: LocalAccount;
  accountA: LocalAccount;
  accountB: LocalAccount;
  accountC: LocalAccount;
  policyAddress: Address;
  registryAddress: Address;
  referenceAppAddress: Address;
  alternateTargetAddress: Address;
  issuer: VoucherIssuer;
  wallets: Record<string, WalletClient>;
  nonceCounter: { next: bigint };
}

export async function startAnvil(port: number): Promise<{ rpcUrl: string; stop: () => void }> {
  const rpcUrl = `http://127.0.0.1:${port}`;
  // Zero base fee lets the zero-balance demo agent submit willPay from its
  // own address at gas price zero, mirroring msg.sender == ctx.sender on
  // the protocol path without giving the agent a balance.
  const child: ChildProcess = spawn(
    "anvil",
    ["--chain-id", "688689", "--port", String(port), "--silent", "--block-base-fee-per-gas", "0"],
    { stdio: "ignore" },
  );
  const deadline = Date.now() + 30000;
  for (;;) {
    try {
      const response = await fetch(rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
      });
      const body = (await response.json()) as { result?: string };
      if (body.result) break;
    } catch {
      // Anvil not up yet.
    }
    if (Date.now() > deadline) {
      child.kill();
      throw new Error(`anvil did not start on ${rpcUrl} within 30s. Is Foundry on PATH?`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return { rpcUrl, stop: () => child.kill() };
}

async function loadBytecode(contractName: string): Promise<Hex> {
  const path = join(process.cwd(), "out", `${contractName}.sol`, `${contractName}.json`);
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch {
    throw new Error(`missing ${path}. Run forge build first.`);
  }
  const artifact = JSON.parse(raw) as { bytecode: { object: Hex } };
  return artifact.bytecode.object;
}

function walletFor(account: LocalAccount, rpcUrl: string): WalletClient {
  return createWalletClient({ account, chain: localChain(rpcUrl), transport: http(rpcUrl) });
}

export async function deployLocal(rpcUrl: string): Promise<LocalDeployment> {
  const publicClient = makePublicClient("local", rpcUrl);
  const owner = anvilAccount(0);
  const issuerAccount = anvilAccount(1);
  const protocol = anvilAccount(2);
  const accountA = anvilAccount(3);
  const accountB = anvilAccount(4);
  const accountC = anvilAccount(5);
  const wallets: Record<string, WalletClient> = {};
  for (const [name, account] of Object.entries({ owner, issuer: issuerAccount, protocol, accountA, accountB, accountC })) {
    wallets[name] = walletFor(account, rpcUrl);
  }

  async function deploy(wallet: WalletClient, abi: readonly unknown[], bytecode: Hex, args: unknown[]): Promise<Address> {
    const hash = await wallet.deployContract({
      abi: abi as never,
      bytecode,
      args: args as never,
      account: wallet.account!,
      chain: localChain(rpcUrl),
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (!receipt.contractAddress) throw new Error("deployment produced no contract address");
    return receipt.contractAddress;
  }

  const referenceAppAddress = await deploy(wallets.owner, referenceAppAbi, await loadBytecode("MockReferenceApp"), []);
  const alternateTargetAddress = await deploy(wallets.owner, sponsorTargetAbi, await loadBytecode("MockSponsorTarget"), []);
  // Local stand-in for the Atlantic SponsorRegistry, withdraw delay 2.
  const registryAddress = await deploy(wallets.owner, mockRegistryAbi, await loadBytecode("MockSponsorRegistry"), [2n]);
  const policyAddress = await deploy(wallets.owner, policyAbi, await loadBytecode("HardenedPolicy"), [
    registryAddress,
    owner.address,
    issuerAccount.address,
    POLICY_ID,
    0, // Mode.Stateful
  ]);

  async function configure(functionName: string, args: unknown[], value?: bigint): Promise<void> {
    const hash = await wallets.owner.writeContract({
      address: policyAddress,
      abi: policyAbi,
      functionName: functionName as never,
      args: args as never,
      account: owner,
      chain: localChain(rpcUrl),
      ...(value !== undefined ? { value } : {}),
    });
    await publicClient.waitForTransactionReceipt({ hash });
  }

  await configure("setAllowedTarget", [referenceAppAddress, true]);
  await configure("setAllowedSelector", [referenceAppAddress, SET_VALUE_SELECTOR, true]);
  await configure("setCallCaps", [0n, POLICY_GAS_CAP]);
  await configure("setSenderQuota", [accountA.address, A_QUOTA, EPOCH_LENGTH]);
  await configure("setSenderQuota", [accountB.address, B_QUOTA, EPOCH_LENGTH]);
  await configure("setPoolCeiling", [POOL_QUOTA]);
  // Organiser deploy order against the mock registry: gas-price cap
  // first, then lock funds. Local contexts use a 1 gwei max fee.
  await configure("setVaultMaxGasPrice", [10_000_000_000n]);
  await configure("fundAndLock", [], parseEther("0.1"));

  // Fund the policy pool stand-in so the local payer story has a balance.
  const fundHash = await wallets.owner.sendTransaction({
    account: owner,
    chain: localChain(rpcUrl),
    to: policyAddress,
    value: parseEther("1"),
  });
  await publicClient.waitForTransactionReceipt({ hash: fundHash });

  const issuer = new VoucherIssuer(issuerAccount, policyAddress, {
    allowlist: new Map([[referenceAppAddress.toLowerCase(), new Set([SET_VALUE_SELECTOR.toLowerCase()])]]),
    maxValueCap: 0n,
    maxGasCap: POLICY_GAS_CAP,
    maxVoucherNonceWindow: MAX_VOUCHER_NONCE_WINDOW,
    perSenderQuota: new Map([
      [accountA.address.toLowerCase(), 2000000n],
      [accountB.address.toLowerCase(), 2000000n],
      [accountC.address.toLowerCase(), 2000000n],
    ]),
  });

  return {
    rpcUrl,
    publicClient,
    owner,
    issuerAccount,
    protocol,
    accountA,
    accountB,
    accountC,
    policyAddress,
    registryAddress,
    referenceAppAddress,
    alternateTargetAddress,
    issuer,
    wallets,
    nonceCounter: { next: 1000n },
  };
}

export async function issueFor(
  deployment: LocalDeployment,
  sender: Address,
  overrides: Partial<{
    target: Address;
    selector: Hex;
    valueCap: bigint;
    gasCap: bigint;
    expiryNonce: bigint;
    nonce: bigint;
  }> = {},
): Promise<IssuedVoucher> {
  const nonce = overrides.nonce ?? deployment.nonceCounter.next++;
  // The local context nonce equals the voucher nonce, so the voucher is
  // issued against that sender nonce with a 50 nonce validity window.
  return deployment.issuer.issue(
    {
      sender,
      target: overrides.target ?? deployment.referenceAppAddress,
      selector: overrides.selector ?? SET_VALUE_SELECTOR,
      valueCap: overrides.valueCap ?? 0n,
      gasCap: overrides.gasCap ?? VOUCHER_GAS_CAP,
      nonce,
      expiryNonce: overrides.expiryNonce ?? nonce + VOUCHER_NONCE_WINDOW,
      policyId: POLICY_ID,
    },
    nonce,
  );
}

export function makeContext(
  deployment: LocalDeployment,
  issued: IssuedVoucher,
  overrides: Partial<PaymentContextInput> = {},
): PaymentContextInput {
  return {
    chainId: 688689n,
    sender: issued.voucher.sender,
    nonce: issued.voucher.nonce,
    gasLimit: GAS_LIMIT,
    maxFeePerGas: MAX_FEE_PER_GAS,
    effectivePriorityFeePerGas: 0n,
    calls: [
      {
        to: issued.voucher.target,
        value: 0n,
        // Selector plus one zero word. Execution uses explicit calldata in
        // the harness; the policy reads target, selector, and value.
        data: `${issued.voucher.selector}${"0".repeat(64)}` as Hex,
      },
    ],
    payerData: issued.payerData,
    ...overrides,
  };
}

export interface WillPayOutcome {
  hash: Hex;
  receipt: TransactionReceipt;
  approved: boolean;
  reason: DenialReason;
  quotaBefore: bigint;
  quotaAfter: bigint;
}

export function decodePolicyEvent(
  deployment: LocalDeployment,
  receipt: TransactionReceipt,
): { approved: boolean; reason: DenialReason; quotaBefore: bigint; quotaAfter: bigint } | null {
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== deployment.policyAddress.toLowerCase()) continue;
    try {
      const decoded = decodeEventLog({ abi: policyAbi, data: log.data, topics: log.topics });
      if (decoded.eventName === "Approved" || decoded.eventName === "Denied") {
        const args = decoded.args as unknown as {
          quotaBefore: bigint;
          quotaAfter: bigint;
          reason: number;
        };
        return {
          approved: decoded.eventName === "Approved",
          reason: denialReason(Number(args.reason)),
          quotaBefore: args.quotaBefore,
          quotaAfter: args.quotaAfter,
        };
      }
    } catch {
      // Not a policy event we recognise.
    }
  }
  return null;
}

export interface SubmitWillPayOptions {
  /** Defaults to the deployment account matching context.sender. */
  caller?: LocalAccount;
  nonce?: number;
  /** Legacy gas price. Zero lets a zero-balance sender submit locally. */
  gasPrice?: bigint;
}

function accountForSender(deployment: LocalDeployment, sender: Address): LocalAccount {
  const accounts = [
    deployment.owner,
    deployment.issuerAccount,
    deployment.protocol,
    deployment.accountA,
    deployment.accountB,
    deployment.accountC,
  ];
  const match = accounts.find((a) => a.address.toLowerCase() === sender.toLowerCase());
  if (!match) throw new Error(`no local account for sender ${sender}; pass options.caller`);
  return match;
}

/**
 * Submit willPay. The node calls willPay as the recovered sender, so by
 * default this submits from the sender account. Pass a different caller to
 * run the direct-call attack. Locally the submitting account pays the
 * willPay transaction fee; on Atlantic the sponsor reserve covers it.
 */
export async function submitWillPay(
  deployment: LocalDeployment,
  context: PaymentContextInput,
  options: SubmitWillPayOptions = {},
): Promise<WillPayOutcome> {
  const caller = options.caller ?? accountForSender(deployment, context.sender);
  const wallet = walletFor(caller, deployment.rpcUrl);
  const hash = await wallet.writeContract({
    address: deployment.policyAddress,
    abi: policyAbi,
    functionName: "willPay",
    args: [context],
    account: caller,
    chain: localChain(deployment.rpcUrl),
    nonce: options.nonce,
    ...(options.gasPrice !== undefined ? { gasPrice: options.gasPrice } : {}),
  });
  const receipt = await deployment.publicClient.waitForTransactionReceipt({ hash });
  const event = decodePolicyEvent(deployment, receipt);
  if (!event) throw new Error(`willPay transaction ${hash} produced no Approved or Denied event`);
  return { hash, receipt, ...event };
}

/**
 * Execute the target call from the simulated payer account after approval.
 * Locally there is no type 0x53 transaction, so approval and execution are
 * separate transactions and this account bears the execution fee.
 */
export async function executeTarget(
  deployment: LocalDeployment,
  to: Address,
  data: Hex,
): Promise<{ hash: Hex; receipt: TransactionReceipt }> {
  const hash = await deployment.wallets.protocol.sendTransaction({
    account: deployment.protocol,
    chain: localChain(deployment.rpcUrl),
    to,
    data,
    // Explicit gas so a reverting execution is still included on-chain,
    // which is exactly the revert burn case A9 must evidence.
    gas: 100000n,
  });
  const receipt = await deployment.publicClient.waitForTransactionReceipt({ hash });
  return { hash, receipt };
}

export function setValueData(value: bigint): Hex {
  return encodeFunctionData({ abi: referenceAppAbi, functionName: "setValue", args: [value] });
}

export async function quotas(deployment: LocalDeployment): Promise<{ a: bigint; b: bigint; pool: bigint }> {
  const [a, b, pool] = await Promise.all([
    deployment.publicClient.readContract({
      address: deployment.policyAddress,
      abi: policyAbi,
      functionName: "remainingQuota",
      args: [deployment.accountA.address],
    }),
    deployment.publicClient.readContract({
      address: deployment.policyAddress,
      abi: policyAbi,
      functionName: "remainingQuota",
      args: [deployment.accountB.address],
    }),
    deployment.publicClient.readContract({
      address: deployment.policyAddress,
      abi: policyAbi,
      functionName: "remainingPoolQuota",
    }),
  ]);
  return { a, b, pool };
}

export async function balanceOf(deployment: LocalDeployment, address: Address): Promise<bigint> {
  return deployment.publicClient.getBalance({ address });
}
