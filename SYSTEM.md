# Lightkeeper system

Lightkeeper is a Solidity policy for operators who sponsor transactions for agents and dApps on Pharos Atlantic. The operator configures an issuer, allowed calls, and wei budgets. It implements the real Pharos `willPay(PaymentContext)` interface from the organiser starter kit, selector `0x1e0cf379`. A view returns the decision and its reason. Deployed on Atlantic at 0x1d4187b6562bf007821Fd91f0d0092CcB727C27f with the 10 gwei vault gas-price cap set and locked balance 0. Remaining sequence: configure allowlist and sender quotas, lock funds once Track 1 funding lands, then issue vouchers.

| Intake item | Phase 1 answer |
| --- | --- |
| Users and traffic | Operator and sponsored sender are the intended roles. User counts, request rates, read/write split, and data growth are unknown. Phase 1 has local tests and no production traffic measurements. |
| Inputs and outputs | A real PaymentContext with exactly one call and a signed voucher in payerData produce an approval or a denial. Stateful approvals debit the sender wei budget by gasLimit times maxFeePerGas and consume the voucher nonce. |
| Data that must be correct | Issuer authorization, caller equals sender, nonce consumption, sender wei budgets, and owner access to policy configuration and funds. |
| External dependencies | The EVM signature-recovery precompile is the only external call in `willPay`, which reads no block timestamp, number, or hash. The SponsorRegistry is called only from owner-only vault wrappers. Protocol ABI, registry signatures, and call semantics are verified from the organiser starter kit, Atlantic v0.19.0. |
| Recovery | Policies are redeployed for upgrades. Production recovery objectives are unknown. |

The policy targets FR-1 through FR-16 and the order in Appendix 18. Sender budgets use sender-nonce epoch accounting. There is no shared pool counter or on-chain pool ceiling, so approvals for different senders write disjoint storage slots and pool totals are aggregated off-chain from Approved events. [Module rules](MODULES.md), [the stack and accounting decision](docs/adr/0001-local-policy.md), and [the real interface decision](docs/adr/0002-real-pharos-interface.md), and [the deterministic nonce policy decision](docs/adr/0003-deterministic-nonce-policy.md), and [the no shared pool slot decision](docs/adr/0004-no-shared-pool-slot.md) describe the boundaries.
