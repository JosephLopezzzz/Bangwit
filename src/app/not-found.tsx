"use client";

import Link from "next/link";
import { useBangwit } from "@/components/bangwit-provider";

export default function NotFound() {
  const { lang, dict } = useBangwit();
  return (
    <main className="ui-page ui-page--narrow guide-status">
      <h1 className="ui-page-title">{lang === "fil" ? "Walang pahina rito" : "Page not found"}</h1>
      <p className="mt-3 text-muted">{lang === "fil" ? "Bumalik sa mapa para pumili ng probinsya." : "Return to the map to choose a province."}</p>
      <Link href="/" className="ui-button mt-5">{dict.nav.explore}</Link>
    </main>
  );
}
