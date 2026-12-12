# Lightkeeper status log

## 2026-12-12 02:51 WAT, setup

Repo cloned to node1 at ~/Lightkeeper. It was empty. PRD placed at docs/PRD.md, builder instructions at MUSE-INSTRUCTIONS.md. Phase 1 local build instructed. No deployment, no registration, no submission.

## 2026-12-12 02:53 WAT, Phase 1 blocked on check order

Verified the Phase 1 scope against the PRD. MUSE-INSTRUCTIONS.md fixes the `willPay` denial check order to PRD Appendix 18, which checks the circuit breaker and global ceiling first, then checks cooldown before sender quota. PRD section 10, step 5 explicitly puts sender quota before cooldown and the circuit breaker last. These orders can return different denial reasons for the same request.

Paused before scaffold or contract changes as directed by MUSE-INSTRUCTIONS.md. `forge build` and `forge test` were not run. Zero tests executed. No Phase 1 commits were made.

Next step is for Christian or Muse to confirm the governing check order so Phase 1 can proceed.

## 2026-12-12 02:57 WAT, registration submitted by Christian

Christian submitted the Build Gasless on Pharos registration form himself (screenshot, response recorded, form created inside PharosLabs). Awaiting A/B/C pre-activated accounts and Quickstart delivery. Phase 0 discovery starts when they arrive. Phase 1 local build continues in parallel.

## 2026-12-12 03:00 WAT, registration details

Registered email: arinzetech7@gmail.com. Christian selected addresses from Pharos instead of bringing his own, so A/B/C accounts come from the organisers. Gmail checked 03:00 WAT: no Pharos email yet.

## 2026-12-12 03:13 WAT, Phase 1 local build verified

Implemented the Phase 1 policy, assumed PaymentContext adapter, denial codes, and mocks. Kept the voucher library and the three invariant properties from the prior session. Added unit and fuzz tests, a pinned npm lockfile, and local build documentation. Appendix 18 governs the decision order. Mode A reserves the transaction gas limit in both budgets. Mode B binds the voucher to the sender and transaction nonce and relies on protocol nonce consumption and issuer accounting.

### Local verification

- `forge fmt --check` passed. `forge build --deny warnings` compiled with Solidity 0.8.28 and exited successfully.
- `forge test` ran 5 suites. **48 passed, 0 failed, 0 skipped.** Forge v1.9.0 reports 43 unit tests, 4 fuzz tests, and 1 invariant campaign.
- Every denial reason has an isolated test. A combined test checks precedence across Appendix 18.
- Fuzz ran 1,024 cases per test, 4,096 in total. The invariant campaign checked 3 properties in 256 runs and 16,384 calls, with 0 reverts.
- `npm ci --offline --ignore-scripts --no-audit --no-fund` installed the lockfile in a temporary directory. TypeScript 5.9.3 type-checked a temporary viem fixture. viem and Cast independently produced the digest checked by the Solidity voucher test.

### Regression evidence

Each temporary copy contained one fault and ran `forge test --offline --threads 1 --match-test <test>`. The GREEN column comes from the full suite on the final sources.

| Rule | Temporary fault | Forge RED | Forge GREEN |
| --- | --- | --- | --- |
| R-CONTEXT | Replaced the normalized transaction nonce with zero. | `[FAIL: UintMismatch(10, 0)] testStatelessAdapterBindsTransactionNonce()` | `[PASS] testStatelessAdapterBindsTransactionNonce()` |
| R-VOUCHER | Changed the EIP-712 domain version from 1 to 0. | `[FAIL: Bytes32Mismatch(0xc957d913519a181382fb7732b0765b93fd5548decd4bf011abf40ca4b9e07b34, 0x5fad87d260bbaaf44fd8fadd244f6b41e6db5e66102deae05d884ed053b104b7)] testVoucherHashMatchesEip712Vector()` | `[PASS] testVoucherHashMatchesEip712Vector()` |
| R-ORDER | Moved the pool result ahead of pause. | `[FAIL: UintMismatch(2, 1)] testAppendix18DenialPrecedence()` | `[PASS] testAppendix18DenialPrecedence()` |
| R-BINDING | Made the expiry timestamp exclusive. | `[FAIL: ExpectedTrue()] testAcceptsAtExpiry()` | `[PASS] testAcceptsAtExpiry()` |
| R-REPLAY | Made the caller check deny the configured Mode A caller. | `[FAIL: ExpectedTrue()] testOnlyProtocolCallerCanConsumeStatefulVoucher()` | `[PASS] testOnlyProtocolCallerCanConsumeStatefulVoucher()` |
| R-BUDGET | Made an exact remaining-quota fit deny. | `[FAIL: ExpectedTrue()] testDeniesExhaustedSenderQuotaWhileAnotherSenderCanApprove()` | `[PASS] testDeniesExhaustedSenderQuotaWhileAnotherSenderCanApprove()` |
| R-ADMIN | Required the nominee to already be the owner. | `[FAIL: NotPendingOwner()] testOwnershipRequiresAcceptanceByNominee()` | `[PASS] testOwnershipRequiresAcceptanceByNominee()` |

The local policy build and tests passed. The real ABI, protocol caller and write semantics, and fee settlement remain unverified.

### Git handoff

The workspace's `.git` directory is read-only in the sandbox. Approval review rejected local staging and committing with `approval request failed`. The three commits are prepared in an isolated local Git repository. Installing the commits in the workspace remains blocked until Git can write to its metadata directory.

Phase 0 discovery can follow once the Quickstart and assigned accounts are available and authorized for use.

## 2026-12-12 17:40 WAT, Phase 2 tooling complete (Muse as builder)

Built by Muse after the Codex model was taken down. All local. No Atlantic deployment, no registration action, no submission. A/B/C accounts and Quickstart still not arrived at time of writing.

What was built:

- src/chain.ts Atlantic config (chain 688689, public RPC, explorer), RPC pacer at the published 500 requests per 5 minutes, rate limit retry, local Anvil mode with chain ID mirroring Atlantic.
- src/voucher.ts plus scripts/issue-voucher.ts EIP-712 issuer with allowlist, cap, expiry, and per-sender issuance quota refusals. Keys only via environment.
- src/preflight.ts plus scripts/preflight.ts simulation guard: activation, voucher window, policy preview, quota, target simulation, gas sizing. Bypass requires explicit bypassPreflight true.
- src/snapshot.ts plus scripts/snapshot.ts balances, nonces, quotas, activation reported unknown for Atlantic and local-simulated locally.
- src/reconcile.ts plus scripts/reconcile.ts and src/evidence.ts fee attribution from receipts and policy events, AMBIGUOUS on conflicting evidence.
- src/report.ts attack matrix and evidence package writers.
- scripts/storm.ts plus scripts/attacks/ Storm Suite A1 to A13 against local Anvil with a simulated protocol caller and payer.
- scripts/demo-agent.ts zero-balance agent demo on local Anvil.
- test-ts/ TypeScript unit and integration tests.

Verified results, from script output on node1:

- npm run typecheck: clean.
- npm run test:ts: 16 tests, 16 pass, 0 fail. Includes the voucher digest cross-check: a TypeScript-signed voucher previews as approved against the deployed contract, a tampered context does not.
- forge test: 48 tests passed, 0 failed, 0 skipped.
- npm run storm: A1 PASS, A2 PASS, A3 PASS, A4 PASS, A5 PASS, A6 PASS, A7 PASS, A8 PASS, A9 PASS, A10 PASS, A11 PASS, A12 PASS, A13 PASS. Account B control approved after the sequence. Evidence package written to evidence/ and labelled LOCAL: snapshot.json, attack-report.json, attack-matrix.md, control-transaction.json, attribution.md, attribution.json.
- npm run demo: PASS. Agent held 0 wei throughout, sponsored action approved and executed, target swap denied with TARGET_NOT_ALLOWED, reverting call blocked by preflight with quota unchanged. evidence/demo.json written.

Honest limits: local evidence only. The protocol caller, payer, and activation are simulated. Real PaymentContext fields, willPay semantics, fee settlement, and quota amounts remain unverified until Phase 0 with the Quickstart and assigned accounts. Local hashes carry no explorer links.

Commits: 3411e03 tooling, 85f317a local evidence package, fe8b998 README. Pushed to origin main, remote SHA verified equal to local HEAD at fe8b9983618f619bffaff8b08fc6141447b34992 before this status entry. This entry is committed and pushed after it.

Next step: Phase 0 discovery when A/B/C accounts and Quickstart arrive, then Phase 3 Atlantic deployment and Storm run on assigned accounts, with Christian approval.
