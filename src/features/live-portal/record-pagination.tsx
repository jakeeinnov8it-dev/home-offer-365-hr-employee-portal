import Link from "next/link";
import {
  PAGE_SIZE,
  paginationHref,
  type RecordSearchParams,
} from "./record-query";
import type { Dataset } from "./record-loader";

export function RecordPagination({
  section,
  tableKey,
  title,
  dataset,
  params,
}: {
  section: string;
  tableKey: string;
  title: string;
  dataset: Dataset;
  params: RecordSearchParams;
}) {
  if (dataset.error) return null;
  const total = dataset.count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <div className="record-pagination">
      <p className="helper" aria-live="polite">
        {total === 0
          ? "0 records"
          : `${(dataset.page - 1) * PAGE_SIZE + 1}–${Math.min(dataset.page * PAGE_SIZE, total)} of ${total} records`}
        {" · Only records permitted by your access"}
      </p>
      {pages > 1 && (
        <nav className="record-page-links" aria-label={`${title} pagination`}>
          {dataset.page > 1 ? (
            <Link
              className="action secondary"
              href={paginationHref(section, params, tableKey, dataset.page - 1)}
            >
              Previous<span className="sr-only"> {title}</span>
            </Link>
          ) : (
            <span className="action secondary" aria-disabled="true">
              Previous
            </span>
          )}
          <span>
            Page {dataset.page} of {pages}
          </span>
          {dataset.page < pages ? (
            <Link
              className="action secondary"
              href={paginationHref(section, params, tableKey, dataset.page + 1)}
            >
              Next<span className="sr-only"> {title}</span>
            </Link>
          ) : (
            <span className="action secondary" aria-disabled="true">
              Next
            </span>
          )}
        </nav>
      )}
    </div>
  );
}
