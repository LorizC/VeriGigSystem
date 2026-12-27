import { expect } from "chai";
import { network } from "hardhat";

const { ethers } = await network.create();
const C = (n: number) => BigInt(n) * 10n ** 6n;
const S = { Created: 1n, Funded: 2n, WorkSubmitted: 3n, Released: 4n, Refunded: 5n };
const wait = async (seconds: number) => {
  await ethers.provider.send("evm_increaseTime", [seconds]);
  await ethers.provider.send("evm_mine", []);
};

async function setup({ fund = true } = {}) {
  const [client, freelancer, arbiter, treasury, stranger] = await ethers.getSigners();
  const token = await ethers.deployContract("TestCredit");
  const escrow = await ethers.deployContract("VeriGigEscrowV2",
    [await token.getAddress(), arbiter.address, treasury.address, 10, 7 * 86400]);
  await token.connect(client).faucet();
  const jobId = ethers.id("milestone-1");
  await escrow.connect(client).create(jobId, freelancer.address, C(1000));
  const dealId = await escrow.dealIdOf(client.address, jobId);
  if (fund) {
    await token.connect(client).approve(await escrow.getAddress(), C(1000));
    await escrow.connect(client).fund(dealId);
  }
  const stage = async () => (await escrow.deals(dealId)).stage;
  return { token, escrow, client, freelancer, arbiter, treasury, stranger, jobId, dealId, stage };
}

describe("VeriGigEscrowV2", () => {
  it("goes Created → Funded and locks the funds", async () => {
    const { token, escrow, client, dealId, stage } = await setup({ fund: false });
    expect(await stage()).to.equal(S.Created);
    await token.connect(client).approve(await escrow.getAddress(), C(1000));
    await escrow.connect(client).fund(dealId);
    expect(await stage()).to.equal(S.Funded);
    expect(await token.balanceOf(await escrow.getAddress())).to.equal(C(1000));
  });

  it("releases on client approval, minus the fee", async () => {
    const { token, escrow, client, freelancer, treasury, dealId, stage } = await setup();
    await escrow.connect(freelancer).deliver(dealId);
    expect(await stage()).to.equal(S.WorkSubmitted);
    await escrow.connect(client).accept(dealId);
    expect(await stage()).to.equal(S.Released);
    expect(await token.balanceOf(freelancer.address)).to.equal(C(900));
    expect(await token.balanceOf(treasury.address)).to.equal(C(100));
  });

  it("goes back to Funded on a revision request", async () => {
    const { escrow, client, freelancer, dealId, stage } = await setup();
    await escrow.connect(freelancer).deliver(dealId);
    await escrow.connect(client).revise(dealId);
    expect(await stage()).to.equal(S.Funded);
  });

  it("refunds through administrative review", async () => {
    const { token, escrow, client, arbiter, dealId, stage } = await setup();
    await escrow.connect(client).dispute(dealId);
    await escrow.connect(arbiter).resolve(dealId, false);
    expect(await stage()).to.equal(S.Refunded);
    expect(await token.balanceOf(client.address)).to.equal(C(10000));
  });

  it("releases through administrative review", async () => {
    const { token, escrow, freelancer, arbiter, dealId, stage } = await setup();
    await escrow.connect(freelancer).deliver(dealId);
    await escrow.connect(freelancer).dispute(dealId);
    await escrow.connect(arbiter).resolve(dealId, true);
    expect(await stage()).to.equal(S.Released);
    expect(await token.balanceOf(freelancer.address)).to.equal(C(900));
  });

  it("lets only the opener or the arbiter end a dispute, and work resumes", async () => {
    const { escrow, client, freelancer, arbiter, dealId } = await setup();
    await escrow.connect(client).dispute(dealId);
    await expect(escrow.connect(freelancer).deliver(dealId)).to.be.revertedWith("not allowed");
    await expect(escrow.connect(freelancer).withdrawDispute(dealId)).to.be.revertedWith("not allowed");
    await escrow.connect(client).withdrawDispute(dealId);
    await escrow.connect(freelancer).deliver(dealId);
    await escrow.connect(freelancer).dispute(dealId);
    await escrow.connect(arbiter).withdrawDispute(dealId);       // dismissal
    await expect(escrow.connect(arbiter).resolve(dealId, true)).to.be.revertedWith("not allowed");
  });

  it("restarts the review window when a dispute on submitted work ends", async () => {
    const { escrow, client, freelancer, dealId } = await setup();
    await escrow.connect(freelancer).deliver(dealId);
    await wait(6 * 86400);
    await escrow.connect(client).dispute(dealId);
    await escrow.connect(client).withdrawDispute(dealId);
    await wait(2 * 86400);                                        // 8 days since delivery, 2 since withdrawal
    await expect(escrow.connect(freelancer).claimAfterReview(dealId)).to.be.revertedWith("review window open");
  });

  it("auto-releases after the review window, unless disputed", async () => {
    const a = await setup();
    await a.escrow.connect(a.freelancer).deliver(a.dealId);
    await expect(a.escrow.connect(a.freelancer).claimAfterReview(a.dealId)).to.be.revertedWith("review window open");
    await wait(7 * 86400);
    await a.escrow.connect(a.freelancer).claimAfterReview(a.dealId);
    expect(await a.stage()).to.equal(S.Released);

    const b = await setup();
    await b.escrow.connect(b.freelancer).deliver(b.dealId);
    await b.escrow.connect(b.client).dispute(b.dealId);
    await wait(7 * 86400);
    await expect(b.escrow.connect(b.freelancer).claimAfterReview(b.dealId)).to.be.revertedWith("not allowed");
  });

  it("lets the freelancer refund voluntarily", async () => {
    const { token, escrow, client, freelancer, dealId, stage } = await setup();
    await escrow.connect(freelancer).refundByFreelancer(dealId);
    expect(await stage()).to.equal(S.Refunded);
    expect(await token.balanceOf(client.address)).to.equal(C(10000));
  });

  it("drops only when both parties agree", async () => {
    const { token, escrow, client, freelancer, stranger, dealId, stage } = await setup();
    await escrow.connect(client).agreeToCancel([dealId]);
    expect(await stage()).to.equal(S.Funded);                    // one side is not enough
    await escrow.connect(client).withdrawCancel([dealId]);
    await escrow.connect(freelancer).agreeToCancel([dealId]);
    expect(await stage()).to.equal(S.Funded);                    // the client withdrew
    await expect(escrow.connect(stranger).agreeToCancel([dealId])).to.be.revertedWith("not a party");
    await escrow.connect(client).agreeToCancel([dealId]);
    expect(await stage()).to.equal(S.Refunded);
    expect(await token.balanceOf(client.address)).to.equal(C(10000));
  });

  it("drops several milestones with one signature each", async () => {
    const { token, escrow, client, freelancer, dealId } = await setup();
    const second = ethers.id("milestone-2");
    await escrow.connect(client).create(second, freelancer.address, C(500));
    const secondId = await escrow.dealIdOf(client.address, second);
    await token.connect(client).approve(await escrow.getAddress(), C(500));
    await escrow.connect(client).fund(secondId);
    await escrow.connect(client).agreeToCancel([dealId, secondId]);
    await escrow.connect(freelancer).agreeToCancel([dealId, secondId]);
    expect(await token.balanceOf(client.address)).to.equal(C(10000));
  });

  it("blocks unauthorized and out-of-order calls", async () => {
    const { escrow, client, freelancer, arbiter, stranger, jobId, dealId } = await setup();
    await expect(escrow.connect(stranger).dispute(dealId)).to.be.revertedWith("not a party");
    await expect(escrow.connect(arbiter).resolve(dealId, true)).to.be.revertedWith("not allowed");   // not disputed
    await expect(escrow.connect(client).accept(dealId)).to.be.revertedWith("not allowed");           // nothing submitted
    await expect(escrow.connect(client).fund(dealId)).to.be.revertedWith("not allowed");             // double funding
    await expect(escrow.connect(stranger).deliver(dealId)).to.be.revertedWith("not allowed");
    await expect(escrow.connect(client).refundByFreelancer(dealId)).to.be.revertedWith("not allowed");
    await expect(escrow.connect(client).create(jobId, freelancer.address, 1)).to.be.revertedWith("already created");
    await escrow.connect(client).dispute(dealId);
    await expect(escrow.connect(client).agreeToCancel([dealId])).to.be.revertedWith("not allowed");  // frozen
  });

  it("refuses bad setup and bad terms", async () => {
    const [client, freelancer, arbiter, treasury] = await ethers.getSigners();
    const token = await ethers.deployContract("TestCredit");
    const tokenAddress = await token.getAddress();
    await expect(ethers.deployContract("VeriGigEscrowV2", [tokenAddress, arbiter.address, treasury.address, 31, 1]))
      .to.be.revertedWith("fee too high");
    const escrow = await ethers.deployContract("VeriGigEscrowV2", [tokenAddress, arbiter.address, treasury.address, 10, 1]);
    await expect(escrow.connect(client).create(ethers.id("a"), freelancer.address, 0)).to.be.revertedWith("zero amount");
    await expect(escrow.connect(client).create(ethers.id("b"), client.address, 1)).to.be.revertedWith("bad freelancer");
    await expect(escrow.connect(client).create(ethers.id("c"), arbiter.address, 1)).to.be.revertedWith("arbiter cannot be a party");
  });
});
