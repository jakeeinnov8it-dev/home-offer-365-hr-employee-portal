"use client";
import { useActionState } from "react";
import { Coffee, LogIn, LogOut, Play } from "lucide-react";
import { mutate } from "./actions";
import { clockActions, type ClockState } from "./attendance-state";

const icons = {
  clock_in: LogIn,
  clock_out: LogOut,
  break_start: Coffee,
  break_end: Play,
};
export function ClockActions({ state }: { state: ClockState }) {
  const [result, action, pending] = useActionState(mutate, {
    ok: false,
    message: "",
  });
  return (
    <form action={action} className="attendance-clock-actions">
      <input type="hidden" name="_action" value="attendance.punch" />
      <div>
        {clockActions[state].map((item, index) => {
          const Icon = icons[item.value as keyof typeof icons];
          return (
            <button
              key={item.value}
              name="event"
              value={item.value}
              type="submit"
              disabled={pending}
              className={`action ${index ? "secondary" : ""}`}
            >
              <Icon size={17} aria-hidden="true" />
              {pending ? "Saving…" : item.label}
            </button>
          );
        })}
      </div>
      {state === "unavailable" && (
        <p role="alert" className="helper">
          Refresh to load your clock status before recording an action.
        </p>
      )}
      {result.message && (
        <p
          role={result.ok ? "status" : "alert"}
          className={`feedback ${result.ok ? "" : "error"}`}
        >
          {result.ok
            ? "Attendance recorded. Your status has been updated."
            : result.message}
        </p>
      )}
    </form>
  );
}
