// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {HardenedPolicy} from "../contracts/HardenedPolicy.sol";
import {IHardenedPolicy} from "../contracts/interfaces/IHardenedPolicy.sol";
import {PaymentContext} from "../contracts/interfaces/IPaymentContext.sol";
import {DenialCodes} from "../contracts/libraries/DenialCodes.sol";
import {VoucherLib} from "../contracts/libraries/VoucherLib.sol";
import {MockReferenceApp} from "../contracts/mocks/MockReferenceApp.sol";
import {MockSponsorTarget} from "../contracts/mocks/MockSponsorTarget.sol";
import {TestBase, Vm} from "./TestSupport.sol";

abstract contract PolicyFixture is TestBase {
    address internal constant ACCOUNT_A = address(0xA11CE);
    address internal constant ACCOUNT_B = address(0xB0B);
    address internal constant ACCOUNT_C = address(0xCA701);
    address internal constant PROTOCOL = address(0x8888);
    bytes32 internal constant POLICY_ID = keccak256("Lightkeeper policy test");
    uint64 internal constant EPOCH_LENGTH = 1 days;
    uint64 internal constant TEST_TIME = EPOCH_LENGTH + 5 minutes;
    uint256 internal constant A_QUOTA = 300_000;
    uint256 internal constant B_QUOTA = 200_000;
    uint256 internal constant POOL_QUOTA = 600_000;
    uint256 internal constant GAS_LIMIT = 50_000;
    uint256 internal constant VOUCHER_GAS_CAP = 60_000;
    uint256 internal constant POLICY_GAS_CAP = 80_000;
    uint256 internal constant VOUCHER_NONCE = 57;

    HardenedPolicy internal policy;
    MockReferenceApp internal referenceApp;
    MockSponsorTarget internal alternateTarget;
    address internal issuer;
    uint256 private fixtureSigningKey;

    function setUp() external {
        vm.chainId(688689);
        vm.warp(TEST_TIME);
        Vm.Wallet memory wallet = vm.createWallet("Lightkeeper policy issuer");
        issuer = wallet.addr;
        fixtureSigningKey = wallet.privateKey;
        referenceApp = new MockReferenceApp();
        alternateTarget = new MockSponsorTarget();
        policy = _configuredPolicy(IHardenedPolicy.Mode.Stateful, PROTOCOL);
    }

    function _configuredPolicy(IHardenedPolicy.Mode mode, address caller) internal returns (HardenedPolicy configured) {
        configured = new HardenedPolicy(address(this), issuer, POLICY_ID, mode, caller);
        configured.setAllowedTarget(address(referenceApp), true);
        configured.setAllowedSelector(address(referenceApp), MockReferenceApp.setValue.selector, true);
        configured.setCallCaps(0, POLICY_GAS_CAP);
        configured.setSenderQuota(ACCOUNT_A, A_QUOTA, EPOCH_LENGTH);
        configured.setSenderQuota(ACCOUNT_B, B_QUOTA, EPOCH_LENGTH);
        configured.setPoolCeiling(POOL_QUOTA, EPOCH_LENGTH);
    }

    function _voucher() internal view returns (VoucherLib.Voucher memory) {
        return VoucherLib.Voucher({
            sender: ACCOUNT_A,
            target: address(referenceApp),
            selector: MockReferenceApp.setValue.selector,
            valueCap: 0,
            gasCap: VOUCHER_GAS_CAP,
            nonce: VOUCHER_NONCE,
            expiry: uint64(block.timestamp + 10 minutes),
            policyId: POLICY_ID
        });
    }

    function _context(VoucherLib.Voucher memory voucher) internal returns (PaymentContext memory) {
        return PaymentContext({
            sender: voucher.sender,
            target: voucher.target,
            selector: voucher.selector,
            value: 0,
            gasLimit: GAS_LIMIT,
            gasPrice: 7,
            payerData: _encode(voucher),
            nonce: voucher.nonce
        });
    }

    function _encode(VoucherLib.Voucher memory voucher) internal returns (bytes memory) {
        return _encode(voucher, policy.domainSeparator());
    }

    function _encode(VoucherLib.Voucher memory voucher, bytes32 separator) internal returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(fixtureSigningKey, VoucherLib.digest(voucher, separator));
        return abi.encode(voucher, abi.encodePacked(r, s, v));
    }

    function _willPay(PaymentContext memory context) internal returns (bool) {
        vm.prank(PROTOCOL);
        return policy.willPay(context);
    }

    function _assertDecision(HardenedPolicy target, PaymentContext memory context, DenialCodes.Reason reason)
        internal
        view
    {
        (bool approved, DenialCodes.Reason actual) = target.preview(context);
        assertEq(uint256(actual), uint256(reason));
        assertEq(approved, reason == DenialCodes.Reason.NONE);
    }

    function _assertDenial(PaymentContext memory context, DenialCodes.Reason reason) internal {
        uint256 senderQuota = policy.remainingQuota(context.sender);
        uint256 aQuota = policy.remainingQuota(ACCOUNT_A);
        uint256 bQuota = policy.remainingQuota(ACCOUNT_B);
        uint256 poolQuota = policy.remainingPoolQuota();
        bool nonceUsed = policy.usedNonces(context.nonce);
        _assertDecision(policy, context, reason);
        vm.expectEmit(true, true, true, true, address(policy));
        emit IHardenedPolicy.Denied(
            context.sender, context.target, context.selector, context.gasLimit, senderQuota, senderQuota, reason
        );
        assertFalse(_willPay(context));
        assertEq(policy.remainingQuota(context.sender), senderQuota);
        assertEq(policy.remainingQuota(ACCOUNT_A), aQuota);
        assertEq(policy.remainingQuota(ACCOUNT_B), bQuota);
        assertEq(policy.remainingPoolQuota(), poolQuota);
        assertEq(policy.usedNonces(context.nonce), nonceUsed);
    }
}
