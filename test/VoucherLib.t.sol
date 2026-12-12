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
            expiry: 1_800_000_000,
            policyId: bytes32(uint256(42))
        });
        // Independent ABI encoding and keccak256 with cast.
        bytes32 separator = VoucherLib.domainSeparator(address(0xC0DE));
        assertEq(separator, 0x5fad87d260bbaaf44fd8fadd244f6b41e6db5e66102deae05d884ed053b104b7);
        assertEq(
            VoucherLib.digest(voucher, separator), 0xacbc6d184f4b71a10f5c6e8a7a85e9956d861f2bafe25e902a282d6b027b187d
        );
    }

    function testRejectsMalformedAbiWordsWithoutReverting() external {
        PaymentContext memory context = _context(_voucher());
        _assertDecision(policy, context, DenialCodes.Reason.NONE);
        // Address padding, selector padding, expiry padding, signature offset, length, and tail padding.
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
