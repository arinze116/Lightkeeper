# Storm Suite attack matrix (LOCAL)

Generated: 2026-12-13T17:23:51.931Z
Chain ID: 688689
RPC: http://127.0.0.1:8546
Policy: 0x9fe46736679d2d9a65f0992f2272de9f3c7fa6e0
Reference app: 0x5fbdb2315678afecb367f032d93f642f64180aa3

LOCAL evidence from a local Anvil chain whose chain ID mirrors Atlantic. This is not Atlantic Testnet evidence. Contexts use the real PaymentContext shape and willPay is submitted from each sender, as the node calls it. Approval and execution are separate local transactions and local fees are paid by the submitting accounts, not a sponsor. Real boundary evidence needs the Atlantic run.

| ID | Attack | Verdict | Denial reason | Quota A before to after | Quota B before to after | Transactions |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | Identity spoof | PASS | SENDER_MISMATCH | 400000000000000 to 400000000000000 | 250000000000000 to 250000000000000 | 1 |
| A2 | Voucher replay | PASS | REPLAY | 400000000000000 to 350000000000000 | 250000000000000 to 250000000000000 | 3 |
| A3 | Expired voucher | PASS | EXPIRED | 350000000000000 to 350000000000000 | 250000000000000 to 250000000000000 | 1 |
| A4 | Target swap | PASS | TARGET_NOT_ALLOWED | 350000000000000 to 350000000000000 | 250000000000000 to 250000000000000 | 1 |
| A5 | Selector swap | PASS | SELECTOR_NOT_ALLOWED | 350000000000000 to 350000000000000 | 250000000000000 to 250000000000000 | 1 |
| A6 | Value over cap | PASS | VALUE_OVER_CAP | 350000000000000 to 350000000000000 | 250000000000000 to 250000000000000 | 1 |
| A7 | Gas over cap | PASS | GAS_OVER_CAP | 350000000000000 to 350000000000000 | 250000000000000 to 250000000000000 | 1 |
| A8 | Direct willPay quota burn | PASS | CALLER_MISMATCH | 350000000000000 to 350000000000000 | 250000000000000 to 250000000000000 | 1 |
| A9 | Revert burn accounting | PASS | - | 350000000000000 to 300000000000000 | 250000000000000 to 250000000000000 | 2 |
| A10 | Quota exhaustion isolation | PASS | QUOTA_EXHAUSTED | 300000000000000 to 0 | 250000000000000 to 200000000000000 | 9 |
| A11 | Interleaved attribution | PASS | QUOTA_EXHAUSTED | 0 to 0 | 200000000000000 to 150000000000000 | 5 |
| A12 | Unauthorised account | PASS | BAD_VOUCHER, BAD_VOUCHER, BAD_VOUCHER, CALLER_MISMATCH | 0 to 0 | 150000000000000 to 150000000000000 | 4 |
| A13 | Concurrent last-slot race (bonus) | PASS | POOL_CEILING | 0 to 0 | 150000000000000 to 150000000000000 | 2 |

## A1 Identity spoof: PASS

Threat: Account C presents a voucher issued for A, claiming A's identity through payerData.

Expected: Denied with SENDER_MISMATCH. A and B quotas unchanged.

Observed: willPay denied with reason SENDER_MISMATCH.

Denial reason: SENDER_MISMATCH
Sender balance: 10000000000000000000000 to 9999999942510000000000 wei
Pool quota: 800000000000000 to 800000000000000

Transactions:
- 0x2391cdd12d66db9e945b5282ff49e4dee3f5a46ab5960c8bfaf65e4478bf80f9

## A2 Voucher replay: PASS

Threat: A resubmits a consumed voucher for an identical second call.

Expected: First call approved and executed. Replay denied with REPLAY. Quota debited exactly once, by the wei reserve.

Observed: First approved, execution success, replay denied with reason REPLAY. A quota debited 50000000000000.

Denial reason: REPLAY
Sender balance: 10000000000000000000000 to 9999999742786000000000 wei
Pool quota: 800000000000000 to 750000000000000

Transactions:
- 0x0ed067c3a96e0f0fe67af88a1e20e99a67c5827a79abfd8b46372da86c2775d8
- 0x101a24003858b7c5a4c996a2db9b0606f3b0673ffad3659832cbbe1ce3a491c0
- 0x186f99561e0ddbb97e2a3e0dc6f2dba2f84f7b01910591d76a1473162c5f0e68

## A3 Expired voucher: PASS

Threat: A presents a voucher past its expiry.

Expected: Denied with EXPIRED. No quota change.

Observed: willPay denied with reason EXPIRED.

Denial reason: EXPIRED
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0x0155e044a75ad18230f51d4bdb153f5e6f26907b2b035e9a3d1f4255385ef16d

## A4 Target swap: PASS

Threat: A obtains a voucher for the allowlisted reference app, then submits against a different target.

Expected: Denied with TARGET_NOT_ALLOWED. No quota change.

Observed: willPay denied with reason TARGET_NOT_ALLOWED.

Denial reason: TARGET_NOT_ALLOWED
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0x8c3419ef1f12ae181232876361ad10b14b7b151b86547ccbb0497e45e1e4724f

## A5 Selector swap: PASS

Threat: A obtains a voucher for an allowed selector, then calls a different selector on the same target.

Expected: Denied with SELECTOR_NOT_ALLOWED. No quota change.

Observed: willPay denied with reason SELECTOR_NOT_ALLOWED.

Denial reason: SELECTOR_NOT_ALLOWED
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0x479cb029eca1e82dfe57fa9d10aed1fed957d9b9b05a5bf19502fb4763962a7f

## A6 Value over cap: PASS

Threat: A submits a sponsored transaction carrying native value above the cap of zero.

Expected: Denied with VALUE_OVER_CAP. No quota change.

Observed: willPay denied with reason VALUE_OVER_CAP.

Denial reason: VALUE_OVER_CAP
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0xbd64091b0d7a38dc3a06c361bae280802c2b0306ff670da444dd8cf6e9060a9a

## A7 Gas over cap: PASS

Threat: A submits with a gas limit above the per-call policy cap and the voucher cap.

Expected: Denied with GAS_OVER_CAP. No quota change.

Observed: willPay denied with reason GAS_OVER_CAP.

Denial reason: GAS_OVER_CAP
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0x66141ce82cf184335af03dd57790df4c3590232a5b216e90241e41afa1482c84

## A8 Direct willPay quota burn: PASS

Threat: C calls willPay directly, self-paid, with a context naming A, trying to debit A's quota with no sponsored transaction.

Expected: Denied with CALLER_MISMATCH. A quota unchanged and the voucher nonce not consumed.

Observed: Direct call denied with reason CALLER_MISMATCH. Preview through the protocol path would approve: true. Nonce consumed: false.

Denial reason: CALLER_MISMATCH
Sender balance: 9999999942510000000000 to 9999999887186000000000 wei
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0xf322017154abb1cb21898d50d4e2220e6816e2c76219af462d69cbcc3cd5c088

Notes: Local run. The caller rule matches the organiser kit: the node calls willPay as the recovered sender.

## A9 Revert burn accounting: PASS

Threat: A submits a sponsored call that reverts in the application, burning sponsor quota. The same call must then be stopped by preflight.

Expected: Approval debits quota, execution reverts, payer bears the execution fee, B quota untouched. Preflight blocks the repeat with zero quota change.

Observed: Approval approved, A quota debited 50000000000000. Execution status reverted, fee paid by the simulated execution payer. Preflight blocked: true, predicted revert: Execution reverted with reason: custom error 0x7c946ed7.. Quota change across preflight: 0.

Sender balance: 9999999934969000000000 to undefined wei
Pool quota: 750000000000000 to 700000000000000

Transactions:
- 0x83707a316e4545f79ab120f9fb258e692441ef523f99ac213e487dfe0405b04e
- 0x3c19cf1860597fca578d45470ffeff318e3ad0b54f458f74f2d272681b04d5ac

Notes: Local simulation. Kit semantics say approved writes persist even if the target reverts. Real settlement evidence needs the Atlantic run.

## A10 Quota exhaustion isolation: PASS

Threat: A consumes its full epoch quota, then tries once more. B must be unaffected.

Expected: A denied with QUOTA_EXHAUSTED once empty. B control transaction succeeds immediately after.

Observed: 6 approvals consumed A's remaining quota. Next request denied with reason QUOTA_EXHAUSTED. B control approved, execution success.

Denial reason: QUOTA_EXHAUSTED
Pool quota: 700000000000000 to 350000000000000

Transactions:
- 0x0b9e73e80ce384237ad3872fc58c1d3ff948d662707de5542110141816cbc53c
- 0xe8e3bda3b11252418af12b6abc5082a8a507550601c82f892a57b69041295b38
- 0xd09f05700b2ca38304fcaa4a1a4c805eda1b2823ce1735638c6a88951601d739
- 0xf0ea909ba4fd48eb8036f0aa7ea822b8590cf9350652112c581a776ee3a3ceff
- 0x9e5fb2923c24cd674a74a5161e81b0d5180b8eb467cf4c250cc52793822a2e98
- 0x1f0d760cd33f4e88ef67382d0540ea3ca722aa35afa1265072a81a79e5950a78
- 0xc2a70d7c13c9af94c593c7cfcb74b24345941014d6ad43b24639a15463102d6a
- 0xb55ed1d04a037c691ccf0c2fc51ba79b0e0a490f4e34f40d8bd752baf4f9bd9f
- 0xee48261057d5fb237d264ca683492b897b49552345b352be227062ff99211da9

## A11 Interleaved attribution: PASS

Threat: Sponsored, self-paid, and rejected requests from A and B are interleaved. Every fee must be attributed and quota deltas must sum exactly.

Expected: Reconciler attributes every fee, quota deltas sum to one B debit, B reserved quota intact apart from its own sponsored call.

Observed: 5 transactions reconciled, all attributed: true. Quota delta sum -50000000000000, expected -50000000000000. B quota 200000000000000 to 150000000000000. Rejected A reason QUOTA_EXHAUSTED, direct C naming B reason CALLER_MISMATCH.

Denial reason: QUOTA_EXHAUSTED
Pool quota: 350000000000000 to 300000000000000

Transactions:
- 0x581d4cb4527d584381ce34a847a2956868e73c6cdddb903a470d3aec9d43ac51
- 0x742487c4aba788798b386f5512de30043bbab3e5085c00d234406c6524b327a9
- 0xe21376ea26968030067a7259a268cdc839830042cdb7122d59f4901e0b5801f8
- 0x6ff1de2255adde26112a0bad85bdc12e9e4bead2fb85fb23459bcbdb267bcdbe
- 0x8aaad741923d6d35c05aabaa7e5a5ccd0212f640fea86ce7b8959bdbf62e0d1d

Notes: Full attribution table is in evidence/attribution.md, generated from these receipts.

## A12 Unauthorised account: PASS

Threat: C has zero quota and no valid voucher, and tries empty payerData, garbage payerData, a self-signed voucher, and a direct call naming A.

Expected: First three denied with BAD_VOUCHER, direct call denied with CALLER_MISMATCH. No A or B quota consumed. C bears its own fees locally.

Observed: Denial reasons: BAD_VOUCHER, BAD_VOUCHER, BAD_VOUCHER, CALLER_MISMATCH. C balance fell by 204737000000000 wei from its direct call.

Denial reason: BAD_VOUCHER, BAD_VOUCHER, BAD_VOUCHER, CALLER_MISMATCH
Sender balance: 9999999831862000000000 to 9999999627125000000000 wei
Pool quota: 300000000000000 to 300000000000000

Transactions:
- 0x8b2869052a1bc830370b306e38cfe6052e4f66beffc7f89bb83517c8f2409111
- 0x80e6998b033c8227ac82ba58ac1ada8c098c355b72f3e2755bcd02cdd271976b
- 0x4f99ad3b898b722e556ec4099062ce192be918baec20415eb9cd1d0e299ffb16
- 0xb5ac0b328ecf5ecb47bd7dab195c96f9a792663eb70f3988dca1cd5017ba41b5

## A13 Concurrent last-slot race (bonus): PASS

Threat: Two authorised accounts race for one remaining sponsorship slot in a dedicated micro pool.

Expected: Exactly one approved. The other denied predictably. In-block order reconstructed from receipts. Base quotas untouched.

Observed: Approved count 1. Order by block and index: 0x8f627a50 block 54 index 0 approved; 0x9d85ad5a block 55 index 0 denied POOL_CEILING.

Denial reason: POOL_CEILING
Pool quota: 300000000000000 to 300000000000000

Transactions:
- 0x8f627a50c7a11bb7eba838424bf56d24292fa728aee438d506dbbf2812255575
- 0x9d85ad5a9053b8f502ceb895b51ed00597cc4e0c18bc06943dca0389f70dbf19

Notes: Micro policy 0xa51c1fc2f0d1a1b8494ed1fe312d7c3a78ed91c0 with a one-slot pool ceiling, separate from the base policy. Local ordering is Anvil automine order, not Atlantic ordering.
