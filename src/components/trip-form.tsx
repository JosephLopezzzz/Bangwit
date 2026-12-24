"use client";

import { Moon, Plus, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useBangwit } from "@/components/bangwit-provider";
import { ChoiceChips, DateChoice, LogDrawer, MoreDetails } from "@/components/log-drawer";
import { getSpeciesDisplay } from "@/i18n/labels";
import { catchSize, endsNextDay, formatDay, localDate, nextDate } from "@/lib/journal";
import { saveFishingTrip } from "@/lib/storage/catches";
import type { CatchEntry } from "@/types/catch";
import type { FishingTrip, FishingTripOutcome, FishingWaterType } from "@/types/fishing-trip";

type Draft = Omit<FishingTrip, "id" | "savedAt" | "biteCount"> & { biteCount: string };

function toDraft(trip?: FishingTrip): Draft {
  return {
    waterType: trip?.waterType ?? "not-recorded",
    date: trip?.date ?? localDate(),
    startTime: trip?.startTime ?? "",
    endTime: trip?.endTime ?? "",
    location: trip?.location ?? "",
    targetSpecies: trip?.targetSpecies ?? "",
    method: trip?.method ?? "",
    outcome: trip?.outcome ?? "not-recorded",
    biteCount: trip?.biteCount == null ? "" : String(trip.biteCount),
    notes: trip?.notes ?? "",
  };
}

type TripFormProps = {
  /** The saved trip being edited. Leave out to log a new one. */
  trip?: FishingTrip;
  catches: CatchEntry[];
  open: boolean;
  onClose: () => void;
  onSaved: (id: number) => Promise<void>;
};

export function TripForm({ trip, catches, open, onClose, onSaved }: TripFormProps) {
  const { dict, lang, showMessage } = useBangwit();
  const copy = dict.journal;
  const [draft, setDraft] = useState<Draft>(() => toDraft(trip));
  const savedLinks = useMemo(
    () => catches.flatMap((entry) => (trip && entry.tripId === trip.id && entry.id != null ? [entry.id] : [])),
    [catches, trip],
  );
  const [linkedIds, setLinkedIds] = useState<number[]>(savedLinks);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const placeRef = useRef<HTMLInputElement>(null);
  const fieldId = (name: string) => `${trip ? "edit-" : ""}trip-${name}`;
  const change = (next: Partial<Draft>) => {
    setError("");
    setDraft((current) => ({ ...current, ...next }));
  };
  const overnight = endsNextDay(draft.startTime, draft.endTime);
  const linked = catches.filter((entry) => entry.id != null && linkedIds.includes(entry.id));
  // Only offer catches from this trip's own day or night that no other trip has.
  const available = catches.filter(
    (entry) =>
      entry.id != null &&
      !linkedIds.includes(entry.id) &&
      (entry.tripId === undefined || entry.tripId === trip?.id) &&
      (entry.date === draft.date || (overnight && entry.date === nextDate(draft.date))),
  );

  function hasEdits() {
    return (
      trip !== undefined &&
      (JSON.stringify(draft) !== JSON.stringify(toDraft(trip)) || linkedIds.join() !== savedLinks.join())
    );
  }

  async function submit() {
    if (!draft.location.trim()) {
      setError(dict.fishActivity.locationRequired);
      placeRef.current?.focus();
      return;
    }
    if (draft.startTime && draft.startTime === draft.endTime) {
      setError(dict.fishActivity.timeRangeInvalid);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const id = await saveFishingTrip(
        {
          ...trip,
          ...draft,
          location: draft.location.trim(),
          targetSpecies: draft.targetSpecies.trim(),
          method: draft.method.trim(),
          notes: draft.notes.trim(),
          outcome: linked.length > 0 ? "caught-fish" : draft.outcome,
          biteCount: draft.biteCount === "" ? null : Number(draft.biteCount),
          savedAt: trip?.savedAt ?? new Date().toISOString(),
        },
        linkedIds,
      );
      if (!trip) {
        setDraft(toDraft());
        setLinkedIds([]);
        setAdding(false);
      }
      await onSaved(id);
      showMessage(copy.tripSaved);
    } catch {
      setError(copy.tripSaveError);
    } finally {
      setSaving(false);
    }
  }

  const name = (entry: CatchEntry) => getSpeciesDisplay(entry.species, lang);

  return (
    <LogDrawer
      title={trip ? copy.editTrip : copy.logTrip}
      open={open}
      saving={saving}
      submitLabel={copy.saveTrip}
      error={error}
      focusRef={placeRef}
      canClose={() => !hasEdits() || window.confirm(copy.discard)}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      <div className="log-field">
        <label className="log-label" htmlFor={fieldId("place")}>
          {copy.tripQuestion}
        </label>
        <input
          ref={placeRef}
          id={fieldId("place")}
          className="ui-input"
          maxLength={120}
          placeholder={copy.tripPlacePlaceholder}
          value={draft.location}
          onChange={(event) => change({ location: event.target.value })}
        />
      </div>
      <DateChoice id={fieldId("date")} value={draft.date} onChange={(date) => change({ date })} />
      <div className="log-times">
        <div className="log-field">
          <label className="log-label" htmlFor={fieldId("start")}>
            {copy.start}
          </label>
          <input
            id={fieldId("start")}
            className="ui-input"
            type="time"
            value={draft.startTime}
            onChange={(event) => change({ startTime: event.target.value })}
          />
        </div>
        <div className="log-field">
          <label className="log-label" htmlFor={fieldId("end")}>
            {copy.end}
          </label>
          <input
            id={fieldId("end")}
            className="ui-input"
            type="time"
            value={draft.endTime}
            onChange={(event) => change({ endTime: event.target.value })}
          />
        </div>
        <p role="status" className="log-overnight">
          {overnight && draft.date && (
            <>
              <Moon aria-hidden="true" size={16} strokeWidth={1.75} />
              {copy.endsNextDay(formatDay(nextDate(draft.date), lang, { month: "long", day: "numeric" }))}
            </>
          )}
        </p>
      </div>
      {linked.length === 0 && (
        <ChoiceChips
          label={copy.outcomeQuestion}
          choices={[
            { value: "caught-fish", label: copy.outcomeCaught },
            { value: "bites", label: copy.outcomeBites },
            { value: "no-bites", label: copy.outcomeNone },
          ]}
          value={draft.outcome}
          onChange={(outcome) => change({ outcome: (outcome || "not-recorded") as FishingTripOutcome })}
        />
      )}
      <section className="log-field" aria-labelledby={fieldId("catches")}>
        <h3 id={fieldId("catches")} className="log-label log-label--count">
          {copy.tripCatches}
          <span>{linked.length}</span>
        </h3>
        {linked.length > 0 && (
          <ul className="log-links">
            {linked.map((entry) => (
              <li key={entry.id}>
                <span>
                  <strong>{name(entry)}</strong>
                  <small>{catchSize(entry)}</small>
                </span>
                <button
                  type="button"
                  className="ui-button ui-button--quiet ui-button--icon"
                  aria-label={copy.removeFromTrip(name(entry))}
                  onClick={() => setLinkedIds((ids) => ids.filter((id) => id !== entry.id))}
                >
                  <X aria-hidden="true" size={20} strokeWidth={1.75} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {!adding ? (
          <button type="button" className="log-add" onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" size={20} strokeWidth={1.75} />
            {copy.addCatch}
          </button>
        ) : available.length === 0 ? (
          <p className="log-help" role="status">
            {copy.noOtherCatches}
          </p>
        ) : (
          <div className="log-available">
            {available.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="log-add"
                onClick={() => setLinkedIds((ids) => [...ids, entry.id as number])}
              >
                <Plus aria-hidden="true" size={20} strokeWidth={1.75} />
                <span>
                  {name(entry)} <small>{catchSize(entry)}</small>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      <MoreDetails hint={copy.tripDetailsHint}>
        <ChoiceChips
          label={copy.water}
          choices={[
            { value: "sea", label: copy.sea },
            { value: "lake", label: copy.lake },
            { value: "river", label: copy.river },
          ]}
          value={draft.waterType}
          onChange={(water) => change({ waterType: (water || "not-recorded") as FishingWaterType })}
        />
        {(
          [
            ["targetSpecies", copy.target],
            ["method", copy.method],
          ] as const
        ).map(([field, label]) => (
          <div className="log-field" key={field}>
            <label className="log-label" htmlFor={fieldId(field)}>
              {label}
            </label>
            <input
              id={fieldId(field)}
              className="ui-input"
              maxLength={100}
              value={draft[field]}
              onChange={(event) => change({ [field]: event.target.value })}
            />
          </div>
        ))}
        <div className="log-field">
          <label className="log-label" htmlFor={fieldId("bites")}>
            {copy.bites}
          </label>
          <input
            id={fieldId("bites")}
            className="ui-input"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            value={draft.biteCount}
            onChange={(event) => change({ biteCount: event.target.value })}
          />
        </div>
        <div className="log-field">
          <label className="log-label" htmlFor={fieldId("notes")}>
            {copy.notes}
          </label>
          <textarea
            id={fieldId("notes")}
            className="ui-input"
            rows={3}
            maxLength={1000}
            placeholder={dict.fishActivity.notesPlaceholder}
            value={draft.notes}
            onChange={(event) => change({ notes: event.target.value })}
          />
        </div>
      </MoreDetails>
    </LogDrawer>
  );
}
