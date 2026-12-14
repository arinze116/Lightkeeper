# ADR 0002. Real Pharos interface adaptation

Status: Accepted, 2026-12-13. Supersedes the interface assumptions in ADR 0001. The time-based expiry, cooldown, and budget epochs described here are superseded by ADR 0003, which moves them to sender nonces for determinism and adds the SponsorRegistry vault wrappers. The pool ceiling in decisions 3 and 4 is superseded by ADR 0004, which removes the shared pool counter and the ceiling.

The organiser starter kit `ISponsor.sol`, Atlantic v0.19.0, published the real sponsored transaction interface. `PaymentContext` carries `chainId`, `sender`, `nonce`, `gasLimit`, `maxFeePerGas`, `effectivePriorityFeePerGas`, `calls`, and `payerData`. Each `Call` carries `to`, `value`, and `data`. `willPay` returns bool, selector `0x1e0cf379`, pinned by a Solidity test and a TypeScript test.

Semantics from the kit drive four decisions:

1. The node calls `willPay` as the recovered sender. The configured protocol caller from Phase 1 is removed. Both modes require `msg.sender == ctx.sender`. A direct caller naming someone else denies with `CALLER_MISMATCH` before any state can move, so it cannot burn a victim quota or consume a victim voucher. `preview` applies the same rule, so callers simulate the protocol path by calling from the sender address.
2. Sponsorship covers exactly one call. Target, selector, and value come from `ctx.calls[0]`. Zero calls or a batch deny with `BATCH_NOT_ALLOWED`. Call data shorter than four bytes denies with `SELECTOR_NOT_ALLOWED`.
3. Quotas and the pool ceiling are denominated in wei. Approval debits the upfront reserve `gasLimit * maxFeePerGas`, matching the protocol reserve. The multiplication saturates at the uint256 maximum so a hostile fee denies instead of overflowing into a revert. The voucher `gasCap` stays in gas units and still bounds `ctx.gasLimit`.
4. `ctx.chainId` must equal 688689, denying with `WRONG_CHAIN` otherwise. Denial check order keeps PRD Appendix 18, with the structural checks after the circuit breaker and pool ceiling and before voucher decoding. Existing denial code numbers are unchanged; the three new codes are appended.

Writes persist only on a canonical true return, so denial events never persist on the protocol path. They remain for direct calls and local testing, and `preview` is the off-chain reason source. Approved writes persist even if the target reverts, so quota debit at approval is the correct accounting and the preflight guard stays necessary.

Mode A remains the recommended deployment. Mode B still depends on protocol transaction nonce consumption for single-use execution.

Deployment to Atlantic is pending the Track 1 funding decision on Thursday 17 December 2026. Atlantic ChallengeSponsor evidence exists separately and its hashes will be added by the coordinator.
