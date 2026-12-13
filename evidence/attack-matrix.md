# Storm Suite attack matrix (LOCAL)

Generated: 2026-12-13T17:22:25.308Z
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
Sender balance: 10000000000000000000000 to 9999999942530000000000 wei
Pool quota: 800000000000000 to 800000000000000

Transactions:
- 0xe6a82f32f9e6e625ae900d0b633dfe41798168f2366445f9643aeba3968f72bc

## A2 Voucher replay: PASS

Threat: A resubmits a consumed voucher for an identical second call.

Expected: First call approved and executed. Replay denied with REPLAY. Quota debited exactly once, by the wei reserve.

Observed: First approved, execution success, replay denied with reason REPLAY. A quota debited 50000000000000.

Denial reason: REPLAY
Sender balance: 10000000000000000000000 to 9999999742834000000000 wei
Pool quota: 800000000000000 to 750000000000000

Transactions:
- 0x6969e1779eda638f58df503133201354ae1bbf9bc9d24974557fcde217f225a2
- 0x101a24003858b7c5a4c996a2db9b0606f3b0673ffad3659832cbbe1ce3a491c0
- 0x50b81fb14c1a0719aebc381a1ce2b758099ec9be0769862132cc8804b15e9016

## A3 Expired voucher: PASS

Threat: A presents a voucher past its expiry.

Expected: Denied with EXPIRED. No quota change.

Observed: willPay denied with reason EXPIRED.

Denial reason: EXPIRED
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0x13b0277ddf49a9a677edab109addc63c7be4de16a722c5e8dd0b8213e3b235da

## A4 Target swap: PASS

Threat: A obtains a voucher for the allowlisted reference app, then submits against a different target.

Expected: Denied with TARGET_NOT_ALLOWED. No quota change.

Observed: willPay denied with reason TARGET_NOT_ALLOWED.

Denial reason: TARGET_NOT_ALLOWED
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0xae357adfc3b6afcdeb5e30a9c341ec5f4a01be4e9dae39d0cc24b52d0c82e646

## A5 Selector swap: PASS

Threat: A obtains a voucher for an allowed selector, then calls a different selector on the same target.

Expected: Denied with SELECTOR_NOT_ALLOWED. No quota change.

Observed: willPay denied with reason SELECTOR_NOT_ALLOWED.

Denial reason: SELECTOR_NOT_ALLOWED
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0xfe34d0ebc84cb71b23610adb2d2057fc330d2e903cb462662c07026875f690c3

## A6 Value over cap: PASS

Threat: A submits a sponsored transaction carrying native value above the cap of zero.

Expected: Denied with VALUE_OVER_CAP. No quota change.

Observed: willPay denied with reason VALUE_OVER_CAP.

Denial reason: VALUE_OVER_CAP
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0x37a63755cad90bd90a8ec02d2ec5fef58cd30d83ee34d7fe32bc78a2aae68a5b

## A7 Gas over cap: PASS

Threat: A submits with a gas limit above the per-call policy cap and the voucher cap.

Expected: Denied with GAS_OVER_CAP. No quota change.

Observed: willPay denied with reason GAS_OVER_CAP.

Denial reason: GAS_OVER_CAP
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0x6f42c12a91000712d3ceed87b41127706a6eb782149cf8c052ecc15fb42dfbeb

## A8 Direct willPay quota burn: PASS

Threat: C calls willPay directly, self-paid, with a context naming A, trying to debit A's quota with no sponsored transaction.

Expected: Denied with CALLER_MISMATCH. A quota unchanged and the voucher nonce not consumed.

Observed: Direct call denied with reason CALLER_MISMATCH. Preview through the protocol path would approve: true. Nonce consumed: false.

Denial reason: CALLER_MISMATCH
Sender balance: 9999999942530000000000 to 9999999887206000000000 wei
Pool quota: 750000000000000 to 750000000000000

Transactions:
- 0x49fc4ab177434587a0a5d99f6d4040f55cf1f345c408c43e142185382181ad24

Notes: Local run. The caller rule matches the organiser kit: the node calls willPay as the recovered sender.

## A9 Revert burn accounting: PASS

Threat: A submits a sponsored call that reverts in the application, burning sponsor quota. The same call must then be stopped by preflight.

Expected: Approval debits quota, execution reverts, payer bears the execution fee, B quota untouched. Preflight blocks the repeat with zero quota change.

Observed: Approval approved, A quota debited 50000000000000. Execution status reverted, fee paid by the simulated execution payer. Preflight blocked: true, predicted revert: Execution reverted with reason: custom error 0x7c946ed7.. Quota change across preflight: 0.

Sender balance: 9999999934969000000000 to undefined wei
Pool quota: 750000000000000 to 700000000000000

Transactions:
- 0x79f0840e00224b2e5f4c26ad2ef4f6aabf7c8f7711e8459a5a172f4a8980246c
- 0x3c19cf1860597fca578d45470ffeff318e3ad0b54f458f74f2d272681b04d5ac

Notes: Local simulation. Kit semantics say approved writes persist even if the target reverts. Real settlement evidence needs the Atlantic run.

## A10 Quota exhaustion isolation: PASS

Threat: A consumes its full epoch quota, then tries once more. B must be unaffected.

Expected: A denied with QUOTA_EXHAUSTED once empty. B control transaction succeeds immediately after.

Observed: 6 approvals consumed A's remaining quota. Next request denied with reason QUOTA_EXHAUSTED. B control approved, execution success.

Denial reason: QUOTA_EXHAUSTED
Pool quota: 700000000000000 to 350000000000000

Transactions:
- 0xd686ca30f5c518f205228ff7f7ee729547c2df0ac3e92a59838f3d41cc0772dd
- 0xf967236105a96830bc9eb2c945d35e11beaf21b5172cbb98cc81eafbec9e3d54
- 0xb2f6bb3309ecd216aa1278af6a644f42834ab40582714b3e2d69de39363c67fc
- 0x87550e1633e47e5d2c2bbd1d43a5cbf3b35e8a2cadcb7259ab474bff06cb7066
- 0x1eb2acb2a3cac578becfa1c1609b642a18f243b4cb23fdfa7d32672bff3c1645
- 0xbb44b0b21b5999d75c7fee650315b32f2a0b0a0072b8a61b7cf222bac817a193
- 0x29d2eb6712a76ec2e5145f70aee90b90f1e1aba57fc3e847d5d90213f9105882
- 0x7efad7f8dba21ebbc25871dd38256621e7a0a1dc15ce4525a3a7ddbb138e62d0
- 0xee48261057d5fb237d264ca683492b897b49552345b352be227062ff99211da9

## A11 Interleaved attribution: PASS

Threat: Sponsored, self-paid, and rejected requests from A and B are interleaved. Every fee must be attributed and quota deltas must sum exactly.

Expected: Reconciler attributes every fee, quota deltas sum to one B debit, B reserved quota intact apart from its own sponsored call.

Observed: 5 transactions reconciled, all attributed: true. Quota delta sum -50000000000000, expected -50000000000000. B quota 200000000000000 to 150000000000000. Rejected A reason QUOTA_EXHAUSTED, direct C naming B reason CALLER_MISMATCH.

Denial reason: QUOTA_EXHAUSTED
Pool quota: 350000000000000 to 300000000000000

Transactions:
- 0x199b71dbf47929eb0f7d1f4fbb0b82f055d2e3b13a7d49b6d60f0e7c0fb42190
- 0x742487c4aba788798b386f5512de30043bbab3e5085c00d234406c6524b327a9
- 0xe21376ea26968030067a7259a268cdc839830042cdb7122d59f4901e0b5801f8
- 0x370e617244b5e749e9792bdc97d42f77924666a61d7f8baddd7826945be7bb67
- 0x6d83a6b11e4a3d832596816bf50d2615aca137e7101e7ee2206e700cae04a64d

Notes: Full attribution table is in evidence/attribution.md, generated from these receipts.

## A12 Unauthorised account: PASS

Threat: C has zero quota and no valid voucher, and tries empty payerData, garbage payerData, a self-signed voucher, and a direct call naming A.

Expected: First three denied with BAD_VOUCHER, direct call denied with CALLER_MISMATCH. No A or B quota consumed. C bears its own fees locally.

Observed: Denial reasons: BAD_VOUCHER, BAD_VOUCHER, BAD_VOUCHER, CALLER_MISMATCH. C balance fell by 204745000000000 wei from its direct call.

Denial reason: BAD_VOUCHER, BAD_VOUCHER, BAD_VOUCHER, CALLER_MISMATCH
Sender balance: 9999999831882000000000 to 9999999627137000000000 wei
Pool quota: 300000000000000 to 300000000000000

Transactions:
- 0x8b2869052a1bc830370b306e38cfe6052e4f66beffc7f89bb83517c8f2409111
- 0x80e6998b033c8227ac82ba58ac1ada8c098c355b72f3e2755bcd02cdd271976b
- 0x13c07341dfccedc98e13d669b925c9200eba8158e3dde7bf0dcd0580abdc7044
- 0xb5ac0b328ecf5ecb47bd7dab195c96f9a792663eb70f3988dca1cd5017ba41b5

## A13 Concurrent last-slot race (bonus): PASS

Threat: Two authorised accounts race for one remaining sponsorship slot in a dedicated micro pool.

Expected: Exactly one approved. The other denied predictably. In-block order reconstructed from receipts. Base quotas untouched.

Observed: Approved count 1. Order by block and index: 0x0af4457e block 54 index 0 approved; 0x97f1491d block 55 index 0 denied POOL_CEILING.

Denial reason: POOL_CEILING
Pool quota: 300000000000000 to 300000000000000

Transactions:
- 0x0af4457e19b88d96e9d2acf252055dd8c503b8ca9c93673492242d476571514c
- 0x97f1491d575f9cb403a65facf5ed180ea2caeaa2da7bc1456abd273a084a7925

Notes: Micro policy 0xa51c1fc2f0d1a1b8494ed1fe312d7c3a78ed91c0 with a one-slot pool ceiling, separate from the base policy. Local ordering is Anvil automine order, not Atlantic ordering.
