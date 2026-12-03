import type { SupabaseClient } from "@supabase/supabase-js";
import { PAGE_SIZE, recordFilters, recordIdentity } from "./record-query";

export type Row = Record<string, string | number | boolean | null>;
export type Dataset = {
  rows: Row[];
  error: boolean;
  count: number | null;
  page: number;
  searchUnsupported?: boolean;
};

export async function loadRecordPage(
  db: SupabaseClient,
  key: string,
  columns: string,
  page: number,
  term: string,
  relation = key,
): Promise<Dataset> {
  const identity = recordIdentity(key);
  let selected = [...new Set([...columns.split(","), ...identity])].join(",");
  const filters = recordFilters(selected, term);
  if (term && !filters.length)
    return {
      rows: [],
      error: false,
      count: 0,
      page: 1,
      searchUnsupported: true,
    };

  function query(head = false) {
    let request = db.from(relation).select(selected, { count: "exact", head });
    for (const filter of filters) request = request.or(filter);
    return request;
  }
  function rowsAt(target: number) {
    let request = query();
    const recent = [
      "occurred_at",
      "created_at",
      "applied_at",
      "interview_date",
      "reviewed_at",
      "work_date",
      "month",
    ].find((c) => selected.split(",").includes(c));
    if (recent) request = request.order(recent, { ascending: false });
    for (const column of identity)
      if (column !== recent)
        request = request.order(column, { ascending: true });
    return request.range((target - 1) * PAGE_SIZE, target * PAGE_SIZE - 1);
  }
  let result = await rowsAt(page);
  if (
    key === "employees" &&
    selected.split(",").includes("profile_photo_key") &&
    result.error?.code === "42703" &&
    result.error.message.includes("profile_photo_key")
  ) {
    selected = selected
      .split(",")
      .filter((column) => column !== "profile_photo_key")
      .join(",");
    result = await rowsAt(page);
  }
  // Deleted rows and stale/bookmarked page numbers must still lead to a usable
  // last page. PostgREST can return 416 for an offset past the end.
  if (
    page > 1 &&
    (result.error?.code === "PGRST103" ||
      (!result.error && !result.data?.length))
  ) {
    const total = await query(true);
    if (!total.error && total.count !== null) {
      page = Math.max(1, Math.ceil(total.count / PAGE_SIZE));
      result = await rowsAt(page);
    }
  }
  return {
    rows: (result.error ? [] : result.data || []) as unknown as Row[],
    error: Boolean(result.error),
    count: result.error ? null : result.count,
    page,
  };
}
