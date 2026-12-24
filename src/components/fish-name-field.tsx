"use client";

import { type KeyboardEvent, type RefObject, useId, useState } from "react";
import { useBangwit } from "@/components/bangwit-provider";
import { SpeciesImage } from "@/components/species-image";
import { useFishGuide } from "@/hooks/use-fish-guide";

type FishName = { species: string; guideId?: string };
type Option = FishName & { key: string; title: string; hint: string; scientific?: boolean; visual?: FishVisual };
type FishVisual = Parameters<typeof SpeciesImage>[0]["image"];

/** Suggests guide fish while someone types, and always lets them keep their own words. */
export function FishNameField({
  id,
  value,
  onChange,
  inputRef,
}: {
  id: string;
  value: FishName;
  onChange: (value: FishName) => void;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const { dict, lang } = useBangwit();
  const copy = dict.journal;
  const guide = useFishGuide();
  const listId = useId();
  const helpId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const typed = value.species.trim();
  const fishes = open && guide ? guide.suggestFish(typed) : [];
  const options: Option[] = fishes.map((fish) => {
    const visual = guide?.getGuideVisual(fish.id, fish.name);
    return {
      key: fish.id,
      species: fish.common?.[lang] ?? fish.name,
      guideId: fish.id,
      title: fish.common?.[lang] ?? fish.name,
      hint: fish.common ? fish.name : "",
      scientific: true,
      // Drawings need their "Illustration" label, which does not fit here, so only photos are shown.
      visual: visual && visual.kind !== "sketch" && visual.kind !== "plate" ? visual : undefined,
    };
  });
  if (typed) options.push({ key: "typed", species: typed, title: copy.typedName(typed), hint: copy.typedNameHint });
  options.push({ key: "unknown", species: "", title: copy.dontKnow, hint: copy.dontKnowHint });
  const visible = open && typed.length > 0;

  function choose(option: Option) {
    onChange({ species: option.species, guideId: option.guideId });
    setOpen(false);
    setActive(-1);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!typed) return;
      event.preventDefault();
      setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => (visible ? (current + step + options.length) % options.length : 0));
    } else if (event.key === "Enter" && visible) {
      event.preventDefault();
      if (options[active]) choose(options[active]);
      else setOpen(false);
    } else if (event.key === "Escape" && visible) {
      // Close only the list. Without this the whole form would close.
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <div className="log-field fish-name">
      <label className="log-label" htmlFor={id}>
        {copy.fishQuestion}
      </label>
      <input
        ref={inputRef}
        id={id}
        className="ui-input"
        role="combobox"
        aria-expanded={visible}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={visible && active >= 0 ? `${listId}-${active}` : undefined}
        aria-describedby={helpId}
        autoComplete="off"
        maxLength={80}
        placeholder={copy.fishPlaceholder}
        value={value.species}
        onChange={(event) => {
          onChange({ species: event.target.value });
          setOpen(true);
          setActive(-1);
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      <p id={helpId} className="log-help">
        {copy.fishHelp}
      </p>
      <p className="sr-only" role="status">
        {visible && guide ? copy.suggestions(fishes.length) : ""}
      </p>
      {visible && (
        <div id={listId} role="listbox" aria-label={copy.fishQuestion} className="fish-name-list">
          {options.map((option, index) => (
            // biome-ignore lint/a11y/useKeyWithClickEvents: The combobox input handles the keyboard for every option.
            <div
              tabIndex={-1}
              key={option.key}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              className="fish-name-option"
              // Keep focus in the input, so its blur does not close the list before the click lands.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option)}
            >
              {option.visual && (
                <SpeciesImage
                  thumbnail
                  image={option.visual}
                  sizes="56px"
                  labels={{ unavailable: "", source: "", creator: "", license: "", identification: "" }}
                />
              )}
              <span>
                <strong>{option.title}</strong>
                {option.hint && (option.scientific ? <i>{option.hint}</i> : <small>{option.hint}</small>)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
