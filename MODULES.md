# Lightkeeper modules

| Rule | Owner | Contract |
| --- | --- | --- |
| R-CONTEXT | `IPaymentContext` | The real protocol ABI maps into normalized policy data. Only the adapter interprets the raw fields. Exactly one call, caller equals sender, chainId 688689. |
| R-VOUCHER | `VoucherLib` and policy | Malformed vouchers deny without reverting. The configured issuer signs over the fixed Atlantic domain and the policy verifies its instance ID. |
| R-ORDER | `HardenedPolicy` | Apply Appendix 18 in order. A denial changes no accounting and a stateful protocol approval debits both budgets exactly once. |
| R-BINDING | `HardenedPolicy` | Approval requires the signed sender, target and selector, policy and voucher caps, and a current voucher. |
| R-REPLAY | `HardenedPolicy` | Only a caller equal to the context sender can consume a stateful nonce. Stateless evaluations make no writes and bind the voucher nonce to the transaction nonce. |
| R-BUDGET | `HardenedPolicy` | The wei reserve, gasLimit times maxFeePerGas, must fit sender and pool budgets. Cooldown and pause take effect before any debit. |
| R-ADMIN | `HardenedPolicy` | The owner alone configures policy and withdraws the pool. Ownership requires acceptance by the nominated address, and pause disables withdrawals. |
