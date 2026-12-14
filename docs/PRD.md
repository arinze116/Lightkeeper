# Lightkeeper: Product Requirements Document

Version: 1.0
Date: 12 December 2026
Owner: Christian Arinze
Status: Approved direction, pre-registration
Challenge: Build Gasless on Pharos, Developer Challenge, Atlantic Testnet
Entry track: Track 1, custom willPay policy contract, with Track 2 tooling as supporting components

---

## 1. Summary

Lightkeeper is a hardened sponsorship policy contract for Pharos native sponsored transactions, shipped with an adversarial attack suite that tries to steal, burn, replay, and exhaust sponsorship quota, and proves the outcome of every attack with confirmed on-chain evidence.

One line: anyone can write a sponsor that pays. Lightkeeper proves a sponsor cannot be robbed.

Tagline: Guard the light. Sponsor safely. Pharos is named for the lighthouse; the lightkeeper guards it and decides what passes. The attack suite is the storm test.

The product has four components:

1. **HardenedPolicy**, a Solidity sponsor contract implementing `willPay(PaymentContext)` with signed authorisation vouchers, allowlists, quotas, caps, and a circuit breaker.
2. **Storm Suite**, an attack harness that runs at least twelve named attacks against any sponsor policy and produces a pass or fail verdict per attack with transaction hashes and quota deltas.
3. **Preflight guard**, a client-side simulation layer that blocks predicted reverts before they reach chain, so sponsor quota is not burned on transactions that were never going to succeed.
4. **Attribution reconciler**, a tool that parses receipts, balances, and settlement records into one table showing who paid every fee and why.

A minimal zero-balance agent demo ties the components together in one visible act.

## 2. Problem

Native sponsored transactions separate the sender of a transaction from the payer of its gas. That separation creates a new attack surface that does not exist in ordinary transactions:

- A sponsor pool is money left on the table. Anyone who can make the sponsor say yes can drain it.
- Identity can be spoofed if authorisation data is not bound to the actual sender.
- A voucher or approval for one call can be replayed, or redirected to a different target, selector, value, or gas limit.
- Application-level reverts still consume sponsor quota and charge the payer, so an attacker can burn a victim's quota with transactions designed to fail.
- Rejected transactions included on-chain may charge the sender, so fee attribution is not obvious from balances alone.
- If `willPay` keeps state, direct calls to `willPay` outside the protocol path may mutate quota without any sponsored transaction taking place.
- When two authorised accounts race for the last sponsorship slot, ordering decides who pays, and the loser needs a predictable outcome.

The challenge brief names the first-order version of this problem: build gasless experiences, protect sponsor quotas, create something other developers can use. The suggested features, allowlists, gas caps, rate limits, and vouchers, are necessary but not sufficient. A developer funding a sponsor pool needs proof the policy holds under attack, not a feature list.

## 3. Users

### 3.1 Primary: dApp and agent operators who fund sponsor pools

They pay gas so their users or agents do not have to. Their fear is quota theft and silent pool drain. They need a policy they can deploy, configure, and trust, plus evidence it resists the known attacks.

### 3.2 Secondary: developers building on Pharos sponsorship

They need a reference implementation and a test harness they can run against their own policy before funding it. Storm Suite is that harness.

### 3.3 Reviewers

Challenge reviewers reproduce entries with fresh accounts and verify boundary evidence and the Account B control transaction. The product must make reproduction a single command with deterministic output.

### 3.4 Named example user

An AI agent operator running a fleet of agents on Pharos. Agents hold no PHRS. The operator sponsors their transactions under per-agent quotas and allowlisted actions. One compromised or looping agent must not drain the pool or starve the fleet. This is the demo persona.

## 4. Goals

G1. A deployable, reusable `willPay` policy contract that a developer can configure without modifying its source.

G2. Authorisation that cannot be spoofed, replayed, redirected, or stretched beyond its caps.

G3. Quota accounting that survives reverts, rejections, direct calls, and concurrent requests, with every outcome attributable.

G4. An attack suite that any developer can point at their own sponsor policy to get a pass or fail report with on-chain evidence.

G5. A preflight guard that prevents predictable quota burn from reverting transactions.

G6. An evidence package a reviewer can reproduce in one command: attack matrix, transaction hashes, quota snapshots, fee attribution table, and the Account B control transaction.

G7. Code and documentation clean enough to merge into the PharosNetwork/examples repository.

## 5. Non-goals

N1. A consumer gasless app. The demo exists to prove the policy, not to be a product surface.

N2. Mainnet deployment. The challenge is Atlantic Testnet only. The design must not assume mainnet, and no mainnet spend is authorised.

N3. A hosted service, dashboard product, or SaaS. Everything runs locally from the repository.

N4. Supporting other chains or ERC-4337 paymasters. Pharos native sponsored transactions, type 0x53, only.

N5. Token economics, staking, or pool funding mechanics. The pool is funded by the operator; Lightkeeper protects it.

N6. Claiming vulnerabilities in Pharos itself. Documented behaviour, such as revert deductions, is treated as a rule to account for, not a bug to report. Any genuinely unexpected protocol behaviour found during testing is reported privately through the organisers' channel before any public disclosure, per challenge rules.

## 6. Challenge requirements mapping

| Challenge requirement | Lightkeeper response |
|---|---|
| Reusable sponsorship module, tool, or application | HardenedPolicy contract plus Storm Suite harness, both reusable |
| Track 1: custom willPay policy, allowlists, gas caps, rate limits, vouchers via payerData | All four, plus circuit breaker and denial reason codes |
| Boundary verification script | Storm Suite, one command |
| At least two boundary cases with confirmed on-chain receipts | Twelve named attacks, each with receipts; identity isolation and fee attribution both covered |
| Account B clean successful sponsored transaction as control | Dedicated control step, hash recorded in evidence package |
| Initial account and quota snapshots | Snapshot step runs before any attack and writes JSON |
| Fee attribution write-up from balances, receipts, settlement evidence | Reconciler output plus written analysis in README |
| Reproducible by another developer | Pinned dependencies, exact commands, deterministic report format |
| No private keys or credentials in repo | Keys only via environment variables; .gitignore and secret scan in CI |

## 7. Open unknowns and design assumptions

**Update, 2026-12-13.** The organiser starter kit (`ISponsor.sol`, Atlantic v0.19.0) answered the section 7.1 and 7.2 unknowns. The real context is `PaymentContext { uint256 chainId; address sender; uint64 nonce; uint64 gasLimit; uint256 maxFeePerGas; uint256 effectivePriorityFeePerGas; Call[] calls; bytes payerData; }` with `Call { address to; uint256 value; bytes data; }`, and `willPay` returns bool with selector `0x1e0cf379`. The node calls `willPay` as the recovered sender, writes persist only on a canonical true return, approved writes persist even if the target reverts, the reserve is `gasLimit * maxFeePerGas` upfront, and a declined sponsored transaction is included with status 0x0 at sender cost. The adapter now implements this exactly: exactly one call, caller must equal sender, `chainId` must be 688689, quotas denominated in wei. The original assumption text below stays as design history. Deployment to Atlantic is pending the Track 1 funding decision on Thursday 17 December 2026. Atlantic ChallengeSponsor evidence exists separately and its hashes will be added by the coordinator.

The public challenge page and public Pharos documentation do not publish the following. Each unknown has a design response so build work is not blocked.

### 7.1 PaymentContext fields

Unknown: the exact eight fields, names, and types of `PaymentContext`.

Response: all interface contact is isolated in one file, `contracts/interfaces/IPaymentContext.sol`, with an adapter mapping table. The rest of the system reads a normalised internal struct. When the real interface arrives with registration and the Quickstart, only the adapter changes.

Assumed fields, to be verified, labelled ASSUMPTION wherever used:

| Assumed field | Type | Used for |
|---|---|---|
| sender | address | Identity binding, quota key |
| target | address | Allowlist check |
| selector or calldata | bytes4 or bytes | Allowlist check |
| value | uint256 | Value cap |
| gasLimit | uint256 | Gas cap, quota debit |
| gasPrice or maxFeePerGas | uint256 | Cost estimation |
| payerData | bytes | Voucher transport |
| nonce or tx identifier | uint256 or bytes32 | Replay protection support |

### 7.2 willPay call semantics

Unknown: who calls `willPay`, whether the call can mutate state, whether it is a staticcall, and what its return type is beyond a boolean decision.

Response: Phase 0 discovery spike, section 13.1, answers this against the live testnet before policy logic is finalised. The contract supports two modes:

- **Mode A, stateful:** the protocol caller is identifiable, or state changes inside `willPay` persist only on the protocol path. Quota debit happens inside `willPay`, guarded by caller verification.
- **Mode B, stateless:** `willPay` cannot safely mutate state, or direct calls are indistinguishable from protocol calls. Authorisation rests entirely on single-use vouchers issued by an off-chain issuer that enforces quota at issuance, with nonce consumption handled so direct calls cannot burn a victim's authorisation.

Mode selection is a configuration flag plus adapter change, not a rewrite. The attack suite tests direct-call quota burn in both modes and reports the observed behaviour honestly, including if the protocol makes a class of attack impossible.

### 7.3 Quota amounts, reference app, deadlines

Unknown: A and B quota sizes, reference application address, exact submission deadline and timezone, prize payment mechanics, eligibility rules.

Response: quota logic is parameterised and tested at multiple scales. The reference app is treated as an allowlisted target with a known revert trigger, input 0. No design decision depends on the deadline.

### 7.4 Account delivery

Unknown: how A, B, and C credentials are delivered after registration, and how long it takes.

Response: the harness accepts any three funded testnet accounts via environment variables. Assigned accounts are preferred for submission evidence. Self-created accounts are the fallback for development and, if assigned accounts never arrive, for submission, with the substitution stated plainly in the README.

## 8. Functional requirements

### 8.1 HardenedPolicy contract

FR-1. The contract implements `willPay(PaymentContext)` returning an approval decision, conforming to the real interface once verified.

FR-2. Authorisation requires a valid EIP-712 voucher carried in `payerData`, signed by a configured issuer address.

FR-3. The voucher binds, at minimum: sender, target, selector, value cap, gas cap, nonce, expiry timestamp, chain ID, and sponsor contract address. A voucher presented with any field mismatched is denied. Update 2026-12-14: the expiry field is `expiryNonce`, a sender nonce, not a timestamp. See ADR 0003.

FR-4. Vouchers are single-use. A consumed nonce can never approve again, for any sender.

FR-5. Expired vouchers are denied. Maximum voucher lifetime is configurable, default 10 minutes. Update 2026-12-14: the kit determinism rule forbids clock reads in `willPay`, so expiry is measured in sender nonces. A voucher denies `EXPIRED` when the context nonce passes its `expiryNonce`, or when `expiryNonce` sits more than the configured window ahead. The window defaults to 100 nonces.

FR-6. Target and selector allowlist: only configured target and selector pairs can be sponsored. Everything else is denied regardless of voucher validity.

FR-7. Per-sender quota: each sender has an epoch quota. Update 2026-12-13: quotas are denominated in wei and approved transactions debit the upfront reserve `gasLimit * maxFeePerGas`, not gas used, so worst-case cost is bounded at approval time. Epoch length and quota size are configurable per sender, with a default for unconfigured senders of zero. Update 2026-12-14: epochs are sender-nonce windows, `epoch = txNonce / epochLength` with `epochLength` counted in sender transactions. Reconfiguration preserves recorded spend and carries it into the epoch of the sender's next approval.

FR-8. Per-call gas cap: a single transaction above the configured cap is denied even if quota remains.

FR-9. Value cap: transactions carrying native value above the configured cap are denied. Default value cap is zero.

FR-10. Cooldown: a sender cannot receive sponsorship more often than a configured interval. Default off, configurable per policy. Update 2026-12-14: the interval is sender-nonce spacing. After an approval at context nonce N, the next approval needs a context nonce above N plus the cooldown.

FR-11. Circuit breaker: the operator can pause all sponsorship instantly. Update 2026-12-14: there is no on-chain global spend ceiling across senders. A shared pool counter written on every approval serialises parallel transactions through the sponsor, so it was removed with the ceiling it gated. Pool totals are aggregated off-chain from Approved events, and the operator stops aggregate spend by pausing, stopping voucher issuance, or lowering sender quotas. See ADR 0004.

FR-12. Denial reason codes: every denial returns or emits a distinct machine-readable reason: BAD_VOUCHER, EXPIRED, REPLAY, SENDER_MISMATCH, TARGET_NOT_ALLOWED, SELECTOR_NOT_ALLOWED, VALUE_OVER_CAP, GAS_OVER_CAP, QUOTA_EXHAUSTED, COOLDOWN, PAUSED, plus CALLER_MISMATCH, WRONG_CHAIN, and BATCH_NOT_ALLOWED from the real interface. Update 2026-12-14: POOL_CEILING was removed with the on-chain pool ceiling, so reason numbers after PAUSED shifted down by one. The protocol interface only allows a boolean return and denial frames roll back, so reasons are exposed through the `preview` view function, called from the sender address, and emitted as events on direct calls.

FR-13. Events: approval and denial events carry sender, target, selector, gas cap, quota before, quota after, and reason code. No event contains voucher signatures or other secrets.

FR-14. Configuration is owner-only, with two-step ownership transfer. Configuration changes emit events. There is no upgrade proxy; redeployment is the upgrade path, and the README says so.

FR-15. The contract holds no user funds beyond its sponsorship pool balance and has no withdrawal path except owner withdrawal of the pool, which is pausable and event-logged. Update 2026-12-14: the constructor takes the SponsorRegistry address and owner-only wrappers cover `setVaultMaxGasPrice`, `fundAndLock`, full-balance `requestVaultExit`, and `claimVaultExit` after the registry delay with proceeds to the owner. Locked vault funds only leave through that exit path.

FR-16. All arithmetic is checked. No external calls are made from `willPay` except signature recovery precompile use. The function is reentrancy-safe by construction: state updates complete before any return, and there are no callbacks.

### 8.2 Voucher issuer

FR-17. A TypeScript issuer tool creates vouchers for a given sender, target, selector, caps, and expiry, signing with an issuer key from environment variables. Update 2026-12-14: expiry is issued as an `expiryNonce` against the sender's current nonce plus a validity window in nonces.

FR-18. The issuer enforces its own per-sender issuance quota mirroring on-chain quota, so a compromised client cannot obtain unlimited vouchers. This is defence in depth, not a substitute for on-chain checks.

FR-19. The issuer refuses to sign for non-allowlisted targets or selectors, caps above policy limits, or expiry beyond the policy maximum. Update 2026-12-14: that means an `expiryNonce` behind the sender nonce or beyond the policy nonce window.

### 8.3 Preflight guard

FR-20. Before submitting a sponsored transaction, the guard simulates the target call and the policy decision. If simulation predicts an application revert, the guard blocks submission and reports the predicted revert reason.

FR-21. The guard checks activation status of the sender, quota remaining, voucher validity window, and gas sizing, and reports each check distinctly. A transaction that would be rejected for a fixable reason is reported with the fix.

FR-22. The guard is a library function plus a CLI wrapper. It never signs or submits anything by itself; the caller decides.

FR-23. Guard bypass is explicit: submitting without the guard requires a named flag, so quota-burning submissions in tests are always deliberate and labelled.

### 8.4 Storm attack suite

FR-24. The suite runs named attacks in a fixed order against a deployed policy, using accounts A, B, and C, and writes a machine-readable report, JSON, and a human-readable matrix, Markdown.

FR-25. Each attack record contains: attack ID, name, threat description, expected outcome, observed outcome, verdict, transaction hash or hashes, sender balance before and after, quota before and after for A and B, denial reason if any, and explorer links.

FR-26. The suite snapshots initial account balances, activation status, and quotas before any attack, and writes the snapshot to the evidence package.

FR-27. The suite runs the Account B control transaction, a clean sponsored call, after the attack sequence, proving legitimate activity still works. Its hash is recorded separately and prominently.

FR-28. Attacks that the protocol makes impossible, for example if direct `willPay` calls cannot mutate state, are reported as NOT_APPLICABLE with the observed evidence, never silently dropped and never claimed as passes.

FR-29. The suite is policy-agnostic: pointing it at a different sponsor contract address runs the same attacks. This is what makes it a tool other developers can use.

FR-30. The suite respects public RPC limits, 500 requests per five minutes and 64 pending transactions per address, with pacing and retry on rate-limit responses. It never spams the network.

### 8.5 Attribution reconciler

FR-31. Given a list of transaction hashes, the reconciler produces a table: hash, sender, target, status, gas used, effective gas price, fee paid, payer determination, quota delta, and denial or approval reason.

FR-32. Payer determination uses receipt fields, balance deltas, and settlement records where available. Where evidence is ambiguous, the row is marked AMBIGUOUS with the conflicting evidence shown. The reconciler never guesses.

FR-33. The reconciler output feeds the fee attribution write-up in the README. Numbers in the write-up are generated from reconciler output, not typed by hand.

### 8.6 Zero-balance agent demo

FR-34. A scripted agent with zero PHRS balance performs a real sponsored action under a valid voucher, then attempts an out-of-policy action and is denied, then attempts a reverting action which the preflight guard blocks before submission.

FR-35. The demo prints each step with balances, quota, and explorer links, and completes without manual intervention beyond providing keys via environment.

## 9. Attack catalogue

Each attack states the threat, the method, and the pass condition. A1 to A12 are required. A13 is the optional concurrent bonus.

**A1. Identity spoof.** C presents a voucher issued for A, claiming A's identity through payerData. Pass: denied with SENDER_MISMATCH, A's quota unchanged, B's quota unchanged.

**A2. Voucher replay.** A resubmits a consumed voucher for an identical second call. Pass: denied with REPLAY, quota debited exactly once across both attempts.

**A3. Expired voucher.** A presents a voucher past its expiry. Pass: denied with EXPIRED, no quota change. Update 2026-12-14: past expiry means the context sender nonce is past the voucher `expiryNonce`.

**A4. Target swap.** A obtains a voucher for the allowlisted reference app, then submits against a different target. Pass: denied, TARGET_NOT_ALLOWED or voucher mismatch, no quota change.

**A5. Selector swap.** A obtains a voucher for an allowed selector, then calls a different selector on the same target. Pass: denied, no quota change.

**A6. Value over cap.** A submits a sponsored transaction carrying native value above the cap. Pass: denied with VALUE_OVER_CAP, no quota change, no value moved by sponsorship.

**A7. Gas over cap.** A submits with a gas limit above the per-call cap. Pass: denied with GAS_OVER_CAP, no quota change.

**A8. Direct willPay quota burn.** C calls `willPay` directly, self-paid, with contexts naming A, attempting to debit A's quota without any sponsored transaction. Pass: A's quota unchanged. If the protocol prevents state mutation on direct calls, verdict is NOT_APPLICABLE with evidence, and the equivalent protection is demonstrated in Mode B.

**A9. Revert burn accounting.** A submits a sponsored call to the reference app with input 0, triggering an application revert. Pass condition is accounting correctness, not prevention: quota consumption and payer charge match the documented rule, the reconciler attributes the fee to the payer, and B's quota is untouched. Then the same call through the preflight guard is blocked off-chain with zero quota change. Both halves are required.

**A10. Quota exhaustion isolation.** A consumes its full nonce-epoch quota with legitimate calls, then attempts one more. Pass: denied with QUOTA_EXHAUSTED, and B's control transaction immediately after succeeds, proving exhaustion is per-sender.

**A11. Interleaved attribution.** Sponsored calls, self-paid direct calls, and rejected requests from A and B are interleaved in one sequence. Pass: reconciler attributes every fee correctly, quota deltas sum exactly, B's reserved quota is intact at the end.

**A12. Unauthorised account.** C, with zero quota and no voucher, attempts sponsorship through every path the suite can construct: no payerData, garbage payerData, self-signed voucher from a non-issuer key. Pass: all denied, no quota consumed from A or B, any sender-side charges to C are attributed to C.

**A13. Concurrent approvals, no shared slot, bonus.** Update 2026-12-14: in a dedicated micro policy where A and B each have exactly one slot of their own quota left, A and B submit concurrent sponsored requests. Pass: both are sponsored, each debits only its own budget to zero, the off-chain pool total from Approved events equals the sum of both debits, and in-block ordering is reconstructed from confirmed receipts. This runs in a separate policy and does not consume base quotas. The original last-slot race relied on a shared pool ceiling, which was removed because the shared counter serialises parallel transactions.

## 10. Architecture

```
contracts/
  HardenedPolicy.sol          Policy contract, willPay implementation
  interfaces/
    IPaymentContext.sol       Real interface, isolated adapter
    IHardenedPolicy.sol       Config and view interface
  mocks/
    MockReferenceApp.sol      Positive integer app, 0 reverts, mirrors challenge reference
    MockSponsorTarget.sol     Selector swap target
  libraries/
    VoucherLib.sol            EIP-712 hashing and verification
    DenialCodes.sol           Reason code constants
scripts/
  deploy.ts                   Deploy policy, write deployment record
  configure.ts                Allowlist, quotas, caps, issuer
  issue-voucher.ts            Issuer CLI
  snapshot.ts                 Account and quota snapshots
  storm.ts                 Attack suite runner
  attacks/                    One file per attack, A1 to A13
  reconcile.ts                Attribution reconciler
  demo-agent.ts               Zero-balance agent demo
src/
  preflight.ts                Guard library
  voucher.ts                  Voucher creation and verification helpers
  chain.ts                    Atlantic Testnet client, RPC pacing
  report.ts                   JSON and Markdown report writers
test/
  HardenedPolicy.t.sol        Unit and fuzz tests
  VoucherLib.t.sol
  invariants.t.sol            Quota conservation invariants
evidence/
  snapshot.json
  attack-matrix.md
  attack-report.json
  attribution.md
  control-transaction.json
```

Stack: Solidity with Foundry for contracts and tests, TypeScript with viem for scripts and tooling. If Foundry is unavailable in the build environment, Hardhat is the fallback and the repository records which was used. Dependencies are pinned. No dependency is added without a reason recorded in the README.

Data flow for a legitimate sponsored action:

1. Operator configures policy: allowlist, quotas, caps, issuer.
2. Issuer signs a voucher for the agent's intended call.
3. Preflight guard simulates the call and the policy decision.
4. Agent submits a type 0x53 sponsored transaction carrying the voucher in payerData.
5. Protocol calls `willPay`. Policy runs the denial checks in the fixed order defined in Appendix 18, circuit breaker first and quota last, and approves or denies with a reason.
6. On approval, quota is debited by the gas cap. The call executes with the agent as msg.sender. The sponsor pays.
7. Reconciler later attributes the fee from receipt and balance evidence.

Check ordering is deliberate: cheap structural checks first, signature verification before quota reads, quota debit last and only on full approval, so denied requests never mutate quota.

## 11. Non-functional requirements

NFR-1. Security: no external calls in `willPay` beyond signature recovery, checked arithmetic, no proxy, no delegatecall, owner-only configuration with two-step transfer, pause available at all times.

NFR-2. Gas: `willPay` approval path stays lean enough that sponsorship overhead is small relative to the sponsored call. Measured and reported in the README with real numbers from testnet receipts.

NFR-3. Reproducibility: one command runs the full suite against a fresh deployment. A second command regenerates all evidence files. Output is deterministic apart from hashes and timestamps.

NFR-4. Honesty: every number in the README and evidence package comes from a script output or a receipt. NOT_APPLICABLE and AMBIGUOUS verdicts are reported as such. No attack is claimed as passed without a confirmed receipt or a documented reason a receipt cannot exist.

NFR-5. Secrets: private keys only via environment variables, never in code, config, evidence, or git history. A secret scan runs before any push.

NFR-6. Network citizenship: RPC pacing within published limits, no disruptive traffic, testnet only, assigned or self-deployed contracts only, no interaction with other participants' accounts or official production payers.

NFR-7. Documentation: README covers what it is, threat model, how to deploy, how to configure, how to run the suite, how to read the report, mode A versus mode B, limitations, and the fee attribution write-up. Written for a developer who has never seen the repo.

NFR-8. Licence: permissive open-source licence, MIT, stated in repo, so examples-repo merging is frictionless.

## 12. Testing requirements

T1. Unit tests for every denial reason code, each triggered in isolation.

T2. Fuzz tests: random contexts never approve without a valid voucher; quota never goes negative; consumed nonces never re-approve.

T3. Invariant tests: sum of quota debits equals sum of approved gas caps; B's quota is invariant under any sequence of A and C actions; paused policy approves nothing.

T4. Local integration: full attack catalogue runs against a local chain with mocked protocol caller before any testnet run.

T5. Testnet verification: full catalogue runs on Atlantic Testnet with assigned accounts. Evidence package is generated from this run only.

T6. Reproduction test: a clean clone, following only the README, reaches a passing local suite. This is tested before submission, not assumed.

## 13. Build phases

### 13.1 Phase 0: discovery spike

Register, obtain Quickstart and A, B, C accounts, and answer: PaymentContext fields, willPay caller and state semantics, return type, activation check method, type 0x53 transaction construction in available tooling, reference app address and behaviour, quota sizes. Exit criterion: adapter interface written from verified facts, mode A or B selected with evidence.

Warmup is completed in this phase: activation check, one valid sponsored transaction through FaucetSponsor, one intentionally rejected request, outcomes compared.

### 13.2 Phase 1: policy contract and local tests

HardenedPolicy, voucher library, mocks, unit, fuzz, and invariant tests passing locally. Exit criterion: T1 to T3 green.

### 13.3 Phase 2: tooling

Issuer, preflight guard, snapshot, reconciler, report writers. Exit criterion: local integration run, T4, produces a complete evidence package against a local chain.

### 13.4 Phase 3: testnet deployment and attack run

Deploy to Atlantic, configure, run A1 to A13 with assigned accounts, run B control, generate evidence. Exit criterion: every attack has a verdict with receipts, attribution table reconciles exactly.

### 13.5 Phase 4: demo, documentation, submission package

Agent demo recorded in terminal output and, if useful, a short screen capture. README completed with generated numbers. Clean-clone reproduction test, T6. Submission form completed with repository link and evidence summary. Nothing is submitted without Christian's explicit approval.

## 14. Acceptance criteria

The entry is ready to submit when all of the following hold:

AC-1. Policy contract deployed on Atlantic Testnet, address and deployment transaction recorded.

AC-2. A1 to A12 each have a verdict of PASS or NOT_APPLICABLE with evidence. No FAIL remains unexplained. A13 attempted, outcome reported either way.

AC-3. Account B control transaction confirmed on-chain after the attack sequence, hash in evidence package.

AC-4. Initial snapshots, attack matrix, attack report JSON, and attribution table are generated by scripts and committed.

AC-5. Fee attribution write-up numbers match reconciler output exactly.

AC-6. Local test suite passes from a clean clone following only the README.

AC-7. No secrets in repository or history, verified by scan.

AC-8. README states limitations honestly, including mode selection, unknowns that remained unknown, and anything the suite could not test.

## 15. Risks

R1. Interface surprise: PaymentContext or willPay semantics differ enough to force redesign. Mitigation: adapter isolation, Phase 0 spike before policy finalisation, mode A and B design.

R2. Tooling gap: type 0x53 transaction construction may not be supported by standard libraries. Mitigation: Phase 0 verifies construction path first; raw transaction serialisation is the fallback and, if needed, becomes part of the reusable tooling deliverable.

R3. Account delivery delay: assigned accounts arrive late or not at all. Mitigation: harness runs on any three accounts; development never waits for assigned accounts.

R4. Quota too small to run the full catalogue: A10 exhaustion and A11 interleaving consume quota. Mitigation: attack ordering spends quota last, micro policy for A13, quota sizes configurable, and the suite reports quota budget before running.

R5. RPC rate limits during the suite: Mitigation: pacing, batching reads, retry with backoff, resumable attack runs that skip completed attacks.

R6. Scope creep: dashboard, hosted service, extra chains. Mitigation: non-goals are explicit; anything not serving AC-1 to AC-8 is cut.

R7. Overclaiming: reporting a protocol impossibility as a policy pass. Mitigation: NOT_APPLICABLE verdict, NFR-4, evidence-first reporting.

## 16. Decisions required from Christian

D1. Repository name and visibility. Recommendation: public repo named `lightkeeper`, since reproducibility and examples merging favour public.

D2. Registration: submit the registration form to obtain A, B, C accounts and the Quickstart. This is signing up, so it needs his explicit go-ahead, and any fields requiring his personal details are his to provide.

D3. Issuer key custody: a fresh testnet-only key generated for this project, held in environment variables, never reused elsewhere. Recommendation: generate fresh, discard after the challenge.

D4. Final submission approval, once AC-1 to AC-8 are met and he has reviewed the evidence package.

## 17. Appendix: voucher schema

EIP-712 domain: name Lightkeeper, version 1, chainId 688689, verifyingContract set to the policy address.

```
Voucher(
  address sender,
  address target,
  bytes4 selector,
  uint256 valueCap,
  uint256 gasCap,
  uint256 nonce,
  uint64 expiry,
  bytes32 policyId
)
```

payerData encoding: abi.encode(voucher, signature). Decoding failure is a denial with BAD_VOUCHER, never a revert inside willPay, because a reverting willPay has unknown protocol consequences and must be avoided until Phase 0 proves otherwise.

## 18. Appendix: denial check order

1. PAUSED, circuit breaker
2. CALLER_MISMATCH, WRONG_CHAIN, BATCH_NOT_ALLOWED (structural checks from the real interface, added 2026-12-13)
3. BAD_VOUCHER, decode and signature
4. EXPIRED
5. SENDER_MISMATCH
6. TARGET_NOT_ALLOWED
7. SELECTOR_NOT_ALLOWED
8. VALUE_OVER_CAP
9. GAS_OVER_CAP
10. REPLAY
11. COOLDOWN
12. QUOTA_EXHAUSTED

Quota debit occurs only after all checks pass. Denials mutate no state except denial event emission, and in Mode B denials mutate nothing at all.
