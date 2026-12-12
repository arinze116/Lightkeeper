import { isAddress, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { VoucherIssuer } from "../src/voucher.js";

// Issuer CLI (FR-17 to FR-19). The issuer key comes only from the
// ISSUER_PRIVATE_KEY environment variable. Never pass it as an argument.
//
// Example:
//   ISSUER_PRIVATE_KEY=0x... npm run issue-voucher -- \
//     --policy 0x... --sender 0x... --target 0x... --selector 0x55241077 \
//     --value-cap 0 --gas-cap 60000 --nonce 1001 --expiry-minutes 5 \
//     --policy-id 0x... --sender-quota 400000

function arg(name: string): string {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1 || !process.argv[index + 1]) throw new Error(`missing --${name}`);
  return process.argv[index + 1];
}

function addressArg(name: string): Address {
  const value = arg(name);
  if (!isAddress(value)) throw new Error(`--${name} is not an address: ${value}`);
  return value;
}

async function main(): Promise<void> {
  const key = process.env.ISSUER_PRIVATE_KEY;
  if (!key) throw new Error("ISSUER_PRIVATE_KEY environment variable is required");
  const account = privateKeyToAccount(key as Hex);
  const policy = addressArg("policy");
  const sender = addressArg("sender");
  const target = addressArg("target");
  const selector = arg("selector") as Hex;
  const now = Math.floor(Date.now() / 1000);
  const expiryMinutes = Number(arg("expiry-minutes"));

  const issuer = new VoucherIssuer(account, policy, {
    allowlist: new Map([[target.toLowerCase(), new Set([selector.toLowerCase()])]]),
    maxValueCap: BigInt(arg("max-value-cap")),
    maxGasCap: BigInt(arg("max-gas-cap")),
    maxLifetimeSeconds: 600,
    perSenderQuota: new Map([[sender.toLowerCase(), BigInt(arg("sender-quota"))]]),
  });

  const issued = await issuer.issue(
    {
      sender,
      target,
      selector,
      valueCap: BigInt(arg("value-cap")),
      gasCap: BigInt(arg("gas-cap")),
      nonce: BigInt(arg("nonce")),
      expiry: BigInt(now + expiryMinutes * 60),
      policyId: arg("policy-id") as Hex,
    },
    now,
  );

  console.log(
    JSON.stringify(
      {
        issuer: account.address,
        policy,
        voucher: {
          ...issued.voucher,
          valueCap: issued.voucher.valueCap.toString(),
          gasCap: issued.voucher.gasCap.toString(),
          nonce: issued.voucher.nonce.toString(),
          expiry: issued.voucher.expiry.toString(),
        },
        signature: issued.signature,
        payerData: issued.payerData,
        digest: issued.digest,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
