"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { AreaExplorer } from "@/components/area-explorer";
import { useBangwit } from "@/components/bangwit-provider";
import { CaviteFisheriesEvidence } from "@/components/cavite-fisheries-evidence";
import { CAVITE_PROVINCE_ID } from "@/data/phl-provinces";

export default function ExplorePage() {
  const { dict, selectedProvince } = useBangwit();

  return (
    <main className="explore-page">
      <header className="explore-hero">
        <h1>{dict.home.title}</h1>
        <p className="explore-subtitle">{dict.home.subtitle}</p>
      </header>

      <AreaExplorer />

      {selectedProvince === CAVITE_PROVINCE_ID && (
        <details className="guide-fold">
          <summary>{dict.fisheriesEvidence.title}</summary>
          <CaviteFisheriesEvidence />
        </details>
      )}

      <section className="ui-card mt-5" aria-labelledby="safetyHeading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="safetyHeading" className="ui-section-title mt-1">
              {dict.home.safetyTitle}
            </h2>
          </div>
          <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">
            {dict.home.safetyStatus}
          </span>
        </div>
        <p className="mt-3 max-w-4xl text-sm leading-6 text-muted">{dict.home.safetyDesc}</p>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-bold text-teal">
          <a
            href="https://bagong.pagasa.dost.gov.ph/products-and-services"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1"
          >
            {dict.home.pagasaLink}
            <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
          </a>
          <a
            href="https://www.bfar.da.gov.ph/red-tide-archives/"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1"
          >
            {dict.home.bfarLink}
            <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
          </a>
        </div>
      </section>

      <footer className="guide-footer">
        <Link href="/catches">{dict.home.ctaBtn}</Link>
        <Link href="/policies">{dict.policy.title}</Link>
      </footer>
    </main>
  );
}
