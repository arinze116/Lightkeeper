// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {DenialCodes} from "../libraries/DenialCodes.sol";

interface IHardenedPolicy {
    enum Mode {
        Stateful,
        Stateless
    }

    error NotOwner();
    error NotPendingOwner();
    error InvalidOwner();
    error InvalidIssuer();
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
    event MaxVoucherLifetimeUpdated(uint64 lifetime);
    event CooldownUpdated(uint64 interval);
    event SenderQuotaUpdated(address indexed sender, uint256 quota, uint64 epochLength);
    event PoolCeilingUpdated(uint256 ceiling, uint64 epochLength);
    event PauseUpdated(bool paused);
    event PoolWithdrawn(address indexed recipient, uint256 amount);

    function owner() external view returns (address);
    function pendingOwner() external view returns (address);
    function issuer() external view returns (address);
    function mode() external view returns (Mode);
    function policyId() external view returns (bytes32);
    function domainSeparator() external view returns (bytes32);
    function paused() external view returns (bool);
    function valueCap() external view returns (uint256);
    function gasCap() external view returns (uint256);
    function maxVoucherLifetime() external view returns (uint64);
    function cooldown() external view returns (uint64);
    function allowedTargets(address target) external view returns (bool);
    function allowedSelectors(address target, bytes4 selector) external view returns (bool);
    function usedNonces(uint256 nonce) external view returns (bool);
    // Quotas and the pool ceiling are denominated in wei. An approval
    // debits gasLimit * maxFeePerGas from both budgets.
    function senderQuota(address sender) external view returns (uint256 limit, uint64 epochLength);
    function poolCeiling() external view returns (uint256 limit, uint64 epochLength);
    function remainingQuota(address sender) external view returns (uint256);
    function remainingPoolQuota() external view returns (uint256);

    function transferOwnership(address newOwner) external;
    function acceptOwnership() external;
    function setIssuer(address newIssuer) external;
    function setAllowedTarget(address target, bool allowed) external;
    function setAllowedSelector(address target, bytes4 selector, bool allowed) external;
    function setCallCaps(uint256 newValueCap, uint256 newGasCap) external;
    function setMaxVoucherLifetime(uint64 lifetime) external;
    function setCooldown(uint64 interval) external;
    function setSenderQuota(address sender, uint256 quota, uint64 epochLength) external;
    function setPoolCeiling(uint256 ceiling, uint64 epochLength) external;
    function setPaused(bool shouldPause) external;
    function withdrawPool(address payable recipient, uint256 amount) external;
}
