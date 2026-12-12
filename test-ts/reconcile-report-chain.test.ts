import assert from "node:assert/strict";
import { test } from "node:test";
import { RpcPacer, isRateLimitError, withRateLimitRetry } from "../src/chain.js";
import { reconcileAll, reconcileOne, renderAttributionMarkdown } from "../src/reconcile.js";
import { renderAttackMatrix, type AttackRecord, type EvidenceMeta } from "../src/report.js";

const sender = "0x1111111111111111111111111111111111111111";
const payer = "0x2222222222222222222222222222222222222222";

test("reconciler attributes a plain self-paid transaction", () => {
  const row = reconcileOne({
    hash: "0xabc",
    txSender: sender,
    to: payer,
    status: "success",
    gasUsed: "21000",
    effectiveGasPrice: "1000000000",
  });
  assert.equal(row.feeWei, "21000000000000");
  assert.equal(row.payer, sender);
  assert.equal(row.verdict, "ATTRIBUTED");
});

test("reconciler marks an unsupported sponsor claim ambiguous", () => {
  const row = reconcileOne({
    hash: "0xabc",
    txSender: sender,
    to: payer,
    status: "success",
    gasUsed: "21000",
    effectiveGasPrice: "1000000000",
    claimedPayer: payer,
  });
  assert.equal(row.verdict, "AMBIGUOUS");
  assert.ok(row.notes.length > 0);
});

test("reconciler accepts a sponsor claim with balance evidence", () => {
  const row = reconcileOne({
    hash: "0xabc",
    txSender: sender,
    to: payer,
    status: "success",
    gasUsed: "21000",
    effectiveGasPrice: "1000000000",
    claimedPayer: payer,
    balanceDeltas: { [payer]: "-21000000000000" },
  });
  assert.equal(row.verdict, "ATTRIBUTED");
  assert.equal(row.payer, payer);
});

test("reconciler flags a denial that moved quota", () => {
  const row = reconcileOne({
    hash: "0xabc",
    txSender: sender,
    to: payer,
    status: "success",
    gasUsed: "50000",
    effectiveGasPrice: "1",
    policyEvent: { kind: "Denied", sender, reason: "REPLAY", quotaBefore: "100000", quotaAfter: "50000" },
  });
  assert.equal(row.quotaDelta, "-50000");
  assert.equal(row.verdict, "AMBIGUOUS");
});

test("attribution markdown totals fees and quota", () => {
  const rows = reconcileAll([
    { hash: "0x1", txSender: sender, to: payer, status: "success", gasUsed: "10", effectiveGasPrice: "3" },
    { hash: "0x2", txSender: sender, to: payer, status: "reverted", gasUsed: "20", effectiveGasPrice: "3" },
  ]);
  const md = renderAttributionMarkdown(rows, "Fee attribution (LOCAL)");
  assert.match(md, /Total fees: 90 wei across 2 transactions/);
});

test("attack matrix renders verdicts and quotas", () => {
  const meta: EvidenceMeta = {
    label: "LOCAL",
    generatedAt: "2026-12-12T00:00:00.000Z",
    chainId: 688689,
    rpcUrl: "http://127.0.0.1:8546",
    policyAddress: payer,
    note: "LOCAL evidence.",
  };
  const attacks: AttackRecord[] = [
    {
      id: "A1",
      name: "Identity spoof",
      threat: "C spoofs A.",
      expected: "Denied.",
      observed: "Denied with SENDER_MISMATCH.",
      verdict: "PASS",
      txHashes: ["0xabc"],
      denialReason: "SENDER_MISMATCH",
      quotaABefore: "400000",
      quotaAAfter: "400000",
      quotaBBefore: "250000",
      quotaBAfter: "250000",
      explorerLinks: [],
    },
  ];
  const md = renderAttackMatrix(meta, attacks);
  assert.match(md, /A1 \| Identity spoof \| PASS/);
  assert.match(md, /LOCAL evidence/);
});

test("rpc pacer enforces the sliding window", async () => {
  let now = 0;
  const pacer = new RpcPacer(2, 1000, () => now, async (ms) => {
    now += ms;
  });
  await pacer.acquire();
  await pacer.acquire();
  assert.equal(pacer.inWindow, 2);
  await pacer.acquire();
  assert.ok(now >= 1000);
});

test("rate limit retry only retries rate limit errors", async () => {
  let attempts = 0;
  const result = await withRateLimitRetry(
    async () => {
      attempts += 1;
      if (attempts < 3) throw new Error("429 too many requests");
      return "ok";
    },
    { sleep: async () => {} },
  );
  assert.equal(result, "ok");
  assert.equal(attempts, 3);
  assert.equal(isRateLimitError(new Error("rate limit exceeded")), true);
  await assert.rejects(
    withRateLimitRetry(
      async () => {
        throw new Error("execution reverted");
      },
      { sleep: async () => {} },
    ),
    /execution reverted/,
  );
});
