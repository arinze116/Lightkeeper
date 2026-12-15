# Lightkeeper submission proof

Track 1, custom willPay policy contract. Cohort cohort_126.
Repository: https://github.com/arinze116/Lightkeeper

## Funded sponsor on Atlantic (chain 688689)

- Sponsor: 0x1d4187b6562bf007821Fd91f0d0092CcB727C27f (HardenedPolicy v2, no shared pool slot)
- Deployment transaction: https://atlantic.pharosscan.xyz/tx/0xf99ee16958b53032d0b688381b5d31380c6499298ef005534e96867ddb67c036
- setVaultMaxGasPrice cap: 10 gwei, cap transaction https://atlantic.pharosscan.xyz/tx/0x6b876b228caa62d297c811c4d7635ddc7e4ce4f0b9229f16d048794767bf6289, read back as 10000000000 wei.
- Organiser audit passed (source and deployed bytecode, 10740 bytes exact match) and Pharos locked 205 PROS into SponsorRegistry 0x6971878D08a820dCd2ac83a879752788aDE4F6C5 for this sponsor: lock transaction https://atlantic.pharosscan.xyz/tx/0xbb7d2c8e1d4a548f8006cd739d047b7acf72b64965032fe000c1d458a30daa93, block 34648590. Verified on-chain 2026-12-15 before configuring: lockedBalance 205 PROS, cap 10000000000 wei, pending exit 0. No self-funding. The vault stays locked until judging finishes, then the remaining PROS return to Event Treasury per organiser instruction.
- Configured 2026-12-15: allowlist reference app 0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983 selector run(uint256) only, value cap 0, policy gas cap 400000, sender quotas A 8 debits, B 5 debits, C 0 (one debit = 320000 gas x 10 gwei = 0.0032 PROS upfront reserve).

## Storm Suite against the funded sponsor, Atlantic, 2026-12-15

All 13 attacks PASS plus the final B clean control. Full table with every transaction hash: evidence/atlantic-funded/STORM_REPORT.md. Raw records: evidence/atlantic-funded/storm-state.json.

- A1 Identity spoof: PASS. denied SENDER_MISMATCH, quotas unchanged, sender paid 47784000000000 wei Transactions: https://atlantic.pharosscan.xyz/tx/0x1fcdc9b8287a57b12d2b366d842e37425be067a1f911acf0f9ea3ae5a95b27a3
- A2 Voucher replay: PASS. first approved and executed, replay denied REPLAY, A quota debited exactly 3200000000000000 wei Transactions: https://atlantic.pharosscan.xyz/tx/0x4d0095c44cf2ee61ecd8764b6e086cfc75b8967f8b64c4d4ae96f07d2678e37e, https://atlantic.pharosscan.xyz/tx/0x4e50c240bbee52f2bcaf7d657eb20a609a450b56d7cfa7dcbaa65876d2849a38
- A3 Expired voucher: PASS. denied EXPIRED, no quota change Transactions: https://atlantic.pharosscan.xyz/tx/0x18d78769ce9058b26f7115453f688edc438b65641a08e31281a4b3dc90136a51
- A4 Target swap: PASS. denied TARGET_NOT_ALLOWED, no quota change Transactions: https://atlantic.pharosscan.xyz/tx/0x0f2dc97d2cf2632606d02fe369de99a40e6cc9701f693e899ce638070c971b31
- A5 Selector swap: PASS. denied SELECTOR_NOT_ALLOWED, no quota change Transactions: https://atlantic.pharosscan.xyz/tx/0x9255c5cd6457374166c6588ee2145571c40466800036d96b87d0cb309d169ed9
- A6 Value over cap: PASS. denied VALUE_OVER_CAP, no quota change Transactions: https://atlantic.pharosscan.xyz/tx/0xc5efadaa305967f96194470fc325f604486e7f26ad9334ecc80b6fce88d48e54
- A7 Gas over cap: PASS. denied GAS_OVER_CAP, no quota change Transactions: https://atlantic.pharosscan.xyz/tx/0xcfb5321f99275511bb41e8774447589fe3524c8da4699e974272f311beef0c70
- A8 Direct willPay quota burn: PASS. direct call denied CALLER_MISMATCH, protocol-path preview would approve, voucher nonce not consumed Transactions: https://atlantic.pharosscan.xyz/tx/0x03ea00c3a45f96f0c72075bacc58a2e54ed32746a04f5dd3dd2bdbc9dd8fe477
- A9 Revert burn accounting: PASS. approved, target reverted, quota debited 3200000000000000 wei, sender delta 0, payer bore 97715000000000 wei; preflight blocked the repeat (Execution reverted for an unknown reason.) with zero quota change Transactions: https://atlantic.pharosscan.xyz/tx/0x59f1224c5340f22c8a8d85bc860b5724b899b561945db8ec383773a46d941c5d
- A10 Quota exhaustion isolation: PASS. 6 approvals consumed A remaining quota to 0, next denied QUOTA_EXHAUSTED, B control approved and executed Transactions: https://atlantic.pharosscan.xyz/tx/0x2e7aee1f14f05ec3aba2ce9468ecd780f1e1ae994af716f3d73baddd3a7ecf1e, https://atlantic.pharosscan.xyz/tx/0xba3057f4a997632c79a3ef4d1ff16fbcb4474ae3d073a52ab7fb56da64d95299, https://atlantic.pharosscan.xyz/tx/0x9d3545cd1357f31cf9eb4c061a3c2b73a68ca732437dc6eb36ae9e990d38e927, https://atlantic.pharosscan.xyz/tx/0x2567be785c8003f5bdb6491b4840b17cc938db0b1af5e079e3d741e3a680c169, https://atlantic.pharosscan.xyz/tx/0x2c8182278687ca1fd6bd71eacf84cc2f7aecaaa35bbbde52a6ba51f79334b96b, https://atlantic.pharosscan.xyz/tx/0x89ff7451a6070d5e4f4b4bfb0fc817fb416333d16d602fcc2a88b4b7e8fad662, https://atlantic.pharosscan.xyz/tx/0x8c61cbfe917e7e21d3f58bf8457600652eaecb36940c13d02802a28083aa4aa4, https://atlantic.pharosscan.xyz/tx/0x4a1afd990f7754a788c1c162f05dea2585b29df00637ee99fbc716cff8dbf804
- A11 Interleaved attribution: PASS. 4 transactions attributed: sponsored B sender delta 0 (payer bore 97728000000000 wei), self-paid A bore 21513000000000 wei, rejected A denied QUOTA_EXHAUSTED and bore 64837000000000 wei, direct C naming B denied CALLER_MISMATCH; quota delta exactly one B debit 3200000000000000 wei Transactions: https://atlantic.pharosscan.xyz/tx/0xafce2ed7ca9b0b57b022c031ac3227740160685aec54d0862a09346375be63bb, https://atlantic.pharosscan.xyz/tx/0xf58e20e33ceff548d2eb54d3e1c505b3df9ba20bab7ce6c25d650f328b4597e2, https://atlantic.pharosscan.xyz/tx/0x7f07bec7e54bc4301d85ecc243c4947a91e750fe1c95ee219b776f062d87bcae, https://atlantic.pharosscan.xyz/tx/0x79c046306eef70a4c04debd06c5d434d1dec18794380da1afe5bea34e61f8b37
- A12 Unauthorised account: PASS. denial reasons BAD_VOUCHER, BAD_VOUCHER, BAD_VOUCHER, CALLER_MISMATCH; no A or B quota consumed; C balance fell 166633000000000 wei bearing its own fees Transactions: https://atlantic.pharosscan.xyz/tx/0xa08c828e33ededa72817dec7fb2ca9c6e29e2c232dd3aeb47e54218332795e30, https://atlantic.pharosscan.xyz/tx/0x169db2a13bb330dd55c66248c9f6842c413ea31417ef73f910f9f3b07ad47a0a, https://atlantic.pharosscan.xyz/tx/0xc39d84229605a4405204b8aa0d709b94b31b7625dd48361ed5c738b502157d1c, https://atlantic.pharosscan.xyz/tx/0x0892644272f0e47af00b873bb02ff2c7837463dc138625a2ea3367c29d43257d
- A13 Concurrent approvals, no shared slot: PASS. both concurrent approvals approved (A block 34686947, B block 34686947), each debited exactly its own one slot to zero, off-chain Approved-event pool total 6400000000000000 wei, no shared slot Transactions: https://atlantic.pharosscan.xyz/tx/0xa04649b5309360e0778a7e4c32cacf91ecef932d60234c84b606cefb2d6263aa, https://atlantic.pharosscan.xyz/tx/0xf69675b6a5e7c161c456c230998e7d58c3d1283cbfc01705d178c523fced35fd
- CONTROL Final B clean control: PASS. final B control approved and executed, sender delta 0, payer bore 99766000000000 wei Transactions: https://atlantic.pharosscan.xyz/tx/0xf09fae466684204951a6843e0c99f5770a0fb9a588c4ac5d5afe0827211a09d7

Locked balance after the run: 204.998611155 PROS. Remaining quotas A, B and C: 0 wei.
Gas sizing honesty note: two early A2 attempts ran out of gas inside willPay at gasLimit 60000 and 150000 (direct willPay estimateGas on Atlantic is 196562); quota and voucher were untouched, the sender paid, and the run was resized to 320000 before A2 passed. Both attempts are recorded in the storm report and state file.

## Earlier Atlantic evidence (ChallengeSponsor)

Full proof pack with fee attribution: evidence/atlantic/SUBMISSION_PROOF.md

- C identity spoof declined, sender paid: https://atlantic.pharosscan.xyz/tx/0xfee56f7bf09438f031f19131fb69e3d6b424c60663553183e5d78d61356d2951
- A tamper declined, sender paid, A quota unchanged at 0.02 PROS: https://atlantic.pharosscan.xyz/tx/0x8158343bf42e387963a1918c92d47135a2776c7451fb9d3460df7ee7bd3c126b
- B clean control succeeded, payer paid, B quota 0.01 to 0.00946523 PROS: https://atlantic.pharosscan.xyz/tx/0xb31426f53f14c98ed4a55a8b080d1e302dbdb8213305a037b2d051683c4a9be6
- A approved call reverted in target, quota still spent 0.02 to 0.0185 PROS, payer paid: https://atlantic.pharosscan.xyz/tx/0xf2730f1cb8f1beb39a3b7a05746366a164fbb8215c0132d4004c757c4425af18
- A direct willPay call, quota unchanged: https://atlantic.pharosscan.xyz/tx/0xc594994afac687e789fb1d1d09714ab121b3d342e2c30363da1cab0f192c35ee

Accounts: A 0xd774481f8a2AC1ab7FbF34580692C53a3535a9D6, B 0x7d84c0345FbD1Cf9691b0bC7D1dc27eA90357a9A, C 0x03aC4F26D2dA1bAD54D7016e4091EC6080C959Bd. ChallengeSponsor 0xfa219F1493D5ee63cEbC266327E40F0A299D431B.

## Local evidence (labelled LOCAL)

Storm Suite A1 to A13 all pass locally against the real interface shape: evidence/attack-matrix.md. Forge 72 of 72, TypeScript 19 of 19. The Atlantic funded run above is the real-network evidence; local evidence stays labelled LOCAL.

## Policy notes

- willPay selector 0x1e0cf379, deterministic: no block timestamp, number, or hash reads in contracts/, voucher expiry and cooldown are sender-nonce based. Full SponsorRegistry withdraw and claim exit wrappers: requestVaultExit and claimVaultExit, plus fundAndLock, lockedBalance, vaultStatus.
- No shared pool slot: approvals write only sender-keyed and voucher-nonce-keyed storage, so approvals for different senders do not serialise in the parallel scheduler (A13: both concurrent approvals landed in block 34686947). There is no on-chain pool ceiling. Pool totals are aggregated off-chain from Approved events. See docs/adr/0004-no-shared-pool-slot.md.
- This deployment replaced 0xAcCC37ECfAe8dDc5f3bce82953be8a18938c1A39 on 2026-12-14 after organiser review flagged its shared _poolSpent write. Do not submit the old sponsor.

## Reproduction

```
git clone https://github.com/arinze116/Lightkeeper
cd Lightkeeper
forge test
npm ci
npm run typecheck
npm run test:ts
npm run storm
npm run demo
```

Atlantic funded Storm rerun (needs cohort keys in the starter kit .env and a funded sponsor; checkpointed):
`npx tsx scripts/storm-atlantic.ts --broadcast`
