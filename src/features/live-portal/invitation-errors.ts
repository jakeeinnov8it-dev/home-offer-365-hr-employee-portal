export function invitationFailure(
  error: { code?: string; status?: number; message?: string } | null,
) {
  const code = error?.code;
  let reason: string;
  if (code === "email_address_not_authorized")
    reason =
      "Supabase is restricting this recipient because the default email service is in use. Enable and save custom SMTP for employee email delivery.";
  else if (code === "email_exists" || code === "user_already_exists")
    reason =
      "An Auth account already exists for this email. Review its employee link; linked users should use password recovery instead of another invitation.";
  else if (
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit" ||
    error?.status === 429
  )
    reason =
      "The email or request rate limit was reached. Wait before retrying and check Authentication > Rate Limits.";
  else if (
    code === "bad_jwt" ||
    code === "not_admin" ||
    error?.status === 401 ||
    error?.status === 403
  )
    reason =
      "Supabase rejected the server invitation credentials. Confirm the server-only secret key belongs to this project and restart the app.";
  else if (code === "email_address_invalid")
    reason =
      "Supabase rejected the recipient address. Check that it is a valid supported email address.";
  else if (error?.status === 0)
    reason =
      "The app could not reach Supabase Auth. Check the server network and trusted TLS certificates before retrying.";
  else if (/smtp|mailer|sending.*email/i.test(error?.message || ""))
    reason =
      "The Auth email-sending step failed. Check the SMTP host, port, sender, app password and Auth error logs.";
  else
    reason =
      "Supabase did not complete the invitation. Check the Auth error logs for this attempt; no successful delivery is confirmed.";
  const allowed = [
    "email_address_not_authorized",
    "email_exists",
    "user_already_exists",
    "over_email_send_rate_limit",
    "over_request_rate_limit",
    "bad_jwt",
    "not_admin",
    "email_address_invalid",
    "unexpected_failure",
    "request_timeout",
  ];
  const diagnostic = error
    ? ` [Auth: ${allowed.includes(code || "") ? code : "unknown"}${Number.isInteger(error.status) && error.status! >= 0 && error.status! <= 599 ? `; HTTP ${error.status}` : ""}]`
    : "";
  return `Invitation could not be sent. ${reason}${diagnostic} The employee record is saved. Do not create it again.`;
}
