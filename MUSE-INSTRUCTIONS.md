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

- Interface isolation: all contact with the real PaymentContext interface lives in contracts/interfaces/IPaymentContext.sol. The real 8 fields are NOT public yet and arrive after registration. Build against the assumed fields in PRD section 7.1, clearly labelled ASSUMPTION, behind an adapter so only that file changes later.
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
