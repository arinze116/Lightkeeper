// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

contract MockReferenceApp {
    error ZeroValue();

    uint256 public value;

    function setValue(uint256 newValue) external {
        if (newValue == 0) revert ZeroValue();
        value = newValue;
    }
}
