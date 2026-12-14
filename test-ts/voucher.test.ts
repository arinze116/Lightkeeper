import assert from "node:assert/strict";
import { test } from "node:test";
import { toFunctionSelector } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { policyAbi } from "../src/abi.js";
import { deployLocal, issueFor, makeContext, startAnvil, ANVIL_MNEMONIC } from "../src/local.js";
import { decodePayerData, encodePayerData, hashVoucher, VoucherIssuer } from "../src/voucher.js";

const issuerAccount = mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex: 1 });
const sender = mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex: 3 }).address;
const target = "0x00000000000000000000000000000000000000aa" as const;
const policy = "0x00000000000000000000000000000000000000bb" as const;

function makeIssuer(quota = 100000n): VoucherIssuer {
  return new VoucherIssuer(issuerAccount as never, policy, {
    allowlist: new Map([[target.toLowerCase(), new Set(["0x55241077"])]]),
    maxValueCap: 0n,
    maxGasCap: 80000n,
    maxVoucherNonceWindow: 100n,
    perSenderQuota: new Map([[sender.toLowerCase(), quota]]),
  });
}

const baseRequest = {
  sender,
  target,
  selector: "0x55241077" as const,
  valueCap: 0n,
  gasCap: 60000n,
  nonce: 1n,
  expiryNonce: 150n,
  policyId: ("0x" + "11".repeat(32)) as `0x${string}`,
};

test("willPay selector matches the organiser kit", () => {
  const selector = toFunctionSelector(
    "willPay((uint256,address,uint64,uint64,uint256,uint256,(address,uint256,bytes)[],bytes))",
  );
  assert.equal(selector, "0x1e0cf379");
});

test("issuer signs and payerData round trips", async () => {
  const issuer = makeIssuer();
  const issued = await issuer.issue(baseRequest, 100n);
  const decoded = decodePayerData(issued.payerData);
  assert.equal(decoded.voucher.sender, sender);
  assert.equal(decoded.voucher.nonce, 1n);
  assert.equal(decoded.signature, issued.signature);
  assert.equal(encodePayerData(decoded.voucher, decoded.signature), issued.payerData);
  assert.equal(issued.digest, hashVoucher(issued.voucher, policy));
});

test("issuer refuses non-allowlisted target and selector", async () => {
  const issuer = makeIssuer();
  await assert.rejects(
    issuer.issue({ ...baseRequest, target: "0x00000000000000000000000000000000000000cc" }, 100n),
    /not allowlisted/,
  );
  await assert.rejects(issuer.issue({ ...baseRequest, selector: "0xdeadbeef" }, 100n), /not allowlisted/);
});

test("issuer refuses caps above policy limits and expiryNonce outside the window", async () => {
  const issuer = makeIssuer();
  await assert.rejects(issuer.issue({ ...baseRequest, gasCap: 90000n }, 100n), /exceeds policy limit/);
  await assert.rejects(issuer.issue({ ...baseRequest, valueCap: 1n }, 100n), /exceeds policy limit/);
  // Window 150 against a maximum of 100.
  await assert.rejects(issuer.issue(baseRequest, 0n), /beyond maximum/);
  // Window exactly at the maximum is allowed.
  await issuer.issue({ ...baseRequest, expiryNonce: 200n }, 100n);
  await assert.rejects(issuer.issue({ ...baseRequest, expiryNonce: 99n }, 100n), /already expired/);
});

test("issuer enforces per-sender issuance quota", async () => {
  const issuer = makeIssuer(100000n);
  await issuer.issue(baseRequest, 100n);
  await assert.rejects(issuer.issue({ ...baseRequest, nonce: 2n }, 100n), /issuance quota exceeded/);
  assert.equal(issuer.issuedFor(sender), 60000n);
});

test("TypeScript voucher digest matches the contract, preview approves", async () => {
  const anvil = await startAnvil(8551);
  try {
    const deployment = await deployLocal(anvil.rpcUrl);
    const issued = await issueFor(deployment, deployment.accountA.address);
    const context = makeContext(deployment, issued);
    const [approved, reason] = await deployment.publicClient.readContract({
      address: deployment.policyAddress,
      abi: policyAbi,
      functionName: "preview",
      args: [context],
      account: deployment.accountA.address,
    });
    assert.equal(approved, true);
    assert.equal(Number(reason), 0);
    // A tampered voucher must not preview as approved.
    const tampered = { ...context, gasLimit: 70000n };
    const [tamperedApproved] = await deployment.publicClient.readContract({
      address: deployment.policyAddress,
      abi: policyAbi,
      functionName: "preview",
      args: [tampered],
      account: deployment.accountA.address,
    });
    assert.equal(tamperedApproved, false);
  } finally {
    anvil.stop();
  }
});

test("local deployment sets the vault cap and locks funds in the mock registry", async () => {
  const anvil = await startAnvil(8555);
  try {
    const deployment = await deployLocal(anvil.rpcUrl);
    const [lockedWei, maxGasPriceWei, pendingExitWei, exitReadyBlock] =
      await deployment.publicClient.readContract({
        address: deployment.policyAddress,
        abi: policyAbi,
        functionName: "vaultStatus",
      });
    assert.equal(lockedWei, 100000000000000000n);
    assert.equal(maxGasPriceWei, 10000000000n);
    assert.equal(pendingExitWei, 0n);
    assert.equal(exitReadyBlock, 0n);
    const registry = await deployment.publicClient.readContract({
      address: deployment.policyAddress,
      abi: policyAbi,
      functionName: "registry",
    });
    assert.equal(registry.toLowerCase(), deployment.registryAddress.toLowerCase());
  } finally {
    anvil.stop();
  }
});
