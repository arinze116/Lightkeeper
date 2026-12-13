import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { policyAbi } from "../src/abi.js";
import { localChain } from "../src/chain.js";
import {
  balanceOf,
  chainNowSeconds,
  deployLocal,
  executeTarget,
  makeContext,
  setValueData,
  startAnvil,
  submitWillPay,
  EPOCH_LENGTH,
  MAX_FEE_PER_GAS,
  POLICY_ID,
  SET_VALUE_SELECTOR,
  VOUCHER_GAS_CAP,
} from "../src/local.js";
import { runPreflight } from "../src/preflight.js";
import { signVoucher, encodePayerData, type Voucher } from "../src/voucher.js";

const PORT = Number(process.env.DEMO_PORT ?? 8547);

// Zero-balance agent demo (FR-34, FR-35) on local Anvil.
// The agent holds no PHRS. The node calls willPay as the recovered sender,
// so locally the agent submits willPay from its own address at gas price
// zero on a zero base fee chain, keeping its balance at zero. Execution
// still runs from a simulated payer account because there is no local
// type 0x53 transaction. Hashes are local, so there are no Atlantic
// explorer links to print honestly.
async function main(): Promise<void> {
  const anvil = await startAnvil(PORT);
  const steps: Array<Record<string, unknown>> = [];
  try {
    const deployment = await deployLocal(anvil.rpcUrl);
    const agent = privateKeyToAccount(generatePrivateKey());

    const quotaHash = await deployment.wallets.owner.writeContract({
      address: deployment.policyAddress,
      abi: policyAbi,
      functionName: "setSenderQuota",
      args: [agent.address, 150000n * MAX_FEE_PER_GAS, EPOCH_LENGTH],
      account: deployment.owner,
      chain: localChain(anvil.rpcUrl),
    });
    await deployment.publicClient.waitForTransactionReceipt({ hash: quotaHash });

    async function agentQuota(): Promise<bigint> {
      return deployment.publicClient.readContract({
        address: deployment.policyAddress,
        abi: policyAbi,
        functionName: "remainingQuota",
        args: [agent.address],
      });
    }

    console.log("Lightkeeper zero-balance agent demo (LOCAL Anvil, chain ID mirrors Atlantic)");
    console.log(`Agent: ${agent.address}`);
    console.log(`Agent balance: ${await balanceOf(deployment, agent.address)} wei`);
    console.log(`Agent quota: ${await agentQuota()}`);

    // Step 1: legitimate sponsored action under a valid voucher. The issuer
    // allowlist covers the reference app; the agent gets its own quota entry
    // in the issuer map through a direct issue call below.
    const now = await chainNowSeconds(deployment);
    const voucher: Voucher = {
      sender: agent.address,
      target: deployment.referenceAppAddress,
      selector: SET_VALUE_SELECTOR,
      valueCap: 0n,
      gasCap: VOUCHER_GAS_CAP,
      nonce: deployment.nonceCounter.next++,
      expiry: BigInt(now + 300),
      policyId: POLICY_ID,
    };
    const signature = await signVoucher(deployment.issuerAccount, voucher, deployment.policyAddress);
    const issued = { voucher, signature, payerData: encodePayerData(voucher, signature), digest: "0x" as const };
    const context = makeContext(deployment, issued);
    const preflight = await runPreflight({
      publicClient: deployment.publicClient,
      policyAddress: deployment.policyAddress,
      context,
      targetCall: { to: deployment.referenceAppAddress, data: setValueData(42n) },
      activationChecker: async () => true,
    });
    console.log(`Step 1 preflight: ${preflight.ok ? "pass" : "blocked"}`);
    const approval = await submitWillPay(deployment, context, { caller: agent, gasPrice: 0n });
    const execution = await executeTarget(deployment, deployment.referenceAppAddress, setValueData(42n));
    console.log(
      `Step 1 sponsored action: willPay ${approval.approved ? "approved" : "denied"} ${approval.hash}, execution ${execution.receipt.status} ${execution.hash}`,
    );
    console.log(`Agent balance after: ${await balanceOf(deployment, agent.address)} wei, quota: ${await agentQuota()}`);
    steps.push({ step: 1, approved: approval.approved, willPayHash: approval.hash, executionHash: execution.hash, executionStatus: execution.receipt.status });

    // Step 2: out-of-policy action, target swap, denied.
    const now2 = await chainNowSeconds(deployment);
    const badVoucher: Voucher = { ...voucher, nonce: deployment.nonceCounter.next++, expiry: BigInt(now2 + 300) };
    const badSignature = await signVoucher(deployment.issuerAccount, badVoucher, deployment.policyAddress);
    const badIssued = { voucher: badVoucher, signature: badSignature, payerData: encodePayerData(badVoucher, badSignature), digest: "0x" as const };
    const badContext = makeContext(deployment, badIssued, {
      calls: [{ ...makeContext(deployment, badIssued).calls[0], to: deployment.alternateTargetAddress }],
    });
    const denied = await submitWillPay(deployment, badContext, { caller: agent, gasPrice: 0n });
    console.log(`Step 2 out-of-policy target swap: ${denied.approved ? "approved" : "denied"} with ${denied.reason} ${denied.hash}`);
    console.log(`Agent quota unchanged check: ${await agentQuota()}`);
    steps.push({ step: 2, approved: denied.approved, reason: denied.reason, hash: denied.hash });

    // Step 3: reverting action blocked by preflight before submission.
    const now3 = await chainNowSeconds(deployment);
    const revertVoucher: Voucher = { ...voucher, nonce: deployment.nonceCounter.next++, expiry: BigInt(now3 + 300) };
    const revertSignature = await signVoucher(deployment.issuerAccount, revertVoucher, deployment.policyAddress);
    const revertIssued = { voucher: revertVoucher, signature: revertSignature, payerData: encodePayerData(revertVoucher, revertSignature), digest: "0x" as const };
    const revertContext = makeContext(deployment, revertIssued);
    const quotaBefore = await agentQuota();
    const guard = await runPreflight({
      publicClient: deployment.publicClient,
      policyAddress: deployment.policyAddress,
      context: revertContext,
      targetCall: { to: deployment.referenceAppAddress, data: setValueData(0n) },
      activationChecker: async () => true,
    });
    const quotaAfter = await agentQuota();
    console.log(
      `Step 3 reverting call through preflight: blocked ${guard.blocked}, predicted revert ${guard.predictedRevert ?? "none"}, quota ${quotaBefore} to ${quotaAfter}, nothing submitted`,
    );
    steps.push({ step: 3, blocked: guard.blocked, predictedRevert: guard.predictedRevert ?? null, quotaBefore: quotaBefore.toString(), quotaAfter: quotaAfter.toString() });

    const ok =
      approval.approved &&
      execution.receipt.status === "success" &&
      !denied.approved &&
      guard.blocked &&
      quotaBefore === quotaAfter &&
      (await balanceOf(deployment, agent.address)) === 0n;
    console.log(`Demo outcome: ${ok ? "PASS" : "FAIL"} (local simulation, not Atlantic evidence)`);

    await mkdir("evidence", { recursive: true });
    await writeFile(
      join("evidence", "demo.json"),
      JSON.stringify(
        {
          label: "LOCAL",
          generatedAt: new Date().toISOString(),
          note: "Local Anvil simulation. Agent held zero balance throughout and submitted willPay as sender at gas price zero. Execution payer simulated locally.",
          agent: agent.address,
          policyAddress: deployment.policyAddress,
          steps,
          outcome: ok ? "PASS" : "FAIL",
        },
        null,
        2,
      ) + "\n",
      "utf8",
    );
    if (!ok) process.exitCode = 1;
  } finally {
    anvil.stop();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
