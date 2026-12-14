// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IHardenedPolicy} from "./interfaces/IHardenedPolicy.sol";
import {PaymentContextAdapter, PaymentRequest} from "./interfaces/IPaymentContext.sol";
import {ISponsorRegistry} from "./interfaces/ISponsorRegistry.sol";
import {DenialCodes} from "./libraries/DenialCodes.sol";
import {VoucherLib} from "./libraries/VoucherLib.sol";

/// @notice Deterministic willPay policy for Pharos Atlantic sponsorship.
/// @dev The organiser kit requires willPay to be deterministic: no block
///      timestamp, block number, or blockhash reads, and no external
///      calls, so every node reaches the same decision. Everything that
///      used to read the clock is therefore measured in sender nonces,
///      which arrive inside the signed context:
///      - voucher expiry is an expiryNonce, bounded by a nonce window;
///      - cooldown is nonce spacing since the last approval;
///      - sender quota epochs are nonce windows, epoch = txNonce /
///        epochLength with epochLength counted in sender transactions;
///      - the pool ceiling is cumulative, because a shared pool has no
///        single sender nonce to window by. It never resets by itself.
///      The only block value read anywhere is block.chainid. Registry
///      calls happen only in the owner-only vault wrappers, never in
///      willPay. See docs/adr/0003-deterministic-nonce-policy.md for the
///      semantics this changes and what it does not promise.
contract HardenedPolicy is IHardenedPolicy, PaymentContextAdapter {
    struct Budget {
        uint256 limit;
        uint256 spent;
        uint256 epoch;
        uint64 epochLength;
        // Set by setSenderQuota. The owner call cannot know the sender's
        // current nonce, so reconfiguration carries the recorded spend
        // forward: it applies to every preview until the next approval
        // anchors it into that approval's epoch. Only then does epoch
        // rollover reset the spend again.
        bool carriedSpend;
    }

    struct LastApproval {
        uint256 txNonce;
        bool recorded;
    }

    // Mode A (Stateful) debits wei quotas and consumes voucher nonces on
    // approval. Mode B (Stateless) writes nothing and binds the voucher
    // nonce to the transaction nonce. Both modes require the caller to be
    // the context sender, which is how the node calls willPay.
    Mode public immutable mode;
    bytes32 public immutable policyId;
    bytes32 public immutable domainSeparator;
    ISponsorRegistry public immutable registry;

    address public owner;
    address public pendingOwner;
    address public issuer;
    bool public paused;
    uint64 public maxVoucherNonceWindow = 100;
    uint64 public cooldown;
    uint256 public valueCap;
    uint256 public gasCap;

    mapping(address => bool) public allowedTargets;
    mapping(address => mapping(bytes4 => bool)) public allowedSelectors;
    mapping(uint256 => bool) public usedNonces;
    mapping(address => Budget) private _senderBudgets;
    mapping(address => LastApproval) private _lastApprovals;
    uint256 private _poolLimit;
    uint256 private _poolSpent;

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    /// @param registry_ SponsorRegistry address. On Atlantic this is
    ///        0x6971878d08a820dcd2ac83a879752788ade4f6c5.
    constructor(address registry_, address initialOwner, address initialIssuer, bytes32 id, Mode policyMode) {
        if (registry_ == address(0)) revert InvalidRegistry();
        if (initialOwner == address(0)) revert InvalidOwner();
        if (initialIssuer == address(0)) revert InvalidIssuer();

        registry = ISponsorRegistry(registry_);
        owner = initialOwner;
        issuer = initialIssuer;
        policyId = id;
        mode = policyMode;
        domainSeparator = VoucherLib.domainSeparator(address(this));

        emit OwnershipTransferred(address(0), initialOwner);
        emit IssuerUpdated(initialIssuer);
    }

    /// @dev Receives registry exit claims and direct pool funding.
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

    function setMaxVoucherNonceWindow(uint64 window) external onlyOwner {
        maxVoucherNonceWindow = window;
        emit MaxVoucherNonceWindowUpdated(window);
    }

    /// @notice Cooldown in sender-nonce units. After an approval at
    ///         transaction nonce N, the next approval for that sender
    ///         needs a context nonce above N + interval, so `interval`
    ///         sender transactions must pass in between. Zero disables
    ///         the cooldown. A context nonce at or below N also denies.
    function setCooldown(uint64 nonceInterval) external onlyOwner {
        cooldown = nonceInterval;
        emit CooldownUpdated(nonceInterval);
    }

    /// @notice Sets a sender quota per nonce epoch. `epochLength` counts
    ///         sender transactions. Reconfiguring preserves the recorded
    ///         spend and carries it into the epoch of the sender's next
    ///         approval, so raising or lowering the limit never quietly
    ///         refunds spend. See the Budget struct note.
    function setSenderQuota(address sender, uint256 quota, uint64 epochLength) external onlyOwner {
        if (epochLength == 0) revert InvalidEpochLength();
        Budget storage budget = _senderBudgets[sender];
        budget.limit = quota;
        budget.epochLength = epochLength;
        budget.carriedSpend = true;
        emit SenderQuotaUpdated(sender, quota, epochLength);
    }

    /// @notice Sets the cumulative pool ceiling in wei. Spend already
    ///         recorded stays recorded. There is no epoch reset, so the
    ///         only way to restore headroom is to raise the ceiling.
    function setPoolCeiling(uint256 ceiling) external onlyOwner {
        _poolLimit = ceiling;
        emit PoolCeilingUpdated(ceiling);
    }

    function setPaused(bool shouldPause) external onlyOwner {
        paused = shouldPause;
        emit PauseUpdated(shouldPause);
    }

    /// @notice Withdraws native balance held by this contract. This is
    ///         separate from the registry vault exit below: locked vault
    ///         funds only leave through requestVaultExit and
    ///         claimVaultExit.
    function withdrawPool(address payable recipient, uint256 amount) external onlyOwner {
        if (paused) revert WithdrawalsPaused();
        if (recipient == address(0)) revert InvalidRecipient();
        if (amount > address(this).balance) revert InsufficientPoolBalance();

        emit PoolWithdrawn(recipient, amount);
        (bool sent,) = recipient.call{value: amount}("");
        if (!sent) revert WithdrawalFailed();
    }

    // -----------------------------------------------------------------
    // SponsorRegistry vault (owner only, never called from willPay)
    // -----------------------------------------------------------------

    /// @notice Sets the registry gas-price cap for this sponsor. Call
    ///         before fundAndLock. Raising the cap also raises the
    ///         registry water level this sponsor must stay above.
    function setVaultMaxGasPrice(uint256 maxGasPrice) external onlyOwner {
        emit VaultMaxGasPriceUpdated(maxGasPrice);
        registry.setMaxGasPrice(maxGasPrice);
    }

    /// @notice Locks msg.value in the registry for this sponsor.
    function fundAndLock() external payable onlyOwner {
        emit VaultFunded(msg.value, registry.lockedBalanceOf(address(this)) + msg.value);
        registry.lockFor{value: msg.value}(address(this));
    }

    /// @notice Starts a full vault exit. The registry requires the amount
    ///         to equal the whole locked balance, and sponsorship stops
    ///         while the exit is pending.
    function requestVaultExit() external onlyOwner {
        uint256 amount = registry.lockedBalanceOf(address(this));
        emit VaultExitRequested(amount);
        registry.withdraw(amount);
    }

    /// @notice Claims a pending exit after the registry delay and forwards
    ///         the contract balance to the owner, matching the organiser
    ///         ChallengeSponsor claim and sweep behaviour. Any balance
    ///         already held by the contract is forwarded with the claim
    ///         proceeds. If the forward fails the whole claim reverts,
    ///         so the exit stays claimable.
    function claimVaultExit() external onlyOwner {
        // Only the pending amount is needed for the event. The registry
        // itself enforces the ready block inside claim.
        // forge-lint: disable-next-line(unused-return)
        (uint256 pendingExitWei,) = registry.withdrawalOf(address(this));
        emit VaultExitClaimed(address(this).balance + pendingExitWei);
        registry.claim();
        uint256 amount = address(this).balance;
        if (amount == 0) return;
        (bool sent,) = payable(owner).call{value: amount}("");
        if (!sent) revert WithdrawalFailed();
    }

    function lockedBalance() external view returns (uint256) {
        return registry.lockedBalanceOf(address(this));
    }

    function vaultStatus()
        external
        view
        returns (uint256 lockedWei, uint256 maxGasPriceWei, uint256 pendingExitWei, uint256 exitReadyBlock)
    {
        lockedWei = registry.lockedBalanceOf(address(this));
        maxGasPriceWei = registry.maxGasPriceOf(address(this));
        (pendingExitWei, exitReadyBlock) = registry.withdrawalOf(address(this));
    }

    // -----------------------------------------------------------------
    // Quota views
    // -----------------------------------------------------------------

    function senderQuota(address sender) external view returns (uint256 limit, uint64 epochLength) {
        Budget storage budget = _senderBudgets[sender];
        return (budget.limit, budget.epochLength);
    }

    function poolCeiling() external view returns (uint256 limit) {
        return _poolLimit;
    }

    /// @notice Remaining quota in the sender's last recorded epoch. This
    ///         does not roll forward on its own, because the contract
    ///         cannot know the sender's current nonce. For a prospective
    ///         transaction, read remainingQuotaAt with its nonce.
    function remainingQuota(address sender) public view returns (uint256) {
        Budget storage budget = _senderBudgets[sender];
        return budget.limit > budget.spent ? budget.limit - budget.spent : 0;
    }

    /// @notice Remaining quota for a transaction at `txNonce`. Only
    ///         meaningful for the sender's current or a future nonce:
    ///         the contract stores one epoch, so a nonce in an older
    ///         epoch reads as a fresh epoch.
    function remainingQuotaAt(address sender, uint256 txNonce) public view returns (uint256) {
        Budget storage budget = _senderBudgets[sender];
        uint256 spent = _spentAt(budget, txNonce);
        return budget.limit > spent ? budget.limit - spent : 0;
    }

    function remainingPoolQuota() public view returns (uint256) {
        return _poolLimit > _poolSpent ? _poolLimit - _poolSpent : 0;
    }

    // Signature recovery uses the EVM precompile, which cannot call back.
    // forge-lint: disable-next-item(reentrancy-events)
    function _willPay(PaymentRequest memory request, bytes calldata payerData) internal override returns (bool) {
        bool stateful = mode == Mode.Stateful;
        (DenialCodes.Reason reason, uint256 nonce) = _evaluate(request, payerData);
        bool approved = reason == DenialCodes.Reason.NONE;
        if (!stateful) return approved;

        uint256 quotaBefore = remainingQuotaAt(request.sender, request.txNonce);
        if (!approved) {
            emit Denied(
                request.sender, request.target, request.selector, request.debitWei, quotaBefore, quotaBefore, reason
            );
            return false;
        }

        _debitSender(request.sender, request.txNonce, request.debitWei);
        _poolSpent += request.debitWei;
        usedNonces[nonce] = true;
        _lastApprovals[request.sender] = LastApproval({txNonce: request.txNonce, recorded: true});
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

        // Expiry is a sender nonce. The voucher is usable while the
        // context nonce has not passed expiryNonce, and the issuer may
        // not sign one further than the configured window ahead, so a
        // leaked voucher cannot stay valid across many sender
        // transactions. It can stay valid across wall-clock time if the
        // sender nonce does not move. That is the honest trade for a
        // deterministic decision, and the issuer owns issuance timing.
        if (request.txNonce > voucher.expiryNonce || voucher.expiryNonce - request.txNonce > maxVoucherNonceWindow) {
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
        if (_isCoolingDown(request.sender, request.txNonce)) return (DenialCodes.Reason.COOLDOWN, 0);
        if (request.debitWei > remainingQuotaAt(request.sender, request.txNonce)) {
            return (DenialCodes.Reason.QUOTA_EXHAUSTED, 0);
        }
        return (DenialCodes.Reason.NONE, voucher.nonce);
    }

    function _isCoolingDown(address sender, uint256 txNonce) private view returns (bool) {
        if (cooldown == 0) return false;
        LastApproval storage lastApproval = _lastApprovals[sender];
        if (!lastApproval.recorded) return false;
        return txNonce <= lastApproval.txNonce || txNonce - lastApproval.txNonce <= cooldown;
    }

    function _spentAt(Budget storage budget, uint256 txNonce) private view returns (uint256) {
        if (budget.epochLength == 0) return 0;
        if (budget.carriedSpend) return budget.spent;
        if (budget.epoch != txNonce / budget.epochLength) return 0;
        return budget.spent;
    }

    function _debitSender(address sender, uint256 txNonce, uint256 amount) private {
        Budget storage budget = _senderBudgets[sender];
        budget.spent = _spentAt(budget, txNonce) + amount;
        // An unconfigured sender has no epoch length. Only a zero reserve
        // can approve for one, and willPay must not revert on it.
        if (budget.epochLength != 0) budget.epoch = txNonce / budget.epochLength;
        budget.carriedSpend = false;
    }
}
