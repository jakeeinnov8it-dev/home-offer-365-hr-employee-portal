"use client";
/* eslint-disable @next/next/no-img-element -- Authenticated photo routes and local blob previews must bypass the public image optimizer. */
import { useState } from "react";
import { UserRound } from "lucide-react";

export function EmployeeAvatar({
  id,
  photoKey,
  name,
  size = 40,
}: {
  id?: string;
  photoKey?: string | null;
  size?: number;
  name?: string;
}) {
  const parts = name?.trim().split(/\s+/u).filter(Boolean) || [];
  const initials = [
    parts[0],
    ...(parts.length > 1 ? [parts[parts.length - 1]] : []),
  ]
    .filter(Boolean)
    .map((part) => Array.from(part)[0])
    .join("")
    .toUpperCase();
  const [failed, setFailed] = useState<string | null>(null);
  const src =
    id && photoKey
      ? `/portal/people/${id}/photo?v=${encodeURIComponent(photoKey)}`
      : null;
  return (
    <span
      className="employee-avatar"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {src && failed !== src ? (
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(src)}
        />
      ) : initials ? (
        <span
          className="employee-avatar-initials"
          style={{ fontSize: Math.round(size * 0.34) }}
        >
          {initials}
        </span>
      ) : (
        <UserRound size={Math.round(size * 0.52)} />
      )}
    </span>
  );
}
