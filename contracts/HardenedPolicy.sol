// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IHardenedPolicy} from "./interfaces/IHardenedPolicy.sol";
import {PaymentContextAdapter, PaymentRequest} from "./interfaces/IPaymentContext.sol";
import {DenialCodes} from "./libraries/DenialCodes.sol";
import {VoucherLib} from "./libraries/VoucherLib.sol";

contract HardenedPolicy is IHardenedPolicy, PaymentContextAdapter {
    struct Budget {
        uint256 limit;
        uint256 spent;
        uint256 epoch;
        uint64 epochLength;
    }

    struct ApprovalTime {
        uint256 timestamp;
        bool recorded;
    }

    // Mode A (Stateful) debits wei quotas and consumes voucher nonces on
    // approval. Mode B (Stateless) writes nothing and binds the voucher
    // nonce to the transaction nonce. Both modes require the caller to be
    // the context sender, which is how the node calls willPay.
    Mode public immutable mode;
    bytes32 public immutable policyId;
    bytes32 public immutable domainSeparator;

    address public owner;
    address public pendingOwner;
    address public issuer;
    bool public paused;
    uint64 public maxVoucherLifetime = 10 minutes;
    uint64 public cooldown;
    uint256 public valueCap;
    uint256 public gasCap;

    mapping(address => bool) public allowedTargets;
    mapping(address => mapping(bytes4 => bool)) public allowedSelectors;
    mapping(uint256 => bool) public usedNonces;
    mapping(address => Budget) private _senderBudgets;
    mapping(address => ApprovalTime) private _lastApprovals;
    Budget private _poolBudget;

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(address initialOwner, address initialIssuer, bytes32 id, Mode policyMode) {
        if (initialOwner == address(0)) revert InvalidOwner();
        if (initialIssuer == address(0)) revert InvalidIssuer();

        owner = initialOwner;
        issuer = initialIssuer;
        policyId = id;
        mode = policyMode;
        domainSeparator = VoucherLib.domainSeparator(address(this));

        emit OwnershipTransferred(address(0), initialOwner);
        emit IssuerUpdated(initialIssuer);
    }

    receive() external payable {}

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert InvalidOwner();
        pendingOwner = newOwner;
        emit OwnershipTransferStarted(owner, newOwner);
    }

    function acceptOwnership() external {
        if (msg.sender != pendingOwner) revert NotPendingOwner();
        address previousOwner = owner;
        owner = msg.sender;
        delete pendingOwner;
        emit OwnershipTransferred(previousOwner, msg.sender);
    }

    function setIssuer(address newIssuer) external onlyOwner {
        if (newIssuer == address(0)) revert InvalidIssuer();
        issuer = newIssuer;
        emit IssuerUpdated(newIssuer);
    }

    function setAllowedTarget(address target, bool allowed) external onlyOwner {
        allowedTargets[target] = allowed;
        emit TargetPermissionUpdated(target, allowed);
    }

    function setAllowedSelector(address target, bytes4 selector, bool allowed) external onlyOwner {
        allowedSelectors[target][selector] = allowed;
        emit SelectorPermissionUpdated(target, selector, allowed);
    }

    function setCallCaps(uint256 newValueCap, uint256 newGasCap) external onlyOwner {
        valueCap = newValueCap;
        gasCap = newGasCap;
        emit CallCapsUpdated(newValueCap, newGasCap);
    }

    function setMaxVoucherLifetime(uint64 lifetime) external onlyOwner {
        maxVoucherLifetime = lifetime;
        emit MaxVoucherLifetimeUpdated(lifetime);
    }

    function setCooldown(uint64 interval) external onlyOwner {
        cooldown = interval;
        emit CooldownUpdated(interval);
    }

    function setSenderQuota(address sender, uint256 quota, uint64 epochLength) external onlyOwner {
        _configureBudget(_senderBudgets[sender], quota, epochLength);
        emit SenderQuotaUpdated(sender, quota, epochLength);
    }

    function setPoolCeiling(uint256 ceiling, uint64 epochLength) external onlyOwner {
        _configureBudget(_poolBudget, ceiling, epochLength);
        emit PoolCeilingUpdated(ceiling, epochLength);
    }

    function setPaused(bool shouldPause) external onlyOwner {
        paused = shouldPause;
        emit PauseUpdated(shouldPause);
    }

    function withdrawPool(address payable recipient, uint256 amount) external onlyOwner {
        if (paused) revert WithdrawalsPaused();
        if (recipient == address(0)) revert InvalidRecipient();
        if (amount > address(this).balance) revert InsufficientPoolBalance();

        emit PoolWithdrawn(recipient, amount);
        (bool sent,) = recipient.call{value: amount}("");
        if (!sent) revert WithdrawalFailed();
    }

    function senderQuota(address sender) external view returns (uint256 limit, uint64 epochLength) {
        Budget storage budget = _senderBudgets[sender];
        return (budget.limit, budget.epochLength);
    }

    function poolCeiling() external view returns (uint256 limit, uint64 epochLength) {
        return (_poolBudget.limit, _poolBudget.epochLength);
    }

    function remainingQuota(address sender) public view returns (uint256) {
        return _remaining(_senderBudgets[sender]);
    }

    function remainingPoolQuota() public view returns (uint256) {
        return _remaining(_poolBudget);
    }

    // Signature recovery uses the EVM precompile, which cannot call back.
    // forge-lint: disable-next-item(reentrancy-events)
    function _willPay(PaymentRequest memory request, bytes calldata payerData) internal override returns (bool) {
        bool stateful = mode == Mode.Stateful;
        (DenialCodes.Reason reason, uint256 nonce) = _evaluate(request, payerData);
        bool approved = reason == DenialCodes.Reason.NONE;
        if (!stateful) return approved;

        uint256 quotaBefore = remainingQuota(request.sender);
        if (!approved) {
            emit Denied(
                request.sender, request.target, request.selector, request.debitWei, quotaBefore, quotaBefore, reason
            );
            return false;
        }

        _debit(_senderBudgets[request.sender], request.debitWei);
        _debit(_poolBudget, request.debitWei);
        usedNonces[nonce] = true;
        _lastApprovals[request.sender] = ApprovalTime({timestamp: block.timestamp, recorded: true});
        emit Approved(
            request.sender,
            request.target,
            request.selector,
            request.debitWei,
            quotaBefore,
            quotaBefore - request.debitWei,
            reason
        );
        return true;
    }

    function _preview(PaymentRequest memory request, bytes calldata payerData)
        internal
        view
        override
        returns (bool approved, DenialCodes.Reason reason)
    {
        (reason,) = _evaluate(request, payerData);
        approved = reason == DenialCodes.Reason.NONE;
    }

    function _evaluate(PaymentRequest memory request, bytes calldata payerData)
        private
        view
        returns (DenialCodes.Reason reason, uint256 nonce)
    {
        if (paused) return (DenialCodes.Reason.PAUSED, 0);
        if (request.debitWei > remainingPoolQuota()) return (DenialCodes.Reason.POOL_CEILING, 0);
        // The node calls willPay as the recovered sender. A direct caller
        // naming someone else is denied here, before any state can move, so
        // it cannot burn a victim quota or consume a victim voucher.
        if (request.caller != request.sender) return (DenialCodes.Reason.CALLER_MISMATCH, 0);
        if (request.chainId != VoucherLib.CHAIN_ID || block.chainid != VoucherLib.CHAIN_ID) {
            return (DenialCodes.Reason.WRONG_CHAIN, 0);
        }
        // Sponsorship covers exactly one call. Batches would let extra
        // calls ride on a voucher signed for one target and selector.
        if (request.callCount != 1) return (DenialCodes.Reason.BATCH_NOT_ALLOWED, 0);
        (bool valid, VoucherLib.Voucher memory voucher) = VoucherLib.verify(payerData, domainSeparator, issuer);
        if (!valid || voucher.policyId != policyId) return (DenialCodes.Reason.BAD_VOUCHER, 0);

        uint256 timestamp = block.timestamp;
        // Expiry is defined relative to consensus block time.
        // forge-lint: disable-next-line(block-timestamp)
        if (voucher.expiry < timestamp || voucher.expiry - timestamp > maxVoucherLifetime) {
            return (DenialCodes.Reason.EXPIRED, 0);
        }
        if (request.sender != voucher.sender) return (DenialCodes.Reason.SENDER_MISMATCH, 0);
        if (request.target != voucher.target || !allowedTargets[request.target]) {
            return (DenialCodes.Reason.TARGET_NOT_ALLOWED, 0);
        }
        if (
            request.selector == bytes4(0) || request.selector != voucher.selector
                || !allowedSelectors[request.target][request.selector]
        ) {
            return (DenialCodes.Reason.SELECTOR_NOT_ALLOWED, 0);
        }
        if (request.value > valueCap || request.value > voucher.valueCap) {
            return (DenialCodes.Reason.VALUE_OVER_CAP, 0);
        }
        if (request.gasLimit == 0 || request.gasLimit > gasCap || request.gasLimit > voucher.gasCap) {
            return (DenialCodes.Reason.GAS_OVER_CAP, 0);
        }

        bool replay = mode == Mode.Stateful ? usedNonces[voucher.nonce] : voucher.nonce != request.txNonce;
        if (replay) return (DenialCodes.Reason.REPLAY, 0);
        if (_isCoolingDown(request.sender, timestamp)) return (DenialCodes.Reason.COOLDOWN, 0);
        if (request.debitWei > remainingQuota(request.sender)) return (DenialCodes.Reason.QUOTA_EXHAUSTED, 0);
        return (DenialCodes.Reason.NONE, voucher.nonce);
    }

    function _isCoolingDown(address sender, uint256 timestamp) private view returns (bool) {
        if (cooldown == 0) return false;
        ApprovalTime storage lastApproval = _lastApprovals[sender];
        return
            lastApproval.recorded
                && (timestamp < lastApproval.timestamp || timestamp - lastApproval.timestamp < cooldown);
    }

    function _configureBudget(Budget storage budget, uint256 limit, uint64 epochLength) private {
        if (epochLength == 0) revert InvalidEpochLength();
        budget.spent = _spentInCurrentEpoch(budget);
        budget.limit = limit;
        budget.epoch = block.timestamp / epochLength;
        budget.epochLength = epochLength;
    }

    function _spentInCurrentEpoch(Budget storage budget) private view returns (uint256) {
        // Epoch windows use consensus block time.
        // forge-lint: disable-next-line(block-timestamp)
        if (budget.epochLength == 0 || budget.epoch != block.timestamp / budget.epochLength) return 0;
        return budget.spent;
    }

    function _remaining(Budget storage budget) private view returns (uint256) {
        uint256 spent = _spentInCurrentEpoch(budget);
        return budget.limit > spent ? budget.limit - spent : 0;
    }

    function _debit(Budget storage budget, uint256 amount) private {
        budget.spent = _spentInCurrentEpoch(budget) + amount;
        budget.epoch = block.timestamp / budget.epochLength;
    }
}
