"use client";

import { ChevronRight, Minus, Plus, RotateCcw } from "lucide-react";
import { GbifDataLink, GuideLink } from "./field-guide-link";
import { useEffect, useRef, useState } from "react";
import waters from "@/data/field-guide-water-shapes.json";
import { PHILIPPINE_PROVINCE_PATHS } from "@/data/phl-province-paths";
import { PHILIPPINE_PROVINCES } from "@/data/phl-provinces";
import { type GuideFish, type Place, placeNames, recordDate } from "@/lib/fish-field-guide";

const regionNames = new Set<string>(["Batangas", "Cavite", "Laguna", "Quezon", "Rizal"]);
const provinces = PHILIPPINE_PROVINCES.filter((p) => regionNames.has(p.name));
const regionBounds = provinces.map((p) => p.bounds);
const left = Math.min(...regionBounds.map((b) => b.x)),
  right = Math.max(...regionBounds.map((b) => b.x + b.width));
const top = Math.min(...regionBounds.map((b) => b.y)),
  bottom = Math.max(...regionBounds.map((b) => b.y + b.height));
const regionFrame = { x: (left + right) / 2, y: (top + bottom) / 2, w: right - left + 22, h: bottom - top + 22 };
const countryFrame = { x: 300, y: 500, w: 620, h: 1000 };
const directWater = (p: Place) => ["sulu", "tayabas", "manila", "limbones"].includes(p);
type Frame = typeof countryFrame;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function Atlas({
  frame,
  fishPlaces,
  selected,
  region,
  regionAvailable,
  regionLink,
  placeLink,
  navigate,
  fil,
}: {
  frame: Frame;
  fishPlaces: Place[];
  selected?: Place;
  region: boolean;
  regionAvailable: boolean;
  regionLink: string;
  placeLink: (p: Place) => string;
  navigate: (url: string) => void;
  fil: boolean;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const camera = useRef({ zoom: 1, dx: 0, dy: 0 });
  const [view, setView] = useState(camera.current);
  const drag = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(false);
  const update = (zoom: number, dx: number, dy: number) => {
    camera.current = {
      zoom: clamp(zoom, 1, 6),
      dx: clamp(dx, -frame.w / 2, frame.w / 2),
      dy: clamp(dy, -frame.h / 2, frame.h / 2),
    };
    setView(camera.current);
  };
  const zoomBy = (factor: number) => update(camera.current.zoom * factor, camera.current.dx, camera.current.dy);
  useEffect(() => {
    const node = svg.current;
    if (!node) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      camera.current = { ...camera.current, zoom: clamp(camera.current.zoom * Math.exp(-e.deltaY * 0.002), 1, 6) };
      setView(camera.current);
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, []);
  const vw = frame.w / view.zoom,
    vh = frame.h / view.zoom;
  const pathClass = (on: boolean) => (on ? "fg-area fg-hit" : "fg-area");
  const waterLayer = (p: Place) => {
    if (p === "cavite-coast") return null;
    const shape = waters[p],
      ink =
        fishPlaces.includes(p) &&
        (!selected || selected === p) &&
        (region || !!selected || !regionAvailable || directWater(p));
    if (!shape.path && !ink) return null;
    const radius = Math.max(vw, vh) * 0.017;
    const visual = (
      <g>
        {shape.path && <path d={shape.path} fillRule="evenodd" className={ink ? "fg-water fg-hit" : "fg-water"} />}
        {ink && (
          <circle className="fg-ring" cx={shape.x} cy={shape.y} r={radius} vectorEffect="non-scaling-stroke">
            <title>{placeNames[p][fil ? "fil" : "en"]}</title>
          </circle>
        )}
      </g>
    );
    return ink ? (
      <a
        key={p}
        href={placeLink(p)}
        aria-label={placeNames[p][fil ? "fil" : "en"]}
        onClick={(e) => {
          e.preventDefault();
          if (!moved.current || e.detail === 0) navigate(placeLink(p));
        }}
      >
        {visual}
      </a>
    ) : (
      <g key={p}>{visual}</g>
    );
  };
  return (
    <div className="fg-atlas">
      <svg
        ref={svg}
        className="fg-map-drawing"
        aria-label={fil ? "Mapa ng mga lugar na may tala" : "Map of recorded places"}
        viewBox={[frame.x + view.dx - vw / 2, frame.y + view.dy - vh / 2, vw, vh].join(" ")}
        onPointerDown={(e) => {
          moved.current = false;
          drag.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }}
        onPointerMove={(e) => {
          const points = drag.current,
            old = points.get(e.pointerId);
          if (!old) return;
          const dx = e.clientX - old.x,
            dy = e.clientY - old.y;
          if (!moved.current && Math.hypot(dx, dy) < 4 && points.size === 1) return;
          moved.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          const other = [...points.entries()].find(([id]) => id !== e.pointerId)?.[1];
          if (other) {
            const prior = Math.hypot(old.x - other.x, old.y - other.y);
            if (prior > 1) zoomBy(Math.hypot(e.clientX - other.x, e.clientY - other.y) / prior);
          } else {
            const rect = e.currentTarget.getBoundingClientRect(),
              units = Math.max(vw / rect.width, vh / rect.height);
            update(view.zoom, view.dx - dx * units, view.dy - dy * units);
          }
          points.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }}
        onPointerLeave={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) drag.current.delete(e.pointerId);
        }}
        onPointerUp={(e) => drag.current.delete(e.pointerId)}
        onPointerCancel={(e) => drag.current.delete(e.pointerId)}
      >
        {waterLayer("sulu")}
        {waterLayer("tayabas")}
        {PHILIPPINE_PROVINCES.map((p) => {
          const active =
            selected === "cavite-coast"
              ? p.name === "Cavite"
              : !region && !selected && regionAvailable && regionNames.has(p.name);
          const outline = (
            <path
              key={p.id}
              className={active && selected === "cavite-coast" ? "fg-area fg-context" : pathClass(active)}
              d={PHILIPPINE_PROVINCE_PATHS[p.id]}
            />
          );
          return active && !selected ? (
            <a
              key={p.id}
              href={regionLink}
              aria-label="CALABARZON"
              tabIndex={p.name === "Batangas" ? 0 : -1}
              onClick={(e) => {
                e.preventDefault();
                if (!moved.current || e.detail === 0) navigate(regionLink);
              }}
            >
              {outline}
            </a>
          ) : (
            outline
          );
        })}
        {waterLayer("taal")}
        {waterLayer("laguna")}
        {waterLayer("manila")}
        {waterLayer("palico")}
        {waterLayer("limbones")}
        {waterLayer("pansipit")}
        {waterLayer("molawin")}
        {waterLayer("pasig")}
        {waterLayer("san-miguel")}
      </svg>
      <div className="fg-zoom">
        <button
          type="button"
          aria-label={fil ? "Ilapit" : "Zoom in"}
          onClick={() => zoomBy(1.5)}
          disabled={view.zoom >= 6}
        >
          <Plus />
        </button>
        <button
          type="button"
          aria-label={fil ? "Ilayo" : "Zoom out"}
          onClick={() => zoomBy(1 / 1.5)}
          disabled={view.zoom <= 1}
        >
          <Minus />
        </button>
        <button type="button" aria-label={fil ? "Ibalik ang tanaw" : "Reset view"} onClick={() => update(1, 0, 0)}>
          <RotateCcw />
        </button>
      </div>
    </div>
  );
}

export default function FieldGuideMap({
  fish,
  lang,
  stage,
  place,
  href,
  navigate,
}: {
  fish: GuideFish;
  lang: "en" | "fil";
  stage: string | null;
  place: string | null;
  href: (stage?: string, place?: string) => string;
  navigate: (url: string) => void;
}) {
  const fil = lang === "fil",
    allPlaces = Array.from(new Set(fish.records.map((r) => r.place)));
  const selected = allPlaces.find((p) => p === place),
    hasRegion = fish.records.some((r) => r.region === "CALABARZON");
  const region =
    stage === "region" && hasRegion && (!selected || fish.records.some((r) => r.place === selected && r.region));
  const places = region ? allPlaces.filter((p) => fish.records.some((r) => r.place === p && r.region)) : allPlaces;
  const shown = selected ? [selected] : region ? places : places.filter((p) => directWater(p) || !hasRegion);
  const regionHref = href("region");
  const placeHref = (p: Place) => href(region ? "region" : undefined, p);
  let frame = region || selected ? regionFrame : countryFrame;
  if (selected && selected !== "cavite-coast") {
    const b = waters[selected];
    frame = { x: b.x, y: b.y, w: Math.max(b.width * 1.35, 30), h: Math.max(b.height * 1.35, 27) };
  }
  const listLink = (name: string, url: string) => (
    <GuideLink scroll={false} key={url} href={url} className="fg-list-link">
      {name}
      <ChevronRight size={17} />
    </GuideLink>
  );
  return (
    <>
      <nav className="fg-crumb" aria-label={fil ? "Antas ng mapa" : "Map level"}>
        <GuideLink scroll={false} href={href()}>
          {fil ? "Pilipinas" : "Philippines"}
        </GuideLink>
        {region && (
          <>
            <ChevronRight size={14} />
            <GuideLink scroll={false} href={regionHref}>
              CALABARZON
            </GuideLink>
          </>
        )}
        {selected && (
          <>
            <ChevronRight size={14} />
            <span aria-current="page">{placeNames[selected][lang]}</span>
          </>
        )}
      </nav>
      <div className="fg-map-layout">
        <Atlas
          key={[fish.id, region, selected].join("-")}
          frame={frame}
          fishPlaces={places}
          selected={selected}
          region={region}
          regionAvailable={hasRegion}
          regionLink={regionHref}
          placeLink={placeHref}
          navigate={navigate}
          fil={fil}
        />
        <section className="fg-places" aria-label={fil ? "Mga lugar" : "Places"}>
          <h2>{selected ? placeNames[selected][lang] : fil ? "Mga lugar" : "Places"}</h2>
          {!region && !selected && hasRegion && listLink("CALABARZON", regionHref)}
          {!selected && shown.map((p) => listLink(placeNames[p][lang], placeHref(p)))}
          {selected &&
            fish.records
              .filter((r) => r.place === selected)
              .map((r) => (
                <div key={r.url + r.locality} className="fg-record">
                  <strong>
                    {r.kind[lang]}
                    {r.year && " · " + recordDate(r, lang)}
                  </strong>
                  {r.locality !== placeNames[r.place].en && <p>{r.locality}</p>}
                  {r.place === "manila" && (
                    <p>
                      {fil
                        ? "Para sa buong look ang tala. Maaaring iba ang baybayin ng pinanggalingan ng isda."
                        : "This record concerns the wider bay. It may come from another stretch of coast."}
                    </p>
                  )}
                  {r.place === "tayabas" && (
                    <p>
                      {fil
                        ? "Sa Dalahican sinuri ang mga isdang idinaong mula sa Look ng Tayabas. Pinagsama sa Talahanayan 2 ang datos noong 2014–2016."
                        : "Fish from Tayabas Bay were sampled at Dalahican landing site. Table 2 pools results for 2014–2016."}
                    </p>
                  )}
                  {r.place === "sulu" && (
                    <p>
                      {fil
                        ? "Dagat Sulu ang saklaw ng pag-aaral. Walang tinukoy na eksaktong pangisdaan."
                        : "The study covers the Sulu Sea. Individual fishing sites were not identified."}
                    </p>
                  )}
                  {r.place === "cavite-coast" && (
                    <p>
                      {fil
                        ? "Baybayin ng Cavite ang nasa tala. Hangganan ng lalawigan ang putol-putol na linya."
                        : "The source names the Cavite coast. The dashed line outlines the province."}
                    </p>
                  )}
                  {r.place === "laguna" && (
                    <p>
                      {fil
                        ? "Dito idinaong ang isda. Lawa lamang ang tinukoy na pinaghulihan."
                        : "The fish was landed here. Its capture location is known only to lake level."}
                    </p>
                  )}
                  {r.sites.length > 0 && (
                    <p>
                      {fil ? "Mga lugar sa sarbey" : "Survey sites"} · {r.sites.join(", ")}
                    </p>
                  )}
                  {r.locator && <p>{r.locator[lang]}</p>}
                  {r.source.startsWith("GBIF ·") && <p>{r.source}</p>}
                  <a href={r.itemUrl ?? r.url} target="_blank" rel="noreferrer">
                    {fil ? "Basahin ang sanggunian" : "Read the source"}
                  </a>
                  <GbifDataLink url={r.itemUrl ?? r.url} fil={fil} />
                  {r.correctionUrl && (
                    <p>
                      <a href={r.correctionUrl} target="_blank" rel="noreferrer">
                        {fil ? "Pagwawasto sa lokasyon" : "Location correction"}
                      </a>
                    </p>
                  )}
                </div>
              ))}
          <p className="fg-note">
            {fil
              ? "Saklaw ng mga tala ang kulay sa mapa. Tanda ng katubigan ang bilog. Hindi ito eksaktong pinaghulihan."
              : "Shading shows the area named in a record. Rings mark named waters, not exact catch sites."}
          </p>
        </section>
      </div>
      <small className="fg-attribution">
        <a href="https://www.geoboundaries.org/">geoBoundaries · 2020</a> ·{" "}
        <a href="https://creativecommons.org/licenses/by/3.0/igo/">CC BY 3.0 IGO</a> ·{" "}
        <a href="https://www.naturalearthdata.com/">Natural Earth</a> · <a href="https://www.geonames.org/">GeoNames</a>{" "}
        (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>)
      </small>
    </>
  );
}
