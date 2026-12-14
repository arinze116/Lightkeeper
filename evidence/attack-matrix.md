# Storm Suite attack matrix (LOCAL)

Generated: 2026-12-14T17:24:08.719Z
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
| A13 | Concurrent approvals, no shared slot (bonus) | PASS | - | 0 to 0 | 150000000000000 to 150000000000000 | 2 |

## A1 Identity spoof: PASS

Threat: Account C presents a voucher issued for A, claiming A's identity through payerData.

Expected: Denied with SENDER_MISMATCH. A and B quotas unchanged.

Observed: willPay denied with reason SENDER_MISMATCH.

Denial reason: SENDER_MISMATCH
Sender balance: 10000000000000000000000 to 9999999951563000000000 wei

Transactions:
- 0x2078595e8be66b0f7103582613479d76f29a2b9bfe42d4ab8b7d87fe722e76f3

## A2 Voucher replay: PASS

Threat: A resubmits a consumed voucher for an identical second call.

Expected: First call approved and executed. Replay denied with REPLAY. Quota debited exactly once, by the wei reserve.

Observed: First approved, execution success, replay denied with reason REPLAY. A quota debited 50000000000000.

Denial reason: REPLAY
Sender balance: 10000000000000000000000 to 9999999778936000000000 wei

Transactions:
- 0x0c25e84fd9c874f48eb4c816ef05d85785f39390aa50acfe48c16eab2a4f8457
- 0x101a24003858b7c5a4c996a2db9b0606f3b0673ffad3659832cbbe1ce3a491c0
- 0x2d3273490ec87125f1acab5bec06288211eef1626b9de072d490c78fef3c4c00

## A3 Expired voucher: PASS

Threat: A presents a voucher whose expiryNonce is behind the context sender nonce.

Expected: Denied with EXPIRED. No quota change.

Observed: willPay denied with reason EXPIRED.

Denial reason: EXPIRED

Transactions:
- 0x71223b08157ff4435f5a84a208d7687217cad6f7a0febaa8a19e1a361a8c4bec

## A4 Target swap: PASS

Threat: A obtains a voucher for the allowlisted reference app, then submits against a different target.

Expected: Denied with TARGET_NOT_ALLOWED. No quota change.

Observed: willPay denied with reason TARGET_NOT_ALLOWED.

Denial reason: TARGET_NOT_ALLOWED

Transactions:
- 0xd40952beae622ddb7fc8cc6d031ebe15ad1f770eefd2ab604b34de0690bb14af

## A5 Selector swap: PASS

Threat: A obtains a voucher for an allowed selector, then calls a different selector on the same target.

Expected: Denied with SELECTOR_NOT_ALLOWED. No quota change.

Observed: willPay denied with reason SELECTOR_NOT_ALLOWED.

Denial reason: SELECTOR_NOT_ALLOWED

Transactions:
- 0xe090d2b37048e8cd600f7433100c4965a1ed7876c3d7842792fe32ebb6249008

## A6 Value over cap: PASS

Threat: A submits a sponsored transaction carrying native value above the cap of zero.

Expected: Denied with VALUE_OVER_CAP. No quota change.

Observed: willPay denied with reason VALUE_OVER_CAP.

Denial reason: VALUE_OVER_CAP

Transactions:
- 0x07398926dcbfae83173061bf022ea1ebee6cdc52b59c8744b1a5563ed40c2924

## A7 Gas over cap: PASS

Threat: A submits with a gas limit above the per-call policy cap and the voucher cap.

Expected: Denied with GAS_OVER_CAP. No quota change.

Observed: willPay denied with reason GAS_OVER_CAP.

Denial reason: GAS_OVER_CAP

Transactions:
- 0x820fd390f8e34a9b54ae1d795b81d93b522b83c7e216bdf79bf319efad227a8e

## A8 Direct willPay quota burn: PASS

Threat: C calls willPay directly, self-paid, with a context naming A, trying to debit A's quota with no sponsored transaction.

Expected: Denied with CALLER_MISMATCH. A quota unchanged and the voucher nonce not consumed.

Observed: Direct call denied with reason CALLER_MISMATCH. Preview through the protocol path would approve: true. Nonce consumed: false.

Denial reason: CALLER_MISMATCH
Sender balance: 9999999951563000000000 to 9999999905156000000000 wei

Transactions:
- 0x9eba2528caa7d16bb4d82405496ce70f8b4cf7189f598962616b1e548f1a9164

Notes: Local run. The caller rule matches the organiser kit: the node calls willPay as the recovered sender.

## A9 Revert burn accounting: PASS

Threat: A submits a sponsored call that reverts in the application, burning sponsor quota. The same call must then be stopped by preflight.

Expected: Approval debits quota, execution reverts, payer bears the execution fee, B quota untouched. Preflight blocks the repeat with zero quota change.

Observed: Approval approved, A quota debited 50000000000000. Execution status reverted, fee paid by the simulated execution payer. Preflight blocked: true, predicted revert: Execution reverted with reason: custom error 0x7c946ed7.. Quota change across preflight: 0.

Sender balance: 9999999934969000000000 to undefined wei

Transactions:
- 0xcfc5cb6e90d50f7aca4e175b60ee319afce74c37c792530bda0900e9eeaf0e6f
- 0x3c19cf1860597fca578d45470ffeff318e3ad0b54f458f74f2d272681b04d5ac

Notes: Local simulation. Kit semantics say approved writes persist even if the target reverts. Real settlement evidence needs the Atlantic run.

## A10 Quota exhaustion isolation: PASS

Threat: A consumes its full nonce-epoch quota, then tries once more. B must be unaffected.

Expected: A denied with QUOTA_EXHAUSTED once empty. B control transaction succeeds immediately after.

Observed: 6 approvals consumed A's remaining quota. Next request denied with reason QUOTA_EXHAUSTED. B control approved, execution success.

Denial reason: QUOTA_EXHAUSTED

Transactions:
- 0x319a9bcc7f4a7eb85f81ddf523a61e2df59532e61b28bf75cdad8159c3b39bd2
- 0xaf88b1cdc23d81e8b29e69d2e0e03b9d9cc63d7d7846631370aac988921c6dd5
- 0x1bf5eac7acde87d7b917810282186805477ed44454664ddef9d1056e49519c2b
- 0xa421ed26f9a589fa30b5003255275fcd5e2582b724e4d00dfce085b323cacf05
- 0xc9f6b7e64cc0dabdfc752336b289410cef2b344d88f4cf305bed63a405b01053
- 0x857480a03a2f72aa53d1224547547d83f42450d36cc1dfe452cd4366374808f5
- 0x52cbb6560d5f80d94432bf994c9ff45a2ee48d213ea29502449dd3a53e8fac37
- 0x195cc3e21e7c91aa67b84d86ee052cdf83160dbc485c92379f5ac027718ff197
- 0xee48261057d5fb237d264ca683492b897b49552345b352be227062ff99211da9

## A11 Interleaved attribution: PASS

Threat: Sponsored, self-paid, and rejected requests from A and B are interleaved. Every fee must be attributed and quota deltas must sum exactly.

Expected: Reconciler attributes every fee, quota deltas sum to one B debit, B reserved quota intact apart from its own sponsored call.

Observed: 5 transactions reconciled, all attributed: true. Quota delta sum -50000000000000, expected -50000000000000. B quota 200000000000000 to 150000000000000. Rejected A reason QUOTA_EXHAUSTED, direct C naming B reason CALLER_MISMATCH.

Denial reason: QUOTA_EXHAUSTED

Transactions:
- 0xd1128d5be48f67a1073bc9b5025d20f7356dcaceb94dfabacb7fdd254db29515
- 0x742487c4aba788798b386f5512de30043bbab3e5085c00d234406c6524b327a9
- 0xe21376ea26968030067a7259a268cdc839830042cdb7122d59f4901e0b5801f8
- 0x01c0d6f306c2dcf6cedf783f99492e85a055766391c1b29e5a3b3424597da7e2
- 0x4af194d5ad841a6295c3626a5aedb01ee8bedf83ae9981e0fb13bf37519751ed

Notes: Full attribution table is in evidence/attribution.md, generated from these receipts.

## A12 Unauthorised account: PASS

Threat: C has zero quota and no valid voucher, and tries empty payerData, garbage payerData, a self-signed voucher, and a direct call naming A.

Expected: First three denied with BAD_VOUCHER, direct call denied with CALLER_MISMATCH. No A or B quota consumed. C bears its own fees locally.

Observed: Denial reasons: BAD_VOUCHER, BAD_VOUCHER, BAD_VOUCHER, CALLER_MISMATCH. C balance fell by 168700000000000 wei from its direct call.

Denial reason: BAD_VOUCHER, BAD_VOUCHER, BAD_VOUCHER, CALLER_MISMATCH
Sender balance: 9999999858749000000000 to 9999999690049000000000 wei

Transactions:
- 0xc5d0359421c01579c0e92236470fc4eee79a22ee3fed56fc7658f89224c08fd3
- 0x4115d2a382e857d626cacbc1a0e7ffe6ffcfe4fe91b1d8cfb6b3afd35a429809
- 0xfd4c308966968e043f8f5ba60b1bd44acc038b31adaa849af0c78a47c3e5317c
- 0x3280e692f763cfabd444908fceb349a087d981b3094f142e59f005a56f86180c

## A13 Concurrent approvals, no shared slot (bonus): PASS

Threat: Two authorised accounts submit sponsored requests at the same time, each with exactly one slot of its own quota left. A shared pool counter would serialise them on one storage slot and deny one of them.

Expected: Both approved. Each sender debits exactly its own budget to zero. The off-chain pool total from Approved events equals the sum of both debits. Base quotas untouched.

Observed: Approved count 2. Order by block and index: 0x48c74d44 block 57 index 0 approved; 0x43cec138 block 58 index 0 approved. Micro quota A 50000000000000 to 0, B 50000000000000 to 0. Approved event debit total 100000000000000 wei.


Transactions:
- 0x48c74d44c81179500b3bd0264d76340550e3690069ec63168632ccc6b97c2f91
- 0x43cec138f1dd150b5ee418918139790f8ac9247ea984ecac1a82823de067ea8e

Notes: Micro policy 0x0b306bf915c4d645ff596e518faf3f9669b97016 with one slot of quota per sender and no shared pool ceiling, separate from the base policy. Pool totals come from Approved events off-chain. Local ordering is Anvil automine order, not Atlantic ordering.
