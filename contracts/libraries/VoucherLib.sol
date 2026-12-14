// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

library VoucherLib {
    uint256 internal constant CHAIN_ID = 688689;

    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant VOUCHER_TYPEHASH = keccak256(
        "Voucher(address sender,address target,bytes4 selector,uint256 valueCap,uint256 gasCap,uint256 nonce,uint64 expiryNonce,bytes32 policyId)"
    );
    uint256 private constant SECP256K1_HALF_ORDER = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0;
    uint256 private constant ENCODED_LENGTH = 13 * 32;

    struct Voucher {
        address sender;
        address target;
        bytes4 selector;
        uint256 valueCap;
        uint256 gasCap;
        uint256 nonce;
        // Sender nonce at which the voucher stops being usable. The
        // policy compares it with the context nonce, never with a clock,
        // so the decision stays deterministic. See ADR 0003.
        uint64 expiryNonce;
        bytes32 policyId;
    }

    function domainSeparator(address verifyingContract) internal pure returns (bytes32) {
        return
            keccak256(
                abi.encode(DOMAIN_TYPEHASH, keccak256("Lightkeeper"), keccak256("1"), CHAIN_ID, verifyingContract)
            );
    }

    function digest(Voucher memory voucher, bytes32 separator) internal pure returns (bytes32) {
        bytes32 structHash = keccak256(abi.encode(VOUCHER_TYPEHASH, voucher));
        return keccak256(abi.encodePacked(hex"1901", separator, structHash));
    }

    function verify(bytes calldata payerData, bytes32 separator, address issuer)
        internal
        pure
        returns (bool valid, Voucher memory voucher)
    {
        if (issuer == address(0) || !_isCanonicalEncoding(payerData)) return (false, voucher);

        bytes memory signature;
        (voucher, signature) = abi.decode(payerData, (Voucher, bytes));
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly ("memory-safe") {
            r := mload(add(signature, 0x20))
            s := mload(add(signature, 0x40))
            v := byte(0, mload(add(signature, 0x60)))
        }
        if ((v != 27 && v != 28) || uint256(s) > SECP256K1_HALF_ORDER) return (false, voucher);

        return (ecrecover(digest(voucher, separator), v, r, s) == issuer, voucher);
    }

    function _isCanonicalEncoding(bytes calldata payerData) private pure returns (bool canonical) {
        if (payerData.length != ENCODED_LENGTH) return false;

        // Eight voucher words, one offset word, one length word, and three signature words.
        // Check the signature tail and the padding on both addresses, the selector, and the expiryNonce before abi.decode.
        assembly ("memory-safe") {
            let head := payerData.offset
            canonical := and(eq(calldataload(add(head, 0x100)), 0x120), eq(calldataload(add(head, 0x120)), 65))
            canonical := and(canonical, iszero(shr(160, calldataload(head))))
            canonical := and(canonical, iszero(shr(160, calldataload(add(head, 0x20)))))
            canonical := and(canonical, iszero(shl(32, calldataload(add(head, 0x40)))))
            canonical := and(canonical, iszero(shr(64, calldataload(add(head, 0xc0)))))
            canonical := and(canonical, iszero(shl(8, calldataload(add(head, 0x180)))))
        }
    }
}
