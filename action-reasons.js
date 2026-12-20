// These labels are also saved in the activity history.
const reasons = {
  grant: ["New responsibilities", "Temporary coverage", "Project assignment", "Approved access request"],
  update: ["Change in responsibilities", "Project scope changed", "Access review", "Correct assigned permissions", "Change access duration"],
  revoke: ["Assignment completed", "Role changed", "Access no longer needed", "Security concern", "Granted in error"],
  suspend: ["Pending account review", "Suspicious activity", "Policy violation", "Account owner request"],
  reactivate: ["Review completed", "Identity verified", "Security issue resolved", "Suspension issued in error"],
  delete: ["Account owner request", "Duplicate account", "Test account cleanup", "Policy violation"],
};

function validReason(action, value) {
  return Object.hasOwn(reasons, action) && reasons[action].includes(value);
}

module.exports = { reasons, validReason };
