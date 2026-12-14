// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {HardenedPolicy} from "../contracts/HardenedPolicy.sol";
import {IHardenedPolicy} from "../contracts/interfaces/IHardenedPolicy.sol";
import {Call, PaymentContext} from "../contracts/interfaces/IPaymentContext.sol";
import {MockSponsorRegistry} from "../contracts/mocks/MockSponsorRegistry.sol";
import {VoucherLib} from "../contracts/libraries/VoucherLib.sol";
import {TestBase, Vm} from "./TestSupport.sol";

address constant ACCOUNT_A = address(0xA11CE);
address constant ACCOUNT_B = address(0xB0B);
address constant ACCOUNT_C = address(0xCA701);
address constant TARGET = address(0xBEEF);
bytes4 constant SELECTOR = bytes4(keccak256("setValue(uint256)"));
bytes32 constant POLICY_ID = keccak256("Lightkeeper invariants");
// Nonce epoch length, far above any nonce the campaign reaches, so the
// ledger has no resets. The pool ceiling is cumulative either way.
uint64 constant EPOCH_LENGTH = 100_000;
uint256 constant A_QUOTA = 1_000_000;
uint256 constant B_QUOTA = 200_000;
uint256 constant POOL_QUOTA = A_QUOTA + B_QUOTA;
uint256 constant MIN_CALL_GAS = 21_000;
uint256 constant MAX_CALL_GAS = 100_000;

contract PolicyInvariantHandler is TestBase {
    HardenedPolicy public immutable policy;
    uint256 private immutable fixtureSigningKey;
    uint256 private nextNonce;

    uint256 public approvedDebitWei;
    uint256 public approvalsWhilePaused;

    constructor() {
        vm.chainId(688689);
        Vm.Wallet memory issuer = vm.createWallet("Lightkeeper invariant test issuer");
        fixtureSigningKey = issuer.privateKey;
        MockSponsorRegistry registry = new MockSponsorRegistry(2);
        policy =
            new HardenedPolicy(address(registry), address(this), issuer.addr, POLICY_ID, IHardenedPolicy.Mode.Stateful);
        policy.setAllowedTarget(TARGET, true);
        policy.setAllowedSelector(TARGET, SELECTOR, true);
        policy.setCallCaps(0, MAX_CALL_GAS);
        policy.setSenderQuota(ACCOUNT_A, A_QUOTA, EPOCH_LENGTH);
        policy.setSenderQuota(ACCOUNT_B, B_QUOTA, EPOCH_LENGTH);
        policy.setPoolCeiling(POOL_QUOTA);
    }

    function submitForA(uint24 gasSeed) external returns (bool approved) {
        uint256 gasLimit = _gasLimit(gasSeed);
        bool canFit = approvedDebitWei + gasLimit <= A_QUOTA;
        bool wasPaused = policy.paused();
        approved = _submit(ACCOUNT_A, _signedContext(ACCOUNT_A, gasLimit));
        if (!wasPaused) assertEq(approved, canFit);
    }

    function submitForC(uint24 gasSeed) external {
        assertFalse(_submit(ACCOUNT_C, _signedContext(ACCOUNT_C, _gasLimit(gasSeed))));
    }

    function submitDirect(uint24 gasSeed, bool namesB) external {
        address sender = namesB ? ACCOUNT_B : ACCOUNT_A;
        assertFalse(_submit(ACCOUNT_C, _signedContext(sender, _gasLimit(gasSeed))));
    }

    function togglePause(bool shouldPause) external {
        policy.setPaused(shouldPause);
        assertEq(policy.paused(), shouldPause);
    }

    function _submit(address caller, PaymentContext memory context) private returns (bool approved) {
        bool wasPaused = policy.paused();
        vm.prank(caller);
        approved = policy.willPay(context);
        if (approved) {
            approvedDebitWei += uint256(context.gasLimit) * context.maxFeePerGas;
            if (wasPaused) ++approvalsWhilePaused;
        }
    }

    function _signedContext(address sender, uint256 gasLimit) private returns (PaymentContext memory) {
        uint256 nonce = ++nextNonce;
        // Nonces stay inside one epoch, so the ledger has no resets.
        VoucherLib.Voucher memory voucher = VoucherLib.Voucher({
            sender: sender,
            target: TARGET,
            selector: SELECTOR,
            valueCap: 0,
            gasCap: MAX_CALL_GAS,
            nonce: nonce,
            expiryNonce: uint64(nonce + 50),
            policyId: POLICY_ID
        });
        bytes32 digest = VoucherLib.digest(voucher, policy.domainSeparator());
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(fixtureSigningKey, digest);

        PaymentContext memory context;
        context.chainId = 688689;
        context.sender = sender;
        context.nonce = uint64(nonce);
        context.gasLimit = uint64(gasLimit);
        context.maxFeePerGas = 1;
        context.calls = new Call[](1);
        context.calls[0] = Call({to: TARGET, value: 0, data: abi.encodeWithSelector(SELECTOR, uint256(1))});
        context.payerData = abi.encode(voucher, abi.encodePacked(r, s, v));
        return context;
    }

    function _gasLimit(uint24 seed) private pure returns (uint256) {
        return MIN_CALL_GAS + uint256(seed) % (MAX_CALL_GAS - MIN_CALL_GAS + 1);
    }
}

contract PolicyInvariants is TestBase {
    PolicyInvariantHandler private handler;
    HardenedPolicy private policy;

    function setUp() external {
        handler = new PolicyInvariantHandler();
        policy = handler.policy();
        assertTrue(handler.submitForA(0));
        handler.togglePause(true);
        handler.submitForA(0);
        handler.togglePause(false);
    }

    function targetContracts() external view returns (address[] memory targets) {
        targets = new address[](1);
        targets[0] = address(handler);
    }

    function invariant_quotaDebitsMatchApprovedReserves() external view {
        uint256 approvedDebitWei = handler.approvedDebitWei();
        assertEq(policy.remainingQuota(ACCOUNT_A) + approvedDebitWei, A_QUOTA);
        assertEq(policy.remainingPoolQuota() + approvedDebitWei, POOL_QUOTA);
        assertEq(policy.remainingQuota(ACCOUNT_C), 0);
    }

    function invariant_accountBQuotaIsIsolated() external view {
        assertEq(policy.remainingQuota(ACCOUNT_B), B_QUOTA);
    }

    function invariant_pausedPolicyNeverApproves() external view {
        assertEq(handler.approvalsWhilePaused(), 0);
    }
}
