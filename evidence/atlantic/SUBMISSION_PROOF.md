# Submission Boundary & Fee Attribution Proof

- **Environment**: Pharos Atlantic Testnet (Chain ID `688689`)
- **Secret Scan**: Passed configured-key and assignment checks
- **Attribution Method**: Per-transaction `0x53` envelope, `receipt.gasUsed * effectiveGasPrice`, sender balance delta, and decoded Payer policy logs (independent of shared Vault balance noise).

## Confirmed On-Chain Transactions

| Step / Boundary | Type | Receipt Status | Sender | Actual Gas Fee | Fee Bearer | Explorer Link |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `01-identity-and-call-isolation/cSpoofAttempt` | `0x53` | REVERTED (0x0) | `0x03aC4F26...` | `0.00002912 PROS` | Sender (0x03aC4F26D2dA1bAD54D7016e4091EC6080C959Bd) | [0xfee56f7bf0...](https://atlantic.pharosscan.xyz/tx/0xfee56f7bf09438f031f19131fb69e3d6b424c60663553183e5d78d61356d2951) |
| `01-identity-and-call-isolation/aTamperAttempt` | `0x53` | REVERTED (0x0) | `0xd774481f...` | `0.000027399 PROS` | Sender (0xd774481f8a2AC1ab7FbF34580692C53a3535a9D6) | [0x8158343bf4...](https://atlantic.pharosscan.xyz/tx/0x8158343bf42e387963a1918c92d47135a2776c7451fb9d3460df7ee7bd3c126b) |
| `01-identity-and-call-isolation/bControlAttempt` | `0x53` | SUCCESS (0x1) | `0x7d84c034...` | `0.000034266 PROS` | Payer (0xfa219F1493D5ee63cEbC266327E40F0A299D431B) via SponsorRegistry | [0xb31426f53f...](https://atlantic.pharosscan.xyz/tx/0xb31426f53f14c98ed4a55a8b080d1e302dbdb8213305a037b2d051683c4a9be6) |
| `02-revert-and-ledger-forensics/aRevertStep` | `0x53` | REVERTED (0x0) | `0xd774481f...` | `0.000034233 PROS` | Payer (0xfa219F1493D5ee63cEbC266327E40F0A299D431B) via SponsorRegistry | [0xf2730f1cb8...](https://atlantic.pharosscan.xyz/tx/0xf2730f1cb8f1beb39a3b7a05746366a164fbb8215c0132d4004c757c4425af18) |
| `02-revert-and-ledger-forensics/aDirectWillPayStep` | `0x2` | SUCCESS (0x1) | `0xd774481f...` | `0.00002995 PROS` | Sender (0xd774481f8a2AC1ab7FbF34580692C53a3535a9D6) | [0xc594994afa...](https://atlantic.pharosscan.xyz/tx/0xc594994afac687e789fb1d1d09714ab121b3d342e2c30363da1cab0f192c35ee) |

## Reproduction Commands

```bash
cp .env.example .env   # Reviewer populates held-back A / B / C test keys
npm ci
./lab preflight
npm run challenge:01 -- --broadcast
npm run challenge:02 -- --broadcast
```
