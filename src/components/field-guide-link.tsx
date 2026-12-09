"use client";

import Link from "next/link";
import type { ReactNode } from "react";

export function openGuideView(href: string) {
  if (window.location.pathname + window.location.search !== href) window.history.pushState(null, "", href);
}

export function GuideLink({
  href,
  className,
  children,
  onNavigate,
  scroll = true,
}: {
  href: string;
  className?: string;
  children: ReactNode;
  onNavigate?: () => void;
  scroll?: boolean;
}) {
  return (
    <Link
      href={href}
      className={className}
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
