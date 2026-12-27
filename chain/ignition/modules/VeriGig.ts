import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

// Deploys the test-credit token and the escrow. Arbiter and treasury come from parameters.json.
export default buildModule("VeriGig", (m) => {
  const token = m.contract("TestCredit");
  const escrow = m.contract("VeriGigEscrowV2", [
    token,
    m.getParameter("arbiter"),
    m.getParameter("treasury"),
    m.getParameter("feePercent", 10),
    m.getParameter("reviewPeriod", 7 * 86400),
  ]);
  return { token, escrow };
});
