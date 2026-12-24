"use client";

import { ChevronRight, CircleHelp, Plus } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useBangwit } from "@/components/bangwit-provider";
import { JournalHeader } from "@/components/journal-header";
import { SpeciesImage } from "@/components/species-image";
import { useFishGuide } from "@/hooks/use-fish-guide";
import { usePhotoUrl } from "@/hooks/use-photo-url";
import { getSpeciesDisplay, isUnidentifiedSpecies } from "@/i18n/labels";
import { formatDay } from "@/lib/journal";
import { listCatches } from "@/lib/storage/catches";
import type { CatchEntry } from "@/types/catch";
import "./my-species.css";

export default function MySpeciesPage() {
  const { dict } = useBangwit();
  const copy = dict.journal;
  const guide = useFishGuide();
  const [entries, setEntries] = useState<CatchEntry[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let active = true;
    listCatches().then(
      (records) => {
        if (!active) return;
        setEntries(records.sort((a, b) => b.date.localeCompare(a.date) || b.savedAt.localeCompare(a.savedAt)));
        setStatus("ready");
      },
      () => {
        if (active) setStatus("error");
      },
    );
    return () => {
      active = false;
    };
  }, []);

  // Newest catch first, so the first entry of each group is the latest one.
  const species = useMemo(() => {
    const groups = new Map<string, CatchEntry[]>();
    for (const entry of entries) {
      if (isUnidentifiedSpecies(entry.species)) continue;
      // Hasa-hasa and Indian mackerel are one fish, so the guide entry decides when there is one.
      const key = guide?.matchGuideFish(entry.species, entry.guideId)?.id ?? entry.species.trim().toLowerCase();
      groups.set(key, [...(groups.get(key) ?? []), entry]);
    }
    return [...groups.entries()];
  }, [entries, guide]);
  const unidentified = entries.filter((entry) => isUnidentifiedSpecies(entry.species)).length;
  const usesReference = species.some(([, catches]) => !catches.some((entry) => entry.photo));

  return (
    <main className="journal my-species">
      <JournalHeader tab="species" />
      <div className="journal-list">
        {status === "loading" && (
          <p role="status" className="journal-status">
            {dict.mySpecies.loading}
          </p>
        )}
        {status === "error" && (
          <p role="alert" className="log-error">
            {copy.openError}
          </p>
        )}
        {status === "ready" && species.length === 0 && (
          <div className="journal-empty">
            <Image src="/assets/bilog.png" alt="" width={136} height={136} unoptimized />
            <h2>{dict.mySpecies.emptyTitle}</h2>
            <p>{dict.mySpecies.emptyDesc}</p>
            <Link href="/catches?log=catch" className="ui-button">
              <Plus aria-hidden="true" size={20} strokeWidth={1.75} />
              {copy.logCatch}
            </Link>
          </div>
        )}
        {species.length > 0 && (
          <>
            <h2 className="my-species-count">{copy.speciesCount(species.length)}</h2>
            <p className="my-species-from">{copy.speciesFrom(entries.length)}</p>
            <ul className="my-species-grid">
              {species.map(([key, catches]) => (
                <li key={key}>
                  <SpeciesCard catches={catches} guide={guide} />
                </li>
              ))}
            </ul>
          </>
        )}
        {unidentified > 0 && (
          <Link href="/species" className="my-species-unidentified">
            <CircleHelp aria-hidden="true" size={22} strokeWidth={1.75} />
            <span>
              <strong>{copy.unidentified(unidentified)}</strong>
              <small>{copy.unidentifiedHint}</small>
            </span>
            <ChevronRight aria-hidden="true" size={18} strokeWidth={1.75} />
          </Link>
        )}
        {species.length > 0 && (
          <p className="my-species-note">
            {usesReference && `${copy.referenceNote} `}
            {copy.speciesNote}
          </p>
        )}
      </div>
    </main>
  );
}

function SpeciesCard({ catches, guide }: { catches: CatchEntry[]; guide: ReturnType<typeof useFishGuide> }) {
  const { lang, dict } = useBangwit();
  const copy = dict.journal;
  const latest = catches[0];
  const name = getSpeciesDisplay(latest.species, lang);
  const guideId = catches.find((entry) => entry.guideId)?.guideId;
  const fish = guide?.matchGuideFish(latest.species, guideId);
  const photo = catches.find((entry) => entry.photo)?.photo ?? null;
  const lastDay = formatDay(latest.date, lang, { month: "long", day: "numeric" });
  return (
    <Link href={`/catches?find=${encodeURIComponent(name)}`} className="my-species-card">
      {photo ? (
        <OwnPhoto photo={photo} alt={name} />
      ) : (
        <SpeciesImage
          thumbnail
          fil={lang === "fil"}
          image={fish && guide?.getGuideVisual(fish.id, fish.name)}
          sizes="(max-width: 767px) 50vw, 280px"
          labels={{ unavailable: "", source: "", creator: "", license: "", identification: "" }}
        />
      )}
      <strong>{name}</strong>
      {fish && fish.name !== name && <i>{fish.name}</i>}
      <small>
        {copy.catches(catches.length)}
        {lastDay && ` · ${copy.lastOn(lastDay)}`}
      </small>
    </Link>
  );
}

function OwnPhoto({ photo, alt }: { photo: Blob; alt: string }) {
  const url = usePhotoUrl(photo);
  return (
    <span className="my-species-photo">
      {url && <Image src={url} alt={alt} fill sizes="(max-width: 767px) 50vw, 280px" unoptimized />}
    </span>
  );
}
