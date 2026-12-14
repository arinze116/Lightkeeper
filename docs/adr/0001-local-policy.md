# ADR 0001. Local policy stack and accounting

Status: Accepted for Phase 1. Interface assumptions superseded by ADR 0002. Time-based epochs and expiry superseded by ADR 0003. Pool budget accounting superseded by ADR 0004.

The PRD selects Solidity and Foundry for the EVM contract and tests, and TypeScript with viem for the tooling scaffold. Phase 1 uses the locally installed Forge and pins Solidity 0.8.28. The Solidity code and tests have no package dependencies. The npm lockfile pins the TypeScript and viem scaffold. The Paris EVM target keeps the local build independent of later EVM opcode support while Pharos compatibility is unknown.

The adapter exposes the assumed protocol ABI and hands normalized fields and the voucher bytes to the policy. A transaction reserves its requested `gasLimit` in both gas budgets. The signed `gasCap` authorizes that limit up to a maximum. Using the transaction gas limit gives an upper bound on the gas used by that transaction and lets the pool check run before voucher decoding. Epochs align to multiples of the configured length. Editing a budget carries spend from the current epoch into the new schedule. Lowering the limit below spend leaves zero available until the limit rises or the epoch rolls over.

One policy evaluation serves both modes. Stateful mode requires a configured protocol caller. Approval debits both budgets and consumes the issuer's globally scoped voucher nonce atomically. The transaction nonce remains available to the protocol. Stateless mode binds the signed nonce to the sender's transaction nonce and leaves accounting and cooldown enforcement to the issuer. The protocol must authenticate the sender and nonce and prevent reuse of the transaction nonce for single-use execution. Stateless calls leave storage and logs untouched. The mode and caller are fixed at construction so switching modes cannot bypass previously consumed nonces.

The PaymentContext fields, `willPay` execution semantics, and EVM support will be reviewed when the Pharos Quickstart is available.
