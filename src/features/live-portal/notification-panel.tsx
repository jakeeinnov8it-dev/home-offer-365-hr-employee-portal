"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Bell, Check, RefreshCw, X, ArrowUpRight } from "lucide-react";
import { mutate } from "./actions";
import {
  notificationDestination,
  type NotificationPreview,
} from "./notification-data";
import { RecordValue } from "./record-value";

export function NotificationPanel({
  unreadCount,
  timezone = "UTC",
  enabled = true,
}: {
  unreadCount: number | null;
  timezone?: string;
  enabled?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    request = useRef<AbortController | null>(null);
  const id = useId(),
    router = useRouter();
  const [open, setOpen] = useState(false),
    [filter, setFilter] = useState<"all" | "unread">("all"),
    [loading, setLoading] = useState(false),
    [snapshot, setSnapshot] = useState<NotificationPreview | null>(null),
    [error, setError] = useState(""),
    [saving, setSaving] = useState<string | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const count = open ? (snapshot?.unreadCount ?? unreadCount) : unreadCount;
  async function load(next: "all" | "unread") {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    setSnapshot(null);
    try {
      const response = await fetch(`/portal/notifications?filter=${next}`, {
        signal: controller.signal,
        cache: "no-store",
      });
      if (
        !response.ok ||
        !response.headers.get("content-type")?.includes("application/json")
      )
        throw Error("Unavailable");
      const data = (await response.json()) as NotificationPreview;
      if (controller.signal.aborted) return;
      setSnapshot(data);
    } catch {
      if (!controller.signal.aborted)
        setError(
          "Updates could not load. Try again or open the full Updates page.",
        );
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  function close() {
    request.current?.abort();
    dialog.current?.close();
    setOpen(false);
    trigger.current?.focus();
  }
  async function markRead(target: string) {
    if (saving) return;
    setSaving(target);
    setError("");
    const form = new FormData();
    form.set("_action", "notice.read");
    form.set("target", target);
    try {
      const result = await mutate({ ok: false, message: "" }, form);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setSnapshot((previous) =>
        previous
          ? {
              ...previous,
              unreadCount:
                previous.unreadCount === null
                  ? null
                  : Math.max(0, previous.unreadCount - 1),
              items:
                filter === "unread"
                  ? previous.items.filter((item) => item.id !== target)
                  : previous.items.map((item) =>
                      item.id === target
                        ? { ...item, read_at: new Date().toISOString() }
                        : item,
                    ),
            }
          : previous,
      );
      router.refresh();
    } catch {
      setError("This update could not be marked as read. Please retry.");
    } finally {
      setSaving(null);
    }
  }
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="portal-updates-link"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        aria-label={
          count === null
            ? "Updates, unread count unavailable"
            : `Updates, ${count} unread notifications`
        }
        disabled={!enabled || Boolean(saving)}
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
          void load(filter);
        }}
      >
        <Bell size={19} aria-hidden="true" />
        <span className="notification-trigger-label">Updates</span>
        {count !== null && count > 0 && (
          <span className="portal-unread-badge" aria-hidden="true">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>
      <dialog
        ref={dialog}
        id={id}
        className="notification-dialog"
        aria-labelledby={`${id}-title`}
        onCancel={() => {
          setOpen(false);
          request.current?.abort();
        }}
        onClose={() => {
          setOpen(false);
          trigger.current?.focus();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            const bounds = event.currentTarget.getBoundingClientRect();
            if (
              event.clientX < bounds.left ||
              event.clientX > bounds.right ||
              event.clientY < bounds.top ||
              event.clientY > bounds.bottom
            )
              close();
          }
        }}
      >
        <div className="notification-dialog-heading">
          <div>
            <p className="eyebrow">Your workspace</p>
            <h2 id={`${id}-title`}>
              Updates{" "}
              <span>
                {count === null ? "Count unavailable" : `${count} unread`}
              </span>
            </h2>
          </div>
          <button
            type="button"
            className="notification-icon-button"
            aria-label="Close updates"
            onClick={close}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="notification-toolbar">
          <div className="notification-filters" aria-label="Filter updates">
            {(["all", "unread"] as const).map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={filter === value}
                disabled={Boolean(saving)}
                onClick={() => {
                  setFilter(value);
                  void load(value);
                }}
              >
                {value === "all" ? "Recent" : "Unread"}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="notification-icon-button"
            aria-label="Refresh updates"
            disabled={loading || Boolean(saving)}
            onClick={() => void load(filter)}
          >
            <RefreshCw size={17} aria-hidden="true" />
          </button>
        </div>
        <div className="notification-dialog-body" aria-busy={loading}>
          {loading && (
            <p className="notification-empty" role="status">
              Loading your updates…
            </p>
          )}
          {error && (
            <p role="alert" className="feedback error">
              {error}
            </p>
          )}
          {!loading && snapshot && !snapshot.items.length && (
            <div className="notification-empty">
              <Bell size={30} aria-hidden="true" />
              <h3>
                {filter === "unread"
                  ? "You’re all caught up"
                  : "No updates yet"}
              </h3>
              <p>
                {filter === "unread"
                  ? "You have no unread updates in this preview. Refresh to check again."
                  : "Request decisions and other account updates will appear here."}
              </p>
            </div>
          )}
          {!loading && snapshot && snapshot.items.length > 0 && (
            <ul className="notification-list">
              {snapshot.items.map((item) => (
                <li key={item.id} className={item.read_at ? "" : "unread"}>
                  <span className="notification-item-icon">
                    <Bell size={18} aria-hidden="true" />
                  </span>
                  <div className="notification-item-copy">
                    <div className="notification-item-title">
                      <h3>{item.title}</h3>
                      {!item.read_at && (
                        <span
                          className="notification-unread-dot"
                          aria-label="Unread"
                        />
                      )}
                    </div>
                    <p>{item.message}</p>
                    <small>
                      <RecordValue
                        column="created_at"
                        value={item.created_at}
                        text=""
                        timezone={timezone}
                      />
                    </small>
                    <div className="notification-item-actions">
                      <Link
                        href={notificationDestination(item)}
                        onClick={close}
                      >
                        View details{" "}
                        <ArrowUpRight size={13} aria-hidden="true" />
                      </Link>
                      {!item.read_at && (
                        <button
                          type="button"
                          disabled={Boolean(saving)}
                          onClick={() => void markRead(item.id)}
                        >
                          <Check size={14} aria-hidden="true" />
                          {saving === item.id ? "Saving…" : "Mark as read"}
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="notification-dialog-footer">
          <p>
            Up to 10 {filter === "unread" ? "unread" : "recent"} updates.
            Refresh to check for more.
          </p>
          <Link
            href="/portal/updates"
            className="action secondary"
            onClick={close}
          >
            View all updates <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </dialog>
    </>
  );
}
