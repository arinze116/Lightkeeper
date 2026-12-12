// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {HardenedPolicy} from "../contracts/HardenedPolicy.sol";
import {IHardenedPolicy} from "../contracts/interfaces/IHardenedPolicy.sol";
import {PaymentContext} from "../contracts/interfaces/IPaymentContext.sol";
import {VoucherLib} from "../contracts/libraries/VoucherLib.sol";
import {TestBase, Vm} from "./TestSupport.sol";

address constant ACCOUNT_A = address(0xA11CE);
address constant ACCOUNT_B = address(0xB0B);
address constant ACCOUNT_C = address(0xCA701);
address constant PROTOCOL = address(0x8888);
address constant TARGET = address(0xBEEF);
bytes4 constant SELECTOR = bytes4(keccak256("setValue(uint256)"));
bytes32 constant POLICY_ID = keccak256("Lightkeeper invariants");
uint64 constant EPOCH_LENGTH = 1 days;
uint64 constant TEST_TIME = 1 hours;
uint256 constant A_QUOTA = 1_000_000;
uint256 constant B_QUOTA = 200_000;
uint256 constant POOL_QUOTA = A_QUOTA + B_QUOTA;
uint256 constant MIN_CALL_GAS = 21_000;
uint256 constant MAX_CALL_GAS = 100_000;

contract PolicyInvariantHandler is TestBase {
    HardenedPolicy public immutable policy;
    uint256 private immutable fixtureSigningKey;
    uint256 private nextNonce;

    uint256 public approvedGas;
    uint256 public approvalsWhilePaused;

    constructor() {
        vm.chainId(688689);
        vm.warp(TEST_TIME);
        Vm.Wallet memory issuer = vm.createWallet("Lightkeeper invariant test issuer");
        fixtureSigningKey = issuer.privateKey;
        policy = new HardenedPolicy(address(this), issuer.addr, POLICY_ID, IHardenedPolicy.Mode.Stateful, PROTOCOL);
        policy.setAllowedTarget(TARGET, true);
        policy.setAllowedSelector(TARGET, SELECTOR, true);
        policy.setCallCaps(0, MAX_CALL_GAS);
        policy.setSenderQuota(ACCOUNT_A, A_QUOTA, EPOCH_LENGTH);
        policy.setSenderQuota(ACCOUNT_B, B_QUOTA, EPOCH_LENGTH);
        policy.setPoolCeiling(POOL_QUOTA, EPOCH_LENGTH);
    }

    function submitForA(uint24 gasSeed) external returns (bool approved) {
        uint256 gasLimit = _gasLimit(gasSeed);
        bool canFit = approvedGas + gasLimit <= A_QUOTA;
        bool wasPaused = policy.paused();
        approved = _submit(PROTOCOL, _signedContext(ACCOUNT_A, gasLimit));
        if (!wasPaused) assertEq(approved, canFit);
    }

    function submitForC(uint24 gasSeed) external {
        assertFalse(_submit(PROTOCOL, _signedContext(ACCOUNT_C, _gasLimit(gasSeed))));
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
            approvedGas += context.gasLimit;
            if (wasPaused) ++approvalsWhilePaused;
        }
    }

    function _signedContext(address sender, uint256 gasLimit) private returns (PaymentContext memory) {
        uint256 nonce = ++nextNonce;
        // The fixture keeps time fixed within one epoch so the ledger has no resets.
        VoucherLib.Voucher memory voucher = VoucherLib.Voucher({
            sender: sender,
            target: TARGET,
            selector: SELECTOR,
            valueCap: 0,
            gasCap: MAX_CALL_GAS,
            nonce: nonce,
            expiry: TEST_TIME + 10 minutes,
            policyId: POLICY_ID
        });
        bytes32 digest = VoucherLib.digest(voucher, policy.domainSeparator());
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(fixtureSigningKey, digest);

        return PaymentContext({
            sender: sender,
            target: TARGET,
            selector: SELECTOR,
            value: 0,
            gasLimit: gasLimit,
            gasPrice: 1,
            payerData: abi.encode(voucher, abi.encodePacked(r, s, v)),
            nonce: nonce
        });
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

    function invariant_quotaDebitsMatchApprovedGasLimits() external view {
        uint256 approvedGas = handler.approvedGas();
        assertEq(policy.remainingQuota(ACCOUNT_A) + approvedGas, A_QUOTA);
        assertEq(policy.remainingPoolQuota() + approvedGas, POOL_QUOTA);
        assertEq(policy.remainingQuota(ACCOUNT_C), 0);
    }

    function invariant_accountBQuotaIsIsolated() external view {
        assertEq(policy.remainingQuota(ACCOUNT_B), B_QUOTA);
    }

    function invariant_pausedPolicyNeverApproves() external view {
        assertEq(handler.approvalsWhilePaused(), 0);
    }
}
