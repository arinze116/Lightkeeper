# ADR 0003. Deterministic nonce policy and SponsorRegistry vault wrappers

Status: Accepted, 2026-12-14. Supersedes the time-based parts of ADR 0001
and ADR 0002. The pool ceiling decision below is superseded by ADR 0004,
which removes the shared pool counter and the on-chain ceiling. Denial
reason numbers after PAUSED shifted down by one with that removal.

## Why

The organiser starter kit, docs/SPONSOR_POLICY_NOTES.md, requires
`willPay` to stay deterministic: do not read `block.timestamp`,
`block.number`, or `blockhash`, and do not make external calls, so every
node reaches the same decision. The previous policy read `block.timestamp`
for voucher expiry, cooldown, and budget epochs. Code Cao's Track 1
checklist also requires the full SponsorRegistry exit path:
`setVaultMaxGasPrice`, deterministic `willPay`, and withdraw and claim
wrappers.

Everything the clock used to measure is now measured in sender nonces,
which arrive inside the signed `PaymentContext`. No file under
`contracts/` reads block timestamp, number, or hash. The only block value
read is `block.chainid`. Registry calls happen only in owner-only vault
wrappers, never in `willPay`. A forge test moves time and block number
and checks the decision does not change, and another approves through a
policy whose registry address has no code, which would revert if
`willPay` called it.

## Decisions

1. Voucher expiry is `expiryNonce`, a sender nonce. The voucher denies
   `EXPIRED` when the context nonce passes `expiryNonce`, or when
   `expiryNonce` sits more than `maxVoucherNonceWindow` ahead of the
   context nonce. The window defaults to 100 nonces and the owner can
   change it with `setMaxVoucherNonceWindow`. The EIP-712 type string
   changed with the field name, so old vouchers do not verify against a
   policy built from this code. The issuer takes the sender nonce it
   issues against and refuses an `expiryNonce` behind it or beyond the
   window. Preflight compares `expiryNonce` with the context nonce.
2. Cooldown is sender-nonce spacing, default 0, which disables it. After
   an approval at context nonce N, the next approval for that sender
   needs a context nonce above N plus the cooldown, so that many sender
   transactions pass in between. A context nonce at or below N also
   denies `COOLDOWN`. Stateless mode records no approvals, so cooldown
   cannot trigger there and the issuer owns it, as before.
3. Sender quota epochs are nonce windows. The epoch of a transaction is
   `txNonce / epochLength`, with `epochLength` counted in sender
   transactions. Evaluation and debit use the context nonce.
   `remainingQuotaAt(sender, txNonce)` is the prospective read preflight
   uses. `remainingQuota(sender)` returns the remaining quota in the
   sender's last recorded epoch and does not roll forward by itself,
   because the contract cannot know the sender's current nonce.
   `remainingQuotaAt` is only meaningful for the current or a future
   nonce. The contract stores one epoch, so a nonce in an older epoch
   reads as a fresh epoch.
4. Owner reconfiguration preserves spend. `setSenderQuota` cannot know
   the sender's current nonce, so the recorded spend is carried forward:
   it applies to every preview until the next approval anchors it into
   that approval's epoch, and only then does epoch rollover reset it
   again. Raising a limit never quietly refunds spend. The cost is that
   reconfiguring after an epoch has already rolled over, but before the
   sender's next approval, carries the old spend into the new epoch.
   Reconfigure with that in mind.
5. Superseded by ADR 0004. This decision originally made the pool
   ceiling cumulative over the policy lifetime, gated by a global
   `_poolSpent` counter written on every approval. That shared slot
   serialises parallel transactions, so the counter, the ceiling, and
   the `POOL_CEILING` denial were removed. Pool totals are aggregated
   off-chain from `Approved` events.
6. The constructor takes the SponsorRegistry first:
   `HardenedPolicy(address registry, address initialOwner, address
   initialIssuer, bytes32 policyId, Mode policyMode)`. A zero registry
   reverts `InvalidRegistry`. On Atlantic the registry is
   `0x6971878d08a820dcd2ac83a879752788ade4f6c5`. The interface in
   `contracts/interfaces/ISponsorRegistry.sol` matches the kit
   signatures.
7. Vault wrappers mirror the organiser ChallengeSponsor pattern and are
   owner only. `setVaultMaxGasPrice` forwards to `registry.setMaxGasPrice`
   and comes before funding, because raising the cap raises the registry
   water level. `fundAndLock` locks `msg.value` with `lockFor`.
   `requestVaultExit` withdraws the full locked balance, which is the
   only exit the registry allows, and sponsorship stops while it is
   pending. `claimVaultExit` claims after the registry delay and
   forwards the whole contract balance to the owner, including any
   balance the contract already held, matching ChallengeSponsor claim
   and sweep behaviour. If that forward fails, the claim reverts and the
   exit stays claimable. `lockedBalance` and `vaultStatus` read the
   vault state. `withdrawPool` still moves native balance held by the
   contract itself. It cannot touch locked vault funds, and pause still
   blocks it. Pause does not block the vault exit path.
8. The local mock registry counts its withdraw delay on a synthetic
   block counter advanced with `advanceBlocks`, not on the chain block
   number. That keeps the determinism grep over `contracts/` clean. The
   real registry counts real blocks, 256 on Atlantic. Wrapper behaviour
   under test is the same either way.

## Honest semantics changes

Nonce-based limits bound sponsored approvals per sender transaction
count, not per unit of time.

- A voucher can stay valid across wall-clock time if the sender nonce
  does not move. The window bounds how many sender transactions it can
  span, not how long it lives. Issuance timing is the issuer's job, and
  the issuer should not sign far ahead of use.
- A funded sender can advance its own nonce with self-paid transactions
  to leave a cooldown or enter a fresh quota epoch sooner. Those
  transactions cost the sender its own gas. A zero-balance sender cannot
  do this, which is the case sponsorship exists for. Cooldown and quota
  epochs are rate limits on sponsored approvals, not proof of elapsed
  time.
- Sender quota resets after `epochLength` sender transactions of any
  kind, sponsored or not. Size `epochLength` for the sender's expected
  transaction rate. An epoch length of 1000 means the quota covers each
  block of 1000 sender transactions.
- There is no on-chain aggregate ceiling across senders. Watch the
  off-chain pool total from `Approved` events and pause, stop issuing
  vouchers, or lower sender quotas to stop aggregate spend. See
  ADR 0004.
- The policy does not deploy paused, unlike ChallengeSponsor. Budgets
  and caps start at zero, so a positive reserve denies until configured.
  The deploy sequence in the README pauses first, then configures, then
  sets the vault cap, funds, and unpauses.

## Deploy sequence

1. Deploy with the Atlantic registry address, owner, issuer, policy ID,
   and mode.
2. `setPaused(true)`, then configure allowlist, call caps, sender
   quotas, and the voucher nonce window if the default 100 does not
   fit.
3. `setVaultMaxGasPrice` with the intended cap, for example 10 gwei.
   Note the water level: at a 10 gwei cap the kit puts it at about
   200 PROS locked.
4. `fundAndLock` with the vault funding once Track 1 funding lands.
5. Check `vaultStatus`, then `setPaused(false)` and issue vouchers
   against each sender's current nonce.
