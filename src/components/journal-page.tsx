"use client";

import { ChevronRight, Image as ImageIcon, LockKeyhole, Plus, Search, Waves, X } from "lucide-react";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { type MouseEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBangwit } from "@/components/bangwit-provider";
import { CatchForm, type CatchPrefill } from "@/components/catch-form";
import { openGuideView } from "@/components/field-guide-link";
import { CatchDetail, TripDetail } from "@/components/journal-detail";
import { JournalHeader } from "@/components/journal-header";
import { TripForm } from "@/components/trip-form";
import { useFishGuide } from "@/hooks/use-fish-guide";
import { usePhotoUrl } from "@/hooks/use-photo-url";
import { getSpeciesDisplay } from "@/i18n/labels";
import { buildTimeline, catchSize, endsNextDay, formatDay, formatTimeRange } from "@/lib/journal";
import { listCatches, listFishingTrips, removeCatch, removeFishingTrip } from "@/lib/storage/catches";
import type { CatchEntry } from "@/types/catch";
import type { FishingTrip } from "@/types/fishing-trip";

type Selection = { kind: "catch" | "trip"; id: number };

const newestFirst = (a: { date: string; id?: number }, b: { date: string; id?: number }) =>
  b.date.localeCompare(a.date) || (b.id ?? 0) - (a.id ?? 0);

export function JournalPage() {
  const { dict, lang, showMessage } = useBangwit();
  const copy = dict.journal;
  const params = useSearchParams();
  const guide = useFishGuide();
  const [catches, setCatches] = useState<CatchEntry[]>([]);
  const [trips, setTrips] = useState<FishingTrip[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [editing, setEditing] = useState<Selection | null>(null);
  // My species links here with a name, to list every catch of that fish.
  const [query, setQuery] = useState(() => params.get("find") ?? "");
  const [searching, setSearching] = useState(query !== "");
  const listScroll = useRef(0);

  const refresh = useCallback(async () => {
    try {
      const [savedCatches, savedTrips] = await Promise.all([listCatches(), listFishingTrips()]);
      setCatches(savedCatches.sort(newestFirst));
      setTrips(savedTrips.sort(newestFirst));
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const log = params.get("log");
  const fishParam = params.get("fish");
  const tripParam = Number(params.get("trip"));
  const catchParam = Number(params.get("catch"));
  const selectedTrip = trips.find((trip) => trip.id === tripParam);
  const selectedCatch = catches.find((entry) => entry.id === catchParam);

  const prefill = useMemo<CatchPrefill | undefined>(() => {
    if (log !== "catch") return undefined;
    const fish = fishParam ? guide?.matchGuideFish("", fishParam) : undefined;
    if (!fish && !selectedTrip) return undefined;
    return { species: fish && (fish.common?.[lang] ?? fish.name), guideId: fish?.id, trip: selectedTrip };
  }, [log, fishParam, guide, selectedTrip, lang]);

  const needle = query.trim().toLocaleLowerCase();
  const months = useMemo(() => {
    if (!needle) return buildTimeline(trips, catches);
    const matches = (...values: string[]) => values.join(" ").toLocaleLowerCase().includes(needle);
    return buildTimeline(
      trips.filter((trip) => matches(trip.location, trip.targetSpecies, trip.method, trip.notes)),
      catches.filter((entry) =>
        matches(getSpeciesDisplay(entry.species, lang), entry.location, entry.bait, entry.notes),
      ),
    );
  }, [catches, lang, needle, trips]);

  // Desktops show a detail pane from the start. On phones only an entry that was opened covers the list.
  const opened = selectedCatch || selectedTrip ? true : undefined;
  const first = months[0]?.days[0];
  const fallbackCatch = first?.trips[0]?.catches[0] ?? first?.catches[0];
  const fallbackTrip = fallbackCatch ? undefined : first?.trips[0]?.trip;
  const shownCatch = opened ? selectedCatch : fallbackCatch;
  const shownTrip = opened ? selectedTrip : fallbackTrip;
  const isEmpty = status === "ready" && catches.length === 0 && trips.length === 0;

  function openEntry(event: MouseEvent<HTMLAnchorElement>, selection: Selection) {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    listScroll.current = window.scrollY;
    openGuideView(`/catches?${selection.kind}=${selection.id}`);
    if (window.matchMedia("(max-width: 1023px)").matches) {
      document.querySelector(".app-shell-content")?.scrollTo(0, 0);
      window.scrollTo(0, 0);
      requestAnimationFrame(() => document.getElementById("journal-detail-title")?.focus({ preventScroll: true }));
    }
  }

  function backToList() {
    const row = `journal-${selectedCatch ? "catch" : "trip"}-${selectedCatch?.id ?? selectedTrip?.id}`;
    openGuideView("/catches");
    requestAnimationFrame(() => {
      window.scrollTo(0, listScroll.current);
      document.getElementById(row)?.focus({ preventScroll: true });
    });
  }

  const closeLog = () => {
    // Cancelling goes back to where the form was opened from: a trip, or the whole journal.
    const current = new URLSearchParams(window.location.search);
    const trip = current.get("trip");
    if (current.has("log")) window.history.replaceState(null, "", trip ? `/catches?trip=${trip}` : "/catches");
  };

  async function remove(selection: Selection) {
    try {
      if (selection.kind === "catch") await removeCatch(selection.id);
      else await removeFishingTrip(selection.id);
      if (opened) window.history.replaceState(null, "", "/catches");
      await refresh();
      showMessage(selection.kind === "catch" ? dict.catches.logDeleted : copy.tripDeleted);
      return true;
    } catch {
      return false;
    }
  }

  const editedCatch = editing?.kind === "catch" ? catches.find((entry) => entry.id === editing.id) : undefined;
  const editedTrip = editing?.kind === "trip" ? trips.find((trip) => trip.id === editing.id) : undefined;
  const logTripButton = (label: string) => (
    <button type="button" className="ui-button ui-button--secondary" onClick={() => openGuideView("/catches?log=trip")}>
      <Waves aria-hidden="true" size={20} strokeWidth={1.75} />
      {label}
    </button>
  );
  const logCatchButton = (
    <button type="button" className="ui-button" onClick={() => openGuideView("/catches?log=catch")}>
      <Plus aria-hidden="true" size={20} strokeWidth={1.75} />
      {copy.logCatch}
    </button>
  );

  return (
    <main className="journal" data-open={opened}>
      <JournalHeader tab="entries">
        {status === "ready" && !isEmpty && (
          <>
            <button
              type="button"
              className="ui-button ui-button--quiet ui-button--icon journal-search-toggle"
              aria-expanded={searching}
              aria-label={copy.search}
              title={copy.search}
              onClick={() => {
                setSearching((current) => !current);
                setQuery("");
              }}
            >
              {searching ? <X aria-hidden="true" size={22} /> : <Search aria-hidden="true" size={22} />}
            </button>
            <span className="journal-header-trip">{logTripButton(copy.logTrip)}</span>
          </>
        )}
      </JournalHeader>

      <div className="journal-panes">
        <section
          id="journal-entries"
          className="journal-list"
          aria-label={copy.entriesTab}
          aria-busy={status === "loading"}
        >
          {searching && (
            <input
              type="search"
              className="ui-input"
              // biome-ignore lint/a11y/noAutofocus: The person just asked for this field.
              autoFocus={query === ""}
              aria-label={copy.search}
              placeholder={copy.searchPlaceholder}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          )}
          {status === "loading" && (
            <p role="status" className="journal-status">
              {copy.loading}
            </p>
          )}
          {status === "error" && (
            <p role="alert" className="log-error">
              {copy.openError}
            </p>
          )}
          {isEmpty && (
            <div className="journal-empty">
              <Image src="/assets/bilog.png" alt="" width={136} height={136} unoptimized />
              <h2>{copy.emptyTitle}</h2>
              <p>{copy.emptyText}</p>
              {logCatchButton}
              <button
                type="button"
                className="ui-button ui-button--quiet"
                onClick={() => openGuideView("/catches?log=trip")}
              >
                {copy.logTrip}
              </button>
              <p className="journal-private">
                <LockKeyhole aria-hidden="true" size={16} strokeWidth={1.75} />
                {dict.common.privateDeviceOnly}
              </p>
            </div>
          )}
          {status === "ready" && !isEmpty && months.length === 0 && (
            <div className="journal-empty">
              <h2>{copy.noMatches}</h2>
              <button type="button" className="ui-button ui-button--secondary" onClick={() => setQuery("")}>
                {copy.clearSearch}
              </button>
            </div>
          )}
          {months.map((month) => (
            <section key={month.month} className="journal-month">
              <header>
                <h2>{formatDay(`${month.month}-01`, lang, { month: "long", year: "numeric" }) || copy.noDate}</h2>
                <p>
                  {[month.tripCount && copy.trips(month.tripCount), month.catchCount && copy.catches(month.catchCount)]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </header>
              {month.days.map((day) => (
                <div key={day.date} className="journal-day">
                  <h3>
                    {day.date ? (
                      <>
                        <span className="sr-only">
                          {formatDay(day.date, lang, { month: "long", day: "numeric", weekday: "long" })}
                        </span>
                        <span aria-hidden="true" className="journal-day-number">
                          {Number(day.date.slice(8, 10)) || "–"}
                        </span>
                        <span aria-hidden="true" className="journal-day-name">
                          {formatDay(day.date, lang, { weekday: "long" })}
                        </span>
                      </>
                    ) : (
                      <span className="sr-only">{copy.noDate}</span>
                    )}
                  </h3>
                  <ul>
                    {day.trips.map(({ trip, catches: tripCatches }) => (
                      <li key={`trip-${trip.id}`}>
                        <JournalRow
                          id={`journal-trip-${trip.id}`}
                          href={`/catches?trip=${trip.id}`}
                          selected={shownTrip === trip}
                          onOpen={(event) => openEntry(event, { kind: "trip", id: trip.id as number })}
                          icon={
                            <span className="journal-slot journal-slot--trip">
                              <Waves aria-hidden="true" size={20} strokeWidth={1.75} />
                            </span>
                          }
                          title={trip.location || copy.noPlace}
                          strong
                          text={tripSummary(trip, tripCatches.length, copy)}
                        />
                        {tripCatches.map((entry) => catchRow(entry))}
                      </li>
                    ))}
                    {day.catches.map((entry) => (
                      <li key={`catch-${entry.id}`}>{catchRow(entry)}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ))}
        </section>

        {status === "ready" && !isEmpty && (
          <section className="journal-detail" aria-label={dict.catches.detailsTab}>
            {shownCatch ? (
              <CatchDetail
                key={`catch-${shownCatch.id}`}
                entry={shownCatch}
                trip={trips.find((trip) => trip.id === shownCatch.tripId)}
                fish={guide?.matchGuideFish(shownCatch.species, shownCatch.guideId)}
                onBack={backToList}
                onEdit={() => setEditing({ kind: "catch", id: shownCatch.id as number })}
                onDelete={() => remove({ kind: "catch", id: shownCatch.id as number })}
              />
            ) : shownTrip ? (
              <TripDetail
                key={`trip-${shownTrip.id}`}
                trip={shownTrip}
                catches={catches.filter((entry) => entry.tripId === shownTrip.id)}
                renderCatch={catchRow}
                onBack={backToList}
                onEdit={() => setEditing({ kind: "trip", id: shownTrip.id as number })}
                onDelete={() => remove({ kind: "trip", id: shownTrip.id as number })}
              />
            ) : (
              <p className="journal-status">{copy.pickEntry}</p>
            )}
          </section>
        )}
      </div>

      {status === "ready" && !isEmpty && !opened && (
        <div className="journal-actions">
          {logCatchButton}
          {logTripButton(copy.tripShort)}
        </div>
      )}

      <CatchForm
        open={log === "catch"}
        prefill={prefill}
        trips={trips}
        onClose={closeLog}
        onSaved={(entry) => {
          window.history.replaceState(null, "", `/catches?catch=${entry.id}`);
          void refresh();
        }}
      />
      <TripForm
        open={log === "trip"}
        catches={catches}
        onClose={closeLog}
        onSaved={async (id) => {
          window.history.replaceState(null, "", `/catches?trip=${id}`);
          await refresh();
        }}
      />
      {editedCatch && (
        <CatchForm
          key={`edit-catch-${editedCatch.id}`}
          entry={editedCatch}
          trips={trips}
          open
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void refresh();
          }}
        />
      )}
      {editedTrip && (
        <TripForm
          key={`edit-trip-${editedTrip.id}`}
          trip={editedTrip}
          catches={catches}
          open
          onClose={() => setEditing(null)}
          onSaved={async () => {
            await refresh();
            setEditing(null);
          }}
        />
      )}
    </main>
  );

  function catchRow(entry: CatchEntry) {
    return (
      <JournalRow
        key={entry.id}
        id={`journal-catch-${entry.id}`}
        href={`/catches?catch=${entry.id}`}
        selected={shownCatch === entry}
        onOpen={(event) => openEntry(event, { kind: "catch", id: entry.id as number })}
        icon={<CatchPhoto photo={entry.photo} />}
        title={getSpeciesDisplay(entry.species, lang)}
        text={catchSize(entry)}
      />
    );
  }
}

type JournalCopy = ReturnType<typeof useBangwit>["dict"]["journal"];

export function tripSummary(trip: FishingTrip, catchCount: number, copy: JournalCopy) {
  const time = formatTimeRange(trip.startTime, trip.endTime);
  const when = time && endsNextDay(trip.startTime, trip.endTime) ? `${time}, ${copy.endedNextDay}` : time;
  // The catches below a trip already say how it went.
  const outcome =
    catchCount > 0
      ? ""
      : {
          "no-bites": copy.outcomeNone,
          bites: copy.outcomeBites,
          "caught-fish": copy.outcomeCaught,
          "not-recorded": "",
        }[trip.outcome];
  return [when, outcome].filter(Boolean).join(" · ");
}

function CatchPhoto({ photo }: { photo: Blob | null }) {
  const url = usePhotoUrl(photo);
  return (
    <span className="journal-slot">
      {url ? (
        <Image src={url} alt="" fill sizes="44px" unoptimized />
      ) : (
        <ImageIcon aria-hidden="true" size={20} strokeWidth={1.75} />
      )}
    </span>
  );
}

function JournalRow({
  id,
  href,
  selected,
  onOpen,
  icon,
  title,
  text,
  strong = false,
}: {
  id: string;
  href: string;
  selected: boolean;
  onOpen: (event: MouseEvent<HTMLAnchorElement>) => void;
  icon: ReactNode;
  title: string;
  text: string;
  strong?: boolean;
}) {
  return (
    <a id={id} href={href} className="journal-row" data-selected={selected || undefined} onClick={onOpen}>
      {icon}
      <span className="journal-row-text">
        <span className={strong ? "journal-row-title journal-row-title--strong" : "journal-row-title"}>{title}</span>
        {text && <small>{text}</small>}
      </span>
      <ChevronRight aria-hidden="true" size={18} strokeWidth={1.75} />
    </a>
  );
}
