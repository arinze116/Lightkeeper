# Lightkeeper system

Phase 1 is a local Solidity policy for operators who sponsor transactions for agents and dApps. The operator configures an issuer, allowed calls, and gas budgets. The assumed Pharos interface supplies a payment context and receives a Boolean decision. A local view returns the decision and its reason.

| Intake item | Phase 1 answer |
| --- | --- |
| Users and traffic | Operator and sponsored sender are the intended roles. User counts, request rates, read/write split, and data growth are unknown. Phase 1 has local tests and no production traffic measurements. |
| Inputs and outputs | An assumed payment context and signed voucher produce an approval or a denial. Stateful approvals update budgets and consume the voucher nonce. |
| Data that must be correct | Issuer authorization, nonce consumption, sender and pool gas budgets, and owner access to policy configuration and funds. |
| External dependencies | The EVM signature-recovery precompile is the only external call in `willPay`. Protocol ABI and execution semantics are assumptions until discovery. |
| Recovery | Policies are redeployed for upgrades. Production recovery objectives are unknown. |

The policy targets FR-1 through FR-16 and the order in Appendix 18. Sender and pool budgets use the same epoch accounting. [Module rules](MODULES.md) and [the stack and accounting decision](docs/adr/0001-local-policy.md) describe the Phase 1 boundaries.
