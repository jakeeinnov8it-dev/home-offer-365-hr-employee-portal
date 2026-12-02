import { redirect } from "next/navigation";

// This route resolves a URL-backed section before rendering its workspace.
// Keep that navigation blocking while the app opts into Cache Components.
export const instant = false;

export default function Page() {
  redirect("/portal");
}
