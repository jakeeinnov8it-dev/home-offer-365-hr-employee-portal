type PhotoResult = { ok: boolean; message: string };
export async function finishEmployeeCreation({
  employeeId,
  photo,
  savePhoto,
  sendInvitation,
}: {
  employeeId: string;
  photo: File | null;
  savePhoto: (form: FormData) => Promise<PhotoResult>;
  sendInvitation: (id: string) => Promise<void>;
}) {
  let photoSaved = false;
  let photoFailed = false;
  let photoError = "";
  let invitationError = "";
  if (photo) {
    const upload = new FormData();
    upload.set("employee_id", employeeId);
    upload.set("expected_key", "");
    upload.set("operation", "upload");
    upload.set("photo", photo);
    try {
      const result = await savePhoto(upload);
      photoSaved = result.ok;
      if (!result.ok && typeof result.message === "string")
        photoError = result.message;
      photoFailed = !photoSaved;
    } catch {
      photoFailed = true;
    }
  }
  try {
    await sendInvitation(employeeId);
  } catch (error) {
    invitationError =
      error instanceof Error
        ? error.message
        : "Invitation could not be sent. Check email configuration and account linking before retrying.";
  }
  return {
    ok: true,
    employeeId,
    warning: photoFailed || Boolean(invitationError),
    message: [
      "Employee record created.",
      invitationError ||
        "Invitation sent; the employee can use the email link to set a password.",
      photoSaved
        ? "Profile photo saved."
        : photoFailed
          ? `The photo could not be saved.${photoError ? ` Photo detail: ${photoError}` : ""} Open Edit employee > Manage profile photo to retry. Do not create the employee again.`
          : "",
    ]
      .filter(Boolean)
      .join(" "),
  };
}
