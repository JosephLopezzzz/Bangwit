"use client";

import { Fish, LockKeyhole, Map as MapIcon, NotebookPen, Plus, Settings } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useBangwit } from "@/components/bangwit-provider";
import { openGuideView } from "@/components/field-guide-link";
import "./app-shell.css";

const JOURNAL_PATHS = ["/catches", "/my-species"];

export function AppHeader() {
  const pathname = usePathname();
  const { dict } = useBangwit();
  const links = [
    { href: "/catches", label: dict.journal.title, icon: NotebookPen, active: JOURNAL_PATHS.includes(pathname) },
    { href: "/species", label: dict.journal.fishGuide, icon: Fish, active: pathname.startsWith("/species") },
    { href: "/", label: dict.nav.explore, icon: MapIcon, active: pathname === "/" },
  ];
  const navigation = links.map(({ href, label, icon: Icon, active }) => (
    <Link key={href} href={href} aria-current={active ? "page" : undefined} className="app-nav-link">
      <span className="app-nav-icon">
        <Icon aria-hidden="true" size={20} strokeWidth={1.75} />
      </span>
      <span>{label}</span>
    </Link>
  ));

  return (
    <>
      <aside className="app-sidebar">
        <Link href="/catches" className="app-brand">
          <Image src="/assets/bilog.png" alt="" width={80} height={80} priority className="app-brand-image" />
          <span className="app-brand-name">{dict.common.appName}</span>
        </Link>
        <Link
          href="/catches?log=catch"
          className="ui-button app-log-button"
          onNavigate={(event) => {
            // Already on the journal: open the form without asking the server, so this also works offline.
            if (pathname !== "/catches") return;
            event.preventDefault();
            openGuideView("/catches?log=catch");
          }}
        >
          <Plus aria-hidden="true" size={18} />
          <span>{dict.journal.logCatch}</span>
        </Link>
        <nav aria-label={dict.nav.mainMenu} className="app-primary-nav">
          {navigation}
        </nav>
        <div className="app-sidebar-footer">
          <Link href="/settings" aria-current={pathname === "/settings" ? "page" : undefined} className="app-nav-link">
            <span className="app-nav-icon">
              <Settings aria-hidden="true" size={20} strokeWidth={1.75} />
            </span>
            <span>{dict.nav.settings}</span>
          </Link>
          <p className="app-private-note">
            <LockKeyhole aria-hidden="true" size={14} />
            {dict.journal.onThisDevice}
          </p>
        </div>
      </aside>
      <nav aria-label={dict.nav.mainMenu} className="app-tab-bar">
        {navigation}
      </nav>
    </>
  );
}

/** The title row of a main screen. On phones it also holds the way to Settings. */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  const { dict } = useBangwit();
  return (
    <header className="page-header">
      <h1>{title}</h1>
      {children}
      <Link href="/settings" aria-label={dict.nav.settings} title={dict.nav.settings} className="page-header-settings">
        <Settings aria-hidden="true" size={22} strokeWidth={1.75} />
      </Link>
    </header>
  );
}
