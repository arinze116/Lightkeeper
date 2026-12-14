# Lightkeeper modules

| Rule | Owner | Contract |
| --- | --- | --- |
| R-CONTEXT | `IPaymentContext` | The real protocol ABI maps into normalized policy data. Only the adapter interprets the raw fields. Exactly one call, caller equals sender, chainId 688689. |
| R-VOUCHER | `VoucherLib` and policy | Malformed vouchers deny without reverting. The configured issuer signs over the fixed Atlantic domain and the policy verifies its instance ID. |
| R-ORDER | `HardenedPolicy` | Apply Appendix 18 in order. A denial changes no accounting and a stateful protocol approval debits the sender budget exactly once. |
| R-BINDING | `HardenedPolicy` | Approval requires the signed sender, target and selector, policy and voucher caps, and a current voucher. |
| R-REPLAY | `HardenedPolicy` | Only a caller equal to the context sender can consume a stateful nonce. Stateless evaluations make no writes and bind the voucher nonce to the transaction nonce. |
| R-BUDGET | `HardenedPolicy` | The wei reserve, gasLimit times maxFeePerGas, must fit the sender nonce-epoch budget. There is no shared pool counter or on-chain pool ceiling, so approvals for different senders write disjoint storage slots. Pool totals are aggregated off-chain from Approved events. Cooldown is nonce spacing. Pause and cooldown take effect before any debit. `willPay` reads no block timestamp, number, or hash and makes no external calls. |
| R-ADMIN | `HardenedPolicy` | The owner alone configures policy, withdraws the contract balance, and runs the SponsorRegistry vault wrappers: gas-price cap, fund and lock, full exit request, and claim to the owner. Ownership requires acceptance by the nominated address, and pause disables pool withdrawals but not the vault exit. |
