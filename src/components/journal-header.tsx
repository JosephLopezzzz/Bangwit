"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/app-header";
import { useBangwit } from "@/components/bangwit-provider";
import "./journal.css";

export function JournalHeader({ tab, children }: { tab: "entries" | "species"; children?: ReactNode }) {
  const { dict } = useBangwit();
  return (
    <div className="journal-top">
      <PageHeader title={dict.journal.title}>{children}</PageHeader>
      <nav id="journal-tabs" className="journal-tabs" aria-label={dict.journal.title}>
        <Link href="/catches" aria-current={tab === "entries" ? "page" : undefined}>
          {dict.journal.entriesTab}
        </Link>
        <Link href="/my-species" aria-current={tab === "species" ? "page" : undefined}>
          {dict.journal.speciesTab}
        </Link>
      </nav>
    </div>
  );
}
