// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

library DenialCodes {
    // Existing values keep their numbers so old evidence stays readable.
    // The three real-interface reasons are appended. Denial check order is
    // PRD Appendix 18 with the new structural checks slotted in after the
    // circuit breaker and pool ceiling, before voucher decoding:
    // PAUSED, POOL_CEILING, CALLER_MISMATCH, WRONG_CHAIN,
    // BATCH_NOT_ALLOWED, BAD_VOUCHER, EXPIRED, SENDER_MISMATCH,
    // TARGET_NOT_ALLOWED, SELECTOR_NOT_ALLOWED, VALUE_OVER_CAP,
    // GAS_OVER_CAP, REPLAY, COOLDOWN, QUOTA_EXHAUSTED.
    enum Reason {
        NONE,
        PAUSED,
        POOL_CEILING,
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
