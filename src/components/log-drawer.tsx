"use client";

import { ChevronDown, ChevronLeft, X } from "lucide-react";
import { type FormEvent, type ReactNode, type Ref, useEffect, useId, useRef, useState } from "react";
import { useBangwit } from "@/components/bangwit-provider";
import { CatchDatePicker } from "@/components/catch-date-picker";
import { localDate } from "@/lib/journal";
import "./log-form.css";

type LogDrawerProps = {
  title: string;
  open: boolean;
  saving: boolean;
  submitLabel: string;
  error?: string;
  onClose: () => void;
  /** Return false to keep the form open, for example after the person chooses to keep editing. */
  canClose?: () => boolean;
  onSubmit: () => void;
  /** The field to focus when the form opens. Left out on phones, where focus would raise the keyboard. */
  focusRef?: Ref<HTMLElement> & { current: HTMLElement | null };
  children: ReactNode;
};

/** The shared shell for logging: full screen on phones, a panel over the journal on desktops. */
export function LogDrawer({
  title,
  open,
  saving,
  submitLabel,
  error,
  onClose,
  canClose,
  onSubmit,
  focusRef,
  children,
}: LogDrawerProps) {
  const { dict } = useBangwit();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      if (window.matchMedia("(min-width: 768px) and (pointer: fine)").matches) {
        focusRef?.current?.focus({ preventScroll: true });
      }
    } else if (!open && dialog.open) dialog.close();
  }, [open, focusRef]);

  function requestClose() {
    if (!saving && (canClose?.() ?? true)) dialogRef.current?.close();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const invalid = event.currentTarget.querySelector<HTMLInputElement>("input:invalid, textarea:invalid");
    if (invalid) {
      const section = invalid.closest("details");
      if (section) section.open = true;
      invalid.reportValidity();
      return;
    }
    onSubmit();
  }

  return (
    <dialog
      ref={dialogRef}
      className="log-drawer"
      aria-labelledby={headingId}
      onCancel={(event) => {
        if (saving || !(canClose?.() ?? true)) event.preventDefault();
      }}
      onClose={onClose}
    >
      <form noValidate onSubmit={submit}>
        <header className="log-header">
          <button type="button" aria-label={dict.common.close} disabled={saving} onClick={requestClose}>
            <ChevronLeft aria-hidden="true" size={24} strokeWidth={1.75} className="log-header-back" />
            <X aria-hidden="true" size={22} strokeWidth={1.75} className="log-header-close" />
          </button>
          <h2 id={headingId}>{title}</h2>
        </header>
        <fieldset className="log-body" disabled={saving}>
          <legend className="sr-only">{title}</legend>
          {children}
        </fieldset>
        <footer className="log-footer">
          {error && <p role="alert">{error}</p>}
          <button type="button" className="ui-button ui-button--secondary" disabled={saving} onClick={requestClose}>
            {dict.common.cancel}
          </button>
          <button type="submit" className="ui-button" disabled={saving}>
            {saving ? dict.common.saving : submitLabel}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

type Choice = { value: string; label: string };

/** A small set of choices. Nothing is chosen for the person, and choosing again clears it. */
export function ChoiceChips({
  label,
  choices,
  value,
  onChange,
  required = false,
}: {
  label: string;
  choices: Choice[];
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  return (
    <fieldset className="log-field">
      <legend className="log-label">{label}</legend>
      <div className="ui-chips">
        {choices.map((choice) => (
          <button
            key={choice.value}
            type="button"
            className="ui-chip"
            aria-pressed={value === choice.value}
            onClick={() => onChange(value === choice.value && !required ? "" : choice.value)}
          >
            {choice.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function DateChoice({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const { dict, lang } = useBangwit();
  const copy = dict.journal;
  const [picking, setPicking] = useState(false);
  const today = localDate();
  const yesterday = localDate(-1);
  const other = picking || (value !== today && value !== yesterday);
  return (
    <div className="log-field">
      <ChoiceChips
        required
        label={copy.date}
        value={other ? "other" : value}
        choices={[
          { value: today, label: copy.today },
          { value: yesterday, label: copy.yesterday },
          { value: "other", label: copy.otherDate },
        ]}
        onChange={(next) => {
          setPicking(next === "other");
          if (next !== "other") onChange(next);
        }}
      />
      {other && (
        <CatchDatePicker
          id={id}
          name={null}
          value={value}
          onChange={onChange}
          lang={lang}
          showToday={false}
          required={false}
          portal
        />
      )}
    </div>
  );
}

export function MoreDetails({ hint, children }: { hint: string; children: ReactNode }) {
  const { dict } = useBangwit();
  return (
    <details className="log-details">
      <summary>
        <span>
          <strong>{dict.journal.moreDetails}</strong>
          <small>{hint}</small>
        </span>
        <ChevronDown aria-hidden="true" size={20} strokeWidth={1.75} />
      </summary>
      <div className="log-details-fields">{children}</div>
    </details>
  );
}
