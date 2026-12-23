const messages = {
  link: {
    title: "Confirm Google account linking",
    instruction: "Enter this code in VeriGig only if you requested Google sign-in for your existing account. This will allow future sign-ins with Google.",
    notice: "If you did not request this change, ignore this email and do not share the code.",
  },
  signup: {
    title: "Verify your email address",
    instruction: "Thank you for registering with VeriGig. Enter the following code on the verification page to complete your registration.",
    notice: "If you did not register for VeriGig, you may disregard this email.",
  },
  login: {
    title: "Confirm your sign-in",
    instruction: "Enter the following code on the VeriGig sign-in page to access your account.",
    notice: "If you did not attempt to sign in, please change your password directly on the VeriGig website.",
  },
  reset: {
    title: "Reset your password",
    instruction: "We received a request to reset your VeriGig password. Enter this code in the browser where you requested the reset.",
    notice: "If you did not request a password reset, you may disregard this email. Your password will remain unchanged.",
  },
};

module.exports = function accountEmail(purpose, value, minutes = 5) {
  const { title, instruction, notice } = messages[purpose];
  const expiry = `This code expires in ${minutes} minutes. Do not share it with anyone.`;
  const text = [title, "Hello,", instruction, `Your ${purpose} code is ${value}.`,
    expiry, notice, "Regards,\nThe VeriGig Team"].join("\n\n");
  const safe = value.replaceAll("&", "&amp;").replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const action = `<div style="background:#edf8f6;color:#115e59;border-radius:8px;padding:16px;font:bold 32px monospace;letter-spacing:5px">${safe}</div>`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f3f6f8;color:#25354a;font:16px/1.55 Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:24px 12px">
  <div style="max-width:520px;margin:auto;background:white;border:1px solid #dde5eb;border-radius:12px;padding:26px">
    <strong style="font-size:21px;color:#115e59">VeriGig</strong>
    <h1 style="font-size:24px;line-height:1.25;margin:22px 0">${title}</h1>
    <p>Hello,</p><p>${instruction}</p>
    <div style="text-align:center;margin:22px 0">${action}</div>
    <p>${expiry}</p>
    <p>Regards,<br><strong>The VeriGig Team</strong></p>
    <p style="border-top:1px solid #dde5eb;padding-top:16px;margin:24px 0 0;color:#526478;font-size:14px">${notice}</p>
  </div>
</td></tr></table></body></html>`;
  return { subject: `VeriGig | ${title}`, text, html };
};
