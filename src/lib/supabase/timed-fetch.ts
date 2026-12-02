export function createTimedFetch(
  fetcher: typeof fetch,
  report: (entry: string) => void = (entry) => console.info(entry),
): typeof fetch {
  return async (input, init) => {
    const request = input instanceof Request ? input : null;
    const url = request?.url ?? String(input);
    const match = url.match(/\/(rest|auth)\/v1(?:\/([^/?#]+))?/);
    const endpoint = match ? `${match[1]}/${match[2] || "root"}` : "other";
    const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
    const startedAt = performance.now();
    let status: number | "aborted" | "network-error" = "network-error";

    try {
      const response = await fetcher(input, init);
      status = response.status;
      return response;
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError")
        status = "aborted";
      throw error;
    } finally {
      report(
        `[portal-perf] ${JSON.stringify({
          method,
          endpoint,
          status,
          durationMs: Math.round(performance.now() - startedAt),
        })}`,
      );
    }
  };
}
