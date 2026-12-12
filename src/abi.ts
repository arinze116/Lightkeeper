// Minimal ABIs matching the Phase 1 contracts exactly.
// ASSUMPTION: the PaymentContext tuple mirrors contracts/interfaces/IPaymentContext.sol
// and will change when the Pharos Quickstart publishes the real interface.

export const DENIAL_REASONS = [
  "NONE",
  "PAUSED",
  "POOL_CEILING",
  "BAD_VOUCHER",
  "EXPIRED",
  "SENDER_MISMATCH",
  "TARGET_NOT_ALLOWED",
  "SELECTOR_NOT_ALLOWED",
  "VALUE_OVER_CAP",
  "GAS_OVER_CAP",
  "REPLAY",
  "COOLDOWN",
  "QUOTA_EXHAUSTED",
] as const;

export type DenialReason = (typeof DENIAL_REASONS)[number];

export function denialReason(index: number): DenialReason {
  return DENIAL_REASONS[index] ?? "BAD_VOUCHER";
}

const paymentContextComponents = [
  { name: "sender", type: "address" },
  { name: "target", type: "address" },
  { name: "selector", type: "bytes4" },
  { name: "value", type: "uint256" },
  { name: "gasLimit", type: "uint256" },
  { name: "gasPrice", type: "uint256" },
  { name: "payerData", type: "bytes" },
  { name: "nonce", type: "uint256" },
] as const;

export const policyAbi = [
  {
    type: "constructor",
    inputs: [
      { name: "initialOwner", type: "address" },
      { name: "initialIssuer", type: "address" },
      { name: "id", type: "bytes32" },
      { name: "policyMode", type: "uint8" },
      { name: "caller", type: "address" },
    ],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "willPay",
    inputs: [{ name: "context", type: "tuple", components: paymentContextComponents }],
    outputs: [{ name: "approved", type: "bool" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "preview",
    inputs: [{ name: "context", type: "tuple", components: paymentContextComponents }],
    outputs: [
      { name: "approved", type: "bool" },
      { name: "reason", type: "uint8" },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "remainingQuota",
    inputs: [{ name: "sender", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "remainingPoolQuota",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "domainSeparator",
    inputs: [],
    outputs: [{ name: "", type: "bytes32" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "policyId",
    inputs: [],
    outputs: [{ name: "", type: "bytes32" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "issuer",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "paused",
    inputs: [],
    outputs: [{ name: "", type: "bool" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "usedNonces",
    inputs: [{ name: "nonce", type: "uint256" }],
    outputs: [{ name: "", type: "bool" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "setAllowedTarget",
    inputs: [
      { name: "target", type: "address" },
      { name: "allowed", type: "bool" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "setAllowedSelector",
    inputs: [
      { name: "target", type: "address" },
      { name: "selector", type: "bytes4" },
      { name: "allowed", type: "bool" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "setCallCaps",
    inputs: [
      { name: "newValueCap", type: "uint256" },
      { name: "newGasCap", type: "uint256" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "setSenderQuota",
    inputs: [
      { name: "sender", type: "address" },
      { name: "quota", type: "uint256" },
      { name: "epochLength", type: "uint64" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "setPoolCeiling",
    inputs: [
      { name: "ceiling", type: "uint256" },
      { name: "epochLength", type: "uint64" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "setPaused",
    inputs: [{ name: "shouldPause", type: "bool" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "event",
    name: "Approved",
    inputs: [
      { name: "sender", type: "address", indexed: true },
      { name: "target", type: "address", indexed: true },
      { name: "selector", type: "bytes4", indexed: true },
      { name: "gasCap", type: "uint256", indexed: false },
      { name: "quotaBefore", type: "uint256", indexed: false },
      { name: "quotaAfter", type: "uint256", indexed: false },
      { name: "reason", type: "uint8", indexed: false },
    ],
  },
  {
    type: "event",
    name: "Denied",
    inputs: [
      { name: "sender", type: "address", indexed: true },
      { name: "target", type: "address", indexed: true },
      { name: "selector", type: "bytes4", indexed: true },
      { name: "gasCap", type: "uint256", indexed: false },
      { name: "quotaBefore", type: "uint256", indexed: false },
      { name: "quotaAfter", type: "uint256", indexed: false },
      { name: "reason", type: "uint8", indexed: false },
    ],
  },
] as const;

export const referenceAppAbi = [
  {
    type: "function",
    name: "setValue",
    inputs: [{ name: "newValue", type: "uint256" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "value",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  { type: "error", name: "ZeroValue", inputs: [] },
] as const;

export const sponsorTargetAbi = [
  {
    type: "function",
    name: "setValue",
    inputs: [{ name: "newValue", type: "uint256" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "setAlternateValue",
    inputs: [{ name: "newValue", type: "uint256" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "value",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
] as const;
