// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

// Local demonstration only. One funded contract per job, no administrator withdrawal.
contract VeriGigEscrow {
    enum Stage { Funded, Submitted, Disputed, Settled }
    Stage public stage;
    address payable public immutable client;
    address payable public immutable freelancer;
    address public immutable arbiter;
    uint256 public immutable deposit;
    event Settled(uint256 freelancerAmount, uint256 clientAmount);

    uint8 public immutable feePercent;
    // The party who opened the dispute and the stage it interrupted, so they can withdraw it.
    address public disputedBy;
    Stage public beforeDispute;
    event FeePaid(uint256 amount);

    constructor(address payable worker, address reviewer, uint8 serviceFee) payable {
        require(serviceFee <= 30);
        feePercent = serviceFee;
        require(block.chainid == 31337 && msg.value > 0);
        require(worker != address(0) && reviewer != address(0));
        require(worker != msg.sender && reviewer != msg.sender && reviewer != worker);
        client = payable(msg.sender);
        freelancer = worker;
        arbiter = reviewer;
        deposit = msg.value;
    }

    function deliver() external {
        require(msg.sender == freelancer && stage == Stage.Funded);
        stage = Stage.Submitted;
    }

    function revise() external {
        require(msg.sender == client && stage == Stage.Submitted);
        stage = Stage.Funded;
    }

    function accept() external {
        require(msg.sender == client && stage == Stage.Submitted);
        settle(deposit);
    }

    function dispute() external {
        require(msg.sender == client || msg.sender == freelancer);
        require(stage == Stage.Funded || stage == Stage.Submitted);
        disputedBy = msg.sender;
        beforeDispute = stage;
        stage = Stage.Disputed;
    }

    // The party who opened it withdraws it, or the arbiter closes it with no settlement.
    function withdrawDispute() external {
        require((msg.sender == disputedBy || msg.sender == arbiter) && stage == Stage.Disputed);
        stage = beforeDispute;
    }

    function resolve(uint8 workerPercent) external {
        require(msg.sender == arbiter && stage == Stage.Disputed);
        require(workerPercent <= 100);
        settle(deposit * workerPercent / 100);
    }

    function settle(uint256 workerAmount) private {
        stage = Stage.Settled;
        uint256 refund = deposit - workerAmount;
        uint256 fee = workerAmount * feePercent / 100;
        workerAmount -= fee;
        if (fee > 0) {
            (bool paid,) = payable(address(0xfee)).call{value: fee}("");
            require(paid);
        }
        if (workerAmount > 0) {
            (bool ok,) = freelancer.call{value: workerAmount}("");
            require(ok);
        }
        if (refund > 0) {
            (bool ok,) = client.call{value: refund}("");
            require(ok);
        }
        emit Settled(workerAmount, refund);
        if (fee > 0) emit FeePaid(fee);
    }
}
