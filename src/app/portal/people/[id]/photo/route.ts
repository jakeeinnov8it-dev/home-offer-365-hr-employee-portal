import { NextResponse } from "next/server";
import { getEmployeeAccess } from "@/features/access/employee-access";
import { createClient } from "@/lib/supabase/server";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await getEmployeeAccess();
  if (access.status !== "ready")
    return new Response("Access denied", {
      status: 403,
      headers: { "Cache-Control": "private, no-store" },
    });
  const { id } = await params;
  const db = await createClient();
  const { data, error } = await db
    .from("employee_directory")
    .select("profile_photo_key")
    .eq("id", id)
    .eq("organization_id", access.employee.organization_id)
    .maybeSingle();
  if (error || !data?.profile_photo_key)
    return new Response("Photo unavailable", {
      status: 404,
      headers: { "Cache-Control": "private, no-store" },
    });
  const signed = await db.storage
    .from("employee-photos")
    .createSignedUrl(data.profile_photo_key, 60);
  if (signed.error)
    return new Response("Photo unavailable", {
      status: 503,
      headers: { "Cache-Control": "private, no-store" },
    });
  const response = NextResponse.redirect(signed.data.signedUrl);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
