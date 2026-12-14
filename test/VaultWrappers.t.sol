// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IHardenedPolicy} from "../contracts/interfaces/IHardenedPolicy.sol";
import {MockSponsorRegistry} from "../contracts/mocks/MockSponsorRegistry.sol";
import {PolicyFixture} from "./PolicyFixture.sol";

// Owner-only SponsorRegistry wrappers, exercised against the mock
// registry. The mock counts its withdraw delay on a synthetic block
// counter, so advanceBlocks stands in for real blocks passing.
contract VaultWrappersTest is PolicyFixture {
    function testVaultStatusStartsEmpty() external view {
        (uint256 lockedWei, uint256 maxGasPriceWei, uint256 pendingExitWei, uint256 exitReadyBlock) =
            policy.vaultStatus();
        assertEq(lockedWei, 0);
        assertEq(maxGasPriceWei, 0);
        assertEq(pendingExitWei, 0);
        assertEq(exitReadyBlock, 0);
        assertEq(policy.lockedBalance(), 0);
        assertEq(address(policy.registry()), address(registry));
    }

    function testSetVaultMaxGasPriceForwardsToRegistry() external {
        vm.expectEmit(false, false, false, true, address(policy));
        emit IHardenedPolicy.VaultMaxGasPriceUpdated(10 gwei);
        policy.setVaultMaxGasPrice(10 gwei);
        assertEq(registry.maxGasPriceOf(address(policy)), 10 gwei);
        (, uint256 maxGasPriceWei,,) = policy.vaultStatus();
        assertEq(maxGasPriceWei, 10 gwei);
    }

    function testFundAndLockLocksForPolicy() external {
        vm.deal(address(this), 3 ether);
        policy.setVaultMaxGasPrice(10 gwei);
        vm.expectEmit(false, false, false, true, address(policy));
        emit IHardenedPolicy.VaultFunded(2 ether, 2 ether);
        policy.fundAndLock{value: 2 ether}();
        assertEq(policy.lockedBalance(), 2 ether);
        assertEq(registry.lockedBalanceOf(address(policy)), 2 ether);
        // Funds sit in the registry, not in the policy contract.
        assertEq(address(policy).balance, 0);
        assertEq(address(registry).balance, 2 ether);
    }

    function testRequestAndClaimVaultExitPaysOwnerAfterDelay() external {
        vm.deal(address(this), 3 ether);
        policy.setVaultMaxGasPrice(10 gwei);
        policy.fundAndLock{value: 2 ether}();

        vm.expectEmit(false, false, false, true, address(policy));
        emit IHardenedPolicy.VaultExitRequested(2 ether);
        policy.requestVaultExit();
        assertEq(policy.lockedBalance(), 0);
        (uint256 lockedWei,, uint256 pendingExitWei, uint256 exitReadyBlock) = policy.vaultStatus();
        assertEq(lockedWei, 0);
        assertEq(pendingExitWei, 2 ether);
        assertEq(exitReadyBlock, registry.currentBlock() + REGISTRY_WITHDRAW_DELAY);

        // Too early: the registry refuses and the exit stays pending.
        vm.expectRevert(MockSponsorRegistry.WithdrawalNotReady.selector);
        policy.claimVaultExit();

        registry.advanceBlocks(REGISTRY_WITHDRAW_DELAY);
        uint256 ownerBefore = address(this).balance;
        vm.expectEmit(false, false, false, true, address(policy));
        emit IHardenedPolicy.VaultExitClaimed(2 ether);
        policy.claimVaultExit();
        assertEq(address(this).balance, ownerBefore + 2 ether);
        assertEq(address(policy).balance, 0);
        (,, uint256 pendingAfter,) = policy.vaultStatus();
        assertEq(pendingAfter, 0);
    }

    function testClaimVaultExitForwardsBalanceAlreadyHeld() external {
        // ChallengeSponsor claim semantics: claim, then sweep the whole
        // contract balance to the owner. A balance the policy already
        // held rides along with the exit proceeds.
        vm.deal(address(this), 4 ether);
        (bool funded,) = address(policy).call{value: 1 ether}("");
        assertTrue(funded);
        policy.fundAndLock{value: 2 ether}();
        policy.requestVaultExit();
        registry.advanceBlocks(REGISTRY_WITHDRAW_DELAY);
        uint256 ownerBefore = address(this).balance;
        policy.claimVaultExit();
        assertEq(address(this).balance, ownerBefore + 3 ether);
        assertEq(address(policy).balance, 0);
    }

    function testRequestVaultExitWithEmptyVaultReverts() external {
        // The wrapper asks the registry to withdraw the full locked
        // balance, which is zero here. The mock refuses a zero exit;
        // on Atlantic the registry decides, and the wrapper does not
        // hide its answer.
        vm.expectRevert(MockSponsorRegistry.WithdrawalAmountMismatch.selector);
        policy.requestVaultExit();
    }

    function testVaultWrappersAreOwnerOnly() external {
        vm.deal(ACCOUNT_C, 1 ether);
        vm.startPrank(ACCOUNT_C);
        vm.expectRevert(IHardenedPolicy.NotOwner.selector);
        policy.setVaultMaxGasPrice(10 gwei);
        vm.expectRevert(IHardenedPolicy.NotOwner.selector);
        policy.fundAndLock{value: 1 ether}();
        vm.expectRevert(IHardenedPolicy.NotOwner.selector);
        policy.requestVaultExit();
        vm.expectRevert(IHardenedPolicy.NotOwner.selector);
        policy.claimVaultExit();
        vm.stopPrank();
        assertEq(policy.lockedBalance(), 0);
        assertEq(registry.maxGasPriceOf(address(policy)), 0);
    }
}
