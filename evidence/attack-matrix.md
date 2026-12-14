# Storm Suite attack matrix (LOCAL)

Generated: 2026-12-14T01:19:23.293Z
Chain ID: 688689
RPC: http://127.0.0.1:8546
Policy: 0xcf7ed3acca5a467e9e704c703e8d87f634fb0fc9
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
Sender balance: 10000000000000000000000 to 9999999947014000000000 wei
Pool quota: 800000000000000 to 800000000000000

Transactions:
- 0xdd7625a8a2c9809867ea9b6fe12eae875a1dfc0c01b327b4aeb3dbb4557104c8

## A2 Voucher replay: PASS

Threat: A resubmits a consumed voucher for an identical second call.

Expected: First call approved and executed. Replay denied with REPLAY. Quota debited exactly once, by the wei reserve.

Observed: First approved, execution success, replay denied with reason REPLAY. A quota debited 50000000000000.

Denial reason: REPLAY
Sender balance: 10000000000000000000000 to 9999999749629000000000 wei
Pool quota: 800000000000000 to 750000000000000

Transactions:
- 0xf823505e98a00839f5cbfd30615a0a3faf41e3431b87a51fdf7b139d571eef65
- 0x101a24003858b7c5a4c996a2db9b0606f3b0673ffad3659832cbbe1ce3a491c0
- 0x368aa8c3164488ca485c27ef70dd752365de5fd737241e30fd9b9f273839fd37

## A3 Expired voucher: PASS

Threat: A presents a voucher whose expiryNonce is behind the context sender nonce.

Expected: Denied with EXPIRED. No quota change.

Observed: willPay denied with reason EXPIRED.

Denial reason: EXPIRED
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0x609b5515d323458873748038da6c7114cf00ac732fbd4f4bfc454465ebe4610c

## A4 Target swap: PASS

Threat: A obtains a voucher for the allowlisted reference app, then submits against a different target.

Expected: Denied with TARGET_NOT_ALLOWED. No quota change.

Observed: willPay denied with reason TARGET_NOT_ALLOWED.

Denial reason: TARGET_NOT_ALLOWED
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0x83bf0ce4fec0a746ab05f7a383f33fc6b727ed4ac2b7adcc1a90b4d05af2e96d

## A5 Selector swap: PASS

Threat: A obtains a voucher for an allowed selector, then calls a different selector on the same target.

Expected: Denied with SELECTOR_NOT_ALLOWED. No quota change.

Observed: willPay denied with reason SELECTOR_NOT_ALLOWED.

Denial reason: SELECTOR_NOT_ALLOWED
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0xeede6c20a7980a45559fa3dc3e43389ba1d01d4a33db141c30a2110f09c70028

## A6 Value over cap: PASS

Threat: A submits a sponsored transaction carrying native value above the cap of zero.

Expected: Denied with VALUE_OVER_CAP. No quota change.

Observed: willPay denied with reason VALUE_OVER_CAP.

Denial reason: VALUE_OVER_CAP
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0xfbdc3c5a959e990614866f65a9bb52959fc356264b0cc351d3dcefcbd879d268

## A7 Gas over cap: PASS

Threat: A submits with a gas limit above the per-call policy cap and the voucher cap.

Expected: Denied with GAS_OVER_CAP. No quota change.

Observed: willPay denied with reason GAS_OVER_CAP.

Denial reason: GAS_OVER_CAP
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0xc2bef3c0236dedd68bcaaafc1465bec771cb766d9f9d4a36edbbc432170a1ab4

## A8 Direct willPay quota burn: PASS

Threat: C calls willPay directly, self-paid, with a context naming A, trying to debit A's quota with no sponsored transaction.

Expected: Denied with CALLER_MISMATCH. A quota unchanged and the voucher nonce not consumed.

Observed: Direct call denied with reason CALLER_MISMATCH. Preview through the protocol path would approve: true. Nonce consumed: false.

Denial reason: CALLER_MISMATCH
Sender balance: 9999999947014000000000 to 9999999896058000000000 wei
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0x5459b65ebe9c13858d4f7265ec59df7732e656e218f9e3b4e4824242cbbd8372

Notes: Local run. The caller rule matches the organiser kit: the node calls willPay as the recovered sender.

## A9 Revert burn accounting: PASS

Threat: A submits a sponsored call that reverts in the application, burning sponsor quota. The same call must then be stopped by preflight.

Expected: Approval debits quota, execution reverts, payer bears the execution fee, B quota untouched. Preflight blocks the repeat with zero quota change.

Observed: Approval approved, A quota debited 50000000000000. Execution status reverted, fee paid by the simulated execution payer. Preflight blocked: true, predicted revert: Execution reverted with reason: custom error 0x7c946ed7.. Quota change across preflight: 0.

Sender balance: 9999999934969000000000 to undefined wei
Pool quota: 750000000000000 to 700000000000000

Transactions:
- 0xff97ffcd0909867b2016a307b398e3fac30ecc157b0978b396059de91d20fe89
- 0x3c19cf1860597fca578d45470ffeff318e3ad0b54f458f74f2d272681b04d5ac

Notes: Local simulation. Kit semantics say approved writes persist even if the target reverts. Real settlement evidence needs the Atlantic run.

## A10 Quota exhaustion isolation: PASS

Threat: A consumes its full nonce-epoch quota, then tries once more. B must be unaffected.

Expected: A denied with QUOTA_EXHAUSTED once empty. B control transaction succeeds immediately after.

Observed: 6 approvals consumed A's remaining quota. Next request denied with reason QUOTA_EXHAUSTED. B control approved, execution success.

Denial reason: QUOTA_EXHAUSTED
Pool quota: 700000000000000 to 350000000000000

Transactions:
- 0x39d4eeac35ff7bcb5f4002290dc0b50d1f68cc5e0d9f442c70f11959d020967b
- 0x1134ed0f55071ca4cb32875763e3dce10ec20c1d929b5aae292cf5bfaab93116
- 0x14f3b135a9800950af838ac961d9b8fdbb621121842f61babfcfcefceff6fe5f
- 0x2ed16b4228e0e997313cbc2a83fbd6c8e749f64b6c7ea992ea2e866cb86805e4
- 0xbc786ffa6bed7607aa9de41c2d791155eb1cc643aa8f8f11478a76417a4bd2f1
- 0x96445a46246ec1ca3a7f4466047f4a4554af6fb2409f41d948029c4b8265a35c
- 0x038bc23ecd0adbad30c9557a452433cc15d08126776e7acde08f6923fae5dfb5
- 0x951c0b64193d5d798c1825b010114b905ec34a9da6be4a0e460d42bbd0d1d45b
- 0xee48261057d5fb237d264ca683492b897b49552345b352be227062ff99211da9

## A11 Interleaved attribution: PASS

Threat: Sponsored, self-paid, and rejected requests from A and B are interleaved. Every fee must be attributed and quota deltas must sum exactly.

Expected: Reconciler attributes every fee, quota deltas sum to one B debit, B reserved quota intact apart from its own sponsored call.

Observed: 5 transactions reconciled, all attributed: true. Quota delta sum -50000000000000, expected -50000000000000. B quota 200000000000000 to 150000000000000. Rejected A reason QUOTA_EXHAUSTED, direct C naming B reason CALLER_MISMATCH.

Denial reason: QUOTA_EXHAUSTED
Pool quota: 350000000000000 to 300000000000000

Transactions:
- 0xf9653790196ff36b437f0bfcab51b489f4c17eff25d193fff678c12944019f97
- 0x742487c4aba788798b386f5512de30043bbab3e5085c00d234406c6524b327a9
- 0xe21376ea26968030067a7259a268cdc839830042cdb7122d59f4901e0b5801f8
- 0xeffbdb8a67b2f6d2b46566ad353a3f0f0ff135ea748ada8b5cbdb74fbb9dd084
- 0x84902b61e44dc463cbd1a6a64905b0f38b2d2a0737644bcf8e57f3a7878f2f58

Notes: Full attribution table is in evidence/attribution.md, generated from these receipts.

## A12 Unauthorised account: PASS

Threat: C has zero quota and no valid voucher, and tries empty payerData, garbage payerData, a self-signed voucher, and a direct call naming A.

Expected: First three denied with BAD_VOUCHER, direct call denied with CALLER_MISMATCH. No A or B quota consumed. C bears its own fees locally.

Observed: Denial reasons: BAD_VOUCHER, BAD_VOUCHER, BAD_VOUCHER, CALLER_MISMATCH. C balance fell by 186896000000000 wei from its direct call.

Denial reason: BAD_VOUCHER, BAD_VOUCHER, BAD_VOUCHER, CALLER_MISMATCH
Sender balance: 9999999845102000000000 to 9999999658206000000000 wei
Pool quota: 300000000000000 to 300000000000000

Transactions:
- 0xf816e271642dd42dbe1fe3e6bffef9033f356d26bf04a22d3f1519f938837a96
- 0xfbd310c16b06c22b704f1390fc361654b6d717ea20489e326e6cfa56e080144f
- 0xc90ba10a23b293079eeba7b0fc47eaf966ae3bcca7c25464eb292bd8471bc8d7
- 0x26f114b75264dfd7708841bd7d839224de062dada1c5626ab61ef2674c35399a

## A13 Concurrent last-slot race (bonus): PASS

Threat: Two authorised accounts race for one remaining sponsorship slot in a dedicated micro pool.

Expected: Exactly one approved. The other denied predictably. In-block order reconstructed from receipts. Base quotas untouched.

Observed: Approved count 1. Order by block and index: 0x05895249 block 60 index 0 approved; 0x98f76906 block 61 index 0 denied POOL_CEILING.

Denial reason: POOL_CEILING
Pool quota: 300000000000000 to 300000000000000

Transactions:
- 0x0589524957ce7c39ecf8d0cb2dda2113e5f9455a3f5178ecbeb10ef588b1db08
- 0x98f7690634862aaca5e001724fec19c3b104a1d4df64ea4b75ab54ae5ec7a16f

Notes: Micro policy 0x959922be3caee4b8cd9a407cc3ac1c251c2007b1 with a one-slot pool ceiling, separate from the base policy. Local ordering is Anvil automine order, not Atlantic ordering.
