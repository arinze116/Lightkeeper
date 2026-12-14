// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

library DenialCodes {
    // Denial check order is PRD Appendix 18 with the structural checks
    // slotted in after the circuit breaker, before voucher decoding:
    // PAUSED, CALLER_MISMATCH, WRONG_CHAIN, BATCH_NOT_ALLOWED,
    // BAD_VOUCHER, EXPIRED, SENDER_MISMATCH, TARGET_NOT_ALLOWED,
    // SELECTOR_NOT_ALLOWED, VALUE_OVER_CAP, GAS_OVER_CAP, REPLAY,
    // COOLDOWN, QUOTA_EXHAUSTED.
    // POOL_CEILING was removed with the on-chain pool ceiling on
    // 2026-12-14 (ADR 0004). Every reason after PAUSED therefore
    // shifted down by one number compared with the first Atlantic
    // deployment. Evidence written before that date uses the old
    // numbering. The TypeScript DENIAL_REASONS list in src/abi.ts
    // matches this order.
    enum Reason {
        NONE,
        PAUSED,
        BAD_VOUCHER,
        EXPIRED,
        SENDER_MISMATCH,
        TARGET_NOT_ALLOWED,
        SELECTOR_NOT_ALLOWED,
        VALUE_OVER_CAP,
        GAS_OVER_CAP,
        REPLAY,
        COOLDOWN,
        QUOTA_EXHAUSTED,
        CALLER_MISMATCH,
        WRONG_CHAIN,
        BATCH_NOT_ALLOWED
    }
}
