// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

contract MockSponsorTarget {
    uint256 public value;

    function setValue(uint256 newValue) external {
        value = newValue;
    }

    function setAlternateValue(uint256 newValue) external {
        value = newValue;
    }
}
