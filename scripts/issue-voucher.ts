import { isAddress, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { VoucherIssuer } from "../src/voucher.js";

// Issuer CLI (FR-17 to FR-19). The issuer key comes only from the
// ISSUER_PRIVATE_KEY environment variable. Never pass it as an argument.
//
// Expiry is a sender nonce, not a time. Pass the sender's current
// transaction nonce and how many sender nonces the voucher stays valid
// for. The policy window defaults to 100 nonces.
//
// Example:
//   ISSUER_PRIVATE_KEY=0x... npm run issue-voucher -- \
//     --policy 0x... --sender 0x... --target 0x... --selector 0x55241077 \
//     --value-cap 0 --gas-cap 60000 --nonce 1001 --sender-nonce 42 \
//     --validity-nonces 50 --policy-id 0x... --sender-quota 400000

function arg(name: string, fallback?: string): string {
  const index = process.argv.indexOf(`--${name}`);
  if (index !== -1 && process.argv[index + 1]) return process.argv[index + 1];
  if (fallback !== undefined) return fallback;
  throw new Error(`missing --${name}`);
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
  const senderNonce = BigInt(arg("sender-nonce"));
  const validityNonces = BigInt(arg("validity-nonces"));

  const issuer = new VoucherIssuer(account, policy, {
    allowlist: new Map([[target.toLowerCase(), new Set([selector.toLowerCase()])]]),
    maxValueCap: BigInt(arg("max-value-cap")),
    maxGasCap: BigInt(arg("max-gas-cap")),
    maxVoucherNonceWindow: BigInt(arg("max-nonce-window", "100")),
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
      expiryNonce: senderNonce + validityNonces,
      policyId: arg("policy-id") as Hex,
    },
    senderNonce,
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
          expiryNonce: issued.voucher.expiryNonce.toString(),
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
