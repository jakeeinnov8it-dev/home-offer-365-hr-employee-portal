import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export async function signJobThumbnails(keys: string[]) {
  const thumbnails = new Map<string, string>();
  if (!keys.length || !process.env.SUPABASE_SECRET_KEY) return thumbnails;

  const signed = await createAdminClient()
    .storage.from("recruiting-assets")
    .createSignedUrls(keys, 900);
  for (const entry of signed.data ?? []) {
    if (entry.path && entry.signedUrl)
      thumbnails.set(entry.path, entry.signedUrl);
  }
  return thumbnails;
}
