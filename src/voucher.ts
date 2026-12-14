import {
  decodeAbiParameters,
  encodeAbiParameters,
  hashTypedData,
  type Address,
  type Hex,
  type LocalAccount,
} from "viem";
import { ATLANTIC_CHAIN_ID } from "./chain.js";

export interface Voucher {
  sender: Address;
  target: Address;
  selector: Hex;
  valueCap: bigint;
  gasCap: bigint;
  nonce: bigint;
  expiryNonce: bigint;
  policyId: Hex;
}

export const voucherTypes = {
  Voucher: [
    { name: "sender", type: "address" },
    { name: "target", type: "address" },
    { name: "selector", type: "bytes4" },
    { name: "valueCap", type: "uint256" },
    { name: "gasCap", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "expiryNonce", type: "uint64" },
    { name: "policyId", type: "bytes32" },
  ],
} as const;

export function voucherDomain(policyAddress: Address) {
  return {
    name: "Lightkeeper",
    version: "1",
    chainId: ATLANTIC_CHAIN_ID,
    verifyingContract: policyAddress,
  } as const;
}

/** EIP-712 digest. Must match VoucherLib.digest in the contract. Tested. */
export function hashVoucher(voucher: Voucher, policyAddress: Address): Hex {
  return hashTypedData({
    domain: voucherDomain(policyAddress),
    types: voucherTypes,
    primaryType: "Voucher",
    message: voucher,
  });
}

const voucherTuple = {
  type: "tuple",
  components: [
    { name: "sender", type: "address" },
    { name: "target", type: "address" },
    { name: "selector", type: "bytes4" },
    { name: "valueCap", type: "uint256" },
    { name: "gasCap", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "expiryNonce", type: "uint64" },
    { name: "policyId", type: "bytes32" },
  ],
} as const;

/** payerData encoding: abi.encode(voucher, signature), as VoucherLib expects. */
export function encodePayerData(voucher: Voucher, signature: Hex): Hex {
  return encodeAbiParameters([voucherTuple, { type: "bytes" }], [voucher, signature]);
}

export function decodePayerData(payerData: Hex): { voucher: Voucher; signature: Hex } {
  const [voucher, signature] = decodeAbiParameters([voucherTuple, { type: "bytes" }], payerData);
  return { voucher: voucher as Voucher, signature: signature as Hex };
}

export async function signVoucher(
  account: LocalAccount,
  voucher: Voucher,
  policyAddress: Address,
): Promise<Hex> {
  return account.signTypedData({
    domain: voucherDomain(policyAddress),
    types: voucherTypes,
    primaryType: "Voucher",
    message: voucher,
  });
}

export interface IssuerConfig {
  /** target address (lowercase) to allowed selectors (lowercase) */
  allowlist: Map<string, Set<string>>;
  maxValueCap: bigint;
  maxGasCap: bigint;
  /** Maximum distance from the sender nonce to expiryNonce. Mirrors the policy maxVoucherNonceWindow, default 100. */
  maxVoucherNonceWindow: bigint;
  /** per-sender issuance quota in gas units (sum of voucher gas caps). On-chain quota is wei, so size this with the fee in mind. */
  perSenderQuota: Map<string, bigint>;
}

export interface IssueRequest {
  sender: Address;
  target: Address;
  selector: Hex;
  valueCap: bigint;
  gasCap: bigint;
  nonce: bigint;
  expiryNonce: bigint;
  policyId: Hex;
}

export interface IssuedVoucher {
  voucher: Voucher;
  signature: Hex;
  payerData: Hex;
  digest: Hex;
}

/**
 * Voucher issuer with defence in depth checks (FR-17 to FR-19).
 * It refuses non-allowlisted calls, caps above policy limits, an
 * expiryNonce behind the sender nonce or beyond the policy nonce window,
 * and issuance beyond the per-sender quota it mirrors. Expiry is a sender
 * nonce, not a timestamp, because willPay must stay deterministic.
 * On-chain checks remain the authority.
 */
export class VoucherIssuer {
  private issuedBySender = new Map<string, bigint>();

  constructor(
    private readonly account: LocalAccount,
    private readonly policyAddress: Address,
    private readonly config: IssuerConfig,
  ) {}

  get address(): Address {
    return this.account.address;
  }

  issuedFor(sender: Address): bigint {
    return this.issuedBySender.get(sender.toLowerCase()) ?? 0n;
  }

  /**
   * Issue a voucher. `senderNonce` is the sender transaction nonce the
   * voucher is issued against, normally the sender's current on-chain
   * nonce. The voucher stays usable while the sender nonce has not
   * passed request.expiryNonce.
   */
  async issue(request: IssueRequest, senderNonce: bigint): Promise<IssuedVoucher> {
    const selectors = this.config.allowlist.get(request.target.toLowerCase());
    if (!selectors) throw new Error(`issuer refuses: target ${request.target} is not allowlisted`);
    if (!selectors.has(request.selector.toLowerCase())) {
      throw new Error(`issuer refuses: selector ${request.selector} is not allowlisted for ${request.target}`);
    }
    if (request.valueCap > this.config.maxValueCap) {
      throw new Error(`issuer refuses: valueCap ${request.valueCap} exceeds policy limit ${this.config.maxValueCap}`);
    }
    if (request.gasCap > this.config.maxGasCap) {
      throw new Error(`issuer refuses: gasCap ${request.gasCap} exceeds policy limit ${this.config.maxGasCap}`);
    }
    if (request.gasCap === 0n) throw new Error("issuer refuses: gasCap is zero");
    if (request.expiryNonce < senderNonce) {
      throw new Error(
        `issuer refuses: expiryNonce ${request.expiryNonce} is behind sender nonce ${senderNonce}, already expired`,
      );
    }
    const window = request.expiryNonce - senderNonce;
    if (window > this.config.maxVoucherNonceWindow) {
      throw new Error(
        `issuer refuses: expiryNonce is ${window} nonces out, beyond maximum ${this.config.maxVoucherNonceWindow}`,
      );
    }
    const quota = this.config.perSenderQuota.get(request.sender.toLowerCase());
    if (quota === undefined) throw new Error(`issuer refuses: no issuance quota configured for ${request.sender}`);
    const already = this.issuedFor(request.sender);
    if (already + request.gasCap > quota) {
      throw new Error(
        `issuer refuses: issuance quota exceeded for ${request.sender} (${already} + ${request.gasCap} > ${quota})`,
      );
    }

    const voucher: Voucher = { ...request };
    const signature = await signVoucher(this.account, voucher, this.policyAddress);
    this.issuedBySender.set(request.sender.toLowerCase(), already + request.gasCap);
    return {
      voucher,
      signature,
      payerData: encodePayerData(voucher, signature),
      digest: hashVoucher(voucher, this.policyAddress),
    };
  }
}
