// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

library DenialCodes {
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
        QUOTA_EXHAUSTED
    }
}
