// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface Vm {
    struct Wallet {
        address addr;
        uint256 publicKeyX;
        uint256 publicKeyY;
        uint256 privateKey;
    }

    struct Log {
        bytes32[] topics;
        bytes data;
        address emitter;
    }

    function createWallet(string calldata label) external returns (Wallet memory wallet);
    function sign(uint256 privateKey, bytes32 digest) external returns (uint8 v, bytes32 r, bytes32 s);
    function chainId(uint256 newChainId) external;
    function warp(uint256 newTimestamp) external;
    function roll(uint256 newBlockNumber) external;
    function deal(address account, uint256 newBalance) external;
    function prank(address sender) external;
    function startPrank(address sender) external;
    function stopPrank() external;
    function expectRevert(bytes4 selector) external;
    function expectEmit(bool topic1, bool topic2, bool topic3, bool data, address emitter) external;
    function recordLogs() external;
    function record() external;
    function accesses(address target) external returns (bytes32[] memory reads, bytes32[] memory writes);
    function getRecordedLogs() external returns (Log[] memory logs);
}

abstract contract TestBase {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    error ExpectedTrue();
    error ExpectedFalse();
    error UintMismatch(uint256 actual, uint256 expected);
    error AddressMismatch(address actual, address expected);
    error Bytes32Mismatch(bytes32 actual, bytes32 expected);
    error BoolMismatch(bool actual, bool expected);

    function assertTrue(bool value) internal pure {
        if (!value) revert ExpectedTrue();
    }

    function assertFalse(bool value) internal pure {
        if (value) revert ExpectedFalse();
    }

    function assertEq(uint256 actual, uint256 expected) internal pure {
        if (actual != expected) revert UintMismatch(actual, expected);
    }

    function assertEq(address actual, address expected) internal pure {
        if (actual != expected) revert AddressMismatch(actual, expected);
    }

    function assertEq(bytes32 actual, bytes32 expected) internal pure {
        if (actual != expected) revert Bytes32Mismatch(actual, expected);
    }

    function assertEq(bool actual, bool expected) internal pure {
        if (actual != expected) revert BoolMismatch(actual, expected);
    }
}
