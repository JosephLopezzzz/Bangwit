"use client";

import Link from "next/link";
import type { ReactNode } from "react";

export function openGuideView(href: string) {
  if (window.location.pathname + window.location.search !== href) window.history.pushState(null, "", href);
}

// Public GBIF landing pages may be inaccessible even when the record is available.
export function GbifDataLink({ url, fil }: { url: string; fil: boolean }) {
  const path = /^https:\/\/www\.gbif\.org\/(occurrence|species)\/(\d+)$/.exec(url);
  if (!path) return null;
  return (
    <>
      {" · "}
      <a href={`https://api.gbif.org/v1/${path[1]}/${path[2]}`} target="_blank" rel="noreferrer">
        {fil ? "Datos ng GBIF" : "GBIF data"} (JSON)
      </a>
    </>
  );
}

export function GuideLink({
  href,
  className,
  children,
  onNavigate,
  scroll = true,
  current,
}: {
  href: string;
  className?: string;
  children: ReactNode;
  onNavigate?: () => void;
  scroll?: boolean;
  /** Marks the chosen item in a list or a row of chips. */
  current?: boolean;
}) {
  return (
    <Link
      href={href}
      className={className}
      aria-current={current || undefined}
      prefetch={false}
      onNavigate={(event) => {
        event.preventDefault();
        onNavigate?.();
        openGuideView(href);
        if (scroll) {
          document.querySelector(".app-shell-content")?.scrollTo(0, 0);
          window.scrollTo(0, 0);
        }
      }}
    >
      {children}
    </Link>
  );
}
