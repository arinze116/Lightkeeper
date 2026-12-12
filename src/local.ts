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
import { denialReason, policyAbi, referenceAppAbi, sponsorTargetAbi, type DenialReason } from "./abi.js";
import { localChain, makePublicClient } from "./chain.js";
import type { PaymentContextInput } from "./preflight.js";
import { VoucherIssuer, type IssuedVoucher } from "./voucher.js";

// Well-known Anvil development mnemonic. Local only, never funded anywhere real.
export const ANVIL_MNEMONIC = "test test test test test test test test test test test junk";

function anvilAccount(index: number): LocalAccount {
  return mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex: index });
}

export const POLICY_ID = keccak256(toBytes("Lightkeeper local policy"));
export const EPOCH_LENGTH = 86400n;
export const GAS_LIMIT = 50000n;
export const VOUCHER_GAS_CAP = 60000n;
export const POLICY_GAS_CAP = 80000n;
export const A_QUOTA = 400000n;
export const B_QUOTA = 250000n;
export const POOL_QUOTA = 800000n;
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
  referenceAppAddress: Address;
  alternateTargetAddress: Address;
  issuer: VoucherIssuer;
  wallets: Record<string, WalletClient>;
  nonceCounter: { next: bigint };
}

export async function startAnvil(port: number): Promise<{ rpcUrl: string; stop: () => void }> {
  const rpcUrl = `http://127.0.0.1:${port}`;
  const child: ChildProcess = spawn(
    "anvil",
    ["--chain-id", "688689", "--port", String(port), "--silent"],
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
  const policyAddress = await deploy(wallets.owner, policyAbi, await loadBytecode("HardenedPolicy"), [
    owner.address,
    issuerAccount.address,
    POLICY_ID,
    0, // Mode.Stateful
    protocol.address,
  ]);

  async function configure(functionName: string, args: unknown[]): Promise<void> {
    const hash = await wallets.owner.writeContract({
      address: policyAddress,
      abi: policyAbi,
      functionName: functionName as never,
      args: args as never,
      account: owner,
      chain: localChain(rpcUrl),
    });
    await publicClient.waitForTransactionReceipt({ hash });
  }

  await configure("setAllowedTarget", [referenceAppAddress, true]);
  await configure("setAllowedSelector", [referenceAppAddress, SET_VALUE_SELECTOR, true]);
  await configure("setCallCaps", [0n, POLICY_GAS_CAP]);
  await configure("setSenderQuota", [accountA.address, A_QUOTA, EPOCH_LENGTH]);
  await configure("setSenderQuota", [accountB.address, B_QUOTA, EPOCH_LENGTH]);
  await configure("setPoolCeiling", [POOL_QUOTA, EPOCH_LENGTH]);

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
    maxLifetimeSeconds: 600,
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
    referenceAppAddress,
    alternateTargetAddress,
    issuer,
    wallets,
    nonceCounter: { next: 1000n },
  };
}

export async function chainNowSeconds(deployment: LocalDeployment): Promise<number> {
  const block = await deployment.publicClient.getBlock();
  return Number(block.timestamp);
}

export async function issueFor(
  deployment: LocalDeployment,
  sender: Address,
  overrides: Partial<{
    target: Address;
    selector: Hex;
    valueCap: bigint;
    gasCap: bigint;
    expiry: bigint;
    nonce: bigint;
  }> = {},
): Promise<IssuedVoucher> {
  const now = await chainNowSeconds(deployment);
  const nonce = overrides.nonce ?? deployment.nonceCounter.next++;
  return deployment.issuer.issue(
    {
      sender,
      target: overrides.target ?? deployment.referenceAppAddress,
      selector: overrides.selector ?? SET_VALUE_SELECTOR,
      valueCap: overrides.valueCap ?? 0n,
      gasCap: overrides.gasCap ?? VOUCHER_GAS_CAP,
      nonce,
      expiry: overrides.expiry ?? BigInt(now + 300),
      policyId: POLICY_ID,
    },
    now,
  );
}

export function makeContext(
  deployment: LocalDeployment,
  issued: IssuedVoucher,
  overrides: Partial<PaymentContextInput> = {},
): PaymentContextInput {
  return {
    sender: issued.voucher.sender,
    target: issued.voucher.target,
    selector: issued.voucher.selector,
    value: 0n,
    gasLimit: GAS_LIMIT,
    gasPrice: 1n,
    payerData: issued.payerData,
    nonce: issued.voucher.nonce,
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

/**
 * Submit willPay from the simulated protocol account. Locally this stands in
 * for the Pharos protocol calling the sponsor during a type 0x53 transaction.
 */
export async function submitWillPay(
  deployment: LocalDeployment,
  context: PaymentContextInput,
  caller: LocalAccount = deployment.protocol,
  explicitNonce?: number,
): Promise<WillPayOutcome> {
  const wallet = walletFor(caller, deployment.rpcUrl);
  const hash = await wallet.writeContract({
    address: deployment.policyAddress,
    abi: policyAbi,
    functionName: "willPay",
    args: [context],
    account: caller,
    chain: localChain(deployment.rpcUrl),
    nonce: explicitNonce,
  });
  const receipt = await deployment.publicClient.waitForTransactionReceipt({ hash });
  const event = decodePolicyEvent(deployment, receipt);
  if (!event) throw new Error(`willPay transaction ${hash} produced no Approved or Denied event`);
  return { hash, receipt, ...event };
}

/** Execute the target call from the simulated protocol account after approval. */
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
