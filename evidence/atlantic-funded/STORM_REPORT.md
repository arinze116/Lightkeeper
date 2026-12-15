# Storm Suite on Atlantic against the funded Lightkeeper sponsor

Run 2026-12-15 against HardenedPolicy v2 sponsor `0x1d4187b6562bf007821Fd91f0d0092CcB727C27f` on Pharos Atlantic Testnet, chain 688689, after Pharos locked 205 PROS into SponsorRegistry `0x6971878D08a820dCd2ac83a879752788aDE4F6C5` for this sponsor at a 10 gwei cap.

- Funding lock: [0xbb7d2c8e...](https://atlantic.pharosscan.xyz/tx/0xbb7d2c8e1d4a548f8006cd739d047b7acf72b64965032fe000c1d458a30daa93) block 34648590, 205 PROS from Event Treasury to SponsorRegistry, verified on-chain before configuring: lockedBalance 205 PROS, vaultStatus maxGasPriceWei 10000000000, pendingExitWei 0, sponsor code 10740 bytes.
- Configuration by owner account A: allowlist target reference app `0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983`, selector `run(uint256)` only, value cap 0, policy gas cap 400000, sender quotas A 8 debits, B 5 debits, C 0, epoch length 10000 sender transactions. One debit is the upfront reserve gasLimit 320000 x maxFeePerGas 10 gwei = 0.0032 PROS.
- Gas sizing note, kept honest: the first A2 attempts at gasLimit 60000 and 150000 ran out of gas inside willPay ([0x9fc4e43b...](https://atlantic.pharosscan.xyz/tx/0x9fc4e43b86065e11d175f1d2c1a0ad93ac2a17113321f5298e6708cdf2e16dbc), [0x8aba2a10...](https://atlantic.pharosscan.xyz/tx/0x8aba2a10701f1af652d986cb1bfe7bb4b49306b3d71cd2502f0d89886cc3733b)). Quota and voucher nonce were untouched and the sender paid. Direct willPay estimateGas on Atlantic measured 196562, so the run was resized to 320000 and caps and quotas were reconfigured before A2 was rerun. All verdicts below are from the resized run.
- Denied sponsored transactions are included with status reverted and the sender pays, per protocol semantics. Denial reasons were read from the policy preview before broadcast and confirmed by unchanged quotas and sender-paid fees; approval writes and Approved events persist even when the target reverts (A9).

| ID | Attack | Verdict | Observed | Transactions |
| --- | --- | --- | --- | --- |
| A1 | Identity spoof | PASS | denied SENDER_MISMATCH, quotas unchanged, sender paid 47784000000000 wei | [0x1fcdc9b8...](https://atlantic.pharosscan.xyz/tx/0x1fcdc9b8287a57b12d2b366d842e37425be067a1f911acf0f9ea3ae5a95b27a3) |
| A2 | Voucher replay | PASS | first approved and executed, replay denied REPLAY, A quota debited exactly 3200000000000000 wei | [0x4d0095c4...](https://atlantic.pharosscan.xyz/tx/0x4d0095c44cf2ee61ecd8764b6e086cfc75b8967f8b64c4d4ae96f07d2678e37e), [0x4e50c240...](https://atlantic.pharosscan.xyz/tx/0x4e50c240bbee52f2bcaf7d657eb20a609a450b56d7cfa7dcbaa65876d2849a38) |
| A3 | Expired voucher | PASS | denied EXPIRED, no quota change | [0x18d78769...](https://atlantic.pharosscan.xyz/tx/0x18d78769ce9058b26f7115453f688edc438b65641a08e31281a4b3dc90136a51) |
| A4 | Target swap | PASS | denied TARGET_NOT_ALLOWED, no quota change | [0x0f2dc97d...](https://atlantic.pharosscan.xyz/tx/0x0f2dc97d2cf2632606d02fe369de99a40e6cc9701f693e899ce638070c971b31) |
| A5 | Selector swap | PASS | denied SELECTOR_NOT_ALLOWED, no quota change | [0x9255c5cd...](https://atlantic.pharosscan.xyz/tx/0x9255c5cd6457374166c6588ee2145571c40466800036d96b87d0cb309d169ed9) |
| A6 | Value over cap | PASS | denied VALUE_OVER_CAP, no quota change | [0xc5efadaa...](https://atlantic.pharosscan.xyz/tx/0xc5efadaa305967f96194470fc325f604486e7f26ad9334ecc80b6fce88d48e54) |
| A7 | Gas over cap | PASS | denied GAS_OVER_CAP, no quota change | [0xcfb5321f...](https://atlantic.pharosscan.xyz/tx/0xcfb5321f99275511bb41e8774447589fe3524c8da4699e974272f311beef0c70) |
| A8 | Direct willPay quota burn | PASS | direct call denied CALLER_MISMATCH, protocol-path preview would approve, voucher nonce not consumed | [0x03ea00c3...](https://atlantic.pharosscan.xyz/tx/0x03ea00c3a45f96f0c72075bacc58a2e54ed32746a04f5dd3dd2bdbc9dd8fe477) |
| A9 | Revert burn accounting | PASS | approved, target reverted, quota debited 3200000000000000 wei, sender delta 0, payer bore 97715000000000 wei; preflight blocked the repeat (Execution reverted for an unknown reason.) with zero quota change | [0x59f1224c...](https://atlantic.pharosscan.xyz/tx/0x59f1224c5340f22c8a8d85bc860b5724b899b561945db8ec383773a46d941c5d) |
| A10 | Quota exhaustion isolation | PASS | 6 approvals consumed A remaining quota to 0, next denied QUOTA_EXHAUSTED, B control approved and executed | [0x2e7aee1f...](https://atlantic.pharosscan.xyz/tx/0x2e7aee1f14f05ec3aba2ce9468ecd780f1e1ae994af716f3d73baddd3a7ecf1e), [0xba3057f4...](https://atlantic.pharosscan.xyz/tx/0xba3057f4a997632c79a3ef4d1ff16fbcb4474ae3d073a52ab7fb56da64d95299), [0x9d3545cd...](https://atlantic.pharosscan.xyz/tx/0x9d3545cd1357f31cf9eb4c061a3c2b73a68ca732437dc6eb36ae9e990d38e927), [0x2567be78...](https://atlantic.pharosscan.xyz/tx/0x2567be785c8003f5bdb6491b4840b17cc938db0b1af5e079e3d741e3a680c169), [0x2c818227...](https://atlantic.pharosscan.xyz/tx/0x2c8182278687ca1fd6bd71eacf84cc2f7aecaaa35bbbde52a6ba51f79334b96b), [0x89ff7451...](https://atlantic.pharosscan.xyz/tx/0x89ff7451a6070d5e4f4b4bfb0fc817fb416333d16d602fcc2a88b4b7e8fad662), [0x8c61cbfe...](https://atlantic.pharosscan.xyz/tx/0x8c61cbfe917e7e21d3f58bf8457600652eaecb36940c13d02802a28083aa4aa4), [0x4a1afd99...](https://atlantic.pharosscan.xyz/tx/0x4a1afd990f7754a788c1c162f05dea2585b29df00637ee99fbc716cff8dbf804) |
| A11 | Interleaved attribution | PASS | 4 transactions attributed: sponsored B sender delta 0 (payer bore 97728000000000 wei), self-paid A bore 21513000000000 wei, rejected A denied QUOTA_EXHAUSTED and bore 64837000000000 wei, direct C naming B denied CALLER_MISMATCH; quota delta exactly one B debit 3200000000000000 wei | [0xafce2ed7...](https://atlantic.pharosscan.xyz/tx/0xafce2ed7ca9b0b57b022c031ac3227740160685aec54d0862a09346375be63bb), [0xf58e20e3...](https://atlantic.pharosscan.xyz/tx/0xf58e20e33ceff548d2eb54d3e1c505b3df9ba20bab7ce6c25d650f328b4597e2), [0x7f07bec7...](https://atlantic.pharosscan.xyz/tx/0x7f07bec7e54bc4301d85ecc243c4947a91e750fe1c95ee219b776f062d87bcae), [0x79c04630...](https://atlantic.pharosscan.xyz/tx/0x79c046306eef70a4c04debd06c5d434d1dec18794380da1afe5bea34e61f8b37) |
| A12 | Unauthorised account | PASS | denial reasons BAD_VOUCHER, BAD_VOUCHER, BAD_VOUCHER, CALLER_MISMATCH; no A or B quota consumed; C balance fell 166633000000000 wei bearing its own fees | [0xa08c828e...](https://atlantic.pharosscan.xyz/tx/0xa08c828e33ededa72817dec7fb2ca9c6e29e2c232dd3aeb47e54218332795e30), [0x169db2a1...](https://atlantic.pharosscan.xyz/tx/0x169db2a13bb330dd55c66248c9f6842c413ea31417ef73f910f9f3b07ad47a0a), [0xc39d8422...](https://atlantic.pharosscan.xyz/tx/0xc39d84229605a4405204b8aa0d709b94b31b7625dd48361ed5c738b502157d1c), [0x08926442...](https://atlantic.pharosscan.xyz/tx/0x0892644272f0e47af00b873bb02ff2c7837463dc138625a2ea3367c29d43257d) |
| A13 | Concurrent approvals, no shared slot | PASS | both concurrent approvals approved (A block 34686947, B block 34686947), each debited exactly its own one slot to zero, off-chain Approved-event pool total 6400000000000000 wei, no shared slot | [0xa04649b5...](https://atlantic.pharosscan.xyz/tx/0xa04649b5309360e0778a7e4c32cacf91ecef932d60234c84b606cefb2d6263aa), [0xf69675b6...](https://atlantic.pharosscan.xyz/tx/0xf69675b6a5e7c161c456c230998e7d58c3d1283cbfc01705d178c523fced35fd) |
| CONTROL | Final B clean control | PASS | final B control approved and executed, sender delta 0, payer bore 99766000000000 wei | [0xf09fae46...](https://atlantic.pharosscan.xyz/tx/0xf09fae466684204951a6843e0c99f5770a0fb9a588c4ac5d5afe0827211a09d7) |

## Configuration transactions

- setAllowedTarget(referenceApp, true): [0x3303d897...](https://atlantic.pharosscan.xyz/tx/0x3303d8970df5381be70917c7fc6f55d3dd726863050c4faa1856b94fac672038)
- setAllowedSelector(referenceApp, run(uint256), true): [0x4bf4e902...](https://atlantic.pharosscan.xyz/tx/0x4bf4e902b7ffa0e022d4462131381b46bebfc81d010be0999492419379d883ee)
- setSenderQuota(C, 0, epoch 10000): [0x6a21222b...](https://atlantic.pharosscan.xyz/tx/0x6a21222b5e991319792f043cf70c7a41289025931c311b66abdf8d434c671ddd)
- setCallCaps(valueCap 0, gasCap 400000): [0xd5661d7b...](https://atlantic.pharosscan.xyz/tx/0xd5661d7ba9f1dce3fa32ec3ba3e8bb4544a7ca9fa7b7c9c3fe00a47acce1656d)
- setSenderQuota(A, 25600000000000000 wei = 8 debits at 320k gas): [0x4dbbff18...](https://atlantic.pharosscan.xyz/tx/0x4dbbff18549798558a0c6aa832a55a4c6252f1357b795b8f13f6ebbff717d839)
- setSenderQuota(B, 16000000000000000 wei = 5 debits at 320k gas): [0x6e3ff92a...](https://atlantic.pharosscan.xyz/tx/0x6e3ff92a553921c7f507753b6923ebcd8c8a803c63ae5f733440f876569769df)
- setSenderQuota(A, spent 25600000000000000 + one debit): [0x49b1586b...](https://atlantic.pharosscan.xyz/tx/0x49b1586b6ed13948a00219dc3516bc81d9b0198831d936f1f0d09c38efe08d5f)
- setSenderQuota(B, spent 6400000000000000 + one debit): [0x50675e07...](https://atlantic.pharosscan.xyz/tx/0x50675e075d5413d9da39825e9d45c19fd048760b25742899e23a6e8a5211fa6e)
- setSenderQuota(B, spent 9600000000000000 + one debit) for final control: [0x9c7531f9...](https://atlantic.pharosscan.xyz/tx/0x9c7531f943ad79896f70a97a0606269e1d624dcd02b15a897455d808bc83cde7)

Earlier superseded configuration transactions from the gas-sizing corrections are recorded in storm-state.json (config-call-caps, config-quota-a, config-quota-b, config2-*).

## End state

- Locked balance after the run: 204.998611155 PROS (205 PROS locked, actual sponsored fees settled from the vault; the vault stays locked until judging finishes).
- Remaining quotas after the run: A 0, B 0, C 0 wei.
- Final B control: [0xf09fae46...](https://atlantic.pharosscan.xyz/tx/0xf09fae466684204951a6843e0c99f5770a0fb9a588c4ac5d5afe0827211a09d7), approved and executed, sender balance delta 0.

## Reproduction

Local suite (no funds, labelled LOCAL):

```
forge test
npm ci
npm run typecheck
npm run test:ts
npm run storm
npm run demo
```

Atlantic funded run (needs the cohort keys in the starter kit .env and a funded sponsor; checkpointed, completed steps are skipped on rerun):

```
npx tsx scripts/storm-atlantic.ts --broadcast
```

Raw per-step records: storm-state.json in this directory.
