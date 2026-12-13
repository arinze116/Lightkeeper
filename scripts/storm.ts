import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Hex } from "viem";
import { policyAbi } from "../src/abi.js";
import { localChain } from "../src/chain.js";
import { fetchTxEvidence } from "../src/evidence.js";
import {
  deployLocal,
  executeTarget,
  issueFor,
  makeContext,
  setValueData,
  startAnvil,
  submitWillPay,
  EPOCH_LENGTH,
  DEBIT_WEI,
  type LocalDeployment,
} from "../src/local.js";
import { reconcileAll, renderAttributionMarkdown } from "../src/reconcile.js";
import { writeEvidence, type EvidenceMeta } from "../src/report.js";
import { takeSnapshot } from "../src/snapshot.js";
import { attackA1, attackA2, attackA3 } from "./attacks/identity.js";
import { attackA4, attackA5, attackA6, attackA7 } from "./attacks/binding.js";
import { attackA8, attackA9, attackA10 } from "./attacks/abuse.js";
import { attackA11, attackA12, attackA13 } from "./attacks/attribution.js";
import type { StormContext } from "./attacks/context.js";

const PORT = Number(process.env.STORM_PORT ?? 8546);
const EVIDENCE_DIR = process.env.EVIDENCE_DIR ?? "evidence";

async function main(): Promise<void> {
  const anvil = await startAnvil(PORT);
  try {
    const deployment = await deployLocal(anvil.rpcUrl);
    const meta: EvidenceMeta = {
      label: "LOCAL",
      generatedAt: new Date().toISOString(),
      chainId: 688689,
      rpcUrl: anvil.rpcUrl,
      policyAddress: deployment.policyAddress,
      referenceAppAddress: deployment.referenceAppAddress,
      note: "LOCAL evidence from a local Anvil chain whose chain ID mirrors Atlantic. This is not Atlantic Testnet evidence. Contexts use the real PaymentContext shape and willPay is submitted from each sender, as the node calls it. Approval and execution are separate local transactions and local fees are paid by the submitting accounts, not a sponsor. Real boundary evidence needs the Atlantic run.",
    };

    const snapshot = await takeSnapshot(
      deployment.publicClient,
      deployment.policyAddress,
      [
        { label: "A", address: deployment.accountA.address },
        { label: "B", address: deployment.accountB.address },
        { label: "C", address: deployment.accountC.address },
        { label: "execution payer (simulated)", address: deployment.protocol.address },
      ],
      "local-simulated",
    );

    const ctx: StormContext = { deployment, records: [], allHashes: [] };
    await attackA1(ctx);
    await attackA2(ctx);
    await attackA3(ctx);
    await attackA4(ctx);
    await attackA5(ctx);
    await attackA6(ctx);
    await attackA7(ctx);
    await attackA8(ctx);
    await attackA9(ctx);
    await attackA10(ctx);
    await attackA11(ctx);
    await attackA12(ctx);
    await attackA13(ctx, async (): Promise<LocalDeployment> => {
      const micro = await deployLocal(anvil.rpcUrl);
      for (const [fn, args] of [
        ["setSenderQuota", [micro.accountA.address, DEBIT_WEI, EPOCH_LENGTH]],
        ["setSenderQuota", [micro.accountB.address, DEBIT_WEI, EPOCH_LENGTH]],
        ["setPoolCeiling", [DEBIT_WEI, EPOCH_LENGTH]],
      ] as const) {
        const hash = await micro.wallets.owner.writeContract({
          address: micro.policyAddress,
          abi: policyAbi,
          functionName: fn,
          args: args as never,
          account: micro.owner,
          chain: localChain(anvil.rpcUrl),
        });
        await micro.publicClient.waitForTransactionReceipt({ hash });
      }
      return micro;
    });

    // Final Account B control after the full attack sequence (FR-27).
    const controlIssued = await issueFor(deployment, deployment.accountB.address);
    const control = await submitWillPay(deployment, makeContext(deployment, controlIssued));
    const controlExecution = control.approved
      ? await executeTarget(deployment, deployment.referenceAppAddress, setValueData(99n))
      : null;
    ctx.allHashes.push(control.hash);
    if (controlExecution) ctx.allHashes.push(controlExecution.hash);

    const evidenceRows = [];
    for (const hash of ctx.allHashes) {
      evidenceRows.push(await fetchTxEvidence(deployment.publicClient, deployment.policyAddress, hash as Hex));
    }
    const attribution = reconcileAll(evidenceRows);

    const written = await writeEvidence(EVIDENCE_DIR, {
      meta,
      snapshot,
      attacks: ctx.records,
      controlTransaction: {
        hash: control.hash,
        sender: deployment.accountB.address,
        observed: `B control ${control.approved ? "approved" : "denied"}, execution ${controlExecution ? controlExecution.receipt.status : "not run"}. Local simulation.`,
      },
      attribution,
    });
    await mkdir(EVIDENCE_DIR, { recursive: true });
    const attributionMd = join(EVIDENCE_DIR, "attribution.md");
    await writeFile(
      attributionMd,
      renderAttributionMarkdown(attribution, "Fee attribution (LOCAL)") +
        "\nLocal simulation: submitting accounts pay willPay fees and a simulated payer pays execution fees. " +
        "Quota deltas come from policy events. This table is generated from receipts by the reconciler.\n",
      "utf8",
    );
    written.push(attributionMd);
    const attributionJson = join(EVIDENCE_DIR, "attribution.json");
    await writeFile(attributionJson, JSON.stringify({ meta, rows: attribution }, null, 2) + "\n", "utf8");
    written.push(attributionJson);

    for (const record of ctx.records) {
      console.log(`${record.id} ${record.name}: ${record.verdict} (${record.txHashes.length} transactions)`);
    }
    console.log(`Control B: ${control.approved ? "approved" : "denied"} ${control.hash}`);
    console.log(`Evidence written: ${written.join(", ")}`);
    const failures = ctx.records.filter((r) => r.verdict === "FAIL");
    if (failures.length > 0 || !control.approved) {
      console.error(`Storm finished with ${failures.length} failing attacks.`);
      process.exitCode = 1;
    }
  } finally {
    anvil.stop();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
