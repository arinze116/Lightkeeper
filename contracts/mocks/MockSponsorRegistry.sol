// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ISponsorRegistry} from "../interfaces/ISponsorRegistry.sol";

/// @notice Local stand-in for the Pharos SponsorRegistry, for tests and the
///         local Anvil harness only. It models lock, gas-price cap, full
///         exit, withdraw delay, and claim with the kit signatures.
/// @dev The delay is counted on a synthetic block counter advanced with
///      advanceBlocks, not on the chain block number. That keeps every
///      file under contracts/ free of block timestamp, number, and hash
///      reads, which the determinism check greps for. The real registry
///      counts real blocks; the wrapper behaviour under test is the same.
contract MockSponsorRegistry is ISponsorRegistry {
    struct Withdrawal {
        uint256 amount;
        uint256 readyBlock;
    }

    uint256 public immutable withdrawDelayBlocks;
    uint256 public currentBlock;

    mapping(address => uint256) private _lockedBalances;
    mapping(address => uint256) private _maxGasPrices;
    mapping(address => Withdrawal) private _withdrawals;

    error ZeroSponsor();
    error WithdrawalPending();
    error WithdrawalAmountMismatch();
    error NoWithdrawalPending();
    error WithdrawalNotReady();
    error TransferFailed();

    event Locked(address indexed sponsor, uint256 amount, uint256 lockedBalance);
    event MaxGasPriceSet(address indexed sponsor, uint256 maxGasPrice);
    event WithdrawalStarted(address indexed sponsor, uint256 amount, uint256 readyBlock);
    event WithdrawalClaimed(address indexed sponsor, uint256 amount);

    constructor(uint256 withdrawDelayBlocks_) {
        withdrawDelayBlocks = withdrawDelayBlocks_;
        currentBlock = 1;
    }

    /// @notice Test helper. Advances the synthetic block counter.
    function advanceBlocks(uint256 blocks) external {
        currentBlock += blocks;
    }

    function lock() external payable {
        _lock(msg.sender);
    }

    function lockFor(address sponsor) external payable {
        if (sponsor == address(0)) revert ZeroSponsor();
        _lock(sponsor);
    }

    function lockedBalanceOf(address sponsor) external view returns (uint256) {
        return _lockedBalances[sponsor];
    }

    function setMaxGasPrice(uint256 maxGasPrice) external {
        _maxGasPrices[msg.sender] = maxGasPrice;
        emit MaxGasPriceSet(msg.sender, maxGasPrice);
    }

    function maxGasPriceOf(address sponsor) external view returns (uint256) {
        return _maxGasPrices[sponsor];
    }

    function withdraw(uint256 amount) external {
        if (_withdrawals[msg.sender].amount != 0) revert WithdrawalPending();
        // Full exit only, matching the kit: amount must equal the whole
        // locked balance, and an empty vault has nothing to withdraw.
        if (amount == 0 || amount != _lockedBalances[msg.sender]) revert WithdrawalAmountMismatch();
        _lockedBalances[msg.sender] = 0;
        uint256 readyBlock = currentBlock + withdrawDelayBlocks;
        _withdrawals[msg.sender] = Withdrawal({amount: amount, readyBlock: readyBlock});
        emit WithdrawalStarted(msg.sender, amount, readyBlock);
    }

    function claim() external {
        Withdrawal memory withdrawal = _withdrawals[msg.sender];
        if (withdrawal.amount == 0) revert NoWithdrawalPending();
        if (currentBlock < withdrawal.readyBlock) revert WithdrawalNotReady();
        delete _withdrawals[msg.sender];
        emit WithdrawalClaimed(msg.sender, withdrawal.amount);
        (bool sent,) = msg.sender.call{value: withdrawal.amount}("");
        if (!sent) revert TransferFailed();
    }

    function withdrawalOf(address sponsor) external view returns (uint256 amount, uint256 readyBlock) {
        Withdrawal storage withdrawal = _withdrawals[sponsor];
        return (withdrawal.amount, withdrawal.readyBlock);
    }

    function getWithdrawDelayBlocks() external view returns (uint256) {
        return withdrawDelayBlocks;
    }

    function _lock(address sponsor) private {
        if (_withdrawals[sponsor].amount != 0) revert WithdrawalPending();
        _lockedBalances[sponsor] += msg.value;
        emit Locked(sponsor, msg.value, _lockedBalances[sponsor]);
    }
}
