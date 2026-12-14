// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Call, PaymentContext} from "../contracts/interfaces/IPaymentContext.sol";
import {DenialCodes} from "../contracts/libraries/DenialCodes.sol";
import {VoucherLib} from "../contracts/libraries/VoucherLib.sol";
import {PolicyFixture} from "./PolicyFixture.sol";

contract PolicyFuzzTest is PolicyFixture {
    function testFuzzRandomContextsRequireValidVouchers(PaymentContext memory context) external {
        policy.setPoolCeiling(type(uint256).max);
        // Keep the structural fields valid so the voucher check is the one
        // under test. Sender, fees, gas, nonce, and payerData stay random.
        context.chainId = 688689;
        context.calls = new Call[](1);
        context.calls[0] = Call({to: address(0xBEEF), value: 0, data: hex"55241077"});
        _assertDenial(context, DenialCodes.Reason.BAD_VOUCHER);
    }

    function testFuzzModifiedSignedNonceInvalidatesVoucher(uint256 newNonce) external {
        if (newNonce == VOUCHER_NONCE) newNonce++;
        PaymentContext memory context = _context(_voucher());
        (VoucherLib.Voucher memory voucher, bytes memory signature) =
            abi.decode(context.payerData, (VoucherLib.Voucher, bytes));
        voucher.nonce = newNonce;
        context.nonce = uint64(newNonce);
        context.payerData = abi.encode(voucher, signature);
        _assertDenial(context, DenialCodes.Reason.BAD_VOUCHER);
    }

    function testFuzzQuotaRemainsNonnegative(uint256 quota, uint64 firstGasLimit, uint64 secondGasLimit) external {
        policy.setPoolCeiling(type(uint256).max);
        policy.setCallCaps(0, type(uint256).max);
        policy.setSenderQuota(ACCOUNT_A, quota, EPOCH_LENGTH);
        VoucherLib.Voucher memory voucher = _voucher();
        voucher.gasCap = type(uint256).max;
        PaymentContext memory first = _context(voucher);
        first.gasLimit = firstGasLimit == 0 ? 1 : firstGasLimit;
        quota = _checkReservation(first, quota);

        voucher.nonce++;
        PaymentContext memory second = _context(voucher);
        second.gasLimit = secondGasLimit == 0 ? 1 : secondGasLimit;
        _checkReservation(second, quota);
    }

    function testFuzzConsumedNoncesNeverApproveAgain(uint256 nonce) external {
        VoucherLib.Voucher memory voucher = _voucher();
        voucher.nonce = nonce;
        // The context nonce is the truncated voucher nonce, so the
        // expiryNonce sits exactly on it and never denies first.
        voucher.expiryNonce = uint64(nonce);
        PaymentContext memory context = _context(voucher);
        assertTrue(_willPay(context));
        assertTrue(policy.usedNonces(nonce));
        _assertDenial(context, DenialCodes.Reason.REPLAY);

        voucher.sender = ACCOUNT_B;
        _assertDenial(_context(voucher), DenialCodes.Reason.REPLAY);
    }

    function _checkReservation(PaymentContext memory context, uint256 quota) private returns (uint256 remaining) {
        uint256 poolBefore = policy.remainingPoolQuota();
        uint256 debit = _debitWei(context);
        bool fits = debit <= quota && debit <= poolBefore;
        assertEq(_willPay(context), fits);
        uint256 reserved = fits ? debit : 0;
        remaining = quota - reserved;
        assertEq(policy.remainingQuota(ACCOUNT_A), remaining);
        assertEq(policy.remainingPoolQuota(), poolBefore - reserved);
        assertEq(policy.usedNonces(context.nonce), fits);
    }
}
