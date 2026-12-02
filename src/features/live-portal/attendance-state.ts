export type ClockState = "idle" | "working" | "break" | "out" | "unavailable";
export const clockActions: Record<
  ClockState,
  { value: string; label: string }[]
> = {
  idle: [{ value: "clock_in", label: "Clock in" }],
  out: [{ value: "clock_in", label: "Clock in" }],
  working: [
    { value: "break_start", label: "Start break" },
    { value: "clock_out", label: "Clock out" },
  ],
  break: [{ value: "break_end", label: "End break" }],
  unavailable: [],
};
export function clockState(
  event: string | undefined,
  error = false,
): ClockState {
  if (error) return "unavailable";
  if (!event) return "idle";
  if (event === "clock_out") return "out";
  if (event === "clock_in" || event === "break_end") return "working";
  return event === "break_start" ? "break" : "unavailable";
}
export function workedTime(minutes: number | null) {
  if (minutes === null || !Number.isFinite(minutes) || minutes < 0) return "—";
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}h ${String(Math.floor(minutes % 60)).padStart(2, "0")}m`;
}
