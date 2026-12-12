// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {DenialCodes} from "../libraries/DenialCodes.sol";

// ASSUMPTION: These eight ABI fields, their order, and the Boolean return await the Pharos Quickstart.
// PaymentContext                             Policy input
// sender, target, selector, value, gasLimit   Same fields in PaymentRequest
// gasPrice                                   Reserved for fee accounting
// payerData                                  Passed through as bytes calldata
// nonce                                      PaymentRequest.txNonce
struct PaymentContext {
    address sender;
    address target;
    bytes4 selector;
    uint256 value;
    uint256 gasLimit;
    uint256 gasPrice;
    bytes payerData;
    uint256 nonce;
}

interface IPaymentContext {
    function willPay(PaymentContext calldata context) external returns (bool approved);
}

struct PaymentRequest {
    address sender;
    address target;
    bytes4 selector;
    uint256 value;
    uint256 gasLimit;
    uint256 txNonce;
}

abstract contract PaymentContextAdapter is IPaymentContext {
    function willPay(PaymentContext calldata context) external returns (bool approved) {
        return _willPay(_request(context), context.payerData);
    }

    function preview(PaymentContext calldata context) external view returns (bool approved, DenialCodes.Reason reason) {
        return _preview(_request(context), context.payerData);
    }

    function _willPay(PaymentRequest memory request, bytes calldata payerData) internal virtual returns (bool);

    function _preview(PaymentRequest memory request, bytes calldata payerData)
        internal
        view
        virtual
        returns (bool, DenialCodes.Reason);

    function _request(PaymentContext calldata context) private pure returns (PaymentRequest memory) {
        // ASSUMPTION: Pharos authenticates the sender and transaction nonce and supplies the call fields.
        return PaymentRequest({
            sender: context.sender,
            target: context.target,
            selector: context.selector,
            value: context.value,
            gasLimit: context.gasLimit,
            txNonce: context.nonce
        });
    }
}
