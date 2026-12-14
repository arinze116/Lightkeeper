# ADR 0004. No shared pool slot in willPay

Status: Accepted, 2026-12-14. Supersedes the pool ceiling parts of
ADR 0001, ADR 0002, and ADR 0003.

## Why

The first Atlantic deployment ran in Mode.Stateful and wrote a global
`_poolSpent` counter on every approval. Pharos runs transactions in
parallel, and one storage slot written by every sender forces the
scheduler to serialise every transaction through the sponsor. The
organiser flagged this as the remaining blocker before locking Track 1
funding and offered two fixes: remove the shared write and aggregate
pool totals off-chain from `Approved` events, or shard the counter
across buckets by sender.

## Decision

Remove the shared write, and remove the on-chain pool ceiling with it.
Sharding would narrow the conflict but keep it for senders in the same
bucket, and it adds code to audit. Removing only the write while
keeping the ceiling check would leave a check reading a value that
never moves, which would silently disable the ceiling. That is not
shipped.

Removed from the contract, interface, TypeScript ABI, local harness,
snapshot, preflight denial mapping, Storm Suite, and tests:

- `_poolSpent` and `_poolLimit` storage.
- `setPoolCeiling`, `poolCeiling`, and `remainingPoolQuota`.
- The `PoolCeilingUpdated` event.
- The `POOL_CEILING` denial reason and its check in `_evaluate`.

An approval now writes only slots keyed by its sender (the sender
budget and last-approval record) and by its voucher nonce
(`usedNonces`). Approvals for different senders write disjoint slot
sets, which a Forge test proves with the storage access cheatcodes,
and Storm A13 proves concurrently: two senders with one slot of quota
each both approve, each debits only its own budget to zero, and the
off-chain pool total from `Approved` event debits equals the sum.

Per-sender quota, cooldown, voucher expiry, allowlists, caps, replay,
caller, chain, and batch enforcement are unchanged. Denial still
returns false and never reverts on bad input. The `willPay` selector
is still `0x1e0cf379`.

## Honest trade-off

There is no on-chain aggregate ceiling across senders any more. The
pool total is an off-chain figure: sum the `debitWei` field of
`Approved` events. An operator who wants a hard aggregate stop must
watch that total off-chain and pause, stop issuing vouchers, or lower
sender quotas. The sum of configured sender quotas is the practical
bound on approval reserves in an epoch, so size sender quotas as the
budget. The registry vault balance and the gas-price cap still bound
what the sponsor can actually pay.

Denial reason numbers changed. `POOL_CEILING` sat at position 2, so
every reason after `PAUSED` shifted down by one compared with the
first Atlantic deployment. `DenialCodes.sol` and the TypeScript
`DENIAL_REASONS` list in `src/abi.ts` match each other. Evidence
written before 2026-12-14 uses the old numbering.

## Deploy sequence

Unchanged from ADR 0003, minus the pool ceiling step: deploy, pause,
configure allowlist, call caps, sender quotas, and the voucher nonce
window if needed, set the vault gas-price cap, fund and lock when
funding lands, check `vaultStatus`, unpause.
