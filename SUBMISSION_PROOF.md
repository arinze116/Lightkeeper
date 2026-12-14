# Lightkeeper submission proof

Track 1, custom willPay policy contract. Cohort cohort_126.
Repository: https://github.com/arinze116/Lightkeeper

## Real Atlantic evidence (ChallengeSponsor)

Full proof pack with fee attribution: evidence/atlantic/SUBMISSION_PROOF.md
Boundary summary: evidence/atlantic/boundary-summary.json

- C identity spoof declined, sender paid: https://atlantic.pharosscan.xyz/tx/0xfee56f7bf09438f031f19131fb69e3d6b424c60663553183e5d78d61356d2951
- A tamper declined, sender paid, A quota unchanged at 0.02 PROS: https://atlantic.pharosscan.xyz/tx/0x8158343bf42e387963a1918c92d47135a2776c7451fb9d3460df7ee7bd3c126b
- B clean control succeeded, payer paid, B quota 0.01 to 0.00946523 PROS: https://atlantic.pharosscan.xyz/tx/0xb31426f53f14c98ed4a55a8b080d1e302dbdb8213305a037b2d051683c4a9be6
- A approved call reverted in target, quota still spent 0.02 to 0.0185 PROS, payer paid: https://atlantic.pharosscan.xyz/tx/0xf2730f1cb8f1beb39a3b7a05746366a164fbb8215c0132d4004c757c4425af18
- A direct willPay call, quota unchanged: https://atlantic.pharosscan.xyz/tx/0xc594994afac687e789fb1d1d09714ab121b3d342e2c30363da1cab0f192c35ee

Accounts: A 0xd774481f8a2AC1ab7FbF34580692C53a3535a9D6, B 0x7d84c0345FbD1Cf9691b0bC7D1dc27eA90357a9A, C 0x03aC4F26D2dA1bAD54D7016e4091EC6080C959Bd. ChallengeSponsor 0xfa219F1493D5ee63cEbC266327E40F0A299D431B.

## Local evidence (labelled LOCAL)

Storm Suite A1 to A13 all pass locally against the real interface shape: evidence/attack-matrix.md. Forge 72 of 72, TypeScript 19 of 19.

## Deployed Lightkeeper sponsor (Atlantic, chain 688689)

- Sponsor: 0x1d4187b6562bf007821Fd91f0d0092CcB727C27f
- Deployment transaction: https://atlantic.pharosscan.xyz/tx/0xf99ee16958b53032d0b688381b5d31380c6499298ef005534e96867ddb67c036
- setVaultMaxGasPrice cap: 10 gwei, verified by reading vaultStatus maxGasPriceWei and registry maxGasPriceOf back as 10000000000 wei from SponsorRegistry 0x6971878d08a820dcd2ac83a879752788ade4f6c5. Locked balance 0, no pending exit.
- Cap transaction: https://atlantic.pharosscan.xyz/tx/0x6b876b228caa62d297c811c4d7635ddc7e4ce4f0b9229f16d048794767bf6289
- willPay selector 0x1e0cf379, deterministic: no block timestamp, number, or hash reads in contracts/, voucher expiry and cooldown are sender-nonce based. Full SponsorRegistry withdraw and claim exit wrappers: requestVaultExit and claimVaultExit, plus fundAndLock, lockedBalance, vaultStatus.
- No shared pool slot: approvals write only sender-keyed and voucher-nonce-keyed storage, so approvals for different senders do not serialise in the parallel scheduler. There is no on-chain pool ceiling. Pool totals are aggregated off-chain from Approved events. Per-sender quota, cooldown, expiry, and voucher enforcement are unchanged. See docs/adr/0004-no-shared-pool-slot.md.
- This deployment replaced 0xAcCC37ECfAe8dDc5f3bce82953be8a18938c1A39 on 2026-12-14 after organiser review flagged its shared _poolSpent write. Same constructor parameters: registry above, owner and initial issuer account A, policyId keccak256 of "Lightkeeper cohort_126 v1", Mode Stateful. Budgets start at zero, so the sponsor denies positive reserves until configured and funded. Account B was not used and its nonce stayed at 2.

## Honest status

Track 1 funding requested 2026-12-13 at a 10 gwei cap. Organiser review on 2026-12-14 asked for the shared _poolSpent write to be removed, a redeploy, and the 10 gwei cap on the new sponsor. That is done and recorded above. Locking the registry balance and running Storm against the own sponsor depend on the funding decision expected Thu 17 Dec 2026. No self-funding. The ChallengeSponsor evidence above is real Atlantic evidence and meets the on-chain boundary requirement per the Step 2 guide.

## Reproduction

forge test
npm ci
npm run typecheck
npm run test:ts
npm run storm
npm run demo
