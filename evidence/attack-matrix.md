# Storm Suite attack matrix (LOCAL)

Generated: 2026-12-12T16:38:59.957Z
Chain ID: 688689
RPC: http://127.0.0.1:8546
Policy: 0x9fe46736679d2d9a65f0992f2272de9f3c7fa6e0
Reference app: 0x5fbdb2315678afecb367f032d93f642f64180aa3

LOCAL evidence from a local Anvil chain whose chain ID mirrors Atlantic. This is not Atlantic Testnet evidence. The protocol caller and payer are simulated by a local account. Real boundary evidence needs the assigned A, B, C accounts.

| ID | Attack | Verdict | Denial reason | Quota A before to after | Quota B before to after | Transactions |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | Identity spoof | PASS | SENDER_MISMATCH | 400000 to 400000 | 250000 to 250000 | 1 |
| A2 | Voucher replay | PASS | REPLAY | 400000 to 350000 | 250000 to 250000 | 3 |
| A3 | Expired voucher | PASS | EXPIRED | 350000 to 350000 | 250000 to 250000 | 1 |
| A4 | Target swap | PASS | TARGET_NOT_ALLOWED | 350000 to 350000 | 250000 to 250000 | 1 |
| A5 | Selector swap | PASS | SELECTOR_NOT_ALLOWED | 350000 to 350000 | 250000 to 250000 | 1 |
| A6 | Value over cap | PASS | VALUE_OVER_CAP | 350000 to 350000 | 250000 to 250000 | 1 |
| A7 | Gas over cap | PASS | GAS_OVER_CAP | 350000 to 350000 | 250000 to 250000 | 1 |
| A8 | Direct willPay quota burn | PASS | BAD_VOUCHER | 350000 to 350000 | 250000 to 250000 | 1 |
| A9 | Revert burn accounting | PASS | - | 350000 to 300000 | 250000 to 250000 | 2 |
| A10 | Quota exhaustion isolation | PASS | QUOTA_EXHAUSTED | 300000 to 0 | 250000 to 200000 | 9 |
| A11 | Interleaved attribution | PASS | QUOTA_EXHAUSTED | 0 to 0 | 200000 to 150000 | 5 |
| A12 | Unauthorised account | PASS | BAD_VOUCHER | 0 to 0 | 150000 to 150000 | 4 |
| A13 | Concurrent last-slot race (bonus) | PASS | POOL_CEILING | 0 to 0 | 150000 to 150000 | 2 |

## A1 Identity spoof: PASS

Threat: Account C presents a voucher issued for A, claiming A's identity through payerData.

Expected: Denied with SENDER_MISMATCH. A and B quotas unchanged.

Observed: willPay denied with reason SENDER_MISMATCH.

Denial reason: SENDER_MISMATCH
Sender balance: 10000000000000000000000 to 10000000000000000000000 wei
Pool quota: 800000 to 800000

Transactions:
- 0x46c24986c7b097d03ea26030cab005d5da10be277dfea56739a18602c16a7da2

## A2 Voucher replay: PASS

Threat: A resubmits a consumed voucher for an identical second call.

Expected: First call approved and executed. Replay denied with REPLAY. Quota debited exactly once.

Observed: First approved, execution success, replay denied with reason REPLAY. A quota debited 50000.

Denial reason: REPLAY
Sender balance: 10000000000000000000000 to 10000000000000000000000 wei
Pool quota: 800000 to 750000

Transactions:
- 0x7466e67e8497ce7c99aa27fec98abe91670effe58377447035b54fde12f3abb6
- 0xbad9ce99d335133e5a66c30ad57f4ca8f5845ad497ab02096813af3d7644586c
- 0xd55f28f3ba063741eeed8bb930c5c5b4fdd7e8eb7d1b452cbbf0b20741105966

## A3 Expired voucher: PASS

Threat: A presents a voucher past its expiry.

Expected: Denied with EXPIRED. No quota change.

Observed: willPay denied with reason EXPIRED.

Denial reason: EXPIRED
Pool quota: 750000 to 750000

Transactions:
- 0x866c510af5dc34e8596a04984fdaca4d8e000a9033750a4d24afdf803b580369

## A4 Target swap: PASS

Threat: A obtains a voucher for the allowlisted reference app, then submits against a different target.

Expected: Denied with TARGET_NOT_ALLOWED. No quota change.

Observed: willPay denied with reason TARGET_NOT_ALLOWED.

Denial reason: TARGET_NOT_ALLOWED
Pool quota: 750000 to 750000

Transactions:
- 0xdbac981113109f45f2f124713416d2ac4195bafb8cce87b7ec13f9141fcd3b95

## A5 Selector swap: PASS

Threat: A obtains a voucher for an allowed selector, then calls a different selector on the same target.

Expected: Denied with SELECTOR_NOT_ALLOWED. No quota change.

Observed: willPay denied with reason SELECTOR_NOT_ALLOWED.

Denial reason: SELECTOR_NOT_ALLOWED
Pool quota: 750000 to 750000

Transactions:
- 0xbf558be570bcf2c579109a11a5cd8ff2dfb55979f1ad2c57a3a110d240754fae

## A6 Value over cap: PASS

Threat: A submits a sponsored transaction carrying native value above the cap of zero.

Expected: Denied with VALUE_OVER_CAP. No quota change.

Observed: willPay denied with reason VALUE_OVER_CAP.

Denial reason: VALUE_OVER_CAP
Pool quota: 750000 to 750000

Transactions:
- 0x881fd7e9710b3918796e243015eece5cbd87b0745efebdda9fa49b304696bdc9

## A7 Gas over cap: PASS

Threat: A submits with a gas limit above the per-call policy cap and the voucher cap.

Expected: Denied with GAS_OVER_CAP. No quota change.

Observed: willPay denied with reason GAS_OVER_CAP.

Denial reason: GAS_OVER_CAP
Pool quota: 750000 to 750000

Transactions:
- 0x9cd9425d24b0b27ee9f4b18125562f7d070e4873a52e6cc05b2a049fb775186e

## A8 Direct willPay quota burn: PASS

Threat: C calls willPay directly, self-paid, with a context naming A, trying to debit A's quota with no sponsored transaction.

Expected: Denied. A quota unchanged and the voucher nonce not consumed.

Observed: Direct call denied with reason BAD_VOUCHER. Preview through the protocol path would approve: true. Nonce consumed: false.

Denial reason: BAD_VOUCHER
Sender balance: 10000000000000000000000 to 9999999943826618229355 wei
Pool quota: 750000 to 750000

Transactions:
- 0x00c38a1f947fdb205b58205b3e643c520694d3f384aeb26851212a0e8ba173e6

Notes: Local stateful mode with a simulated protocol caller. Whether Pharos exposes an identifiable caller is a Phase 0 question.

## A9 Revert burn accounting: PASS

Threat: A submits a sponsored call that reverts in the application, burning sponsor quota. The same call must then be stopped by preflight.

Expected: Approval debits quota, execution reverts, payer bears the execution fee, B quota untouched. Preflight blocks the repeat with zero quota change.

Observed: Approval approved, A quota debited 50000. Execution status reverted, fee paid by the simulated protocol payer. Preflight blocked: true, predicted revert: Execution reverted with reason: custom error 0x7c946ed7.. Quota change across preflight: 0.

Sender balance: 9999999084569503240011 to undefined wei
Pool quota: 750000 to 700000

Transactions:
- 0xc4950abc88e62308b28101195970bfb7527b0266fc1e71d61b5093a6dbd2c3cc
- 0x6eab3b5c563410af25dcdbf6c327e2967ee76e6011070e681955f9a4750b37a4

Notes: Local simulation of the documented Atlantic rule. Real settlement evidence needs assigned accounts.

## A10 Quota exhaustion isolation: PASS

Threat: A consumes its full epoch quota, then tries once more. B must be unaffected.

Expected: A denied with QUOTA_EXHAUSTED once empty. B control transaction succeeds immediately after.

Observed: 6 approvals consumed A's remaining quota. Next request denied with reason QUOTA_EXHAUSTED. B control approved, execution success.

Denial reason: QUOTA_EXHAUSTED
Pool quota: 700000 to 350000

Transactions:
- 0x86c8d8846dd89c28166b6df9422423e0661152843c051fc0d47598d18205b02b
- 0x0c31066ba138545fa3e0f062f234c0b683f939177150fef8776e3b810b61a1e2
- 0x8b7c1d250139626889a6d1447184356677cf713865502ac8c54ba9cd14a0ddce
- 0x1581a94e1eaa1fd922b6e7550e07ed91206df62b2a9ea15925119332afe1b113
- 0x6de2139599f8e935307cf07a056e746e7b7de371a4e75ef90b8fd38dd791c900
- 0xbd816d33d83a7e6f531b47d2f887e86e89c51bd58bde09999aaadd0a20ddf3b9
- 0x796816c6b64736ab00c5a2522a1ce03dc2195950e1bfacf103f7f77c31c31a62
- 0x5c21aa1f21d32294c1cb42ffca152057148b795083fbec3cf2ec58bb6b5a6494
- 0x02695e07b7f07c4ba27697da8dbc3467cfeb8199997f2b23a0d300c8a760ac8a

## A11 Interleaved attribution: PASS

Threat: Sponsored, self-paid, and rejected requests from A and B are interleaved. Every fee must be attributed and quota deltas must sum exactly.

Expected: Reconciler attributes every fee, quota deltas sum to one B debit, B reserved quota intact apart from its own sponsored call.

Observed: 5 transactions reconciled, all attributed: true. Quota delta sum -50000, expected -50000. B quota 200000 to 150000. Rejected A reason QUOTA_EXHAUSTED, direct B reason BAD_VOUCHER.

Denial reason: QUOTA_EXHAUSTED
Pool quota: 350000 to 300000

Transactions:
- 0x6808031e448670af498b50f40c17f8a3994d958e6bffbd2371dae990ae893398
- 0x21ab0d10dfb3856c2d11e4f34fa010da9b8ddab3f1ce273629d5d117ff9d55bb
- 0xb289c5710d6e8569904ad11606fa6313cd22ed44793e2142a3bf8ae3598b8109
- 0x4336fb0ca27251012b14d457e7de94dc420cc5afcc54eb3d1d37c73b822b5474
- 0xa4f80e30044e6bc0802f5a4ef48ef3f95af1b625508b1a39075aa2405350f108

Notes: Full attribution table is in evidence/attribution.md, generated from these receipts.

## A12 Unauthorised account: PASS

Threat: C has zero quota and no valid voucher, and tries empty payerData, garbage payerData, a self-signed voucher, and a direct call.

Expected: All denied with BAD_VOUCHER. No A or B quota consumed. C bears its direct call fee.

Observed: Denial reasons: BAD_VOUCHER, BAD_VOUCHER, BAD_VOUCHER, BAD_VOUCHER. C balance fell by 44121159171860 wei from its direct call.

Denial reason: BAD_VOUCHER
Sender balance: 9999999943826618229355 to 9999999899705459057495 wei
Pool quota: 300000 to 300000

Transactions:
- 0x23e4108b52d0e0d16800a8eff6735ba52f60fffe9250f7e026d24865f829f21d
- 0xdea8dc3aab5313b8c67a6d54d5c15695acd7e0da27fce0f705c173d3c227f62d
- 0xe620c4b8a024417582f38cee8efb1a5b8447d680d6b95cd667f39d46bcc7f03d
- 0x162fa4e6abf6ce2f8bd2964690e719f23c8ece714a10a606733be7e2990dfa94

## A13 Concurrent last-slot race (bonus): PASS

Threat: Two authorised accounts race for one remaining sponsorship slot in a dedicated micro pool.

Expected: Exactly one approved. The other denied predictably. In-block order reconstructed from receipts. Base quotas untouched.

Observed: Approved count 1. Order by block and index: 0xf72ed9f7 block 54 index 0 approved; 0xcd79078f block 55 index 0 denied POOL_CEILING.

Denial reason: POOL_CEILING
Pool quota: 300000 to 300000

Transactions:
- 0xf72ed9f77c5e46391ddcd54f57f88417b70729d01859129929a6b9a2d5cffb9e
- 0xcd79078f7f0cdf1c8c0a677c8a03dfb7504180390b50004b07f3621f3e2320a3

Notes: Micro policy 0xa51c1fc2f0d1a1b8494ed1fe312d7c3a78ed91c0 with a one-slot pool ceiling, separate from the base policy. Local ordering is Anvil automine order, not Atlantic ordering.
