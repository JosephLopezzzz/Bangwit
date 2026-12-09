"use client";

import { Layers, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AngatGbifEvidence } from "@/components/angat-gbif-evidence";
import { useBangwit } from "@/components/bangwit-provider";
import { BulacanManilaBayGbifEvidence } from "@/components/bulacan-manila-bay-gbif-evidence";
import { DropdownSelect } from "@/components/dropdown-select";
import { FeedingGuides } from "@/components/feeding-guides";
import { HistoricalSpeciesEvidence } from "@/components/historical-species-evidence";
import { LagunaDeBaySpecimenEvidence } from "@/components/laguna-de-bay-specimen-evidence";
import { MakilingGbifEvidence } from "@/components/makiling-gbif-evidence";
import { ManilaBaySharedGbifEvidence } from "@/components/manila-bay-shared-gbif-evidence";
import { PalawanStiphodonEvidence } from "@/components/palawan-stiphodon-evidence";
import { PalicoRiverSurveyEvidence } from "@/components/palico-river-survey-evidence";
import { PansipitRiverGbifEvidence } from "@/components/pansipit-river-gbif-evidence";
import { PasigRiverSpeciesEvidence } from "@/components/pasig-river-species-evidence";
import { TaalCasGbifEvidence } from "@/components/taal-cas-gbif-evidence";
import { TaalChecklistEvidence } from "@/components/taal-checklist-evidence";
import evidence from "@/data/cavite-historical-evidence.json";
import { filterHistoricalEvidence } from "@/lib/species-research";

export default function SpeciesPage() {
  const { selectedArea, dict, lang } = useBangwit();
  const [query, setQuery] = useState("");
  const [locality, setLocality] = useState<"all" | "limbones-cove" | "cavite-manila-bay">("all");
  const [date, setDate] = useState<"all" | "dated" | "undated">("all");
  const copy = dict.species;
  const historyCopy = dict.historicalEvidence;
  const historyFilters = { query, locality, date };
  const filteredRecords = filterHistoricalEvidence(evidence.records, historyFilters);
  const activeFilters = Boolean(query.trim() || locality !== "all" || date !== "all");

  useEffect(() => {
    function revealStudy() {
      const section = document.getElementById(window.location.hash.slice(1));
      if (section instanceof HTMLDetailsElement) {
        section.open = true;
        section.scrollIntoView();
      }
    }
    revealStudy();
    window.addEventListener("hashchange", revealStudy);
    return () => window.removeEventListener("hashchange", revealStudy);
  }, []);

  function clearEvidenceFilters() {
    setQuery("");
    setLocality("all");
    setDate("all");
  }

  return (
    <main className="ui-page species-page">
      <Link className="fg-back" href="/species">
        ← {lang === "fil" ? "Gabay sa mga isda" : "Fish guide"}
      </Link>
      <header className="ui-page-header">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="ui-page-title">{copy.title}</h1>
        </div>
        <p className="max-w-[75ch] text-muted">{copy.subtitle}</p>
      </header>

      <section className="ui-card" aria-labelledby="cavite-search-heading">
        <h2 id="cavite-search-heading" className="ui-section-title mb-3">
          {lang === "fil" ? "Mga tala sa Cavite" : "Cavite records"}
        </h2>
        <div className="grid items-end gap-3 lg:grid-cols-[minmax(200px,1fr)_minmax(160px,0.72fr)_minmax(160px,0.72fr)]">
          <label className="relative block min-w-0">
            <span className="sr-only">{copy.searchPlaceholder}</span>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              type="search"
              placeholder={copy.searchPlaceholder}
              className="ui-input ui-input--search w-full"
            />
          </label>
          <div className="min-w-0 text-xs font-semibold text-muted">
            <span className="block">{historyCopy.localityFilterLabel}</span>
            <DropdownSelect
              id="species-locality-filter"
              label={historyCopy.localityFilterLabel}
              value={locality}
              onValueChange={(value) => setLocality(value as typeof locality)}
              className="mt-1"
              options={[
                { value: "all", label: historyCopy.allLocalities, icon: Layers },
                { value: "limbones-cove", label: historyCopy.coveLocality, icon: Layers },
                { value: "cavite-manila-bay", label: historyCopy.coastLocality, icon: Layers },
              ]}
            />
          </div>
          <div className="min-w-0 text-xs font-semibold text-muted">
            <span className="block">{historyCopy.dateFilterLabel}</span>
            <DropdownSelect
              id="species-date-filter"
              label={historyCopy.dateFilterLabel}
              value={date}
              onValueChange={(value) => setDate(value as typeof date)}
              className="mt-1"
              options={[
                { value: "all", label: historyCopy.allDates, icon: Layers },
                { value: "dated", label: historyCopy.datedOnly, icon: Layers },
                { value: "undated", label: historyCopy.undatedOnly, icon: Layers },
              ]}
            />
          </div>
        </div>

        {activeFilters && (
          <button type="button" onClick={clearEvidenceFilters} className="ui-button ui-button--secondary">
            {copy.clearAllFilters}
          </button>
        )}
      </section>

      <HistoricalSpeciesEvidence records={filteredRecords} />
      <h2 className="guide-index-title">{lang === "fil" ? "Iba pang sanggunian" : "More field records"}</h2>
      {[
        { id: "taal", title: dict.taalChecklist.title, Content: TaalChecklistEvidence },
        { id: "taal-museum", title: dict.taalCasGbifEvidence.title, Content: TaalCasGbifEvidence },
        { id: "palico", title: dict.palicoRiverEvidence.title, Content: PalicoRiverSurveyEvidence },
        { id: "molawin", title: dict.makilingGbifEvidence.title, Content: MakilingGbifEvidence },
        { id: "laguna", title: dict.lagunaDeBaySpecimenEvidence.title, Content: LagunaDeBaySpecimenEvidence },
        { id: "pansipit", title: dict.pansipitRiverGbifEvidence.title, Content: PansipitRiverGbifEvidence },
        { id: "angat", title: dict.angatGbifEvidence.title, Content: AngatGbifEvidence },
        { id: "malolos", title: dict.bulacanManilaBayGbifEvidence.title, Content: BulacanManilaBayGbifEvidence },
        { id: "pasig", title: dict.pasigRiverSpeciesEvidence.title, Content: PasigRiverSpeciesEvidence },
        { id: "manila", title: dict.manilaBaySharedGbifEvidence.title, Content: ManilaBaySharedGbifEvidence },
        { id: "palawan", title: dict.palawanStiphodonEvidence.title, Content: PalawanStiphodonEvidence },
        { id: "diet", title: dict.feedingGuides.title, Content: FeedingGuides },
      ].map(({ id, title, Content }) => (
        <details id={"study-" + id} key={id} className="guide-fold">
          <summary>{title}</summary>
          <Content />
        </details>
      ))}

      <section id="speciesNotice" className="ui-card mt-5" aria-labelledby="species-status-heading">
        <h2 id="species-status-heading" className="ui-section-title">
          {copy.localStatusTitle}
        </h2>
        <p className="mt-2 max-w-[75ch] leading-relaxed text-muted">{copy.localStatusDesc}</p>
        <p className="mt-4 text-xs text-muted">
          {copy.selectedGroundLabel} <strong className="text-ink">{selectedArea}</strong>
        </p>
      </section>
    </main>
  );
}
