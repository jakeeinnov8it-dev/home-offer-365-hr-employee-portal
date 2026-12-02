import { Suspense } from "react";
import { LiveWorkspace } from "@/features/live-portal/workspace";
import Loading from "./loading";
export const instant = false;
async function Content({
  searchParams,
}: {
  searchParams: Promise<{ signOutError?: string; auth?: string }>;
}) {
  const params = await searchParams;
  return (
    <LiveWorkspace
      signOutError={params.signOutError === "1"}
      signInSuccess={params.auth === "signed-in"}
    />
  );
}
export default function Page(props: {
  searchParams: Promise<{ signOutError?: string; auth?: string }>;
}) {
  return (
    <Suspense fallback={<Loading />}>
      <Content {...props} />
    </Suspense>
  );
}
