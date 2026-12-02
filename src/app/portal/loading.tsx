export default function Loading() {
  return (
    <div className="module-loading" role="status" aria-live="polite">
      <span className="loading-dot" aria-hidden="true" />
      Loading module…
    </div>
  );
}
