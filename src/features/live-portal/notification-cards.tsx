"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Bell, Check, ArrowUpRight } from "lucide-react";
import { mutate } from "./actions";
import {
  notificationDestination,
  type NotificationItem,
} from "./notification-data";
import { RecordValue, readable } from "./record-value";

function NotificationCard({
  item,
  timezone,
}: {
  item: NotificationItem;
  timezone: string;
}) {
  const [read, setRead] = useState(false),
    [error, setError] = useState(""),
    [pending, startTransition] = useTransition();
  const router = useRouter();
  const isRead = read || Boolean(item.read_at);
  return (
    <article className={`notification-page-card ${isRead ? "" : "unread"}`}>
      <span className="notification-item-icon">
        <Bell size={21} aria-hidden="true" />
      </span>
      <div className="notification-item-copy">
        <div className="notification-item-title">
          <h3>{item.title}</h3>
          <span className="record-badge neutral">
            {isRead ? "Read" : "Unread"}
          </span>
        </div>
        <p>{item.message}</p>
        <small>
          {readable(item.category)} ·{" "}
          <RecordValue
            column="created_at"
            value={item.created_at}
            text=""
            timezone={timezone}
          />
        </small>
        <div className="notification-item-actions">
          <Link href={notificationDestination(item)}>
            View details <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
          {!isRead && (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  setError("");
                  const form = new FormData();
                  form.set("_action", "notice.read");
                  form.set("target", item.id);
                  try {
                    const result = await mutate(
                      { ok: false, message: "" },
                      form,
                    );
                    if (!result.ok) setError(result.message);
                    else {
                      setRead(true);
                      router.refresh();
                    }
                  } catch {
                    setError("Could not mark this update as read. Try again.");
                  }
                })
              }
            >
              <Check size={14} aria-hidden="true" />
              {pending ? "Saving…" : "Mark as read"}
            </button>
          )}
        </div>
        {error && (
          <p role="alert" className="feedback error">
            {error}
          </p>
        )}
      </div>
    </article>
  );
}
export function NotificationCards({
  items,
  timezone,
}: {
  items: NotificationItem[];
  timezone: string;
}) {
  return (
    <div className="notification-page-list">
      {items.map((item) => (
        <NotificationCard key={item.id} item={item} timezone={timezone} />
      ))}
    </div>
  );
}
