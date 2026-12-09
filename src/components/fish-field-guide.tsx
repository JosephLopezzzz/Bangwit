"use client";

import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Map as MapIcon,
  Mountain,
  Search,
  Waves,
  Waypoints,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useLayoutEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  findFish,
  fishDiet,
  type GuideFish,
  guideFish,
  type Habitat,
  habitatNames,
  placeNames,
} from "@/lib/fish-field-guide";
import { getSpeciesImageForTaxon } from "@/lib/species-images";
import { useBangwit } from "./bangwit-provider";
import { SpeciesImage } from "./species-image";

const LocationMap = dynamic(() => import("./field-guide-map"));
const habitats: Habitat[] = ["seas", "lakes", "rivers"];
const habitatIcons = { seas: Waves, lakes: Mountain, rivers: Waypoints };

type ListPosition = { url: string; top: number; windowY: number };
let lastList: ListPosition | undefined;
let returningToList = false;

function Photo({ fish }: { fish: GuideFish }) {
  const { dict } = useBangwit(),
    c = dict.feedingGuides;
  return (
    <SpeciesImage
      image={getSpeciesImageForTaxon(fish.id, fish.name)}
      labels={{
        unavailable: c.imageUnavailable,
        source: c.imageSourceLabel,
        creator: c.imageCreatorLabel,
        license: c.imageLicenseLabel,
        identification: c.imageIdentificationLabel,
      }}
      creditSummary={dict.feedingGuides.imageSourceLabel}
      sizes="(max-width: 700px) 90vw, 440px"
    />
  );
}

export default function FishFieldGuide() {
  const { lang } = useBangwit(),
    fil = lang === "fil";
  const params = useSearchParams(),
    router = useRouter();
  const habitat = habitats.find((h) => h === params.get("habitat")) ?? null;
  const query = params.get("q") ?? "",
    id = params.get("fish");
  const fish = guideFish.find((f) => f.id === id),
    map = !!fish?.records.length && params.get("view") === "map";
  const browsing = !!habitat || params.get("browse") === "all" || !!query;
  const url = (changes: Record<string, string | null>, from = params.toString()) => {
    const next = new URLSearchParams(from);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const suffix = next.toString();
    return suffix ? "/species?" + suffix : "/species";
  };
  function selectList(event: { preventDefault(): void }, href: string) {
    event.preventDefault();
    window.history.pushState(null, "", href);
  }
  const listUrl = url({ fish: null, view: null, stage: null, place: null });
  const fishUrl = (f: GuideFish) => url({ fish: f.id, view: null, stage: null, place: null });
  const mapUrl = (stage?: string, place?: string) => url({ view: "map", stage: stage ?? null, place: place ?? null });
  const back = (label: string, href: string) => (
    <Link
      className="fg-back"
      href={href}
      scroll={href !== listUrl}
      onNavigate={() => {
        returningToList = !!id && href === listUrl;
      }}
    >
      <ArrowLeft size={16} />
      {label}
    </Link>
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
  function rememberList() {
    lastList = {
      url: listUrl,
      top: document.querySelector(".app-shell-content")?.scrollTop ?? 0,
      windowY: window.scrollY,
    };
    history.replaceState({ ...history.state, fishListPosition: lastList }, "");
  }
  if (id && !fish)
    return (
      <main className="ui-page species-page fg">
        <h1>{fil ? "Walang ganitong isda sa gabay" : "Fish entry unavailable"}</h1>
        {back(fil ? "Balik sa mga isda" : "Browse fish", "/species")}
      </main>
    );
  if (fish) {
    const habitatsUsed = [
      ...new Set([...fish.records.map((r) => r.habitat), ...(fish.studies ?? []).map((s) => s.habitat)]),
    ];
    const diet = fishDiet(fish);
    return (
      <main className="ui-page species-page fg">
        {back(map ? (common ?? fish.name) : fil ? "Mga isda" : "Fish guide", map ? fishUrl(fish) : listUrl)}
        <header className="fg-heading">
          <h1>{name}</h1>
          {common && <i>{fish.name}</i>}
        </header>
        {map ? (
          <LocationMap
            fish={fish}
            lang={lang}
            stage={params.get("stage")}
            place={params.get("place")}
            href={mapUrl}
            navigate={(u) => router.push(u)}
          />
        ) : (
          <div className="fg-profile">
            <Photo key={fish.id} fish={fish} />
            <section>
              {habitatsUsed.length > 0 && <h2>{fil ? "Tirahan" : "Habitat"}</h2>}
              <p>{habitatsUsed.map((h) => habitatNames[h][lang]).join(" · ")}</p>
              {habitatsUsed.length > 0 && <h2>{fil ? "Mga lugar na may tala" : "Recorded waters"}</h2>}
              <p>
                {[
                  ...new Set([
                    ...fish.records.map((r) => placeNames[r.place][lang]),
                    ...(fish.studies ?? []).map((s) => s.water),
                  ]),
                ].join(" · ")}
              </p>
              {diet && (
                <>
                  <h2>{fil ? "Pagkain" : "Diet"}</h2>
                  <p>{diet.summary[lang]}</p>
                </>
              )}
              {fish.records.length ? (
                <Link className="ui-button fg-map-action" href={mapUrl()}>
                  <MapIcon size={17} />
                  {fil ? "Tingnan sa mapa" : "View locations"}
                </Link>
              ) : (
                <p className="fg-note">{fil ? "Wala pang nakamapang tala." : "No mapped records yet."}</p>
              )}
              <details className="fg-sources">
                <summary>{fil ? "Mga sanggunian" : "Sources"}</summary>
                {[...new Map(fish.records.map((r) => [r.url, r])).values()].map((r) => (
                  <p key={r.url}>
                    <a href={r.url} target="_blank" rel="noreferrer">
                      {r.source}
                    </a>
                    <small>
                      {r.credit}
                      {r.licenseUrl && (
                        <>
                          {" "}
                          · <a href={r.licenseUrl}>{fil ? "Lisensya" : "License"}</a>
                        </>
                      )}
                    </small>
                  </p>
                ))}
                {fish.studies?.map((s) => (
                  <p key={s.section}>
                    <Link href={"/species/sources#study-" + s.section}>
                      {s.water} · {fil ? "Tingnan ang tala" : "View study record"}
                    </Link>
                  </p>
                ))}
                {diet?.sources.map((s) => (
                  <p key={s.url}>
                    <a href={s.url}>{s.title}</a>
                  </p>
                ))}
              </details>
            </section>
          </div>
        )}
      </main>
    );
  }
  const featured = guideFish.find((f) => f.name === "Sardinella tawilis");
  const matches = findFish(query, habitat).sort(
    (a, b) =>
      Number(!!b.common) - Number(!!a.common) ||
      (a.common?.[lang] ?? a.name).localeCompare(b.common?.[lang] ?? b.name, lang),
  );
  return (
    <main className="ui-page species-page fg">
      {browsing && back(fil ? "Lahat ng tirahan" : "All habitats", "/species")}
      <header className="fg-heading">
        <h1>{habitat ? habitatNames[habitat][lang] : fil ? "Gabay sa mga isda" : "Fish guide"}</h1>
        {!browsing && <p>{fil ? "Saan mo gustong maghanap ng isda?" : "Where would you like to look for fish?"}</p>}
      </header>
      <div className="fg-browser" data-browsing={browsing}>
        <section className="fg-picker" id="fish-guide-picker" aria-label={fil ? "Maghanap ng isda" : "Find a fish"}>
          {search}
          {!browsing ? (
            <>
              {habitats.map((h) => {
                const Icon = habitatIcons[h];
                const href = url({ habitat: h }, "");
                return (
                  <Link key={h} className="fg-habitat" href={href} onNavigate={(e) => selectList(e, href)}>
                    <Icon />
                    <span>{habitatNames[h][lang]}</span>
                    <ChevronRight size={19} />
                  </Link>
                );
              })}
              <Link
                className="fg-all"
                href="/species?browse=all"
                onNavigate={(e) => selectList(e, "/species?browse=all")}
              >
                {fil ? "Lahat ng isda" : "Browse all fish"}
                <ChevronRight size={16} />
              </Link>
            </>
          ) : (
            <>
              <p className="fg-count" aria-live="polite">
                {matches.length} {fil ? "isda" : matches.length === 1 ? "fish entry" : "fish entries"}
              </p>
              <ul className="fg-results">
                {matches.map((f) => (
                  <li key={f.id} className={getSpeciesImageForTaxon(f.id, f.name) ? "fg-with-photo" : undefined}>
                    {getSpeciesImageForTaxon(f.id, f.name) && (
                      <div className="fg-thumb">
                        <Photo fish={f} />
                      </div>
                    )}
                    <Link className="fg-result" href={fishUrl(f)} onNavigate={rememberList}>
                      <span>
                        <strong>{f.common?.[lang] ?? f.name}</strong>
                        {f.common && <i>{f.name}</i>}
                      </span>
                      <ChevronRight size={17} />
                    </Link>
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
                  <Link href={url({ habitat: null, browse: "all", q: habitat ? query : null })}>
                    {fil ? "Hanapin sa lahat ng isda" : "Search all fish"}
                  </Link>
                </div>
              )}
            </>
          )}
        </section>
        {!browsing && featured && (
          <aside className="fg-specimen">
            <Photo fish={featured} />
            <Link href={fishUrl(featured)} className="fg-feature-link">
              <span>
                Tawilis <i>{featured.name}</i>
              </span>
              <ArrowUpRight size={22} />
            </Link>
          </aside>
        )}
      </div>
      <footer>{studyLink}</footer>
    </main>
  );
}
