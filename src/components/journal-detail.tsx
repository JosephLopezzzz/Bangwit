"use client";

import { ChevronLeft, ChevronRight, Fish, Image as ImageIcon, LockKeyhole, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useMemo, useState } from "react";
import { useBangwit } from "@/components/bangwit-provider";
import { openGuideView } from "@/components/field-guide-link";
import { FuseButton } from "@/components/fuse-button";
import { type PhotoItem, PhotoThumbnail, PhotoViewer } from "@/components/photo-viewer";
import { getDispositionLabel, getHabitatLabel, getSpeciesDisplay } from "@/i18n/labels";
import type { GuideFish } from "@/lib/fish-field-guide";
import { endsNextDay, formatDay, formatTimeRange } from "@/lib/journal";
import type { CatchEntry } from "@/types/catch";
import type { FishingTrip } from "@/types/fishing-trip";

type Actions = { onBack: () => void; onEdit: () => void; onDelete: () => Promise<boolean> };

function DetailShell({
  date,
  title,
  subtitle,
  deleteLabel,
  deleteHint,
  deletePending,
  photo,
  onBack,
  onEdit,
  onDelete,
  children,
}: Actions & {
  date: string;
  title: string;
  subtitle?: ReactNode;
  deleteLabel: string;
  deleteHint: string;
  deletePending: string;
  photo?: ReactNode;
  children: ReactNode;
}) {
  const { dict, lang } = useBangwit();
  return (
    <article>
      <header className="detail-bar">
        <button type="button" aria-label={dict.journal.backToJournal} onClick={onBack}>
          <ChevronLeft aria-hidden="true" size={24} strokeWidth={1.75} />
        </button>
        <p>
          {formatDay(date, lang, { weekday: "long", month: "long", day: "numeric", year: "numeric" }) ||
            dict.journal.noDate}
        </p>
      </header>
      {photo}
      <div className="detail-title">
        <div>
          <h2 id="journal-detail-title" tabIndex={-1}>
            {title}
          </h2>
          {subtitle}
        </div>
        <button type="button" className="ui-button ui-button--secondary" aria-haspopup="dialog" onClick={onEdit}>
          <Pencil aria-hidden="true" size={18} strokeWidth={1.75} />
          {dict.common.edit}
        </button>
      </div>
      {children}
      <footer className="detail-foot">
        <p>
          <LockKeyhole aria-hidden="true" size={16} strokeWidth={1.75} />
          {dict.common.privateDeviceOnly}
        </p>
        <FuseButton
          label={deleteLabel}
          undoLabel={dict.catches.deleteUndo}
          doneLabel={dict.catches.logDeleted}
          committingLabel={dict.catches.deletingLog}
          pendingLabel={deletePending}
          canceledLabel={dict.catches.deleteCanceled}
          failedLabel={dict.catches.deleteFailed}
          ariaLabel={`${deleteLabel}: ${title}`}
          hint={deleteHint}
          onCommit={onDelete}
        />
      </footer>
    </article>
  );
}

function Facts({ rows }: { rows: [string, string][] }) {
  const { dict } = useBangwit();
  return (
    <dl className="detail-facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd data-missing={!value || undefined}>{value || dict.journal.notRecorded}</dd>
        </div>
      ))}
    </dl>
  );
}

export function CatchDetail({
  entry,
  trip,
  fish,
  ...actions
}: Actions & { entry: CatchEntry; trip?: FishingTrip; fish?: GuideFish }) {
  const { dict, lang } = useBangwit();
  const copy = dict.journal;
  const [viewerOpen, setViewerOpen] = useState(false);
  const title = getSpeciesDisplay(entry.species, lang);
  const photos = useMemo<PhotoItem[]>(
    () => (entry.photo ? [{ id: entry.id ?? "photo", photo: entry.photo, title, date: entry.date }] : []),
    [entry, title],
  );
  const tripTime = trip && formatTimeRange(trip.startTime, "");
  const rows: [string, string][] = [
    ...(trip ? [[copy.trip, [trip.location, tripTime].filter(Boolean).join(", ")] as [string, string]] : []),
    ...(entry.location || !trip ? [[copy.place, entry.location] as [string, string]] : []),
    [copy.length, entry.length && `${entry.length} ${entry.lengthUnit ?? "cm"}`],
    [copy.weight, entry.weight && `${entry.weight} ${entry.weightUnit ?? "g"}`],
    [copy.water, entry.habitat && entry.habitat !== "Hindi alam" ? getHabitatLabel(entry.habitat, lang) : ""],
    [copy.bait, entry.bait],
    [
      copy.kept,
      entry.disposition && entry.disposition !== "Not recorded" ? getDispositionLabel(entry.disposition, lang) : "",
    ],
  ];

  return (
    <DetailShell
      {...actions}
      date={entry.date}
      title={title}
      subtitle={fish && fish.name !== title && <i>{fish.name}</i>}
      deleteLabel={dict.catches.deleteLog}
      deleteHint={dict.catches.deleteFuseHint}
      deletePending={dict.catches.deletePending}
      photo={
        entry.photo ? (
          <PhotoThumbnail
            photo={entry.photo}
            altText={title}
            onView={() => setViewerOpen(true)}
            className="detail-photo"
          />
        ) : (
          <div className="detail-photo detail-photo--none">
            <ImageIcon aria-hidden="true" size={28} strokeWidth={1.75} />
            <span className="sr-only">{copy.photoNone}</span>
          </div>
        )
      }
    >
      <Facts rows={rows} />
      {entry.notes && (
        <section className="detail-notes">
          <h3>{copy.notes}</h3>
          <p>{entry.notes}</p>
        </section>
      )}
      <Link className="detail-link" href={fish ? `/species?fish=${encodeURIComponent(fish.id)}` : "/species"}>
        <Fish aria-hidden="true" size={20} strokeWidth={1.75} />
        {fish ? copy.readGuide(title) : copy.compareGuide}
        <ChevronRight aria-hidden="true" size={18} strokeWidth={1.75} />
      </Link>
      <PhotoViewer photos={photos} open={viewerOpen} onClose={() => setViewerOpen(false)} />
    </DetailShell>
  );
}

export function TripDetail({
  trip,
  catches,
  renderCatch,
  ...actions
}: Actions & { trip: FishingTrip; catches: CatchEntry[]; renderCatch: (entry: CatchEntry) => ReactNode }) {
  const { dict } = useBangwit();
  const copy = dict.journal;
  const time = formatTimeRange(trip.startTime, trip.endTime);
  const outcomes = {
    "no-bites": copy.outcomeNone,
    bites: copy.outcomeBites,
    "caught-fish": copy.outcomeCaught,
    "not-recorded": "",
  };
  const waters = { sea: copy.sea, lake: copy.lake, river: copy.river, "not-recorded": "" };

  return (
    <DetailShell
      {...actions}
      date={trip.date}
      title={trip.location || copy.noPlace}
      subtitle={time && <p>{endsNextDay(trip.startTime, trip.endTime) ? `${time}, ${copy.endedNextDay}` : time}</p>}
      deleteLabel={copy.deleteTrip}
      deleteHint={copy.deleteTripHint}
      deletePending={copy.deleteTripPending}
    >
      <section className="detail-catches">
        <h3>{copy.tripCatches}</h3>
        {catches.length === 0 && <p>{copy.noTripCatches}</p>}
        {catches.map(renderCatch)}
        <button type="button" className="log-add" onClick={() => openGuideView(`/catches?log=catch&trip=${trip.id}`)}>
          <Plus aria-hidden="true" size={20} strokeWidth={1.75} />
          {copy.addCatch}
        </button>
      </section>
      <Facts
        rows={[
          [copy.tripOutcome, catches.length > 0 ? copy.outcomeCaught : outcomes[trip.outcome]],
          [copy.water, waters[trip.waterType]],
          [copy.target, trip.targetSpecies],
          [copy.method, trip.method],
          [copy.bites, trip.biteCount === null ? "" : String(trip.biteCount)],
        ]}
      />
      {trip.notes && (
        <section className="detail-notes">
          <h3>{copy.notes}</h3>
          <p>{trip.notes}</p>
        </section>
      )}
    </DetailShell>
  );
}
