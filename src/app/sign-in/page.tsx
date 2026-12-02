import { SignIn } from "@/features/access/sign-in-screen";
import { AuthSuccessToast } from "@/features/access/auth-success-toast";
import { Suspense } from "react";

async function Content({
  searchParams,
}: {
  searchParams: Promise<{ auth?: string }>;
}) {
  const params = await searchParams;
  return (
    <>
      {params.auth === "signed-out" && (
        <AuthSuccessToast message="You signed out successfully." />
      )}
      <SignIn />
    </>
  );
}
export default function Page({
  searchParams,
}: {
  searchParams: Promise<{ auth?: string }>;
}) {
  return (
    <Suspense fallback={<SignIn />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
