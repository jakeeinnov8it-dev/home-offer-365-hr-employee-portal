import { NextResponse } from "next/server";
import { getEmployeeAccess } from "@/features/access/employee-access";
import { createClient } from "@/lib/supabase/server";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await getEmployeeAccess();
  if (access.status !== "ready")
    return new Response("Access denied", { status: 403 });
  const { id } = await params;
  const db = await createClient();
  const { data, error } = await db
    .from("employee_documents")
    .select("storage_key,file_name")
    .eq("id", id)
    .eq("organization_id", access.employee.organization_id)
    .single();
  if (error || !data)
    return new Response("Document unavailable", { status: 404 });
  const signed = await db.storage
    .from("employee-documents")
    .createSignedUrl(
      data.storage_key,
      60,
      new URL(request.url).searchParams.get("preview") === "1"
        ? {}
        : { download: data.file_name },
    );
  if (signed.error)
    return new Response("Download unavailable", { status: 503 });
  const response = NextResponse.redirect(signed.data.signedUrl);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
