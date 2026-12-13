// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {DenialCodes} from "../libraries/DenialCodes.sol";

// Real Pharos sponsored transaction interface, verified from the organiser
// starter kit ISponsor.sol, Atlantic v0.19.0. This file is the only place
// that interprets the raw protocol fields. Everything else in the system
// reads the normalised PaymentRequest below.
//
// Protocol semantics from the kit:
// - The node calls willPay as the recovered sender, so on the protocol path
//   msg.sender == ctx.sender. A direct caller can only describe itself.
// - Writes persist only on a canonical true return. A false return, a
//   revert, or running out of gas rolls the willPay frame back, so denial
//   events never persist on the protocol path. They exist for direct calls
//   and local testing. Use preview to read a denial reason off-chain.
// - Approved writes persist even if the target call later reverts.
// - The quota reserve is gasLimit * maxFeePerGas, taken upfront.
// - A declined sponsored transaction is included with status 0x0 and the
//   sender pays. Denying is therefore not free for the sender, which is
//   why willPay returns false on denial and never reverts on bad input.
struct Call {
    address to;
    uint256 value;
    bytes data;
}

struct PaymentContext {
    uint256 chainId;
    address sender;
    uint64 nonce;
    uint64 gasLimit;
    uint256 maxFeePerGas;
    uint256 effectivePriorityFeePerGas;
    Call[] calls;
    bytes payerData;
}

interface IPaymentContext {
    // Selector 0x1e0cf379 for the tuple above. A unit test pins it.
    function willPay(PaymentContext calldata ctx) external returns (bool);
}

// Normalised policy input derived from one PaymentContext.
// target, selector, and value come from the single sponsored call. When
// calls does not hold exactly one entry they stay zero and callCount tells
// the policy to deny with BATCH_NOT_ALLOWED. A call whose data is shorter
// than four bytes, or starts with 0x00000000, yields a zero selector, which
// the policy denies with SELECTOR_NOT_ALLOWED. debitWei is the upfront
// reserve, gasLimit * maxFeePerGas, saturated at the uint256 maximum so a
// hostile fee can never overflow into a revert.
struct PaymentRequest {
    uint256 chainId;
    address sender;
    address caller;
    uint256 callCount;
    address target;
    bytes4 selector;
    uint256 value;
    uint256 gasLimit;
    uint256 maxFeePerGas;
    uint256 debitWei;
    uint256 txNonce;
}

abstract contract PaymentContextAdapter is IPaymentContext {
    function willPay(PaymentContext calldata ctx) external returns (bool) {
        return _willPay(_request(ctx), ctx.payerData);
    }

    // Read-only twin of willPay. It applies the same caller rule, so call it
    // with from == ctx.sender to simulate the protocol path. Any other
    // caller previews as CALLER_MISMATCH, exactly as willPay would deny.
    function preview(PaymentContext calldata ctx) external view returns (bool approved, DenialCodes.Reason reason) {
        return _preview(_request(ctx), ctx.payerData);
    }

    function _willPay(PaymentRequest memory request, bytes calldata payerData) internal virtual returns (bool);

    function _preview(PaymentRequest memory request, bytes calldata payerData)
        internal
        view
        virtual
        returns (bool, DenialCodes.Reason);

    function _request(PaymentContext calldata ctx) private view returns (PaymentRequest memory request) {
        request.chainId = ctx.chainId;
        request.sender = ctx.sender;
        request.caller = msg.sender;
        request.callCount = ctx.calls.length;
        request.gasLimit = ctx.gasLimit;
        request.maxFeePerGas = ctx.maxFeePerGas;
        request.debitWei = _reserve(ctx.gasLimit, ctx.maxFeePerGas);
        request.txNonce = ctx.nonce;
        if (ctx.calls.length == 1) {
            Call calldata call = ctx.calls[0];
            request.target = call.to;
            request.value = call.value;
            if (call.data.length >= 4) {
                request.selector = bytes4(call.data[:4]);
            }
        }
    }

    function _reserve(uint64 gasLimit, uint256 maxFeePerGas) private pure returns (uint256) {
        if (maxFeePerGas != 0 && uint256(gasLimit) > type(uint256).max / maxFeePerGas) {
            return type(uint256).max;
        }
        return uint256(gasLimit) * maxFeePerGas;
    }
}
