"use client";

import { ArrowUpRight, ChevronLeft, ChevronRight, Map as MapIcon, Plus, Search } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLayoutEffect, useRef } from "react";
import { studyReference } from "@/lib/field-guide-studies";
import {
  findFish,
  fishDiet,
  type GuideFish,
  guideFish,
  type Habitat,
  habitatNames,
  placeNames,
  recordDate,
  taxonSource,
} from "@/lib/fish-field-guide";
import { getGuideVisual } from "@/lib/species-images";
import { PageHeader } from "./app-header";
import { useBangwit } from "./bangwit-provider";
import { GbifDataLink, GuideLink, openGuideView } from "./field-guide-link";
import { SpeciesImage } from "./species-image";

const LocationMap = dynamic(() => import("./field-guide-map"));
const habitats: Habitat[] = ["seas", "lakes", "rivers"];
const chipNames = {
  seas: { en: "Sea", fil: "Dagat" },
  lakes: { en: "Lake", fil: "Lawa" },
  rivers: { en: "River", fil: "Ilog" },
};

type ListPosition = { url: string; top: number; windowY: number };
let lastList: ListPosition | undefined;
let returningToList = false;

function GuideImage({ fish, thumbnail }: { fish: GuideFish; thumbnail?: boolean }) {
  const { dict, lang } = useBangwit(),
    c = dict.feedingGuides;
  return (
    <SpeciesImage
      fil={lang === "fil"}
      thumbnail={thumbnail}
      image={getGuideVisual(fish.id, fish.name)}
      labels={{
        unavailable: c.imageUnavailable,
        source: c.imageSourceLabel,
        creator: c.imageCreatorLabel,
        license: c.imageLicenseLabel,
        identification: c.imageIdentificationLabel,
      }}
      creditSummary={dict.feedingGuides.imageSourceLabel}
      sizes="(max-width: 767px) 100vw, 640px"
    />
  );
}

export default function FishFieldGuide() {
  const { lang, dict } = useBangwit(),
    fil = lang === "fil";
  const params = useSearchParams();
  const habitat = habitats.find((h) => h === params.get("habitat")) ?? null;
  const bay = habitat === "seas" && params.get("water") === "manila";
  const query = params.get("q") ?? "",
    id = params.get("fish");
  const fish = guideFish.find((f) => f.id === id),
    map = !!fish?.records.length && params.get("view") === "map";
  const url = (changes: Record<string, string | null>, from = params.toString()) => {
    const next = new URLSearchParams(from);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const suffix = next.toString();
    return suffix ? "/species?" + suffix : "/species";
  };
  const listUrl = url({ fish: null, view: null, stage: null, place: null });
  const fishUrl = (f: GuideFish) => url({ fish: f.id, view: null, stage: null, place: null });
  const mapUrl = (stage?: string, place?: string) => url({ view: "map", stage: stage ?? null, place: place ?? null });
  const guideTitle = fil ? "Gabay sa mga isda" : "Fish guide";
  const back = (label: string, href: string) => (
    <GuideLink
      className="fg-back"
      href={href}
      scroll={href !== listUrl}
      onNavigate={() => {
        returningToList = !!id && href === listUrl;
      }}
    >
      <ChevronLeft aria-hidden="true" size={24} strokeWidth={1.75} />
      {label}
    </GuideLink>
  );
  const studyLink = (
    <Link href="/species/sources" className="fg-sources-link">
      {fil ? "Mga pag-aaral at sanggunian" : "Studies and sources"}
      <ArrowUpRight size={15} />
    </Link>
  );
  const common = fish?.common?.[lang],
    name = common ?? fish?.name;
  const search = (
    <label className="fg-search">
      <Search size={19} />
      <input
        className="ui-input"
        type="search"
        value={query}
        aria-label={fil ? "Maghanap ng isda" : "Search fish"}
        placeholder={fil ? "Pangalan ng isda" : "Search by fish name"}
        onChange={(e) => {
          const next = url(
            { q: e.target.value, fish: null, view: null, stage: null, place: null },
            window.location.search,
          );
          window.history.replaceState(null, "", next);
        }}
      />
    </label>
  );
  const detailRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (id) return;
    const position: ListPosition | undefined = returningToList ? lastList : history.state?.fishListPosition;
    returningToList = false;
    if (position?.url !== listUrl) return;
    const frame = requestAnimationFrame(() => {
      const scroller = document.querySelector<HTMLElement>(".app-shell-content");
      if (scroller) scroller.scrollTop = position.top;
      window.scrollTo(0, position.windowY);
    });
    return () => cancelAnimationFrame(frame);
  }, [id, listUrl]);
  function openFish() {
    rememberList();
    // Phones swap the list for the fish, so start at its top. Wider screens keep the list where it is.
    detailRef.current?.scrollTo(0, 0);
    if (window.matchMedia("(max-width: 1023px)").matches) {
      document.querySelector(".app-shell-content")?.scrollTo(0, 0);
      window.scrollTo(0, 0);
    }
  }
  function rememberList() {
    lastList = {
      url: listUrl,
      top: document.querySelector(".app-shell-content")?.scrollTop ?? 0,
      windowY: window.scrollY,
    };
    history.replaceState({ ...history.state, fishListPosition: lastList }, "");
  }
  if (fish && map)
    return (
      <main className="ui-page species-page fg">
        {back(name ?? fish.name, fishUrl(fish))}
        <header className="fg-heading">
          <h1>{name}</h1>
          {common && <i>{fish.name}</i>}
        </header>
        <LocationMap
          fish={fish}
          lang={lang}
          stage={params.get("stage")}
          place={params.get("place")}
          href={mapUrl}
          navigate={openGuideView}
        />
      </main>
    );
  function profile(fish: GuideFish) {
    const habitatsUsed = [
      ...new Set([...fish.records.map((r) => r.habitat), ...(fish.studies ?? []).map((s) => s.habitat)]),
    ];
    const diet = fishDiet(fish);
    const taxonomy = taxonSource(fish);
    const anchovy = fish.id === "worms:152017" || fish.id === "worms:212280";
    const historicalUrl =
      "https://www.gbif.org/occurrence/" + (fish.id === "worms:152017" ? "1319578353" : "1052613118");
    // One row for each place, with what the records there are and when they were made.
    const waters = new Map<string, Set<string>>();
    for (const r of fish.records) {
      const place = placeNames[r.place][lang];
      const what = [r.kind[lang], recordDate(r, lang)].filter(Boolean).join(" · ");
      waters.set(place, (waters.get(place) ?? new Set()).add(what));
    }
    const studyAreas = Array.from(new Set((fish.studies ?? []).map((s) => s.water)));
    const otherName = fish.common?.[fil ? "en" : "fil"];
    return (
      <article className="fg-profile">
        <GuideImage key={fish.id} fish={fish} />
        <header className="fg-title">
          <div>
            <h2>{name}</h2>
            {common && <i>{fish.name}</i>}
            {otherName && otherName !== common && <p>{otherName}</p>}
          </div>
          <Link className="ui-button" href={`/catches?log=catch&fish=${encodeURIComponent(fish.id)}`}>
            <Plus aria-hidden="true" size={20} strokeWidth={1.75} />
            {dict.explore.logFish(name ?? fish.name)}
          </Link>
        </header>
        <div className="fg-facts">
          {habitatsUsed.length > 0 && (
            <section>
              <h3>{fil ? "Tirahan" : "Habitat"}</h3>
              <p>{habitatsUsed.map((h) => habitatNames[h][lang]).join(" · ")}</p>
            </section>
          )}
          {(waters.size > 0 || studyAreas.length > 0) && (
            <section>
              <h3>{dict.explore.waters}</h3>
              <ul className="fg-waters">
                {[...waters].map(([place, records]) => (
                  <li key={place}>
                    <strong>{place}</strong>
                    {[...records].map((record) => (
                      <small key={record}>{record}</small>
                    ))}
                  </li>
                ))}
                {waters.size === 0 &&
                  studyAreas.map((area) => (
                    <li key={area}>
                      <strong>{area}</strong>
                    </li>
                  ))}
              </ul>
            </section>
          )}
          {diet && (
            <section>
              <h3>{fil ? "Pagkain" : "Diet"}</h3>
              <p>{diet.summary[lang]}</p>
            </section>
          )}
        </div>
        <p className="fg-note">{dict.explore.pastRecords}</p>
        {fish.records.length ? (
          <GuideLink className="ui-button ui-button--secondary fg-map-action" href={mapUrl()}>
            <MapIcon aria-hidden="true" size={20} strokeWidth={1.75} />
            {fil ? "Tingnan sa mapa" : "View locations"}
          </GuideLink>
        ) : (
          <p className="fg-note">
            {anchovy
              ? fil
                ? "Nagbago ang pagkakakilanlan ng ilang uri ng dilis. Kailangang suriin muli ang mga lumang tala bago ilagay sa mapa."
                : "Researchers have split this anchovy group into several species. Older Philippine identifications need review before mapping."
              : fil
                ? "Makikita sa sanggunian ang mga lugar na binanggit sa pag-aaral. Wala pang tiyak na lokasyon sa mapa."
                : "The study describes the area. A reliable map location is still unavailable."}
          </p>
        )}
        <details className="fg-sources">
          <summary>{fil ? "Mga sanggunian" : "Sources"}</summary>
          {[...new Map(fish.records.map((r) => [r.url, r])).values()].map((r) => (
            <p key={r.url}>
              <a href={r.url} target="_blank" rel="noreferrer">
                {r.source}
              </a>
              <small>
                {r.kind[lang]} · {placeNames[r.place][lang]}
                {r.year && " · " + recordDate(r, lang)}
              </small>
              <small>
                {r.itemUrl && (
                  <>
                    <a href={r.itemUrl}>{fil ? "Tingnan ang orihinal na tala" : "Open original record"}</a> ·{" "}
                  </>
                )}
                {r.locator && <>{r.locator[lang]} · </>}
                {r.credit}
                <GbifDataLink url={r.itemUrl ?? r.url} fil={fil} />
                {r.correctionUrl && (
                  <>
                    {" "}
                    · <a href={r.correctionUrl}>{fil ? "Pagwawasto sa lokasyon" : "Location correction"}</a>
                  </>
                )}
                {r.licenseUrl && (
                  <>
                    {" "}
                    · <a href={r.licenseUrl}>{fil ? "Lisensya" : "License"}</a>
                  </>
                )}
              </small>
            </p>
          ))}
          {taxonomy && (
            <p>
              <a href={taxonomy.url}>
                {fish.name} · {taxonomy.label}
              </a>
              <GbifDataLink url={taxonomy.url} fil={fil} />
              {taxonomy.nameSource && (
                <small>
                  <a
                    href={
                      "https://nfrdi.da.gov.ph/tpjf/etc/Common%20and%20Local%20Names%20of%20Marine%20Fishes%20of%20the%20Phils.PDF#page=" +
                      taxonomy.nameSource.page
                    }
                  >
                    {fil ? "Lokal na pangalan" : "Local name"} · BFAR · {taxonomy.nameSource.region} · PDF{" "}
                    {taxonomy.nameSource.page}
                  </a>
                </small>
              )}
            </p>
          )}
          {anchovy && (
            <p>
              <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC10061296/">
                {fil ? "Pagbabago sa pagkilala sa mga dilis" : "Revised anchovy identification"}
              </a>
              <small>
                <a href={historicalUrl}>
                  {fil ? "Lumang tala sa museo" : "Historical museum identification"} · Malampaya Sound
                </a>
                <GbifDataLink url={historicalUrl} fil={fil} />
              </small>
            </p>
          )}
          {fish.studies?.map((s) => {
            const reference = studyReference(s);
            return (
              <p key={s.section}>
                <Link href={"/species/sources#study-" + s.section}>
                  {s.water} · {fil ? "Tingnan ang tala" : "View study record"}
                </Link>
                {reference && (
                  <small>
                    <a href={reference.url}>{reference.title}</a>
                    <GbifDataLink url={reference.url} fil={fil} />
                    {reference.areas && " · " + reference.areas}
                  </small>
                )}
              </p>
            );
          })}
          {diet?.sources
            .filter((s) => s.url !== diet.taxonUrl)
            .map((s) => (
              <p key={s.url}>
                <a href={s.url}>{s.title}</a>
                <small>{s.locator}</small>
              </p>
            ))}
        </details>
      </article>
    );
  }
  const featured = guideFish.find((f) => f.name === "Sardinella tawilis");
  const matches = findFish(query, habitat)
    .filter((f) => !bay || f.records.some((r) => r.place === "manila"))
    .sort(
      (a, b) =>
        Number(!!b.common) - Number(!!a.common) ||
        (a.common?.[lang] ?? a.name).localeCompare(b.common?.[lang] ?? b.name, lang),
    );
  return (
    <main className="species-page fg fg-guide" data-open={id ? true : undefined}>
      <div className="fg-top">
        <PageHeader title={guideTitle} />
      </div>
      <div className="fg-panes">
        <section className="fg-list" id="fish-guide-picker" aria-label={fil ? "Maghanap ng isda" : "Find a fish"}>
          {search}
          <nav className="ui-chips" aria-label={fil ? "Tirahan" : "Habitat"}>
            {[null, ...habitats].map((h) => (
              <GuideLink
                key={h ?? "all"}
                className="ui-chip"
                current={habitat === h}
                href={url({ habitat: h, water: null, browse: null })}
              >
                {h ? chipNames[h][lang] : fil ? "Lahat" : "All"}
              </GuideLink>
            ))}
          </nav>
          {bay && (
            <p className="fg-bay">
              <strong>{placeNames.manila[lang]}</strong>
              {fil
                ? "Mga dating tala mula sa iba’t ibang bahagi ng look, pati sa labas ng Cavite."
                : "Historical records from across the bay, including shores outside Cavite."}
              <GuideLink href={url({ water: null })}>{fil ? "Alisin ang filter" : "Clear filter"}</GuideLink>
            </p>
          )}
          <p className="fg-count" aria-live="polite">
            {matches.length} {fil ? "isda" : matches.length === 1 ? "fish entry" : "fish entries"}
          </p>
          <ul className="fg-results">
            {matches.map((f) => (
              <li key={f.id}>
                <GuideLink
                  className="fg-result"
                  current={f.id === id}
                  scroll={false}
                  href={fishUrl(f)}
                  onNavigate={openFish}
                >
                  <GuideImage fish={f} thumbnail />
                  <span>
                    <strong>{f.common?.[lang] ?? f.name}</strong>
                    {f.common && <i>{f.name}</i>}
                  </span>
                  <ChevronRight aria-hidden="true" size={18} strokeWidth={1.75} />
                </GuideLink>
              </li>
            ))}
          </ul>
          {!matches.length && (
            <div className="fg-empty">
              <h2>{fil ? "Walang tugma" : "No matches"}</h2>
              <p>
                {fil
                  ? "Subukan ang ibang pangalan o maghanap sa lahat ng tirahan."
                  : "Try another name or search across all habitats."}
              </p>
              <GuideLink href={url({ habitat: null, water: null, q: habitat ? query : null })}>
                {fil ? "Hanapin sa lahat ng isda" : "Search all fish"}
              </GuideLink>
            </div>
          )}
          <footer>{studyLink}</footer>
        </section>
        <section className="fg-detail" ref={detailRef}>
          {id && back(guideTitle, listUrl)}
          {fish ? (
            profile(fish)
          ) : id ? (
            <h2>{fil ? "Walang ganitong isda sa gabay" : "Fish entry unavailable"}</h2>
          ) : (
            featured && (
              <div className="fg-specimen">
                <p>{dict.explore.pickFish}</p>
                <GuideImage fish={featured} />
                <GuideLink href={fishUrl(featured)} className="fg-feature-link">
                  <span>
                    Tawilis <i>{featured.name}</i>
                  </span>
                  <ChevronRight aria-hidden="true" size={22} strokeWidth={1.75} />
                </GuideLink>
              </div>
            )
          )}
        </section>
      </div>
    </main>
  );
}
