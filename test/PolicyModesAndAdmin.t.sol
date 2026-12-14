// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {HardenedPolicy} from "../contracts/HardenedPolicy.sol";
import {IHardenedPolicy} from "../contracts/interfaces/IHardenedPolicy.sol";
import {IPaymentContext, PaymentContext} from "../contracts/interfaces/IPaymentContext.sol";
import {DenialCodes} from "../contracts/libraries/DenialCodes.sol";
import {VoucherLib} from "../contracts/libraries/VoucherLib.sol";
import {MockReferenceApp} from "../contracts/mocks/MockReferenceApp.sol";
import {PolicyFixture} from "./PolicyFixture.sol";

contract PolicyModesAndAdminTest is PolicyFixture {
    function testDirectCallerNamingVictimCannotConsumeStatefulVoucher() external {
        PaymentContext memory context = _context(_voucher());
        _assertDecision(policy, context, DenialCodes.Reason.NONE);

        // C calls willPay directly naming A. The node calls as the sender,
        // so any other caller is denied before state can move.
        vm.expectEmit(true, true, true, true, address(policy));
        emit IHardenedPolicy.Denied(
            ACCOUNT_A,
            context.calls[0].to,
            MockReferenceApp.setValue.selector,
            GAS_LIMIT * MAX_FEE_PER_GAS,
            A_QUOTA,
            A_QUOTA,
            DenialCodes.Reason.CALLER_MISMATCH
        );
        vm.prank(ACCOUNT_C);
        assertFalse(policy.willPay(context));
        assertEq(policy.remainingQuota(ACCOUNT_A), A_QUOTA);
        assertEq(policy.remainingPoolQuota(), POOL_QUOTA);
        assertFalse(policy.usedNonces(VOUCHER_NONCE));

        assertTrue(_willPay(context));
        assertTrue(policy.usedNonces(VOUCHER_NONCE));
    }

    function testStatefulVoucherNonceIsIndependentOfTransactionNonce() external {
        PaymentContext memory context = _context(_voucher());
        context.nonce = uint64(VOUCHER_NONCE + 1);
        assertTrue(_willPay(context));
        assertTrue(policy.usedNonces(VOUCHER_NONCE));
        assertFalse(policy.usedNonces(context.nonce));
    }

    function testStatelessAdapterBindsTransactionNonce() external {
        HardenedPolicy stateless = _configuredPolicy(IHardenedPolicy.Mode.Stateless);
        VoucherLib.Voucher memory voucher = _voucher();
        PaymentContext memory context = _context(voucher);
        context.payerData = _encode(voucher, stateless.domainSeparator());

        _assertDecision(stateless, context, DenialCodes.Reason.NONE);
        _assertStaticDecision(stateless, context, true);
        context.nonce++;
        _assertDecision(stateless, context, DenialCodes.Reason.REPLAY);
        _assertStaticDecision(stateless, context, false);
    }

    function testStatelessDecisionsLeaveNoWritesOrLogs() external {
        HardenedPolicy stateless = _configuredPolicy(IHardenedPolicy.Mode.Stateless);
        // Cooldown records approvals, and stateless mode records
        // nothing, so it cannot trigger there. The issuer owns it.
        stateless.setCooldown(2);
        VoucherLib.Voucher memory voucher = _voucher();
        PaymentContext memory context = _context(voucher);
        context.payerData = _encode(voucher, stateless.domainSeparator());
        vm.recordLogs();
        vm.prank(ACCOUNT_A);
        assertTrue(stateless.willPay(context));
        vm.prank(ACCOUNT_A);
        assertTrue(stateless.willPay(context));
        // A direct caller naming A is denied in stateless mode too.
        vm.prank(ACCOUNT_C);
        assertFalse(stateless.willPay(context));
        assertFalse(stateless.usedNonces(VOUCHER_NONCE));
        assertEq(stateless.remainingQuota(ACCOUNT_A), A_QUOTA);
        assertEq(stateless.remainingQuota(ACCOUNT_B), B_QUOTA);
        assertEq(stateless.remainingPoolQuota(), POOL_QUOTA);

        context.sender = ACCOUNT_B;
        vm.prank(ACCOUNT_B);
        assertFalse(stateless.willPay(context));
        assertEq(vm.getRecordedLogs().length, 0);

        context.sender = ACCOUNT_A;
        stateless.setPaused(true);
        _assertDecision(stateless, context, DenialCodes.Reason.PAUSED);
        _assertStaticDecision(stateless, context, false);
    }

    function testOwnerCanRotateIssuer() external {
        PaymentContext memory context = _context(_voucher());
        vm.expectEmit(true, false, false, false, address(policy));
        emit IHardenedPolicy.IssuerUpdated(ACCOUNT_B);
        policy.setIssuer(ACCOUNT_B);
        _assertDenial(context, DenialCodes.Reason.BAD_VOUCHER);
    }

    function testOwnershipRequiresAcceptanceByNominee() external {
        vm.expectEmit(true, true, false, false, address(policy));
        emit IHardenedPolicy.OwnershipTransferStarted(address(this), ACCOUNT_B);
        policy.transferOwnership(ACCOUNT_B);
        assertEq(policy.owner(), address(this));
        assertEq(policy.pendingOwner(), ACCOUNT_B);

        vm.prank(ACCOUNT_C);
        vm.expectRevert(IHardenedPolicy.NotPendingOwner.selector);
        policy.acceptOwnership();

        vm.expectEmit(true, true, false, false, address(policy));
        emit IHardenedPolicy.OwnershipTransferred(address(this), ACCOUNT_B);
        vm.prank(ACCOUNT_B);
        policy.acceptOwnership();
        assertEq(policy.owner(), ACCOUNT_B);
        assertEq(policy.pendingOwner(), address(0));

        vm.expectRevert(IHardenedPolicy.NotOwner.selector);
        policy.setPaused(true);
        vm.prank(ACCOUNT_B);
        policy.setPaused(true);
        assertTrue(policy.paused());
    }

    function testConfigurationAndWithdrawalAreOwnerOnly() external {
        vm.startPrank(ACCOUNT_C);
        vm.expectRevert(IHardenedPolicy.NotOwner.selector);
        policy.setIssuer(ACCOUNT_C);
        vm.expectRevert(IHardenedPolicy.NotOwner.selector);
        policy.setAllowedTarget(address(referenceApp), false);
        vm.expectRevert(IHardenedPolicy.NotOwner.selector);
        policy.setAllowedSelector(address(referenceApp), MockReferenceApp.setValue.selector, false);
        vm.expectRevert(IHardenedPolicy.NotOwner.selector);
        policy.setCallCaps(0, 0);
        vm.expectRevert(IHardenedPolicy.NotOwner.selector);
        policy.setMaxVoucherNonceWindow(0);
        vm.expectRevert(IHardenedPolicy.NotOwner.selector);
        policy.setCooldown(2);
        vm.expectRevert(IHardenedPolicy.NotOwner.selector);
        policy.setSenderQuota(ACCOUNT_A, 0, EPOCH_LENGTH);
        vm.expectRevert(IHardenedPolicy.NotOwner.selector);
        policy.setPoolCeiling(0);
        vm.expectRevert(IHardenedPolicy.NotOwner.selector);
        policy.setPaused(true);
        vm.expectRevert(IHardenedPolicy.NotOwner.selector);
        policy.transferOwnership(ACCOUNT_C);
        vm.expectRevert(IHardenedPolicy.NotOwner.selector);
        policy.withdrawPool(payable(ACCOUNT_C), 0);
        vm.stopPrank();
    }

    function testRejectsZeroSenderEpochLength() external {
        vm.expectRevert(IHardenedPolicy.InvalidEpochLength.selector);
        policy.setSenderQuota(ACCOUNT_A, A_QUOTA, 0);
        assertEq(policy.remainingQuota(ACCOUNT_A), A_QUOTA);
        assertEq(policy.remainingPoolQuota(), POOL_QUOTA);
    }

    function testRejectsInvalidPolicyConfiguration() external {
        vm.expectRevert(IHardenedPolicy.InvalidRegistry.selector);
        new HardenedPolicy(address(0), address(this), issuer, POLICY_ID, IHardenedPolicy.Mode.Stateful);
        vm.expectRevert(IHardenedPolicy.InvalidOwner.selector);
        new HardenedPolicy(address(registry), address(0), issuer, POLICY_ID, IHardenedPolicy.Mode.Stateful);
        vm.expectRevert(IHardenedPolicy.InvalidIssuer.selector);
        new HardenedPolicy(address(registry), address(this), address(0), POLICY_ID, IHardenedPolicy.Mode.Stateful);
        vm.expectRevert(IHardenedPolicy.InvalidIssuer.selector);
        policy.setIssuer(address(0));
        vm.expectRevert(IHardenedPolicy.InvalidOwner.selector);
        policy.transferOwnership(address(0));
    }

    function testWithdrawalsRespectPauseAndEmitPoolWithdrawal() external {
        vm.deal(address(this), 3 ether);
        (bool funded,) = address(policy).call{value: 3 ether}("");
        assertTrue(funded);

        policy.setPaused(true);
        vm.expectRevert(IHardenedPolicy.WithdrawalsPaused.selector);
        policy.withdrawPool(payable(ACCOUNT_B), 2 ether);
        assertEq(address(policy).balance, 3 ether);
        policy.setPaused(false);

        uint256 recipientBefore = ACCOUNT_B.balance;
        vm.expectEmit(true, false, false, true, address(policy));
        emit IHardenedPolicy.PoolWithdrawn(ACCOUNT_B, 2 ether);
        policy.withdrawPool(payable(ACCOUNT_B), 2 ether);
        assertEq(ACCOUNT_B.balance, recipientBefore + 2 ether);
        assertEq(address(policy).balance, 1 ether);
        vm.expectRevert(IHardenedPolicy.InsufficientPoolBalance.selector);
        policy.withdrawPool(payable(ACCOUNT_B), 2 ether);
    }

    function testMockReferenceAppOnlyAcceptsPositiveValues() external {
        referenceApp.setValue(42);
        assertEq(referenceApp.value(), 42);
        vm.expectRevert(MockReferenceApp.ZeroValue.selector);
        referenceApp.setValue(0);
        assertEq(referenceApp.value(), 42);
    }

    function testMockSponsorTargetExposesBothSelectors() external {
        alternateTarget.setValue(42);
        assertEq(alternateTarget.value(), 42);
        alternateTarget.setAlternateValue(7);
        assertEq(alternateTarget.value(), 7);
    }

    function _assertStaticDecision(HardenedPolicy target, PaymentContext memory context, bool approved) private {
        vm.prank(context.sender);
        (bool called, bytes memory data) =
            address(target).staticcall(abi.encodeCall(IPaymentContext.willPay, (context)));
        assertTrue(called);
        assertEq(abi.decode(data, (bool)), approved);
    }
}
