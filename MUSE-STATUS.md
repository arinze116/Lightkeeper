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

## 2026-12-13 18:24 WAT, real Pharos interface adaptation complete

Christian gave full approval on 2026-12-13. Adapted Lightkeeper from the assumed PaymentContext to the real interface in the organiser starter kit ISponsor.sol, Atlantic v0.19.0. No Atlantic deployment in this task and no self-funding. Deployment is pending the Track 1 funding decision on Thursday 17 December 2026. Atlantic ChallengeSponsor evidence exists separately and its hashes will be added by the coordinator.

What changed:

- contracts/interfaces/IPaymentContext.sol now carries the real 8-field PaymentContext and Call struct. willPay selector verified as 0x1e0cf379 with cast and pinned by Solidity and TypeScript tests.
- HardenedPolicy derives target, selector, and value from ctx.calls[0]. Exactly one call is required, otherwise BATCH_NOT_ALLOWED. Caller must equal ctx.sender in both modes, otherwise CALLER_MISMATCH with no victim quota or voucher mutation. ctx.chainId must be 688689, otherwise WRONG_CHAIN. Gas cap checks ctx.gasLimit. Quota and pool ceiling are wei and debit gasLimit times maxFeePerGas, saturating on hostile fees instead of reverting. Voucher in ctx.payerData is unchanged EIP-712. Appendix 18 order kept, structural checks slotted after pause and pool ceiling. The configured protocol caller is removed because the node calls willPay as the recovered sender. Preview applies the caller rule, so call it from the sender address.
- Denial codes CALLER_MISMATCH, WRONG_CHAIN, and BATCH_NOT_ALLOWED appended. Existing code numbers unchanged.
- Mocks unchanged. Fixtures, unit, fuzz, and invariant tests updated to the real context shape, with new tests for selector, batch, empty calls, short call data, wrong context chain, wei debit, fee-driven quota exhaustion, huge fee denial without revert, and zero fee debit.
- TypeScript ABI, voucher comments, preflight (preview from sender, wei reserve quota check, new denial fixes), local harness (willPay submitted from sender, wei quotas at 1 gwei local fee), Storm attacks, demo, and preflight CLI updated. The zero-balance demo agent submits willPay from its own address at gas price zero on a zero base fee local chain and stays at 0 wei.
- README, PRD adapter notes, SYSTEM, MODULES, and MUSE-INSTRUCTIONS updated. New docs/adr/0002-real-pharos-interface.md records the decisions.

Verified results, from script output on node1:

- forge fmt --check passed. forge build --deny warnings clean.
- forge test: 57 passed, 0 failed, 0 skipped, 5 suites. Fuzz 1024 runs per fuzz test. Invariant campaign 256 runs, 16384 calls, 0 reverts, 3 properties.
- npm run typecheck clean. npm run test:ts: 17 tests, 17 pass, 0 fail.
- npm run storm: A1 PASS, A2 PASS, A3 PASS, A4 PASS, A5 PASS, A6 PASS, A7 PASS, A8 PASS with CALLER_MISMATCH, A9 PASS, A10 PASS, A11 PASS, A12 PASS, A13 PASS. Account B control approved. Evidence regenerated in evidence/ and labelled LOCAL.
- npm run demo: PASS. Agent balance 0 wei before and after, sponsored action approved and executed, target swap denied with TARGET_NOT_ALLOWED, reverting call blocked by preflight with quota unchanged.

Honest limits: local evidence only for this policy build. Approval and execution are separate local transactions and local fees are paid by submitting accounts, not a sponsor. Denial events do not persist on the protocol path because false returns roll the frame back. Mode B still depends on protocol transaction nonce consumption. Atlantic deployment and settlement evidence wait for the funding decision and coordinator hashes.

Next step: Track 1 funding decision Thursday 17 December 2026, then Atlantic deployment and Storm run with Christian approval.

## 2026-12-13 18:26 WAT, Atlantic evidence and funding email

Christian gave full approval to proceed with everything. Track 1 funding email sent to code@pharos.xyz from arinzetech7@gmail.com. Cohort_126 A/B/C keys installed in gitignored mode-600 .env in the starter kit on node1, local copies shredded, no key values printed or committed. Preflight OK: A quota 0.02, B 0.01, C 0 PROS, all activated. Dry-run previews clean, B untouched. Broadcast challenge:01: C spoof declined 0xfee56f7b, A tamper declined 0x8158343b, B control success 0xb31426f5, B quota 0.01 to 0.00946523. Broadcast challenge:02: A approved-then-reverts 0xf2730f1c, quota 0.02 to 0.0185, direct willPay 0xc594994a quota unchanged, B control reused. Proof pack generated, secret scan passed, copied to evidence/atlantic/. Adapter to real interface complete: forge 57 of 57, TS 17 of 17, Storm A1-A13 pass locally. Deployment pending funding decision Thu 17 Dec. Submission package ready; form completion needs live browser.

## 2026-12-14, deterministic willPay and SponsorRegistry vault wrappers

Christian approved the deploy sequence. Code, tests, commit, and push only in this task. No Atlantic deployment, broadcast, repo visibility change, or email.

What changed:

- willPay is deterministic per the organiser kit rule. No file under contracts/ reads block timestamp, number, or hash. Voucher expiry is expiryNonce inside a configurable nonce window, default 100. Cooldown is sender-nonce spacing, default off. Sender quota epochs are nonce windows. The pool ceiling is cumulative with setPoolCeiling(ceiling) and no reset. Sender quota reconfiguration preserves spend and carries it into the epoch of the next approval. remainingQuotaAt(sender, txNonce) added for prospective reads. Denial order and codes unchanged. ADR 0003 records the semantics and the honest limits.
- Constructor is now HardenedPolicy(address registry, address initialOwner, address initialIssuer, bytes32 policyId, Mode policyMode). Zero registry reverts. New ISponsorRegistry interface matches the kit signatures. Owner-only wrappers: setVaultMaxGasPrice, fundAndLock, requestVaultExit for the full locked balance, claimVaultExit forwarding the contract balance to the owner, lockedBalance, vaultStatus. withdrawPool kept for contract balance. MockSponsorRegistry added for tests and the local harness, with a synthetic block counter for the withdraw delay.
- TypeScript voucher, issuer, preflight, snapshot, Storm A3, demo, and issuer CLI moved to expiryNonce. Local deployment deploys the mock registry, sets the vault cap, and locks 0.1 ether in it.

Verified results, from script output on node1:

- forge fmt --check passed. forge build --deny warnings clean.
- forge test: 72 passed, 0 failed, 0 skipped, 7 suites. New vault wrapper and deterministic boundary tests included.
- Determinism grep over contracts/ for block timestamp, number, and hash reads: clean.
- npm run typecheck clean. npm run test:ts: 19 tests, 19 pass, 0 fail.
- npm run storm: A1 to A13 PASS, Account B control approved. Evidence regenerated in evidence/ and labelled LOCAL.
- npm run demo: PASS.

Next step: Atlantic deployment under the approved sequence, then setVaultMaxGasPrice, fundAndLock when Track 1 funding lands, configure, and unpause. Submission still needs the repo public and the form completed.

## 2026-12-14, repo public, sponsor deployed, cap set

Christian approved: make public, deploy, set 10 gwei cap, reply. Secret scan of pushed tree and full history clean before visibility change: no .env, no organiser keys, no tokens. Repository made public via gh, logged-out fetch returned 200.

Deployed HardenedPolicy to Atlantic 688689 from account A (B untouched, nonce still 2): sponsor 0xAcCC37ECfAe8dDc5f3bce82953be8a18938c1A39, deployment tx 0xdd16dce12577a5d3df0551e359b25d229875ff0533b195d30d8f6720b96c1db2, gas used 2493728 at 2 gwei, block 34595130. Constructor: registry 0x6971878d08a820dcd2ac83a879752788ade4f6c5, owner A, issuer A, policyId keccak256 of "Lightkeeper cohort_126 v1", Mode Stateful. Simulated setVaultMaxGasPrice first, then broadcast: cap tx 0xff3515677623dde6c94d9dcaca0c4c18b912531b99fd06770f7132d1c4ce1d48, gas used 60689, block 34595148. Cap read back on-chain: vaultStatus maxGasPriceWei 10000000000 and registry maxGasPriceOf 10000000000, locked 0, no pending exit. No self-funding. Budgets start at zero until configured.

Next step: reply to Code Cao with public repo, sponsor address, cap tx. Then funding decision Thu 17 Dec: fundAndLock, configure allowlist and quotas, Storm against own sponsor, submission form before Sat 19 Dec 16:59 WAT.

## 2026-12-14, shared pool slot removed, sponsor redeployed, cap set

Christian approved: remove _poolSpent write, redeploy, set 10 gwei cap, reply to Code. This entry covers code, tests, push, redeploy, and cap. The email reply is sent separately by the coordinator.

What changed:

- Every _poolSpent read and write found in the deployed tree: storage declaration and _poolLimit at HardenedPolicy.sol lines 68 to 69, the write `_poolSpent += request.debitWei` in _willPay at line 302, the read in remainingPoolQuota at line 282, and the ceiling check `if (request.debitWei > remainingPoolQuota()) return POOL_CEILING` in _evaluate at line 333. setPoolCeiling, poolCeiling, remainingPoolQuota, the PoolCeilingUpdated event, and the POOL_CEILING denial reason were removed across the contract, interface, TypeScript ABI, local harness, snapshot, preflight denial mapping, Storm Suite, and tests. No check reads a value that never moves. Pool totals are aggregated off-chain from Approved events. Per-sender quota, cooldown, expiry, and voucher enforcement are unchanged, denial still returns false, and the willPay selector is still 0x1e0cf379. Denial reason numbers after PAUSED shifted down by one because POOL_CEILING sat at position 2. ADR 0004 records the decision and the honest trade-off: no on-chain aggregate ceiling, sender quotas are the practical bound, the operator pauses or stops issuance to stop aggregate spend.
- Storm A13 redesigned honestly as concurrent approvals with no shared slot. Two senders with one slot of quota each submit concurrently, both approve, each debits only its own budget to zero, and the Approved event debit total equals the sum. No POOL_CEILING result is faked.
- New Forge tests prove approvals for two senders write disjoint storage slot sets using the storage access cheatcodes, and that no shared ceiling denies the second sender.

Verified results, from script output on node1:

- forge fmt --check passed. forge build --deny warnings clean. forge test: 72 passed, 0 failed, 0 skipped, 7 suites.
- npm run typecheck clean. npm run test:ts: 19 tests, 19 pass, 0 fail.
- npm run storm: A1 to A13 PASS including the redesigned A13, Account B control approved. Evidence regenerated in evidence/ and labelled LOCAL. npm run demo: PASS.
- Secret scan before push: exact tree 71 files and full history 159 blobs scanned for the organiser key values and generic secret patterns. Clean, no .env tracked.
- Commit 2dcab4b97641915513bb66b15f5339ae3cb457ea pushed to origin main, remote SHA verified equal. Logged-out fetch of https://github.com/arinze116/Lightkeeper returned 200.
- Redeployed HardenedPolicy to Atlantic 688689 from account A after a gas estimate of 2963571. New sponsor 0x1d4187b6562bf007821Fd91f0d0092CcB727C27f, deployment tx 0xf99ee16958b53032d0b688381b5d31380c6499298ef005534e96867ddb67c036, gas used 2429348 at effective 1000000001 wei, block 34642586. Same constructor parameters as the replaced sponsor: registry 0x6971878d08a820dcd2ac83a879752788ade4f6c5, owner A, issuer A, policyId keccak256 of "Lightkeeper cohort_126 v1", Mode Stateful. All read back on-chain and matching. Deployed runtime bytecode matches the pushed source build outside immutable slots, and the willPay selector 0x1e0cf379 is present in the deployed code. The pushed source contains no _poolSpent.
- Simulated setVaultMaxGasPrice(10000000000) first, estimate 79129, then broadcast: cap tx 0x6b876b228caa62d297c811c4d7635ddc7e4ce4f0b9229f16d048794767bf6289, gas used 60644, block 34642632. Cap read back: vaultStatus maxGasPriceWei 10000000000 and registry maxGasPriceOf 10000000000, locked balance 0, no pending exit, sponsor balance 0. No self-funding.
- Account B untouched: nonce still 2, balance unchanged at 19790000000000000 wei. Account A nonce 8 after deployment and cap.

Next step: coordinator replies to Code Cao with the new sponsor address and hashes. Then funding decision Thu 17 Dec: fundAndLock, configure allowlist and quotas, Storm against own sponsor, submission form before Sat 19 Dec 16:59 WAT.
