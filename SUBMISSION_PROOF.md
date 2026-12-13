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

Storm Suite A1 to A13 all pass locally against the real interface shape: evidence/attack-matrix.md. Forge 57 of 57, TypeScript 17 of 17.

## Honest status

Track 1 funding requested 2026-12-13 at a 10 gwei cap. Lightkeeper policy deployment to Atlantic and Storm run against the own sponsor depend on the funding decision expected Thu 17 Dec 2026. No self-funding. The ChallengeSponsor evidence above is real Atlantic evidence and meets the on-chain boundary requirement per the Step 2 guide.

## Reproduction

forge test
npm ci
npm run typecheck
npm run test:ts
npm run storm
npm run demo
