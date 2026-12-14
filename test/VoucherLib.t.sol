// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {PaymentContext} from "../contracts/interfaces/IPaymentContext.sol";
import {DenialCodes} from "../contracts/libraries/DenialCodes.sol";
import {VoucherLib} from "../contracts/libraries/VoucherLib.sol";
import {PolicyFixture} from "./PolicyFixture.sol";

contract VoucherLibTest is PolicyFixture {
    function testVoucherHashMatchesEip712Vector() external pure {
        VoucherLib.Voucher memory voucher = VoucherLib.Voucher({
            sender: address(0xA11CE),
            target: address(0xBEEF),
            selector: 0x12345678,
            valueCap: 17,
            gasCap: 110_090,
            nonce: 7,
            expiryNonce: 57,
            policyId: bytes32(uint256(42))
        });
        // Independent ABI encoding and keccak256 with cast.
        bytes32 separator = VoucherLib.domainSeparator(address(0xC0DE));
        assertEq(separator, 0x5fad87d260bbaaf44fd8fadd244f6b41e6db5e66102deae05d884ed053b104b7);
        assertEq(
            VoucherLib.digest(voucher, separator), 0x787cff665f68911b1f5b36c4ac8c5d915d450288db9639a0fc1f2f0b1ba84025
        );
    }

    function testRejectsMalformedAbiWordsWithoutReverting() external {
        PaymentContext memory context = _context(_voucher());
        _assertDecision(policy, context, DenialCodes.Reason.NONE);
        // Address padding, selector padding, expiryNonce padding, signature offset, length, and tail padding.
        uint256[7] memory offsets = [uint256(0), 32, 68, 192, 256, 288, 385];
        for (uint256 i; i < offsets.length; ++i) {
            context.payerData[offsets[i]] = hex"01";
            _assertDenial(context, DenialCodes.Reason.BAD_VOUCHER);
            context.payerData[offsets[i]] = hex"00";
        }
    }

    function testRejectsTruncatedAndTrailingPayerDataWithoutReverting() external {
        PaymentContext memory context = _context(_voucher());
        bytes memory canonical = context.payerData;
        context.payerData = new bytes(canonical.length - 1);
        _assertDenial(context, DenialCodes.Reason.BAD_VOUCHER);
        context.payerData = bytes.concat(canonical, hex"00");
        _assertDenial(context, DenialCodes.Reason.BAD_VOUCHER);
    }

    function testRejectsInvalidSignatureRecoveryIdWithoutReverting() external {
        PaymentContext memory context = _context(_voucher());
        context.payerData[384] = hex"00";
        _assertDenial(context, DenialCodes.Reason.BAD_VOUCHER);
    }
}
