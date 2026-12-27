// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

// One deal per milestone. The five states follow the study's scope (Created, Funded, Work Submitted,
// Released, Refunded); None means no deal yet. A dispute is a flag that freezes the deal, not a state.
contract VeriGigEscrowV2 is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Stage { None, Created, Funded, WorkSubmitted, Released, Refunded }

    struct Deal {
        address client;
        address freelancer;
        address disputedBy;
        uint128 amount;
        uint64 reviewDue;
        Stage stage;
        bool clientCancel;
        bool freelancerCancel;
    }

    IERC20 public immutable token;
    address public immutable arbiter;
    address public immutable treasury;
    uint8 public immutable feePercent;
    uint64 public immutable reviewPeriod;
    mapping(bytes32 => Deal) public deals;

    event Created(bytes32 indexed dealId, bytes32 indexed jobId, address client, address freelancer, uint256 amount);
    event Funded(bytes32 indexed dealId, uint256 amount);
    event WorkSubmitted(bytes32 indexed dealId, uint64 reviewDue);
    event RevisionRequested(bytes32 indexed dealId);
    event DisputeRaised(bytes32 indexed dealId, address by);
    event DisputeWithdrawn(bytes32 indexed dealId, address by);
    event CancelAgreed(bytes32 indexed dealId, address by);
    event CancelWithdrawn(bytes32 indexed dealId, address by);
    event Released(bytes32 indexed dealId, uint256 freelancerAmount, uint256 fee);
    event Refunded(bytes32 indexed dealId, uint256 clientAmount);

    constructor(IERC20 token_, address arbiter_, address treasury_, uint8 feePercent_, uint64 reviewPeriod_) {
        require(address(token_) != address(0) && arbiter_ != address(0) && treasury_ != address(0), "zero address");
        require(feePercent_ <= 30, "fee too high");
        token = token_;
        arbiter = arbiter_;
        treasury = treasury_;
        feePercent = feePercent_;
        reviewPeriod = reviewPeriod_;
    }

    function dealIdOf(address client, bytes32 jobId) public pure returns (bytes32) {
        return keccak256(abi.encode(client, jobId));
    }

    function _active(Deal storage d) private view returns (bool) {
        return d.stage == Stage.Funded || d.stage == Stage.WorkSubmitted;
    }

    // Created: the client records the agreed terms. Keyed by (client, jobId), so nobody else can take the slot.
    function create(bytes32 jobId, address freelancer, uint128 amount) external returns (bytes32 dealId) {
        dealId = dealIdOf(msg.sender, jobId);
        Deal storage d = deals[dealId];
        require(d.stage == Stage.None, "already created");
        require(amount > 0, "zero amount");
        require(freelancer != address(0) && freelancer != msg.sender, "bad freelancer");
        require(msg.sender != arbiter && freelancer != arbiter, "arbiter cannot be a party");
        d.client = msg.sender;
        d.freelancer = freelancer;
        d.amount = amount;
        d.stage = Stage.Created;
        emit Created(dealId, jobId, msg.sender, freelancer, amount);
    }

    // Funded: the agreed amount is locked in this contract.
    function fund(bytes32 dealId) external nonReentrant {
        Deal storage d = deals[dealId];
        require(msg.sender == d.client && d.stage == Stage.Created, "not allowed");
        d.stage = Stage.Funded;
        token.safeTransferFrom(msg.sender, address(this), d.amount);
        emit Funded(dealId, d.amount);
    }

    function deliver(bytes32 dealId) external {
        Deal storage d = deals[dealId];
        require(msg.sender == d.freelancer && d.stage == Stage.Funded && d.disputedBy == address(0), "not allowed");
        d.stage = Stage.WorkSubmitted;
        d.reviewDue = uint64(block.timestamp) + reviewPeriod;
        emit WorkSubmitted(dealId, d.reviewDue);
    }

    function revise(bytes32 dealId) external {
        Deal storage d = deals[dealId];
        require(msg.sender == d.client && d.stage == Stage.WorkSubmitted && d.disputedBy == address(0), "not allowed");
        d.stage = Stage.Funded;
        emit RevisionRequested(dealId);
    }

    // Client approval releases the milestone, even during a dispute.
    function accept(bytes32 dealId) external nonReentrant {
        Deal storage d = deals[dealId];
        require(msg.sender == d.client && d.stage == Stage.WorkSubmitted, "not allowed");
        _release(dealId, d);
    }

    // The client stayed silent past the review window: the freelancer collects.
    function claimAfterReview(bytes32 dealId) external nonReentrant {
        Deal storage d = deals[dealId];
        require(msg.sender == d.freelancer && d.stage == Stage.WorkSubmitted && d.disputedBy == address(0), "not allowed");
        require(block.timestamp >= d.reviewDue, "review window open");
        _release(dealId, d);
    }

    // The freelancer can always hand the money back, e.g. if they cannot finish.
    function refundByFreelancer(bytes32 dealId) external nonReentrant {
        Deal storage d = deals[dealId];
        require(msg.sender == d.freelancer && _active(d), "not allowed");
        _refund(dealId, d);
    }

    function dispute(bytes32 dealId) external {
        Deal storage d = deals[dealId];
        require(msg.sender == d.client || msg.sender == d.freelancer, "not a party");
        require(_active(d) && d.disputedBy == address(0), "not allowed");
        d.disputedBy = msg.sender;
        emit DisputeRaised(dealId, msg.sender);
    }

    // The opener withdraws, or the arbiter dismisses: the funds stay locked and work resumes.
    function withdrawDispute(bytes32 dealId) external {
        Deal storage d = deals[dealId];
        require(_active(d) && d.disputedBy != address(0), "not disputed");
        require(msg.sender == d.disputedBy || msg.sender == arbiter, "not allowed");
        d.disputedBy = address(0);
        if (d.stage == Stage.WorkSubmitted) d.reviewDue = uint64(block.timestamp) + reviewPeriod;
        emit DisputeWithdrawn(dealId, msg.sender);
    }

    // Administrative review: only on disputed deals, and only release or refund.
    function resolve(bytes32 dealId, bool releaseToFreelancer) external nonReentrant {
        Deal storage d = deals[dealId];
        require(msg.sender == arbiter && _active(d) && d.disputedBy != address(0), "not allowed");
        if (releaseToFreelancer) _release(dealId, d);
        else _refund(dealId, d);
    }

    // Dropping by mutual agreement: each party signs once; the second signature refunds the client.
    function agreeToCancel(bytes32[] calldata dealIds) external nonReentrant {
        for (uint256 i = 0; i < dealIds.length; i++) {
            Deal storage d = deals[dealIds[i]];
            require(_active(d) && d.disputedBy == address(0), "not allowed");
            if (msg.sender == d.client) d.clientCancel = true;
            else if (msg.sender == d.freelancer) d.freelancerCancel = true;
            else revert("not a party");
            emit CancelAgreed(dealIds[i], msg.sender);
            if (d.clientCancel && d.freelancerCancel) _refund(dealIds[i], d);
        }
    }

    function withdrawCancel(bytes32[] calldata dealIds) external {
        for (uint256 i = 0; i < dealIds.length; i++) {
            Deal storage d = deals[dealIds[i]];
            require(_active(d), "not allowed");
            if (msg.sender == d.client) d.clientCancel = false;
            else if (msg.sender == d.freelancer) d.freelancerCancel = false;
            else revert("not a party");
            emit CancelWithdrawn(dealIds[i], msg.sender);
        }
    }

    function _release(bytes32 dealId, Deal storage d) private {
        d.stage = Stage.Released;
        uint256 fee = uint256(d.amount) * feePercent / 100;
        if (fee > 0) token.safeTransfer(treasury, fee);
        token.safeTransfer(d.freelancer, d.amount - fee);
        emit Released(dealId, d.amount - fee, fee);
    }

    function _refund(bytes32 dealId, Deal storage d) private {
        d.stage = Stage.Refunded;
        token.safeTransfer(d.client, d.amount);
        emit Refunded(dealId, d.amount);
    }
}
