# Lightkeeper system

Lightkeeper is a Solidity policy for operators who sponsor transactions for agents and dApps on Pharos Atlantic. The operator configures an issuer, allowed calls, and wei budgets. It implements the real Pharos `willPay(PaymentContext)` interface from the organiser starter kit, selector `0x1e0cf379`. A view returns the decision and its reason. Atlantic deployment is pending the Track 1 funding decision on Thursday 17 December 2026.

| Intake item | Phase 1 answer |
| --- | --- |
| Users and traffic | Operator and sponsored sender are the intended roles. User counts, request rates, read/write split, and data growth are unknown. Phase 1 has local tests and no production traffic measurements. |
| Inputs and outputs | A real PaymentContext with exactly one call and a signed voucher in payerData produce an approval or a denial. Stateful approvals debit wei budgets by gasLimit times maxFeePerGas and consume the voucher nonce. |
| Data that must be correct | Issuer authorization, caller equals sender, nonce consumption, sender and pool wei budgets, and owner access to policy configuration and funds. |
| External dependencies | The EVM signature-recovery precompile is the only external call in `willPay`. Protocol ABI and call semantics are verified from the organiser starter kit, Atlantic v0.19.0. |
| Recovery | Policies are redeployed for upgrades. Production recovery objectives are unknown. |

The policy targets FR-1 through FR-16 and the order in Appendix 18. Sender and pool budgets use the same epoch accounting. [Module rules](MODULES.md), [the stack and accounting decision](docs/adr/0001-local-policy.md), and [the real interface decision](docs/adr/0002-real-pharos-interface.md) describe the boundaries.
