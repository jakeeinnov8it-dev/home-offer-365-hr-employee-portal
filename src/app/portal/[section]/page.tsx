import { Suspense } from "react";
import { LiveWorkspace } from "@/features/live-portal/workspace";
import Loading from "../loading";
import {
  searchValue,
  type RecordSearchParams,
} from "@/features/live-portal/record-query";
export const instant = false;
async function Content({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<RecordSearchParams>;
}) {
  const { section } = await params;
  const values = await searchParams;
  return (
    <LiveWorkspace
      section={section}
      query={searchValue(values.q)}
      searchParams={values}
    />
  );
}
export default function Page(props: {
  params: Promise<{ section: string }>;
  searchParams: Promise<RecordSearchParams>;
}) {
  return (
    <Suspense fallback={<Loading />}>
      <Content {...props} />
    </Suspense>
  );
}
