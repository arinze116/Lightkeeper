// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {HardenedPolicy} from "../contracts/HardenedPolicy.sol";
import {IHardenedPolicy} from "../contracts/interfaces/IHardenedPolicy.sol";
import {PaymentContext} from "../contracts/interfaces/IPaymentContext.sol";
import {MockReferenceApp} from "../contracts/mocks/MockReferenceApp.sol";
import {DenialCodes} from "../contracts/libraries/DenialCodes.sol";
import {VoucherLib} from "../contracts/libraries/VoucherLib.sol";
import {PolicyFixture} from "./PolicyFixture.sol";

// Nonce-based expiry, cooldown, and quota epochs. The kit requires
// willPay to read no block timestamp, number, or hash and to make no
// external calls, so time and block movement must not change a decision.
contract DeterministicPolicyTest is PolicyFixture {
    function testDecisionIgnoresTimeAndBlockMovement() external {
        PaymentContext memory context = _context(_voucher());
        _assertDecision(policy, context, DenialCodes.Reason.NONE);

        vm.warp(4_000_000_000);
        vm.roll(9_000_000);
        _assertDecision(policy, context, DenialCodes.Reason.NONE);
        assertTrue(_willPay(context));

        // An expired-by-nonce voucher stays expired at any wall-clock
        // time, including times before it was issued.
        VoucherLib.Voucher memory stale = _voucher();
        stale.nonce++;
        stale.expiryNonce = uint64(VOUCHER_NONCE - 1);
        PaymentContext memory staleContext = _context(stale);
        vm.warp(1);
        vm.roll(1);
        _assertDenial(staleContext, DenialCodes.Reason.EXPIRED);
        vm.warp(4_000_000_000);
        _assertDenial(staleContext, DenialCodes.Reason.EXPIRED);
    }

    function testExpiryNonceWindowBoundary() external {
        // Window exactly at the maximum approves.
        VoucherLib.Voucher memory voucher = _voucher();
        voucher.expiryNonce = uint64(VOUCHER_NONCE + 100);
        assertTrue(_willPay(_context(voucher)));

        // One nonce further denies, and so does a context nonce one
        // past the expiryNonce.
        voucher.nonce++;
        voucher.expiryNonce = uint64(VOUCHER_NONCE + 102);
        PaymentContext memory context = _context(voucher);
        context.nonce = uint64(VOUCHER_NONCE + 1);
        _assertDenial(context, DenialCodes.Reason.EXPIRED);

        voucher.expiryNonce = uint64(VOUCHER_NONCE + 1);
        context = _context(voucher);
        context.nonce = uint64(VOUCHER_NONCE + 2);
        _assertDenial(context, DenialCodes.Reason.EXPIRED);

        // Context nonce exactly on the expiryNonce approves.
        context.nonce = uint64(VOUCHER_NONCE + 1);
        assertTrue(_willPay(context));
    }

    function testCooldownDisabledByDefault() external {
        assertEq(policy.cooldown(), 0);
        VoucherLib.Voucher memory voucher = _voucher();
        assertTrue(_willPay(_context(voucher)));
        voucher.nonce++;
        PaymentContext memory context = _context(voucher);
        context.nonce = uint64(VOUCHER_NONCE + 1);
        assertTrue(_willPay(context));
    }

    function testCooldownDeniesContextNonceAtOrBelowLastApproval() external {
        policy.setCooldown(2);
        VoucherLib.Voucher memory voucher = _voucher();
        assertTrue(_willPay(_context(voucher)));
        voucher.nonce++;
        PaymentContext memory context = _context(voucher);
        context.nonce = uint64(VOUCHER_NONCE);
        _assertDenial(context, DenialCodes.Reason.COOLDOWN);
        context.nonce = uint64(VOUCHER_NONCE - 5);
        _assertDenial(context, DenialCodes.Reason.COOLDOWN);
    }

    function testQuotaEpochRollsOverBySenderNonce() external {
        policy.setSenderQuota(ACCOUNT_A, GAS_LIMIT, 10);
        VoucherLib.Voucher memory voucher = _voucher();
        PaymentContext memory context = _context(voucher);
        // Context nonce 57 is epoch 5 at length 10. Epoch 6 starts at 60.
        assertTrue(_willPay(context));
        assertEq(policy.remainingQuotaAt(ACCOUNT_A, 59), 0);
        assertEq(policy.remainingQuotaAt(ACCOUNT_A, 60), GAS_LIMIT);
        assertEq(policy.remainingQuota(ACCOUNT_A), 0);

        voucher.nonce++;
        context = _context(voucher);
        context.nonce = 59;
        _assertDenial(context, DenialCodes.Reason.QUOTA_EXHAUSTED);
        context.nonce = 60;
        assertTrue(_willPay(context));
        assertEq(policy.remainingQuota(ACCOUNT_A), 0);
        // The pool ceiling is cumulative across both epochs.
        assertEq(policy.remainingPoolQuota(), POOL_QUOTA - GAS_LIMIT * 2);
    }

    function testPoolCeilingIsCumulativeUntilRaised() external {
        policy.setPoolCeiling(GAS_LIMIT);
        VoucherLib.Voucher memory voucher = _voucher();
        assertTrue(_willPay(_context(voucher)));
        voucher.nonce++;
        PaymentContext memory context = _context(voucher);
        // Far future sender nonce, fresh sender epoch, still no pool
        // headroom. Only raising the ceiling restores it, and the spend
        // already recorded stays recorded.
        context.nonce = 1_000_000;
        voucher.expiryNonce = 1_000_050;
        context.payerData = _encode(voucher);
        _assertDenial(context, DenialCodes.Reason.POOL_CEILING);
        policy.setPoolCeiling(GAS_LIMIT * 2);
        assertEq(policy.remainingPoolQuota(), GAS_LIMIT);
        assertTrue(_willPay(context));
        assertEq(policy.remainingPoolQuota(), 0);
    }

    function testZeroFeeUnconfiguredSenderApprovesWithoutReverting() external {
        // A valid voucher at zero max fee reserves zero wei, so a zero
        // quota does not block it and the missing epoch length must not
        // revert willPay.
        VoucherLib.Voucher memory voucher = _voucher();
        voucher.sender = ACCOUNT_C;
        PaymentContext memory context = _context(voucher);
        context.maxFeePerGas = 0;
        assertTrue(_willPay(context));
        assertTrue(policy.usedNonces(VOUCHER_NONCE));
        assertEq(policy.remainingPoolQuota(), POOL_QUOTA);
    }

    function testWillPayMakesNoRegistryCall() external {
        // A policy whose registry address has no code. Any registry call
        // from willPay would revert on empty returndata, so an approval
        // here proves the decision path makes no external call.
        HardenedPolicy isolated =
            new HardenedPolicy(address(0xDEAD), address(this), issuer, POLICY_ID, IHardenedPolicy.Mode.Stateful);
        isolated.setAllowedTarget(address(referenceApp), true);
        isolated.setAllowedSelector(address(referenceApp), MockReferenceApp.setValue.selector, true);
        isolated.setCallCaps(0, POLICY_GAS_CAP);
        isolated.setSenderQuota(ACCOUNT_A, A_QUOTA, EPOCH_LENGTH);
        isolated.setPoolCeiling(POOL_QUOTA);
        VoucherLib.Voucher memory voucher = _voucher();
        PaymentContext memory context = _context(voucher);
        context.payerData = _encode(voucher, isolated.domainSeparator());
        _assertDecision(isolated, context, DenialCodes.Reason.NONE);
        vm.prank(ACCOUNT_A);
        assertTrue(isolated.willPay(context));
    }
}
