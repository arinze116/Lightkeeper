// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {HardenedPolicy} from "../contracts/HardenedPolicy.sol";
import {IHardenedPolicy} from "../contracts/interfaces/IHardenedPolicy.sol";
import {Call, IPaymentContext, PaymentContext} from "../contracts/interfaces/IPaymentContext.sol";
import {DenialCodes} from "../contracts/libraries/DenialCodes.sol";
import {VoucherLib} from "../contracts/libraries/VoucherLib.sol";
import {MockReferenceApp} from "../contracts/mocks/MockReferenceApp.sol";
import {MockSponsorTarget} from "../contracts/mocks/MockSponsorTarget.sol";
import {PolicyFixture} from "./PolicyFixture.sol";

contract HardenedPolicyTest is PolicyFixture {
    function testApprovesAndEmitsGasReservation() external {
        PaymentContext memory context = _context(_voucher());
        _assertDecision(policy, context, DenialCodes.Reason.NONE);
        assertFalse(policy.usedNonces(VOUCHER_NONCE));
        assertEq(policy.remainingQuota(ACCOUNT_A), A_QUOTA);

        vm.expectEmit(true, true, true, true, address(policy));
        emit IHardenedPolicy.Approved(
            ACCOUNT_A,
            context.calls[0].to,
            MockReferenceApp.setValue.selector,
            GAS_LIMIT * MAX_FEE_PER_GAS,
            A_QUOTA,
            A_QUOTA - GAS_LIMIT,
            DenialCodes.Reason.NONE
        );
        assertTrue(_willPay(context));
        assertTrue(policy.usedNonces(VOUCHER_NONCE));
        assertEq(policy.remainingQuota(ACCOUNT_A), A_QUOTA - GAS_LIMIT);
        assertEq(policy.remainingQuota(ACCOUNT_B), B_QUOTA);
    }

    function testDeniesPaused() external {
        policy.setPaused(true);
        _assertDenial(_context(_voucher()), DenialCodes.Reason.PAUSED);
    }

    function testApprovalsForTwoSendersWriteNoSharedSlot() external {
        // The parallel scheduler serialises transactions that write a
        // common storage slot. Approvals for different senders must
        // write disjoint slot sets: each approval touches only its own
        // sender budget, its own last-approval record, and its voucher
        // nonce. There is no shared pool counter.
        VoucherLib.Voucher memory voucherA = _voucher();
        vm.record();
        assertTrue(_willPay(_context(voucherA)));
        (, bytes32[] memory writesA) = vm.accesses(address(policy));
        assertTrue(writesA.length > 0);

        VoucherLib.Voucher memory voucherB = _voucher();
        voucherB.sender = ACCOUNT_B;
        voucherB.nonce++;
        vm.record();
        assertTrue(_willPay(_context(voucherB)));
        (, bytes32[] memory writesB) = vm.accesses(address(policy));
        assertTrue(writesB.length > 0);

        for (uint256 i = 0; i < writesA.length; i++) {
            for (uint256 j = 0; j < writesB.length; j++) {
                assertTrue(writesA[i] != writesB[j]);
            }
        }
        // Each sender debited exactly its own budget.
        assertEq(policy.remainingQuota(ACCOUNT_A), A_QUOTA - GAS_LIMIT);
        assertEq(policy.remainingQuota(ACCOUNT_B), B_QUOTA - GAS_LIMIT);
    }

    function testNoSharedCeilingDeniesSecondSender() external {
        // Each sender has exactly one slot of its own quota. Both
        // approvals succeed even though their combined debit is twice
        // one slot, because no on-chain pool ceiling gates them. The
        // next request from either sender denies on its own quota and
        // returns false.
        policy.setSenderQuota(ACCOUNT_A, GAS_LIMIT, EPOCH_LENGTH);
        policy.setSenderQuota(ACCOUNT_B, GAS_LIMIT, EPOCH_LENGTH);
        VoucherLib.Voucher memory voucher = _voucher();
        assertTrue(_willPay(_context(voucher)));
        voucher.sender = ACCOUNT_B;
        voucher.nonce++;
        assertTrue(_willPay(_context(voucher)));
        assertEq(policy.remainingQuota(ACCOUNT_A), 0);
        assertEq(policy.remainingQuota(ACCOUNT_B), 0);
        voucher.nonce++;
        _assertDenial(_context(voucher), DenialCodes.Reason.QUOTA_EXHAUSTED);
        voucher.sender = ACCOUNT_A;
        voucher.nonce++;
        _assertDenial(_context(voucher), DenialCodes.Reason.QUOTA_EXHAUSTED);
    }

    function testDeniesMalformedVoucher() external {
        PaymentContext memory context = _context(_voucher());
        context.payerData = hex"01";
        _assertDenial(context, DenialCodes.Reason.BAD_VOUCHER);
    }

    function testDeniesVoucherWithWrongPolicyId() external {
        VoucherLib.Voucher memory voucher = _voucher();
        voucher.policyId = bytes32(uint256(1));
        _assertDenial(_context(voucher), DenialCodes.Reason.BAD_VOUCHER);
    }

    function testDeniesVoucherSignedForAnotherPolicyAddress() external {
        HardenedPolicy other = _configuredPolicy(IHardenedPolicy.Mode.Stateful);
        VoucherLib.Voucher memory voucher = _voucher();
        PaymentContext memory context = _context(voucher);
        context.payerData = _encode(voucher, other.domainSeparator());
        _assertDenial(context, DenialCodes.Reason.BAD_VOUCHER);
    }

    function testDeniesVoucherOnAnotherChain() external {
        PaymentContext memory context = _context(_voucher());
        vm.chainId(688690);
        _assertDenial(context, DenialCodes.Reason.WRONG_CHAIN);
    }

    function testDeniesContextForAnotherChain() external {
        PaymentContext memory context = _context(_voucher());
        context.chainId = 1;
        _assertDenial(context, DenialCodes.Reason.WRONG_CHAIN);
    }

    function testWillPaySelectorMatchesOrganiserKit() external pure {
        assertEq(uint256(uint32(IPaymentContext.willPay.selector)), 0x1e0cf379);
    }

    function testDeniesBatchCalls() external {
        PaymentContext memory context = _context(_voucher());
        Call memory single = context.calls[0];
        context.calls = new Call[](2);
        context.calls[0] = single;
        context.calls[1] = single;
        _assertDenial(context, DenialCodes.Reason.BATCH_NOT_ALLOWED);
    }

    function testDeniesEmptyCalls() external {
        PaymentContext memory context = _context(_voucher());
        context.calls = new Call[](0);
        _assertDenial(context, DenialCodes.Reason.BATCH_NOT_ALLOWED);
    }

    function testDeniesShortCallData() external {
        PaymentContext memory context = _context(_voucher());
        context.calls[0].data = hex"5524";
        _assertDenial(context, DenialCodes.Reason.SELECTOR_NOT_ALLOWED);
    }

    function testQuotaDebitIsWeiReserve() external {
        PaymentContext memory context = _context(_voucher());
        context.maxFeePerGas = 3;
        assertTrue(_willPay(context));
        assertEq(policy.remainingQuota(ACCOUNT_A), A_QUOTA - GAS_LIMIT * 3);
        assertEq(policy.remainingQuota(ACCOUNT_B), B_QUOTA);
    }

    function testFeeCanExhaustQuotaThatFitsGasLimit() external {
        policy.setSenderQuota(ACCOUNT_A, GAS_LIMIT * 2, EPOCH_LENGTH);
        PaymentContext memory context = _context(_voucher());
        context.maxFeePerGas = 3;
        _assertDenial(context, DenialCodes.Reason.QUOTA_EXHAUSTED);
    }

    function testHugeFeeDeniesWithoutReverting() external {
        PaymentContext memory context = _context(_voucher());
        context.maxFeePerGas = type(uint256).max;
        // The reserve saturates at the uint256 maximum, far above the
        // sender quota, so this denies on quota without reverting.
        _assertDenial(context, DenialCodes.Reason.QUOTA_EXHAUSTED);
    }

    function testZeroFeeDebitsZeroWei() external {
        PaymentContext memory context = _context(_voucher());
        context.maxFeePerGas = 0;
        assertTrue(_willPay(context));
        assertEq(policy.remainingQuota(ACCOUNT_A), A_QUOTA);
        assertTrue(policy.usedNonces(VOUCHER_NONCE));
    }

    function testDeniesExpired() external {
        VoucherLib.Voucher memory voucher = _voucher();
        // Context nonce is VOUCHER_NONCE, one past this expiryNonce.
        voucher.expiryNonce = uint64(VOUCHER_NONCE - 1);
        _assertDenial(_context(voucher), DenialCodes.Reason.EXPIRED);
    }

    function testDeniesExpiryBeyondConfiguredWindow() external {
        VoucherLib.Voucher memory voucher = _voucher();
        assertEq(policy.maxVoucherNonceWindow(), 100);
        voucher.expiryNonce = uint64(VOUCHER_NONCE + 101);
        _assertDenial(_context(voucher), DenialCodes.Reason.EXPIRED);
        policy.setMaxVoucherNonceWindow(150);
        assertTrue(_willPay(_context(voucher)));
    }

    function testAcceptsAtExpiryNonce() external {
        VoucherLib.Voucher memory voucher = _voucher();
        voucher.expiryNonce = uint64(VOUCHER_NONCE);
        assertTrue(_willPay(_context(voucher)));
    }

    function testDeniesSenderMismatch() external {
        PaymentContext memory context = _context(_voucher());
        context.sender = ACCOUNT_B;
        _assertDenial(context, DenialCodes.Reason.SENDER_MISMATCH);
    }

    function testDeniesUnlistedTarget() external {
        policy.setAllowedTarget(address(referenceApp), false);
        _assertDenial(_context(_voucher()), DenialCodes.Reason.TARGET_NOT_ALLOWED);
    }

    function testDeniesMismatchedTargetEvenWhenBothAreAllowed() external {
        policy.setAllowedTarget(address(alternateTarget), true);
        policy.setAllowedSelector(address(alternateTarget), MockSponsorTarget.setValue.selector, true);
        PaymentContext memory context = _context(_voucher());
        context.calls[0].to = address(alternateTarget);
        _assertDenial(context, DenialCodes.Reason.TARGET_NOT_ALLOWED);
    }

    function testDeniesUnlistedSelectorOnAllowedTarget() external {
        VoucherLib.Voucher memory voucher = _voucher();
        voucher.target = address(alternateTarget);
        voucher.selector = MockSponsorTarget.setAlternateValue.selector;
        policy.setAllowedTarget(voucher.target, true);
        policy.setAllowedSelector(voucher.target, MockSponsorTarget.setValue.selector, true);
        _assertDenial(_context(voucher), DenialCodes.Reason.SELECTOR_NOT_ALLOWED);
    }

    function testDeniesMismatchedSelectorEvenWhenBothAreAllowed() external {
        VoucherLib.Voucher memory voucher = _voucher();
        voucher.target = address(alternateTarget);
        voucher.selector = MockSponsorTarget.setValue.selector;
        policy.setAllowedTarget(voucher.target, true);
        policy.setAllowedSelector(voucher.target, voucher.selector, true);
        policy.setAllowedSelector(voucher.target, MockSponsorTarget.setAlternateValue.selector, true);
        PaymentContext memory context = _context(voucher);
        context.calls[0].data = abi.encodeWithSelector(MockSponsorTarget.setAlternateValue.selector, uint256(1));
        _assertDenial(context, DenialCodes.Reason.SELECTOR_NOT_ALLOWED);
    }

    function testDeniesValueAbovePolicyCap() external {
        VoucherLib.Voucher memory voucher = _voucher();
        voucher.valueCap = 1;
        PaymentContext memory context = _context(voucher);
        context.calls[0].value = 1;
        _assertDenial(context, DenialCodes.Reason.VALUE_OVER_CAP);
    }

    function testDeniesValueAboveVoucherCap() external {
        policy.setCallCaps(1, POLICY_GAS_CAP);
        PaymentContext memory context = _context(_voucher());
        context.calls[0].value = 1;
        _assertDenial(context, DenialCodes.Reason.VALUE_OVER_CAP);
    }

    function testDeniesGasAbovePolicyCap() external {
        VoucherLib.Voucher memory voucher = _voucher();
        voucher.gasCap = POLICY_GAS_CAP + 1;
        PaymentContext memory context = _context(voucher);
        context.gasLimit = uint64(voucher.gasCap);
        _assertDenial(context, DenialCodes.Reason.GAS_OVER_CAP);
    }

    function testDeniesGasAboveVoucherCap() external {
        PaymentContext memory context = _context(_voucher());
        context.gasLimit = uint64(VOUCHER_GAS_CAP + 1);
        _assertDenial(context, DenialCodes.Reason.GAS_OVER_CAP);
    }

    function testDeniesZeroGasLimit() external {
        PaymentContext memory context = _context(_voucher());
        context.gasLimit = 0;
        _assertDenial(context, DenialCodes.Reason.GAS_OVER_CAP);
    }

    function testDeniesConsumedNonceAfterEpochRollover() external {
        PaymentContext memory context = _context(_voucher());
        assertTrue(_willPay(context));
        // Sender nonce 100 starts epoch 1, so the sender quota reads
        // fresh for a prospective transaction there. The last recorded
        // epoch still shows the spend.
        assertEq(policy.remainingQuotaAt(ACCOUNT_A, EPOCH_LENGTH), A_QUOTA);
        assertEq(policy.remainingQuota(ACCOUNT_A), A_QUOTA - GAS_LIMIT);
        _assertDenial(context, DenialCodes.Reason.REPLAY);
    }

    function testCooldownIsNonceSpacing() external {
        policy.setCooldown(2);
        VoucherLib.Voucher memory voucher = _voucher();
        assertTrue(_willPay(_context(voucher)));
        // Approval was at context nonce 57. Cooldown 2 denies context
        // nonces 58 and 59 and first allows 60, so two sender
        // transactions pass in between.
        voucher.nonce++;
        PaymentContext memory context = _context(voucher);
        context.nonce = uint64(VOUCHER_NONCE + 1);
        _assertDenial(context, DenialCodes.Reason.COOLDOWN);
        context.nonce = uint64(VOUCHER_NONCE + 2);
        _assertDenial(context, DenialCodes.Reason.COOLDOWN);
        context.nonce = uint64(VOUCHER_NONCE + 3);
        assertTrue(_willPay(context));
    }

    function testDeniesExhaustedSenderQuotaWhileAnotherSenderCanApprove() external {
        policy.setSenderQuota(ACCOUNT_A, GAS_LIMIT, EPOCH_LENGTH);
        VoucherLib.Voucher memory voucher = _voucher();
        assertTrue(_willPay(_context(voucher)));
        voucher.nonce++;
        _assertDenial(_context(voucher), DenialCodes.Reason.QUOTA_EXHAUSTED);
        voucher.sender = ACCOUNT_B;
        assertTrue(_willPay(_context(voucher)));
        assertEq(policy.remainingQuota(ACCOUNT_B), B_QUOTA - GAS_LIMIT);
    }

    function testDeniesUnconfiguredSenderQuota() external {
        VoucherLib.Voucher memory voucher = _voucher();
        voucher.sender = ACCOUNT_C;
        _assertDenial(_context(voucher), DenialCodes.Reason.QUOTA_EXHAUSTED);
    }

    function testBudgetReconfigurationCarriesSpend() external {
        assertTrue(_willPay(_context(_voucher())));
        policy.setSenderQuota(ACCOUNT_A, GAS_LIMIT - 1, 10);
        assertEq(policy.remainingQuota(ACCOUNT_A), 0);

        policy.setSenderQuota(ACCOUNT_A, A_QUOTA, 10);
        assertEq(policy.remainingQuota(ACCOUNT_A), A_QUOTA - GAS_LIMIT);
        // Carried spend applies to every prospective epoch until the next
        // approval anchors it. Approving at context nonce 100 anchors it
        // in epoch 10, and epoch 11 then reads fresh.
        assertEq(policy.remainingQuotaAt(ACCOUNT_A, 100), A_QUOTA - GAS_LIMIT);
        VoucherLib.Voucher memory voucher = _voucher();
        voucher.nonce++;
        PaymentContext memory context = _context(voucher);
        context.nonce = 100;
        assertTrue(_willPay(context));
        assertEq(policy.remainingQuota(ACCOUNT_A), A_QUOTA - GAS_LIMIT * 2);
        assertEq(policy.remainingQuotaAt(ACCOUNT_A, 110), A_QUOTA);
    }

    function testAppendix18DenialPrecedence() external {
        assertTrue(_willPay(_context(_voucher())));
        policy.setCooldown(2);
        policy.setSenderQuota(ACCOUNT_A, GAS_LIMIT, EPOCH_LENGTH);
        policy.setPaused(true);

        PaymentContext memory context = _context(_voucher());
        context.calls[0].value = 1;
        context.gasLimit = uint64(POLICY_GAS_CAP + 1);
        context.payerData = hex"01";
        _assertDenial(context, DenialCodes.Reason.PAUSED);
        policy.setPaused(false);
        _assertDenial(context, DenialCodes.Reason.BAD_VOUCHER);

        VoucherLib.Voucher memory voucher = _voucher();
        voucher.expiryNonce = uint64(VOUCHER_NONCE - 1);
        voucher.sender = ACCOUNT_B;
        voucher.target = address(alternateTarget);
        voucher.selector = MockSponsorTarget.setAlternateValue.selector;
        context.payerData = _encode(voucher);
        _assertDenial(context, DenialCodes.Reason.EXPIRED);
        voucher.expiryNonce = uint64(VOUCHER_NONCE + 50);
        context.payerData = _encode(voucher);
        _assertDenial(context, DenialCodes.Reason.SENDER_MISMATCH);
        voucher.sender = ACCOUNT_A;
        context.payerData = _encode(voucher);
        _assertDenial(context, DenialCodes.Reason.TARGET_NOT_ALLOWED);
        voucher.target = address(referenceApp);
        context.payerData = _encode(voucher);
        _assertDenial(context, DenialCodes.Reason.SELECTOR_NOT_ALLOWED);
        voucher.selector = MockReferenceApp.setValue.selector;
        context.payerData = _encode(voucher);
        _assertDenial(context, DenialCodes.Reason.VALUE_OVER_CAP);
        context.calls[0].value = 0;
        _assertDenial(context, DenialCodes.Reason.GAS_OVER_CAP);
        context.gasLimit = uint64(GAS_LIMIT);
        _assertDenial(context, DenialCodes.Reason.REPLAY);
        voucher.nonce++;
        context.nonce = uint64(voucher.nonce);
        context.payerData = _encode(voucher);
        _assertDenial(context, DenialCodes.Reason.COOLDOWN);
        // Past the cooldown spacing, the exhausted epoch quota is next.
        context.nonce = uint64(VOUCHER_NONCE + 3);
        _assertDenial(context, DenialCodes.Reason.QUOTA_EXHAUSTED);
    }
}
