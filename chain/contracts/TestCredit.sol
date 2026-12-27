// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

// VeriGig test credits on Sepolia: 6 decimals like USDC, minted free by anyone. Testnet only.
contract TestCredit is ERC20 {
    constructor() ERC20("VeriGig Test Credit", "vCRD") {}

    function decimals() public pure override returns (uint8) { return 6; }

    // Anyone can top up while low.
    function faucet() external {
        require(balanceOf(msg.sender) < 1_000e6, "balance high enough");
        _mint(msg.sender, 10_000e6);
    }
}
