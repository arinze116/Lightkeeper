# Lightkeeper modules

| Rule | Owner | Contract |
| --- | --- | --- |
| R-CONTEXT | `IPaymentContext` | The assumed protocol ABI maps into normalized policy data. Only the adapter interprets the raw fields. |
| R-VOUCHER | `VoucherLib` and policy | Malformed vouchers deny without reverting. The configured issuer signs over the fixed Atlantic domain and the policy verifies its instance ID. |
| R-ORDER | `HardenedPolicy` | Apply Appendix 18 in order. A denial changes no accounting and a stateful protocol approval debits both budgets exactly once. |
| R-BINDING | `HardenedPolicy` | Approval requires the signed sender, target and selector, policy and voucher caps, and a current voucher. |
| R-REPLAY | `HardenedPolicy` | Only the configured protocol caller can consume a stateful nonce. Stateless evaluations make no writes and bind to the assumed protocol transaction nonce. |
| R-BUDGET | `HardenedPolicy` | The transaction gas limit must fit sender and pool budgets. Cooldown and pause take effect before any debit. |
| R-ADMIN | `HardenedPolicy` | The owner alone configures policy and withdraws the pool. Ownership requires acceptance by the nominated address, and pause disables withdrawals. |
