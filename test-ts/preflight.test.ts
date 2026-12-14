import assert from "node:assert/strict";
import { test } from "node:test";
import { deployLocal, issueFor, makeContext, setValueData, startAnvil } from "../src/local.js";
import { assertPreflight, fixForDenial, runPreflight } from "../src/preflight.js";

test("preflight passes a good call and blocks a reverting call", async () => {
  const anvil = await startAnvil(8552);
  try {
    const deployment = await deployLocal(anvil.rpcUrl);
    const issued = await issueFor(deployment, deployment.accountA.address);
    const context = makeContext(deployment, issued);

    const good = await runPreflight({
      publicClient: deployment.publicClient,
      policyAddress: deployment.policyAddress,
      context,
      targetCall: { to: deployment.referenceAppAddress, data: setValueData(5n) },
      activationChecker: async () => true,
    });
    assert.equal(good.ok, true);
    assert.equal(good.blocked, false);
    assert.doesNotThrow(() => assertPreflight(good));

    const reverting = await runPreflight({
      publicClient: deployment.publicClient,
      policyAddress: deployment.policyAddress,
      context,
      targetCall: { to: deployment.referenceAppAddress, data: setValueData(0n) },
      activationChecker: async () => true,
    });
    assert.equal(reverting.blocked, true);
    assert.ok(reverting.predictedRevert);
    const sim = reverting.checks.find((c) => c.name === "target-simulation");
    assert.equal(sim?.status, "fail");
    assert.throws(() => assertPreflight(reverting), /preflight blocked/);
    assert.doesNotThrow(() => assertPreflight(reverting, { bypassPreflight: true }));
  } finally {
    anvil.stop();
  }
});

test("preflight reports activation unknown without a checker", async () => {
  const anvil = await startAnvil(8553);
  try {
    const deployment = await deployLocal(anvil.rpcUrl);
    const issued = await issueFor(deployment, deployment.accountA.address);
    const result = await runPreflight({
      publicClient: deployment.publicClient,
      policyAddress: deployment.policyAddress,
      context: makeContext(deployment, issued),
      targetCall: { to: deployment.referenceAppAddress, data: setValueData(5n) },
    });
    const activation = result.checks.find((c) => c.name === "activation");
    assert.equal(activation?.status, "unknown");
    assert.equal(result.blocked, false);
  } finally {
    anvil.stop();
  }
});

test("fixForDenial covers every reason", () => {
  for (const reason of [
    "PAUSED",
    "POOL_CEILING",
    "BAD_VOUCHER",
    "EXPIRED",
    "SENDER_MISMATCH",
    "TARGET_NOT_ALLOWED",
    "SELECTOR_NOT_ALLOWED",
    "VALUE_OVER_CAP",
    "GAS_OVER_CAP",
    "REPLAY",
    "COOLDOWN",
    "QUOTA_EXHAUSTED",
    "CALLER_MISMATCH",
    "WRONG_CHAIN",
    "BATCH_NOT_ALLOWED",
  ] as const) {
    assert.ok(fixForDenial(reason).length > 5, reason);
  }
});

test("preflight blocks a voucher expired by sender nonce", async () => {
  const anvil = await startAnvil(8554);
  try {
    const deployment = await deployLocal(anvil.rpcUrl);
    const issued = await issueFor(deployment, deployment.accountA.address);
    const context = makeContext(deployment, issued, { nonce: issued.voucher.expiryNonce + 1n });
    const result = await runPreflight({
      publicClient: deployment.publicClient,
      policyAddress: deployment.policyAddress,
      context,
      targetCall: { to: deployment.referenceAppAddress, data: setValueData(5n) },
      activationChecker: async () => true,
    });
    assert.equal(result.blocked, true);
    assert.equal(result.denialReason, "EXPIRED");
    const window = result.checks.find((c) => c.name === "voucher-window");
    assert.equal(window?.status, "fail");
  } finally {
    anvil.stop();
  }
});
