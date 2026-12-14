// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {HardenedPolicy} from "../contracts/HardenedPolicy.sol";
import {IHardenedPolicy} from "../contracts/interfaces/IHardenedPolicy.sol";
import {Call, PaymentContext} from "../contracts/interfaces/IPaymentContext.sol";
import {DenialCodes} from "../contracts/libraries/DenialCodes.sol";
import {VoucherLib} from "../contracts/libraries/VoucherLib.sol";
import {MockReferenceApp} from "../contracts/mocks/MockReferenceApp.sol";
import {MockSponsorRegistry} from "../contracts/mocks/MockSponsorRegistry.sol";
import {MockSponsorTarget} from "../contracts/mocks/MockSponsorTarget.sol";
import {TestBase, Vm} from "./TestSupport.sol";

abstract contract PolicyFixture is TestBase {
    address internal constant ACCOUNT_A = address(0xA11CE);
    address internal constant ACCOUNT_B = address(0xB0B);
    address internal constant ACCOUNT_C = address(0xCA701);
    bytes32 internal constant POLICY_ID = keccak256("Lightkeeper policy test");
    // Quota epochs count sender transactions, not seconds. The fixture
    // voucher nonce sits in epoch 0 and deliberate rollover tests move
    // the context nonce across the boundary at 100.
    uint64 internal constant EPOCH_LENGTH = 100;
    uint64 internal constant REGISTRY_WITHDRAW_DELAY = 2;
    // Quotas are wei. The fixture fee is 1 wei per gas so the numbers stay
    // readable; dedicated tests cover realistic fees and wei debit.
    uint256 internal constant MAX_FEE_PER_GAS = 1;
    uint256 internal constant A_QUOTA = 300_000;
    uint256 internal constant B_QUOTA = 200_000;
    uint256 internal constant POOL_QUOTA = 600_000;
    uint256 internal constant GAS_LIMIT = 50_000;
    uint256 internal constant VOUCHER_GAS_CAP = 60_000;
    uint256 internal constant POLICY_GAS_CAP = 80_000;
    uint256 internal constant VOUCHER_NONCE = 57;

    HardenedPolicy internal policy;
    MockSponsorRegistry internal registry;
    MockReferenceApp internal referenceApp;
    MockSponsorTarget internal alternateTarget;
    address internal issuer;
    uint256 private fixtureSigningKey;

    // The fixture is the policy owner, so vault exit claims forward here.
    receive() external payable {}

    function setUp() external {
        vm.chainId(688689);
        Vm.Wallet memory wallet = vm.createWallet("Lightkeeper policy issuer");
        issuer = wallet.addr;
        fixtureSigningKey = wallet.privateKey;
        registry = new MockSponsorRegistry(REGISTRY_WITHDRAW_DELAY);
        referenceApp = new MockReferenceApp();
        alternateTarget = new MockSponsorTarget();
        policy = _configuredPolicy(IHardenedPolicy.Mode.Stateful);
    }

    function _configuredPolicy(IHardenedPolicy.Mode mode) internal returns (HardenedPolicy configured) {
        configured = new HardenedPolicy(address(registry), address(this), issuer, POLICY_ID, mode);
        configured.setAllowedTarget(address(referenceApp), true);
        configured.setAllowedSelector(address(referenceApp), MockReferenceApp.setValue.selector, true);
        configured.setCallCaps(0, POLICY_GAS_CAP);
        configured.setSenderQuota(ACCOUNT_A, A_QUOTA, EPOCH_LENGTH);
        configured.setSenderQuota(ACCOUNT_B, B_QUOTA, EPOCH_LENGTH);
        configured.setPoolCeiling(POOL_QUOTA);
    }

    function _voucher() internal view returns (VoucherLib.Voucher memory) {
        return VoucherLib.Voucher({
            sender: ACCOUNT_A,
            target: address(referenceApp),
            selector: MockReferenceApp.setValue.selector,
            valueCap: 0,
            gasCap: VOUCHER_GAS_CAP,
            nonce: VOUCHER_NONCE,
            // Fifty sender nonces of validity, inside the default window
            // of 100. The context nonce starts at VOUCHER_NONCE.
            expiryNonce: uint64(VOUCHER_NONCE + 50),
            policyId: POLICY_ID
        });
    }

    function _context(VoucherLib.Voucher memory voucher) internal returns (PaymentContext memory context) {
        context.chainId = 688689;
        context.sender = voucher.sender;
        context.nonce = uint64(voucher.nonce);
        context.gasLimit = uint64(GAS_LIMIT);
        context.maxFeePerGas = MAX_FEE_PER_GAS;
        context.effectivePriorityFeePerGas = 0;
        context.calls = new Call[](1);
        context.calls[0] =
            Call({to: voucher.target, value: 0, data: abi.encodeWithSelector(voucher.selector, uint256(1))});
        context.payerData = _encode(voucher);
    }

    function _debitWei(PaymentContext memory context) internal pure returns (uint256) {
        if (context.maxFeePerGas != 0 && uint256(context.gasLimit) > type(uint256).max / context.maxFeePerGas) {
            return type(uint256).max;
        }
        return uint256(context.gasLimit) * context.maxFeePerGas;
    }

    function _encode(VoucherLib.Voucher memory voucher) internal returns (bytes memory) {
        return _encode(voucher, policy.domainSeparator());
    }

    function _encode(VoucherLib.Voucher memory voucher, bytes32 separator) internal returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(fixtureSigningKey, VoucherLib.digest(voucher, separator));
        return abi.encode(voucher, abi.encodePacked(r, s, v));
    }

    // The node calls willPay as the recovered sender, so the fixture does
    // the same. Direct-caller attacks prank someone else on purpose.
    function _willPay(PaymentContext memory context) internal returns (bool) {
        vm.prank(context.sender);
        return policy.willPay(context);
    }

    function _assertDecision(HardenedPolicy target, PaymentContext memory context, DenialCodes.Reason reason) internal {
        vm.prank(context.sender);
        (bool approved, DenialCodes.Reason actual) = target.preview(context);
        assertEq(uint256(actual), uint256(reason));
        assertEq(approved, reason == DenialCodes.Reason.NONE);
    }

    function _assertDenial(PaymentContext memory context, DenialCodes.Reason reason) internal {
        uint256 senderQuota = policy.remainingQuotaAt(context.sender, context.nonce);
        uint256 aQuota = policy.remainingQuota(ACCOUNT_A);
        uint256 bQuota = policy.remainingQuota(ACCOUNT_B);
        uint256 poolQuota = policy.remainingPoolQuota();
        bool nonceUsed = policy.usedNonces(context.nonce);
        _assertDecision(policy, context, reason);
        address eventTarget = context.calls.length == 1 ? context.calls[0].to : address(0);
        bytes4 eventSelector = bytes4(0);
        if (context.calls.length == 1 && context.calls[0].data.length >= 4) {
            bytes memory data = context.calls[0].data;
            eventSelector = bytes4(
                (uint32(uint8(data[0])) << 24) | (uint32(uint8(data[1])) << 16) | (uint32(uint8(data[2])) << 8)
                    | uint32(uint8(data[3]))
            );
        }
        vm.expectEmit(true, true, true, true, address(policy));
        emit IHardenedPolicy.Denied(
            context.sender, eventTarget, eventSelector, _debitWei(context), senderQuota, senderQuota, reason
        );
        assertFalse(_willPay(context));
        assertEq(policy.remainingQuotaAt(context.sender, context.nonce), senderQuota);
        assertEq(policy.remainingQuota(ACCOUNT_A), aQuota);
        assertEq(policy.remainingQuota(ACCOUNT_B), bQuota);
        assertEq(policy.remainingPoolQuota(), poolQuota);
        assertEq(policy.usedNonces(context.nonce), nonceUsed);
    }
}
