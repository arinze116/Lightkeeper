import { createPublicClient, defineChain, http, type PublicClient } from "viem";

export const ATLANTIC_CHAIN_ID = 688689;
export const ATLANTIC_RPC_URL = "https://atlantic.dplabs-internal.com";
export const ATLANTIC_EXPLORER_URL = "https://atlantic.pharosscan.xyz";

// Published public RPC limits for Atlantic Testnet.
export const RPC_REQUEST_LIMIT = 500;
export const RPC_WINDOW_MS = 5 * 60 * 1000;
export const RPC_MAX_PENDING_PER_ADDRESS = 64;

export const atlanticChain = defineChain({
  id: ATLANTIC_CHAIN_ID,
  name: "Pharos Atlantic Testnet",
  nativeCurrency: { name: "PHRS", symbol: "PHRS", decimals: 18 },
  rpcUrls: { default: { http: [ATLANTIC_RPC_URL] } },
  blockExplorers: { default: { name: "PharosScan Atlantic", url: ATLANTIC_EXPLORER_URL } },
  testnet: true,
});

// The local chain deliberately uses the Atlantic chain ID, because the policy
// contract checks block.chainid and the voucher domain binds chain 688689.
// It is a local Anvil instance, not Atlantic. Evidence from it is labelled LOCAL.
export function localChain(rpcUrl: string) {
  return defineChain({
    id: ATLANTIC_CHAIN_ID,
    name: "Lightkeeper local Anvil (chain ID mirrors Atlantic)",
    nativeCurrency: { name: "PHRS", symbol: "PHRS", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
    testnet: true,
  });
}

export type ChainMode = "atlantic" | "local";

export function makePublicClient(mode: ChainMode, rpcUrl?: string): PublicClient {
  const chain = mode === "atlantic" ? atlanticChain : localChain(rpcUrl ?? "http://127.0.0.1:8546");
  return createPublicClient({ chain, transport: http(rpcUrl) }) as PublicClient;
}

/**
 * Sliding window pacer for RPC citizenship. Defaults match the published
 * Atlantic public limits: 500 requests per five minutes.
 */
export class RpcPacer {
  private timestamps: number[] = [];

  constructor(
    private readonly limit: number = RPC_REQUEST_LIMIT,
    private readonly windowMs: number = RPC_WINDOW_MS,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  /** Milliseconds until the next request may proceed. Zero means go now. */
  waitMs(): number {
    const cutoff = this.now() - this.windowMs;
    this.timestamps = this.timestamps.filter((t) => t > cutoff);
    if (this.timestamps.length < this.limit) return 0;
    return this.timestamps[0] + this.windowMs - this.now();
  }

  async acquire(): Promise<void> {
    for (;;) {
      const wait = this.waitMs();
      if (wait <= 0) break;
      await this.sleep(wait);
    }
    this.timestamps.push(this.now());
  }

  get inWindow(): number {
    const cutoff = this.now() - this.windowMs;
    return this.timestamps.filter((t) => t > cutoff).length;
  }
}

export function isRateLimitError(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error);
  return /429|rate.?limit|too many requests/i.test(text);
}

/** Retry with backoff on rate limit responses only. Other errors throw at once. */
export async function withRateLimitRetry<T>(
  fn: () => Promise<T>,
  options: { retries?: number; baseDelayMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<T> {
  const retries = options.retries ?? 4;
  const baseDelayMs = options.baseDelayMs ?? 1000;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (error) {
      if (!isRateLimitError(error) || attempt >= retries) throw error;
      await sleep(baseDelayMs * 2 ** attempt);
      attempt += 1;
    }
  }
}

export function explorerTxUrl(hash: string): string {
  return `${ATLANTIC_EXPLORER_URL}/tx/${hash}`;
}
