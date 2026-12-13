# Muse instructions for the Codex builder: Lightkeeper

Owner: Christian Arinze. Muse is the reviewing engineer. Codex is the builder. Christian makes final decisions.

Read this file and docs/PRD.md before writing code. If this file and the PRD conflict, stop and flag it in MUSE-STATUS.md instead of guessing.

## Product in one line

Lightkeeper: a hardened willPay sponsor policy for Pharos native sponsored transactions (type 0x53, Atlantic Testnet, chain 688689), plus the Storm Suite attack harness that proves the policy cannot be robbed. Tagline: Guard the light. Sponsor safely.

## Working protocol

1. Append a dated status entry (WAT) to MUSE-STATUS.md at the end of each phase: what changed, tests run with exact results, blockers, next step.
2. Commit in small, reviewable steps with clear messages. Never leave a whole phase uncommitted. Do not push unless Christian or Muse instructs it in this file.
3. Never commit secrets, private keys, tokens, .env files, or node_modules. Check git status before every commit. Keys only via environment variables.
4. Do not register for the challenge, submit anything, spend money, deploy to any live network, or contact anyone. Testnet deployment needs explicit approval recorded here.
5. Plain human language in all copy. Never use the em dash character.
6. Honest evidence only. No attack claimed as passed without a confirmed receipt or a documented reason. NOT_APPLICABLE and AMBIGUOUS are valid verdicts. Numbers come from script output, never typed from memory.

## Hard rules from the PRD

- Interface isolation: all contact with the real PaymentContext interface lives in contracts/interfaces/IPaymentContext.sol. Update 2026-12-13: the real 8 fields are verified from the organiser starter kit ISponsor.sol, Atlantic v0.19.0, selector 0x1e0cf379. See docs/adr/0002-real-pharos-interface.md.
- willPay must never revert on bad input until Phase 0 proves reverting is safe. Bad payerData decoding is a denial with BAD_VOUCHER.
- Denial check order is fixed in PRD Appendix 18. Quota debit only after all checks pass. Denials mutate no quota state.
- No external calls in willPay beyond signature recovery. No proxy, no delegatecall. Checked arithmetic.
- Voucher: EIP-712, domain name Lightkeeper, version 1, chainId 688689, verifyingContract is the policy. Schema in PRD Appendix 17.
- RPC citizenship: Atlantic public RPC limit is 500 requests per 5 minutes, 64 pending tx per address. Pace all scripts.
- Atlantic Testnet only. No mainnet anything.

## Current phase: Phase 1, local build

Scope for this phase, all local, no network deployment:

1. Scaffold the repo per PRD section 10: Foundry for contracts, TypeScript plus viem for scripts. Pin dependencies. Foundry is at ~/.foundry/bin on this machine.
2. contracts/interfaces/IPaymentContext.sol with assumed fields and adapter notes.
3. contracts/HardenedPolicy.sol implementing FR-1 to FR-16.
4. contracts/libraries/VoucherLib.sol and DenialCodes.sol.
5. contracts/mocks/MockReferenceApp.sol (positive integer accepted, 0 reverts) and MockSponsorTarget.sol.
6. Tests: unit test per denial reason code, fuzz tests per PRD T2, invariant tests per PRD T3. All must pass locally with forge test.
7. README.md first version: what it is, threat model, how to build and test locally, mode A versus mode B, limitations, ASSUMPTION list.
8. .gitignore covering .env, node_modules, out, cache, broadcast.
9. MIT licence file.
10. MUSE-STATUS.md entry with exact test counts and results, then commit.

Out of scope this phase: issuer CLI, preflight guard, Storm Suite runner, reconciler, demo, any deployment, any registration. Those are Phases 2 and 3 and need a new instruction here.

## Definition of done for Phase 1

- forge build clean, forge test fully green, test count recorded in MUSE-STATUS.md.
- Every denial reason code has at least one test that triggers it in isolation.
- Fuzz and invariant tests run with meaningful run counts, recorded.
- Clean git status after commit, no secrets, no node_modules tracked.

## Muse review, 2026-12-12 02:56 WAT: check order conflict resolved

Appendix 18 governs. PRD section 10 step 5 has been corrected to match it: circuit breaker first, quota last. Resume Phase 1 exactly as scoped. This note is your authorisation to proceed past the pause you recorded.

## Muse instruction, 2026-12-12 16:15 WAT: Phase 2 tooling

Phase 1 is complete, verified by Muse (forge test 48 of 48 on the committed tree), and pushed to origin main at 754c1b4 with Christian's approval. Registration is submitted (arinzetech7@gmail.com, addresses from Pharos). A/B/C accounts and Quickstart have not arrived yet. Phase 2 does not wait for them.

Scope, all local, no testnet deployment, no submission:

1. src/chain.ts: Atlantic Testnet client config (chain 688689, RPC https://atlantic.dplabs-internal.com, explorer https://atlantic.pharosscan.xyz) with RPC pacing inside published limits (500 requests per 5 minutes, 64 pending per address), plus a local Anvil mode for integration tests.
2. src/voucher.ts and scripts/issue-voucher.ts: EIP-712 voucher creation matching VoucherLib exactly, issuer CLI per FR-17 to FR-19, keys only via environment variables. Cross-check the digest against the contract in tests.
3. src/preflight.ts: guard library per FR-20 to FR-23, simulation, activation and quota checks, distinct fixable-reason reporting, explicit bypass flag.
4. scripts/snapshot.ts: account balance, activation, and quota snapshots to evidence/snapshot.json per FR-26.
5. scripts/reconcile.ts: attribution reconciler per FR-31 to FR-33, AMBIGUOUS verdicts where evidence conflicts, never guesses.
6. src/report.ts: JSON and Markdown attack matrix writers per FR-24 and FR-25.
7. scripts/storm.ts plus scripts/attacks/: Storm Suite runner with attacks A1 to A12 implemented against a local Anvil deployment of HardenedPolicy and mocks, A13 concurrent race implemented locally if feasible, otherwise stubbed with a clear NOT_RUN_LOCAL verdict and reason. Each attack records expected, observed, verdict, hashes, balances, quota before and after.
8. scripts/demo-agent.ts: zero-balance agent demo per FR-34 and FR-35 against local Anvil.
9. Local integration run (PRD T4): full catalogue against local chain, evidence package generated into evidence/ and clearly labelled LOCAL, not testnet evidence.
10. TypeScript typecheck clean, unit tests for voucher, preflight, reconciler, and report writers. forge test still fully green.
11. README updated: tooling usage, exact commands, local evidence explained honestly.
12. Dated MUSE-STATUS.md entry with exact test counts and local attack verdicts. Commit in small steps. Push to origin main is approved for this phase. No deployment to Atlantic, no registration actions, no submission.

Definition of done: typecheck clean, TS tests green with counts recorded, forge test green, local Storm run produces a complete evidence package with a verdict per attack, demo runs end to end locally, clean git status, pushed, remote SHA verified and recorded in MUSE-STATUS.md.

## Muse note, 2026-12-12 17:32 WAT: builder change

Codex model was taken down (provider 503). Christian directed Muse to continue with code writing and production from now. Muse is now builder and reviewer for Lightkeeper. Phase 2 scope unchanged.

## Muse instruction, 2026-12-13 18:18 WAT: real interface adaptation

Christian gave full approval. Adapt Lightkeeper to the real Pharos sponsored transaction interface from the organiser starter kit ISponsor.sol, Atlantic v0.19.0, willPay selector 0x1e0cf379. Exactly one call, caller must equal sender, chainId 688689, quota debit gasLimit times maxFeePerGas in wei, voucher in payerData unchanged, Appendix 18 order kept. Update contracts, tests, TypeScript tooling, Storm, demo, README, and PRD notes. Push to origin main approved. No Atlantic deployment in this task, no self-funding. Deployment pending Track 1 funding decision Thursday 17 December 2026.
