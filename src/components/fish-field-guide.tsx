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
import { GbifDataLink, GuideLink, openGuideView } from "./field-guide-link";
import { useLayoutEffect } from "react";
import { useSearchParams } from "next/navigation";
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
  const params = useSearchParams();
  const habitat = habitats.find((h) => h === params.get("habitat")) ?? null;
  const bay = habitat === "seas" && params.get("water") === "manila";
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
  const listUrl = url({ fish: null, view: null, stage: null, place: null });
  const fishUrl = (f: GuideFish) => url({ fish: f.id, view: null, stage: null, place: null });
  const mapUrl = (stage?: string, place?: string) => url({ view: "map", stage: stage ?? null, place: place ?? null });
  const back = (label: string, href: string) => (
    <GuideLink
      className="fg-back"
      href={href}
      scroll={href !== listUrl}
      onNavigate={() => {
        returningToList = !!id && href === listUrl;
      }}
    >
      <ArrowLeft size={16} />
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
    const taxonomy = taxonSource(fish);
    const anchovy = fish.id === "worms:152017" || fish.id === "worms:212280";
    const historicalUrl =
      "https://www.gbif.org/occurrence/" + (fish.id === "worms:152017" ? "1319578353" : "1052613118");
    const waters = Array.from(new Set(fish.records.map((r) => placeNames[r.place][lang])));
    const studyAreas = Array.from(new Set((fish.studies ?? []).map((s) => s.water)));
    const localities = waters.length ? waters : studyAreas;
    return (
      <main className="ui-page species-page fg">
        {back(
          map
            ? (common ?? fish.name)
            : bay
              ? placeNames.manila[lang]
              : habitat
                ? habitatNames[habitat][lang]
                : fil
                  ? "Mga isda"
                  : "Fish guide",
          map ? fishUrl(fish) : listUrl,
        )}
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
            navigate={openGuideView}
          />
        ) : (
          <div className="fg-profile">
            <Photo key={fish.id} fish={fish} />
            <section>
              {habitatsUsed.length > 0 && (
                <>
                  <h2>{fil ? "Tirahan" : "Habitat"}</h2>
                  <p>{habitatsUsed.map((h) => habitatNames[h][lang]).join(" · ")}</p>
                  <h2>{fil ? "Mga lugar na may tala" : "Recorded waters"}</h2>
                  <p>{localities.join(" · ")}</p>
                </>
              )}
              {fish.records.length ? (
                <GuideLink className="ui-button fg-map-action" href={mapUrl()}>
                  <MapIcon size={17} />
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
              {diet && (
                <>
                  <h2>{fil ? "Pagkain" : "Diet"}</h2>
                  <p>{diet.summary[lang]}</p>
                </>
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
            </section>
          </div>
        )}
      </main>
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
    <main className="ui-page species-page fg">
      {browsing && back(fil ? "Lahat ng tirahan" : "All habitats", "/species")}
      <header className="fg-heading">
        <h1>
          {bay
            ? placeNames.manila[lang]
            : habitat
              ? habitatNames[habitat][lang]
              : fil
                ? "Gabay sa mga isda"
                : "Fish guide"}
        </h1>
        {bay && (
          <p>
            {fil ? "Mga dating tala mula sa iba’t ibang bahagi ng look." : "Historical records from across the bay."}
          </p>
        )}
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
                  <GuideLink key={h} className="fg-habitat" href={href}>
                    <Icon />
                    <span>{habitatNames[h][lang]}</span>
                    <ChevronRight size={19} />
                  </GuideLink>
                );
              })}
              <GuideLink className="fg-all" href="/species?browse=all">
                {fil ? "Lahat ng isda" : "Browse all fish"}
                <ChevronRight size={16} />
              </GuideLink>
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
                    <GuideLink className="fg-result" href={fishUrl(f)} onNavigate={rememberList}>
                      <span>
                        <strong>{f.common?.[lang] ?? f.name}</strong>
                        {f.common && <i>{f.name}</i>}
                      </span>
                      <ChevronRight size={17} />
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
                  <GuideLink href={url({ habitat: null, water: null, browse: "all", q: habitat ? query : null })}>
                    {fil ? "Hanapin sa lahat ng isda" : "Search all fish"}
                  </GuideLink>
                </div>
              )}
            </>
          )}
        </section>
        {!browsing && featured && (
          <aside className="fg-specimen">
            <Photo fish={featured} />
            <GuideLink href={fishUrl(featured)} className="fg-feature-link">
              <span>
                Tawilis <i>{featured.name}</i>
              </span>
              <ArrowUpRight size={22} />
            </GuideLink>
          </aside>
        )}
      </div>
      <footer>{studyLink}</footer>
    </main>
  );
}
