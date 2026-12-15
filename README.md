# Lightkeeper

Lightkeeper is a `willPay` policy for Pharos Atlantic sponsored transactions. It checks issuer-signed vouchers, restricts which calls it can sponsor, and limits the wei each sender can reserve. It implements the real Pharos interface from the organiser starter kit `ISponsor.sol`, Atlantic v0.19.0: `willPay(PaymentContext)` with selector `0x1e0cf379`, an eight-field context, and a `Call[]` array. Tagline: Guard the light. Sponsor safely.

Deployed on Atlantic (chain 688689) at `0x1d4187b6562bf007821Fd91f0d0092CcB727C27f` with the 10 gwei vault gas-price cap set and read back on-chain. Pharos locked 205 PROS for this sponsor on 2026-12-14 after source and deployed-bytecode audit; the Storm Suite A1 to A13 then passed against the funded sponsor on Atlantic on 2026-12-15, plus the final B clean control. No self-funding; the vault stays locked until judging finishes. Full hashes are in [SUBMISSION_PROOF.md](SUBMISSION_PROOF.md). Atlantic ChallengeSponsor evidence exists separately in `evidence/atlantic/`.

## Build and test locally

Use Foundry v1.9.0. The Foundry configuration pins Solidity to 0.8.28 and the EVM target to Paris. Add the Foundry bin directory to your PATH if needed.

```sh
export PATH="$HOME/.foundry/bin:$PATH"
forge build
forge test
```

With the compiler cached, `forge build --offline` and `forge test --offline` also work. The tests create throwaway signing wallets in the local EVM. Build and test require no RPC endpoint, funded account, or JavaScript installation. The npm lockfile pins TypeScript and viem for the tooling.

## Threat model

- A voucher is valid for its signed sender, target, and selector, under both the signed and configured value and gas caps. The EIP-712 domain binds it to the policy address and Atlantic chain ID 688689. The voucher travels in `ctx.payerData`, unchanged from the original design.
- Sponsorship covers exactly one call. Target, selector, and value are derived from `ctx.calls[0]`. Zero calls or a batch deny with `BATCH_NOT_ALLOWED`, so extra calls cannot ride on a voucher signed for one call. Call data shorter than four bytes denies with `SELECTOR_NOT_ALLOWED`.
- The node calls `willPay` as the recovered sender, so the policy requires `msg.sender == ctx.sender` in both modes. A direct caller naming someone else denies with `CALLER_MISMATCH` before any state can move. It cannot burn a victim quota or consume a victim voucher. `ctx.chainId` must be 688689 or the denial is `WRONG_CHAIN`.
- Inside an ABI-valid context, malformed voucher bytes and expired vouchers return a denial. `willPay` returns false on denial and never reverts on bad input, because a declined sponsored transaction is included with status 0x0 and the sender pays. Solidity validates the outer tuple before the policy runs. [PRD Appendix 18](docs/PRD.md#18-appendix-denial-check-order) fixes the order, with pause first, the structural checks next, and sender quota last.
- Sender quotas are denominated in wei. A stateful approval debits the upfront reserve, `gasLimit * maxFeePerGas`, from the sender budget only, matching the protocol reserve. A hostile fee saturates instead of overflowing into a revert and denies on quota. There is no on-chain pool ceiling and no shared pool counter: an approval writes only slots keyed by its sender and its voucher nonce, so approvals for different senders share no storage slot and do not serialise in the parallel scheduler. Pool totals are aggregated off-chain by summing the `debitWei` field of `Approved` events. The sum of configured sender quotas is the practical bound on approval reserves in an epoch. See [ADR 0004](docs/adr/0004-no-shared-pool-slot.md).
- `willPay` is deterministic, as the organiser kit requires. It reads no block timestamp, block number, or blockhash, and makes no external calls. The only block value read is `block.chainid`. Everything the clock used to measure runs on sender nonces from the signed context. Voucher expiry is an `expiryNonce` inside a configurable nonce window, default 100. Cooldown is nonce spacing since the last approval, default off. Sender quota epochs are nonce windows, `epoch = txNonce / epochLength` with `epochLength` counted in sender transactions. Sender quota reconfiguration preserves recorded spend and carries it into the epoch of the sender's next approval. See [ADR 0003](docs/adr/0003-deterministic-nonce-policy.md) for the full semantics, including what nonce-based limits do not promise: a voucher can stay valid across wall-clock time if the sender nonce does not move, and a funded sender can advance its own nonce at its own cost to leave a cooldown or enter a fresh epoch.
- The constructor takes the SponsorRegistry address first. On Atlantic that is `0x6971878d08a820dcd2ac83a879752788ade4f6c5`. Owner-only vault wrappers cover the full registry path: `setVaultMaxGasPrice`, `fundAndLock`, `requestVaultExit` for the full locked balance, `claimVaultExit` after the registry delay with proceeds forwarded to the owner, plus `lockedBalance` and `vaultStatus` reads. `withdrawPool` still moves native balance held by the contract itself and cannot touch locked vault funds.
- All issuers for a policy share its stateful nonce namespace, including after issuer rotation.
- Writes persist only on a canonical true return. A false return rolls the `willPay` frame back, so denial events never persist on the protocol path. They exist for direct calls and local testing. Use `preview`, called from the sender address, to read a denial reason off-chain. Approved writes persist even if the target call later reverts, which is why the preflight guard matters.
- The owner can pause sponsorship and pool withdrawals. Changing owners requires acceptance by the nominee. Upgrade by redeploying and issuing vouchers for the new policy address.

## Policy modes

| | Mode A, stateful | Mode B, stateless |
| --- | --- | --- |
| Caller | Must equal `ctx.sender`, as the node calls it | Must equal `ctx.sender`, as the node calls it |
| Nonce | The policy consumes the voucher nonce globally at approval | The signed voucher nonce must match `ctx.nonce`, the sender transaction nonce |
| Accounting | Approval debits the sender wei budget and records cooldown | The issuer must enforce aggregate budgets and cooldown when issuing vouchers |
| Decision | Boolean. Approval event persists, denial frame rolls back | Boolean, including under `staticcall`, with no writes or logs |

Use `preview` to read the decision and reason for a prospective protocol call in either mode. Call it with `from` set to `ctx.sender` to simulate the protocol path. Mode is fixed per deployment. The default gas cap, value cap, and budgets are zero until configured. The maximum voucher nonce window defaults to 100 sender nonces. `remainingQuotaAt(sender, txNonce)` reads quota for a prospective transaction. `remainingQuota(sender)` reads the last recorded epoch and does not roll forward on its own.

## Verified interface and limits

- **VERIFIED from the organiser starter kit** The context fields, `Call` struct, Boolean return, and selector `0x1e0cf379` in the [PaymentContext adapter](contracts/interfaces/IPaymentContext.sol), plus the call semantics: node calls as recovered sender, writes persist only on true, approved writes survive a target revert, reserve is `gasLimit * maxFeePerGas` upfront, declined transactions land with status 0x0 at sender cost.
- **DEPLOYED** Atlantic sponsor `0x1d4187b6562bf007821Fd91f0d0092CcB727C27f`, deployment transaction `0xf99ee16958b53032d0b688381b5d31380c6499298ef005534e96867ddb67c036`, `setVaultMaxGasPrice(10 gwei)` transaction `0x6b876b228caa62d297c811c4d7635ddc7e4ce4f0b9229f16d048794767bf6289`, cap read back as 10000000000 wei from both `vaultStatus` and the registry. Pharos then locked 205 PROS (lock transaction `0xbb7d2c8e1d4a548f8006cd739d047b7acf72b64965032fe000c1d458a30daa93`), the sponsor was configured (allowlist, caps, sender quotas) and Storm A1 to A13 passed against it on Atlantic; see `evidence/atlantic-funded/STORM_REPORT.md`. This deployment replaced `0xAcCC37ECfAe8dDc5f3bce82953be8a18938c1A39`, whose shared `_poolSpent` write serialised parallel transactions. Atlantic ChallengeSponsor evidence exists separately in `evidence/atlantic/`.
- Mode B still depends on the protocol consuming the sender transaction nonce for single-use execution. Repeated evaluations of a valid Mode B context can approve. Mode A is the recommended deployment because quota and nonce consumption are enforced on-chain.
- The reference app mock accepts a positive integer and reverts on zero. That models the documented revert trigger for local tests.
- The voucher carries `expiryNonce`, not a timestamp. The policy checks it against the context nonce and the configured window at evaluation. The issuer issues against the sender's current nonce and owns issuance timing. A zero `maxFeePerGas` debits zero wei, since the sponsor reserve is zero, and still consumes the voucher in Mode A.
- `effectivePriorityFeePerGas` is not used by the policy. The reserve cap is `maxFeePerGas`, so the priority fee cannot raise sponsor cost above the debit.

See the [local policy design decision](docs/adr/0001-local-policy.md), the [real interface decision](docs/adr/0002-real-pharos-interface.md), the [deterministic nonce policy decision](docs/adr/0003-deterministic-nonce-policy.md), the [no shared pool slot decision](docs/adr/0004-no-shared-pool-slot.md), and the [verification log](MUSE-STATUS.md). Lightkeeper is available under the [MIT licence](LICENSE).

## Phase 2 tooling

The TypeScript tooling wraps the policy: a voucher issuer, a preflight guard, the Storm Suite attack harness, an attribution reconciler, snapshots, and a zero-balance agent demo. It runs locally against Anvil with a mock SponsorRegistry. The local deployment sets the vault gas-price cap and locks 0.1 ether in the mock, mirroring the Atlantic deploy order.

Install and check:

```sh
export PATH="$HOME/.foundry/bin:$HOME/.local/bin:$PATH"
npm install
forge build
npm run typecheck
npm run test:ts
forge test
```

Run the Storm Suite locally. It starts its own Anvil instance with chain ID 688689, because the policy checks the chain ID and the voucher domain binds it, deploys the policy and mocks, runs attacks A1 to A13 with real-shaped contexts submitted from each sender, runs the Account B control, and writes the evidence package. Local quotas are wei at a 1 gwei max fee:

```sh
npm run storm
```

Run the zero-balance agent demo locally:

```sh
npm run demo
```

Other tools:

```sh
# Issue a voucher. The issuer key comes only from the environment.
# Expiry is a sender nonce: pass the sender's current transaction nonce
# and how many sender nonces the voucher stays valid for.
ISSUER_PRIVATE_KEY=0x... npm run issue-voucher -- \
  --policy 0x... --sender 0x... --target 0x... --selector 0x55241077 \
  --value-cap 0 --gas-cap 60000 --nonce 1001 --sender-nonce 42 \
  --validity-nonces 50 --policy-id 0x... --sender-quota 400000 \
  --max-value-cap 0 --max-gas-cap 80000

# Preflight a sponsored call before submitting. Exit code 2 means blocked.
RPC_URL=https://atlantic.dplabs-internal.com POLICY_ADDRESS=0x... \
  npm run preflight -- --sender 0x... --target 0x... \
  --data 0x... --payer-data 0x... --gas-limit 50000 --nonce 1001 \
  --max-fee-per-gas 1000000000

# Snapshot balances, nonces, and quotas for accounts A, B, and C.
RPC_URL=https://atlantic.dplabs-internal.com POLICY_ADDRESS=0x... \
  ACCOUNT_A=0x... ACCOUNT_B=0x... ACCOUNT_C=0x... npm run snapshot

# Reconcile fee attribution for transaction hashes.
RPC_URL=https://atlantic.dplabs-internal.com POLICY_ADDRESS=0x... \
  npm run reconcile -- 0xhash1 0xhash2
```

### What the local evidence proves, and what it does not

The files in `evidence/` are labelled LOCAL. They come from a local Anvil chain whose chain ID mirrors Atlantic. Contexts use the real PaymentContext shape and `willPay` is submitted from each sender account, as the node calls it. Approval and execution are still separate local transactions, because there is no local type 0x53 path, and local fees are paid by the submitting accounts rather than a sponsor.

The local run proves the policy logic, voucher encoding, denial ordering, wei quota accounting, preflight blocking, and attribution maths against the real interface shape. It does not prove Atlantic settlement. Atlantic ChallengeSponsor evidence exists separately and its hashes will be added by the coordinator. Local transaction hashes have no Atlantic explorer pages, so the evidence carries no explorer links rather than fake ones.

### Tooling layout

- `src/chain.ts` Atlantic configuration, RPC pacing inside the published limits, local chain mode.
- `src/voucher.ts` EIP-712 voucher hashing, payerData encoding, and the issuer with allowlist, cap, expiryNonce window, and issuance quota checks.
- `src/preflight.ts` simulation guard. It blocks predicted reverts before submission so quota is not burned. Bypassing it requires an explicit `bypassPreflight: true`.
- `src/reconcile.ts` fee attribution from receipts, policy events, claimed payer, and balance deltas. Conflicting evidence is marked AMBIGUOUS, never guessed.
- `src/report.ts` attack matrix and evidence package writers.
- `src/local.ts` local Anvil deployment with a mock SponsorRegistry and sender-submitted willPay harness, shared by Storm and the demo.
- `scripts/attacks/` attacks A1 to A13, grouped by identity, binding, abuse, and attribution.
