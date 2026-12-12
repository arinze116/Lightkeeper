# Lightkeeper

Lightkeeper is a `willPay` policy for Pharos Atlantic sponsored transactions. It checks issuer-signed vouchers, restricts which calls it can sponsor, and limits the gas each sender and the pool can reserve. This release implements the Phase 1 policy and its local Foundry tests.

## Build and test locally

Use Foundry v1.9.0. The Foundry configuration pins Solidity to 0.8.28 and the EVM target to Paris. Add the Foundry bin directory to your PATH if needed.

```sh
export PATH="$HOME/.foundry/bin:$PATH"
forge build
forge test
```

With the compiler cached, `forge build --offline` and `forge test --offline` also work. The tests create throwaway signing wallets in the local EVM. Build and test require no RPC endpoint, funded account, or JavaScript installation. The npm lockfile pins TypeScript for the planned tooling and viem for EIP-712 data and Pharos transaction tooling.

## Threat model

- A voucher is valid for its signed sender, target, and selector, under both the signed and configured value and gas caps. The EIP-712 domain binds it to the policy address and Atlantic chain ID 688689.
- Inside an ABI-valid context, malformed voucher bytes, expired vouchers, and unauthorized calls return a denial. Solidity validates the outer tuple before the policy runs. [PRD Appendix 18](docs/PRD.md#18-appendix-denial-check-order) fixes the order, with pause and the pool ceiling first and sender quota last.
- The policy keeps separate gas budgets for each sender and the pool. A stateful approval reserves the transaction gas limit in both budgets. Epochs align to multiples of their configured lengths. Configuration changes carry current spend into the new epoch schedule.
- Direct calls cannot consume a stateful voucher without the configured protocol caller. All issuers for a policy share its stateful nonce namespace, including after issuer rotation.
- The owner can pause sponsorship and pool withdrawals. Changing owners requires acceptance by the nominee. Upgrade by redeploying and issuing vouchers for the new policy address.

## Policy modes

| | Mode A, stateful | Mode B, stateless |
| --- | --- | --- |
| Caller | The configured protocol caller | Any caller can evaluate the same signed context |
| Nonce | The policy consumes the voucher nonce globally at approval | The signed nonce must match the sender's transaction nonce in the context |
| Accounting | Approval debits both budgets and records cooldown | The issuer must enforce aggregate budgets and cooldown when issuing vouchers |
| Decision | Boolean, with approval or denial events | Boolean, including under `staticcall` |

Use `preview` to read the decision and reason for a prospective protocol call in either mode. Mode and protocol caller are fixed per deployment. The default gas cap, value cap, and budgets are zero until configured. The maximum remaining voucher lifetime defaults to ten minutes.

## Assumptions and limits

- **ASSUMPTION** The Pharos context has the eight fields and the Boolean return modeled in the [PaymentContext adapter](contracts/interfaces/IPaymentContext.sol). The adapter normalizes the call fields and keeps the voucher bytes in calldata. Budgets use gas units. The assumed gas price is available for later fee accounting.
- **ASSUMPTION** In Mode A, Pharos supplies an identifiable caller and permits approval writes to persist. In Mode B, Pharos authenticates the sender and transaction nonce and enforces nonce consumption. Repeated evaluations of a valid Mode B context can approve. Single-use execution depends on those protocol guarantees.
- **ASSUMPTION** The reference app accepts a positive integer and reverts on zero. The mock models that rule. Execution, settlement, and quota behavior after an application revert await Phase 0 discovery.
- **UNVERIFIED** The Atlantic ABI, call semantics, account activation, reference app address, quota amounts, and fee attribution. The local tests exercise the Solidity policy and the assumed adapter.
- The voucher carries expiry as its sole timestamp. The policy checks the remaining expiry window at evaluation. The issuer is responsible for the original lifetime. The policy evaluates metadata before execution. Target call success and fee settlement depend on the protocol and application.

See the [local policy design decision](docs/adr/0001-local-policy.md) and [verification log](MUSE-STATUS.md). Lightkeeper is available under the [MIT licence](LICENSE).
