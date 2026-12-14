// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Pharos Atlantic SponsorRegistry interface.
/// @dev Signatures match the organiser starter kit ISponsor.sol
///      (tracks/01-policy-contract/contracts/ISponsor.sol), Atlantic
///      v0.19.0. The registry on Atlantic is
///      0x6971878d08a820dcd2ac83a879752788ade4f6c5. The policy only calls
///      this from owner-only vault wrappers, never from willPay, so the
///      sponsorship decision makes no external calls.
interface ISponsorRegistry {
    /// @notice Locks msg.value for the caller as sponsor.
    function lock() external payable;

    /// @notice Locks msg.value for `sponsor`. Set the gas-price cap first.
    function lockFor(address sponsor) external payable;

    /// @notice Locked balance available to sponsor `sponsor` transactions.
    function lockedBalanceOf(address sponsor) external view returns (uint256);

    /// @notice Sets the caller's vault gas-price cap. Raising the cap also
    ///         raises the registry water level the sponsor must stay above.
    function setMaxGasPrice(uint256 maxGasPrice) external;

    /// @notice Gas-price cap recorded for `sponsor`.
    function maxGasPriceOf(address sponsor) external view returns (uint256);

    /// @notice Starts a full exit. `amount` must equal the full locked
    ///         balance. Sponsorship stops while the exit is pending.
    function withdraw(uint256 amount) external;

    /// @notice Claims a pending exit once getWithdrawDelayBlocks() blocks
    ///         have passed since withdraw. Proceeds go to the caller.
    function claim() external;

    /// @notice Pending exit for `sponsor`: amount and the block at which
    ///         claim becomes available. Zero amount means no exit pending.
    function withdrawalOf(address sponsor) external view returns (uint256 amount, uint256 readyBlock);

    /// @notice Blocks between withdraw and claim (256 on Atlantic).
    function getWithdrawDelayBlocks() external view returns (uint256);
}
