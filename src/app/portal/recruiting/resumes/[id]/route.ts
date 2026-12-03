import { NextResponse } from "next/server";
import { getEmployeeAccess } from "@/features/access/employee-access";
import { hasAccess } from "@/features/live-portal/catalog";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await getEmployeeAccess();
  if (access.status !== "ready" || !hasAccess(access.roles, "recruiter"))
    return new Response("Access denied", { status: 403 });
  const { id } = await params;
  const db = await createClient();
  const { data } = await db
    .from("recruiting_applications")
    .select("resume_key")
    .eq("organization_id", access.employee.organization_id)
    .eq("id", id)
    .maybeSingle();
  if (!data?.resume_key)
    return new Response("Résumé unavailable", { status: 404 });
  const signed = await createAdminClient()
    .storage.from("recruiting-assets")
    .createSignedUrl(data.resume_key, 60, { download: "resume.pdf" });
  if (signed.error)
    return new Response("Download unavailable", { status: 503 });
  const response = NextResponse.redirect(signed.data.signedUrl);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
