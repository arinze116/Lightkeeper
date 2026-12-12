// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {PaymentContext} from "../contracts/interfaces/IPaymentContext.sol";
import {DenialCodes} from "../contracts/libraries/DenialCodes.sol";
import {VoucherLib} from "../contracts/libraries/VoucherLib.sol";
import {PolicyFixture} from "./PolicyFixture.sol";

contract PolicyFuzzTest is PolicyFixture {
    function testFuzzRandomContextsRequireValidVouchers(PaymentContext memory context) external {
        policy.setPoolCeiling(type(uint256).max, EPOCH_LENGTH);
        _assertDenial(context, DenialCodes.Reason.BAD_VOUCHER);
    }

    function testFuzzModifiedSignedNonceInvalidatesVoucher(uint256 newNonce) external {
        if (newNonce == VOUCHER_NONCE) newNonce++;
        PaymentContext memory context = _context(_voucher());
        (VoucherLib.Voucher memory voucher, bytes memory signature) =
            abi.decode(context.payerData, (VoucherLib.Voucher, bytes));
        voucher.nonce = newNonce;
        context.nonce = newNonce;
        context.payerData = abi.encode(voucher, signature);
        _assertDenial(context, DenialCodes.Reason.BAD_VOUCHER);
    }

    function testFuzzQuotaRemainsNonnegative(uint256 quota, uint256 firstGasLimit, uint256 secondGasLimit) external {
        policy.setPoolCeiling(type(uint256).max, EPOCH_LENGTH);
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
        PaymentContext memory context = _context(voucher);
        assertTrue(_willPay(context));
        assertTrue(policy.usedNonces(nonce));
        _assertDenial(context, DenialCodes.Reason.REPLAY);

        voucher.sender = ACCOUNT_B;
        _assertDenial(_context(voucher), DenialCodes.Reason.REPLAY);
    }

    function _checkReservation(PaymentContext memory context, uint256 quota) private returns (uint256 remaining) {
        uint256 poolBefore = policy.remainingPoolQuota();
        bool fits = context.gasLimit <= quota && context.gasLimit <= poolBefore;
        assertEq(_willPay(context), fits);
        uint256 reserved = fits ? context.gasLimit : 0;
        remaining = quota - reserved;
        assertEq(policy.remainingQuota(ACCOUNT_A), remaining);
        assertEq(policy.remainingPoolQuota(), poolBefore - reserved);
        assertEq(policy.usedNonces(context.nonce), fits);
    }
}
