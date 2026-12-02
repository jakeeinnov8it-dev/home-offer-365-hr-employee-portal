"use server";
import { revalidatePath } from "next/cache";
import { getEmployeeAccess } from "@/features/access/employee-access";
import { createClient } from "@/lib/supabase/server";
import { prepareProfilePhoto } from "./profile-photo-image";

export async function saveProfilePhoto(
  _previous: { ok: boolean; message: string },
  form: FormData,
) {
  const access = await getEmployeeAccess();
  if (access.status !== "ready")
    return { ok: false, message: "Active employee access is required." };
  const target = String(form.get("employee_id") ?? "");
  if (
    target !== access.employee.id &&
    !access.roles.some((role) => role === "hr" || role === "admin")
  )
    return {
      ok: false,
      message: "You cannot change another employee’s photo.",
    };
  const db = await createClient();
  const { data: person, error } = await db
    .from("employees")
    .select("id,profile_photo_key")
    .eq("organization_id", access.employee.organization_id)
    .eq("id", target)
    .maybeSingle();
  if (error || !person)
    return {
      ok: false,
      message:
        "Employee photo is unavailable. Confirm migration 006 is applied and reload.",
    };
  const expected = String(form.get("expected_key") ?? "") || null;
  if (expected !== person.profile_photo_key)
    return {
      ok: false,
      message: "This photo changed. Reload before trying again.",
    };
  const remove = form.get("operation") === "remove";
  let newKey: string | null = null;
  try {
    if (!remove) {
      const file = form.get("photo");
      if (!(file instanceof File)) throw new Error("Choose a photo first.");
      if (!file.size || file.size > 2097152)
        throw new Error("Choose a photo up to 2 MB.");
      const bytes = await prepareProfilePhoto(
        new Uint8Array(await file.arrayBuffer()),
        file.type,
      );
      newKey = `${access.employee.organization_id}/${target}/${crypto.randomUUID()}.jpg`;
      const upload = await db.storage
        .from("employee-photos")
        .upload(newKey, bytes, {
          contentType: "image/jpeg",
          upsert: false,
          cacheControl: "0",
        });
      if (upload.error)
        throw new Error(
          "Photo upload failed. Your current photo was kept. Please try again.",
        );
    }
    const saved = await db.rpc("set_employee_photo", {
      target,
      expected_key: expected,
      new_key: newKey,
    });
    if (saved.error) {
      if (newKey) await db.storage.from("employee-photos").remove([newKey]);
      throw new Error(
        saved.error.code === "P0001"
          ? saved.error.message
          : "Photo could not be saved. Confirm migration 006 and reload before retrying.",
      );
    }
    let cleanupFailed = false;
    if (expected) {
      const cleanup = await db.storage
        .from("employee-photos")
        .remove([expected]);
      cleanupFailed = Boolean(cleanup.error);
    }
    revalidatePath("/portal", "layout");
    return {
      ok: true,
      message: `${remove ? "Profile photo removed." : "Profile photo saved."}${cleanupFailed ? " The previous image could not be deleted from Storage; ask your administrator to clean up the unused file." : ""}`,
    };
  } catch (cause) {
    return {
      ok: false,
      message:
        cause instanceof Error
          ? cause.message
          : "Photo could not be saved. Please try again.",
    };
  }
}
