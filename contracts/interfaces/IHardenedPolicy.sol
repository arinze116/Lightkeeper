// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {DenialCodes} from "../libraries/DenialCodes.sol";
import {ISponsorRegistry} from "./ISponsorRegistry.sol";

interface IHardenedPolicy {
    enum Mode {
        Stateful,
        Stateless
    }

    error NotOwner();
    error NotPendingOwner();
    error InvalidOwner();
    error InvalidIssuer();
    error InvalidRegistry();
    error InvalidEpochLength();
    error WithdrawalsPaused();
    error InvalidRecipient();
    error InsufficientPoolBalance();
    error WithdrawalFailed();

    event Approved(
        address indexed sender,
        address indexed target,
        bytes4 indexed selector,
        uint256 debitWei,
        uint256 quotaBefore,
        uint256 quotaAfter,
        DenialCodes.Reason reason
    );
    event Denied(
        address indexed sender,
        address indexed target,
        bytes4 indexed selector,
        uint256 debitWei,
        uint256 quotaBefore,
        uint256 quotaAfter,
        DenialCodes.Reason reason
    );
    event OwnershipTransferStarted(address indexed owner, address indexed pendingOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event IssuerUpdated(address indexed issuer);
    event TargetPermissionUpdated(address indexed target, bool allowed);
    event SelectorPermissionUpdated(address indexed target, bytes4 indexed selector, bool allowed);
    event CallCapsUpdated(uint256 valueCap, uint256 gasCap);
    event MaxVoucherNonceWindowUpdated(uint64 window);
    event CooldownUpdated(uint64 nonceInterval);
    event SenderQuotaUpdated(address indexed sender, uint256 quota, uint64 epochLength);
    event PoolCeilingUpdated(uint256 ceiling);
    event PauseUpdated(bool paused);
    event PoolWithdrawn(address indexed recipient, uint256 amount);
    event VaultMaxGasPriceUpdated(uint256 maxGasPrice);
    event VaultFunded(uint256 amount, uint256 lockedBalance);
    event VaultExitRequested(uint256 amount);
    event VaultExitClaimed(uint256 amount);

    function owner() external view returns (address);
    function pendingOwner() external view returns (address);
    function issuer() external view returns (address);
    function registry() external view returns (ISponsorRegistry);
    function mode() external view returns (Mode);
    function policyId() external view returns (bytes32);
    function domainSeparator() external view returns (bytes32);
    function paused() external view returns (bool);
    function valueCap() external view returns (uint256);
    function gasCap() external view returns (uint256);
    // Voucher expiry is a sender nonce, not a timestamp. A voucher denies
    // EXPIRED when the context nonce passes its expiryNonce, or when the
    // expiryNonce sits more than this window ahead of the context nonce.
    function maxVoucherNonceWindow() external view returns (uint64);
    // Cooldown is sender-nonce spacing. Zero disables it. See ADR 0003.
    function cooldown() external view returns (uint64);
    function allowedTargets(address target) external view returns (bool);
    function allowedSelectors(address target, bytes4 selector) external view returns (bool);
    function usedNonces(uint256 nonce) external view returns (bool);
    // Quotas and the pool ceiling are denominated in wei. An approval
    // debits gasLimit * maxFeePerGas from both budgets. Sender quota
    // epochs are sender-nonce windows: epoch = txNonce / epochLength,
    // with epochLength counted in sender transactions. The pool ceiling
    // is cumulative over the policy lifetime and never resets by itself.
    function senderQuota(address sender) external view returns (uint256 limit, uint64 epochLength);
    function poolCeiling() external view returns (uint256 limit);
    // Remaining quota in the sender's last recorded epoch. Use
    // remainingQuotaAt for a prospective transaction nonce.
    function remainingQuota(address sender) external view returns (uint256);
    function remainingQuotaAt(address sender, uint256 txNonce) external view returns (uint256);
    function remainingPoolQuota() external view returns (uint256);
    function lockedBalance() external view returns (uint256);
    function vaultStatus()
        external
        view
        returns (uint256 lockedWei, uint256 maxGasPriceWei, uint256 pendingExitWei, uint256 exitReadyBlock);

    function transferOwnership(address newOwner) external;
    function acceptOwnership() external;
    function setIssuer(address newIssuer) external;
    function setAllowedTarget(address target, bool allowed) external;
    function setAllowedSelector(address target, bytes4 selector, bool allowed) external;
    function setCallCaps(uint256 newValueCap, uint256 newGasCap) external;
    function setMaxVoucherNonceWindow(uint64 window) external;
    function setCooldown(uint64 nonceInterval) external;
    function setSenderQuota(address sender, uint256 quota, uint64 epochLength) external;
    function setPoolCeiling(uint256 ceiling) external;
    function setPaused(bool shouldPause) external;
    function withdrawPool(address payable recipient, uint256 amount) external;
    // SponsorRegistry vault wrappers, owner only. Set the gas-price cap
    // before funding. Exit is full balance only, with a registry delay
    // between requestVaultExit and claimVaultExit.
    function setVaultMaxGasPrice(uint256 maxGasPrice) external;
    function fundAndLock() external payable;
    function requestVaultExit() external;
    function claimVaultExit() external;
}
