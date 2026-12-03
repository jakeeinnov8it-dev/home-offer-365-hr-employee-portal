"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getEmployeeAccess } from "@/features/access/employee-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { prepareProfilePhoto } from "./profile-photo-image";

export type JobFormState = { error?: string; success?: string; link?: string };

const recruitingPath = "/portal/recruiting";
const bucket = "recruiting-assets";
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function field(form: FormData, name: string, max: number, required = true) {
  const raw = form.get(name);
  const value = typeof raw === "string" ? raw.trim() : "";
  if ((required && !value) || value.length > max)
    throw new Error(`Check the ${name} field and try again.`);
  return value;
}

export async function publishPublicJob(
  _state: JobFormState,
  form: FormData,
): Promise<JobFormState> {
  const access = await getEmployeeAccess();
  if (access.status !== "ready" || !access.roles.includes("admin"))
    return { error: "Only admins can publish public jobs." };

  let title, description, requirements;
  let thumbnail: Buffer | undefined;
  const id = randomUUID();
  let link: string;
  try {
    title = field(form, "title", 150);
    description = field(form, "description", 12000);
    requirements = field(form, "requirements", 8000);
    const base = process.env.APP_URL;
    if (!base)
      return { error: "Configure APP_URL to generate shareable job links." };
    link = new URL(`/jobs/${id}`, base).href;
    const photo = form.get("thumbnail");
    if (photo instanceof File && photo.size)
      thumbnail = await prepareProfilePhoto(
        new Uint8Array(await photo.arrayBuffer()),
        photo.type,
      );
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Check your job details.",
    };
  }

  const db = await createClient();
  const thumbnailKey = thumbnail ? `thumbnails/${id}.jpg` : null;
  try {
    const storage = createAdminClient().storage.from(bucket);
    if (thumbnail && thumbnailKey) {
      const upload = await storage.upload(thumbnailKey, thumbnail, {
        contentType: "image/jpeg",
      });
      if (upload.error)
        return { error: "The thumbnail could not be uploaded." };
    }
    const result = await db.from("public_job_postings").insert({
      id,
      organization_id: access.employee.organization_id,
      posted_by: access.employee.id,
      title,
      description,
      requirements,
      thumbnail_key: thumbnailKey,
      show_to_employees: form.get("show_to_employees") === "on",
    });
    if (result.error) {
      if (thumbnailKey) await storage.remove([thumbnailKey]);
      return {
        error:
          "The job could not be published. Check that the Recruiting migration is installed.",
      };
    }
  } catch {
    return {
      error:
        "Publishing is unavailable. Check the server's Supabase configuration.",
    };
  }
  revalidatePath(recruitingPath);
  revalidatePath("/portal/internal-jobs");
  return { success: "Job published.", link };
}

export async function saveEmployeeJobVisibility(id: string, form: FormData) {
  const access = await getEmployeeAccess();
  if (
    !uuid.test(id) ||
    access.status !== "ready" ||
    !access.roles.includes("admin")
  )
    throw new Error("Only admins can change job visibility.");
  const db = await createClient();
  const result = await db
    .from("public_job_postings")
    .update({ show_to_employees: form.get("show_to_employees") === "on" })
    .eq("organization_id", access.employee.organization_id)
    .eq("id", id)
    .is("closed_at", null);
  if (result.error) throw new Error("Job visibility could not be saved.");
  revalidatePath(recruitingPath);
  revalidatePath("/portal/internal-jobs");
}

export async function closePublicJob(id: string) {
  const access = await getEmployeeAccess();
  if (
    !uuid.test(id) ||
    access.status !== "ready" ||
    !access.roles.includes("admin")
  )
    throw new Error("Only admins can close public jobs.");
  const db = await createClient();
  const result = await db
    .from("public_job_postings")
    .update({ closed_at: new Date().toISOString() })
    .eq("organization_id", access.employee.organization_id)
    .eq("id", id);
  if (result.error) throw new Error("The job could not be closed.");
  revalidatePath(recruitingPath);
  revalidatePath(`/jobs/${id}`);
  revalidatePath("/portal/internal-jobs");
}

export async function submitPublicApplication(
  id: string,
  _state: JobFormState,
  form: FormData,
): Promise<JobFormState> {
  if (!uuid.test(id)) return { error: "This job is unavailable." };
  const confirmation = { success: "Your application has been received." };
  if (form.get("website")) return confirmation;

  let application;
  let bytes: ArrayBuffer;
  try {
    const email = field(form, "email", 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email))
      return { error: "Enter a valid email address." };
    application = {
      job_id: id,
      given_name: field(form, "first name", 100),
      family_name: field(form, "last name", 100),
      applicant_email: email,
      applicant_phone: field(form, "phone", 50),
      message: field(form, "message", 4000, false),
    };
    const resume = form.get("resume");
    if (
      !(resume instanceof File) ||
      !resume.size ||
      resume.size > 5 * 1024 * 1024
    )
      return { error: "Choose a PDF résumé up to 5 MB." };
    bytes = await resume.arrayBuffer();
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-")
      return { error: "Choose a valid PDF résumé." };
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "Check the form and try again.",
    };
  }

  try {
    const admin = createAdminClient();
    const job = await admin
      .from("public_job_postings")
      .select("id")
      .eq("id", id)
      .is("closed_at", null)
      .maybeSingle();
    if (job.error)
      return { error: "Applications are temporarily unavailable." };
    if (!job.data)
      return { error: "This job is no longer accepting applications." };

    const key = `resumes/${id}/${randomUUID()}.pdf`;
    const storage = admin.storage.from(bucket);
    const upload = await storage.upload(key, bytes, {
      contentType: "application/pdf",
    });
    if (upload.error)
      return { error: "The résumé could not be uploaded. Please try again." };
    const result = await admin.rpc("submit_public_job_application", {
      ...application,
      uploaded_resume: key,
    });
    if (result.error || result.data !== true) {
      await storage.remove([key]);
      return {
        error:
          "The application could not be submitted. The posting may be closed or you may have already applied.",
      };
    }
    revalidatePath(recruitingPath);
    return confirmation;
  } catch {
    return {
      error: "Applications are temporarily unavailable. Please try again.",
    };
  }
}
