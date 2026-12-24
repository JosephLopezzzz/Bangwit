"use client";

import { Camera, CircleCheck, CircleQuestionMark, Fish, Ruler, Scale, Trash2, Waves } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useBangwit } from "@/components/bangwit-provider";
import { DropdownSelect } from "@/components/dropdown-select";
import { FishNameField } from "@/components/fish-name-field";
import { ChoiceChips, DateChoice, LogDrawer, MoreDetails } from "@/components/log-drawer";
import { type PhotoItem, PhotoThumbnail, PhotoViewer } from "@/components/photo-viewer";
import { getHabitatLabel, isUnidentifiedSpecies } from "@/i18n/labels";
import { formatDay, localDate } from "@/lib/journal";
import { saveCatch, updateCatch } from "@/lib/storage/catches";
import type { CatchEntry, CatchLengthUnit, CatchWeightUnit } from "@/types/catch";
import type { FishingTrip } from "@/types/fishing-trip";

const MAX_PHOTO_SIZE = 10 * 1024 * 1024;
const UNIDENTIFIED = "Hindi pa natukoy";
const UNKNOWN_WATER = "Hindi alam";
const LENGTH_UNITS = [
  { value: "cm", label: "cm", icon: Ruler },
  { value: "in", label: "inches", icon: Ruler },
];
const WEIGHT_UNITS = [
  { value: "g", label: "g", icon: Scale },
  { value: "kg", label: "kg", icon: Scale },
  { value: "lbs", label: "lbs", icon: Scale },
];
const WEIGHT_GRAMS = { g: 1, kg: 1000, lbs: 453.59237 };
const TRIP_WATER: Record<string, string> = { sea: "Saltwater", lake: "Lake", river: "River" };

type Draft = Omit<CatchEntry, "id" | "savedAt" | "syncStatus" | "photo"> & {
  lengthUnit: CatchLengthUnit;
  weightUnit: CatchWeightUnit;
};

function toDraft(entry?: CatchEntry): Draft {
  return {
    species: entry && !isUnidentifiedSpecies(entry.species) ? entry.species : "",
    guideId: entry?.guideId,
    tripId: entry?.tripId,
    date: entry ? entry.date : localDate(),
    habitat: entry && entry.habitat !== UNKNOWN_WATER ? entry.habitat : "",
    location: entry?.location ?? "",
    length: entry?.length ?? "",
    lengthUnit: entry?.lengthUnit ?? "cm",
    weight: entry?.weight ?? "",
    weightUnit: entry?.weightUnit ?? "g",
    bait: entry?.bait ?? "",
    notes: entry?.notes ?? "",
    disposition: entry?.disposition ?? "Not recorded",
  };
}

export type CatchPrefill = { species?: string; guideId?: string; trip?: FishingTrip };

type CatchFormProps = {
  /** The saved catch being edited. Leave out to log a new one. */
  entry?: CatchEntry;
  /** What the person came from: a fish in the guide, or a trip. */
  prefill?: CatchPrefill;
  trips: FishingTrip[];
  open: boolean;
  onClose: () => void;
  onSaved: (entry: CatchEntry) => void;
};

export function CatchForm({ entry, prefill, trips, open, onClose, onSaved }: CatchFormProps) {
  const { dict, lang, showMessage } = useBangwit();
  const copy = dict.journal;
  const [draft, setDraft] = useState<Draft>(() => toDraft(entry));
  const [photo, setPhoto] = useState<Blob | File | null>(entry?.photo ?? null);
  const [photoError, setPhotoError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [viewerOpen, setViewerOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const speciesRef = useRef<HTMLInputElement>(null);
  // The new-catch form stays mounted to keep its draft, so an edit form needs its own ids.
  const fieldId = (name: string) => `${entry ? "edit-" : ""}catch-${name}`;
  const change = (next: Partial<Draft>) => setDraft((current) => ({ ...current, ...next }));
  const photos = useMemo<PhotoItem[]>(
    () => (photo ? [{ id: "pending", photo, title: dict.catches.photoPreviewAlt }] : []),
    [photo, dict.catches.photoPreviewAlt],
  );

  // Opening the form from a fish or a trip fills those fields in and leaves the rest of the draft alone.
  useEffect(() => {
    if (!open || !prefill) return;
    const { species, guideId, trip } = prefill;
    setDraft((current) => ({
      ...current,
      ...(species ? { species, guideId } : {}),
      ...(trip ? { tripId: trip.id, date: trip.date, habitat: TRIP_WATER[trip.waterType] ?? current.habitat } : {}),
    }));
  }, [open, prefill]);

  const waters = [
    { value: "Saltwater", label: copy.sea },
    { value: "Lake", label: copy.lake },
    { value: "River", label: copy.river },
  ];
  // Older catches can hold a value that is no longer offered. Keep showing it, so an edit never loses it.
  const savedWater = entry?.habitat;
  if (savedWater && savedWater !== UNKNOWN_WATER && !waters.some(({ value }) => value === savedWater)) {
    waters.push({ value: savedWater, label: getHabitatLabel(savedWater, lang) });
  }
  const tripLabel = (trip: FishingTrip) =>
    [trip.location || copy.noPlace, formatDay(trip.date, lang, { month: "long", day: "numeric" })]
      .filter(Boolean)
      .join(", ");
  const linkedTrip = trips.find((trip) => trip.id === draft.tripId);

  function hasEdits() {
    return entry !== undefined && (JSON.stringify(draft) !== JSON.stringify(toDraft(entry)) || photo !== entry.photo);
  }

  function acceptPhoto(file: File | undefined) {
    if (!file || saving) return;
    if (!file.type.startsWith("image/")) setPhotoError(dict.catches.photoWrongType);
    else if (file.size > MAX_PHOTO_SIZE) setPhotoError(dict.catches.photoTooLarge);
    else {
      setPhotoError("");
      setPhoto(file);
    }
  }

  async function submit() {
    // Links are left out rather than stored empty, so records without one keep their old shape.
    const { tripId: _draftTrip, guideId, ...fields } = draft;
    const tripId = linkedTrip?.id;
    const { tripId: _trip, guideId: _guide, ...kept } = entry ?? {};
    const next: CatchEntry = {
      ...kept,
      ...fields,
      species: draft.species.trim() || UNIDENTIFIED,
      habitat: draft.habitat || UNKNOWN_WATER,
      location: draft.location.trim(),
      bait: draft.bait.trim(),
      notes: draft.notes.trim(),
      photo,
      savedAt: entry?.savedAt ?? new Date().toISOString(),
      syncStatus: entry?.syncStatus ?? "device-only",
      ...(tripId === undefined ? {} : { tripId }),
      ...(guideId === undefined ? {} : { guideId }),
    };
    setSaving(true);
    setSaveError("");
    try {
      if (entry) {
        await updateCatch(next);
        onSaved(next);
        showMessage(dict.catches.editSaved);
      } else {
        const id = Number(await saveCatch(next));
        setDraft(toDraft());
        setPhoto(null);
        onSaved({ ...next, id });
        showMessage(dict.catches.catchSaved);
      }
    } catch {
      setSaveError(photo ? dict.catches.photoSaveFailed : dict.catches.catchSaveFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <LogDrawer
        title={entry ? dict.catches.editCatch : copy.logCatch}
        open={open}
        saving={saving}
        submitLabel={entry ? dict.catches.editSubmitBtn : copy.saveCatch}
        error={saveError}
        focusRef={speciesRef}
        canClose={() => !hasEdits() || window.confirm(copy.discard)}
        onClose={onClose}
        onSubmit={() => void submit()}
      >
        <div className="log-field">
          {/* biome-ignore lint/a11y/noStaticElementInteractions: Dropping a file is an extra to the button inside. */}
          <div
            className="log-photo"
            data-dragging={dragging}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              acceptPhoto(event.dataTransfer.files[0]);
            }}
          >
            {photo && (
              <PhotoThumbnail
                photo={photo}
                altText={dict.catches.photoPreviewAlt}
                onView={() => setViewerOpen(true)}
                className="log-photo-preview"
              />
            )}
            <button type="button" className="log-photo-button" onClick={() => photoInputRef.current?.click()}>
              <Camera aria-hidden="true" size={24} strokeWidth={1.75} />
              {photo ? (
                dict.catches.photoChooseAnother
              ) : (
                <>
                  <span className="log-photo-touch">{copy.photoAdd}</span>
                  <span className="log-photo-mouse">{copy.photoAddDesktop}</span>
                </>
              )}
            </button>
            {photo && (
              <button
                type="button"
                className="ui-button ui-button--quiet ui-button--icon"
                aria-label={dict.catches.photoRemove}
                onClick={() => setPhoto(null)}
              >
                <Trash2 aria-hidden="true" size={20} strokeWidth={1.75} />
              </button>
            )}
            <input
              ref={photoInputRef}
              className="sr-only"
              type="file"
              accept="image/*"
              tabIndex={-1}
              aria-label={copy.photoAdd}
              onChange={(event) => {
                acceptPhoto(event.currentTarget.files?.[0]);
                event.currentTarget.value = "";
              }}
            />
          </div>
          {photoError && (
            <p role="alert" className="log-error">
              {photoError}
            </p>
          )}
        </div>

        <FishNameField
          id={fieldId("fish")}
          inputRef={speciesRef}
          value={{ species: draft.species, guideId: draft.guideId }}
          onChange={({ species, guideId }) => change({ species, guideId })}
        />
        <DateChoice id={fieldId("date")} value={draft.date} onChange={(date) => change({ date })} />
        {linkedTrip && (
          <p className="log-linked">
            <Waves aria-hidden="true" size={18} strokeWidth={1.75} />
            {copy.trip}: {tripLabel(linkedTrip)}
          </p>
        )}
        <ChoiceChips
          label={copy.water}
          choices={waters}
          value={draft.habitat}
          onChange={(habitat) => change({ habitat })}
        />

        <MoreDetails hint={copy.catchDetailsHint}>
          {trips.length > 0 && (
            <div className="log-field">
              <span className="log-label">{copy.trip}</span>
              <DropdownSelect
                id={fieldId("trip")}
                label={copy.trip}
                value={draft.tripId === undefined ? "" : String(draft.tripId)}
                options={[
                  { value: "", label: copy.noTrip, icon: Fish },
                  ...trips.map((trip) => ({ value: String(trip.id), label: tripLabel(trip), icon: Waves })),
                ]}
                onValueChange={(value) => change({ tripId: value ? Number(value) : undefined })}
                portal
              />
            </div>
          )}
          <div className="log-field">
            <label className="log-label" htmlFor={fieldId("place")}>
              {copy.place}
            </label>
            <input
              id={fieldId("place")}
              className="ui-input"
              maxLength={100}
              placeholder={dict.catches.locationPlaceholder}
              value={draft.location}
              onChange={(event) => change({ location: event.target.value })}
            />
            <p className="log-help">{dict.catches.locationHelp}</p>
          </div>
          <div className="log-field">
            <label className="log-label" htmlFor={fieldId("length")}>
              {copy.length}
            </label>
            <div className="log-measure">
              <input
                id={fieldId("length")}
                className="ui-input"
                type="number"
                inputMode="decimal"
                min={0}
                max={draft.lengthUnit === "cm" ? 1000 : 1000 / 2.54}
                step="any"
                value={draft.length}
                onChange={(event) => change({ length: event.target.value })}
              />
              <DropdownSelect
                id={fieldId("length-unit")}
                label={dict.catches.lengthUnitLabel}
                value={draft.lengthUnit}
                options={LENGTH_UNITS}
                onValueChange={(value) => change({ lengthUnit: value as CatchLengthUnit })}
                portal
              />
            </div>
          </div>
          <div className="log-field">
            <label className="log-label" htmlFor={fieldId("weight")}>
              {copy.weight}
            </label>
            <div className="log-measure">
              <input
                id={fieldId("weight")}
                className="ui-input"
                type="number"
                inputMode="decimal"
                min={0}
                max={1000000 / WEIGHT_GRAMS[draft.weightUnit]}
                step="any"
                value={draft.weight}
                onChange={(event) => change({ weight: event.target.value })}
              />
              <DropdownSelect
                id={fieldId("weight-unit")}
                label={dict.catches.weightUnitLabel}
                value={draft.weightUnit}
                options={WEIGHT_UNITS}
                onValueChange={(value) => change({ weightUnit: value as CatchWeightUnit })}
                portal
              />
            </div>
          </div>
          <div className="log-field">
            <label className="log-label" htmlFor={fieldId("bait")}>
              {copy.bait}
            </label>
            <input
              id={fieldId("bait")}
              className="ui-input"
              maxLength={100}
              placeholder={dict.catches.baitPlaceholder}
              value={draft.bait}
              onChange={(event) => change({ bait: event.target.value })}
            />
          </div>
          <div className="log-field">
            <span className="log-label">{copy.kept}</span>
            <DropdownSelect
              id={fieldId("kept")}
              label={copy.kept}
              value={draft.disposition}
              options={[
                { value: "Not recorded", label: dict.catches.dispositionNotRecorded, icon: CircleQuestionMark },
                { value: "Kept", label: dict.catches.dispositionKept, icon: CircleCheck },
                { value: "Released", label: dict.catches.dispositionReleased, icon: Fish },
              ]}
              onValueChange={(disposition) => change({ disposition })}
              portal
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
              maxLength={500}
              placeholder={dict.catches.notesPlaceholder}
              value={draft.notes}
              onChange={(event) => change({ notes: event.target.value })}
            />
          </div>
        </MoreDetails>
      </LogDrawer>
      <PhotoViewer photos={photos} open={viewerOpen} onClose={() => setViewerOpen(false)} />
    </>
  );
}
