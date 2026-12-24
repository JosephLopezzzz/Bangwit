"use client";

import {
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock3,
  Database,
  Download,
  Globe2,
  LoaderCircle,
  MonitorSmartphone,
  Moon,
  Sun,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { type ThemeChoice, useBangwit } from "@/components/bangwit-provider";
import { DropdownSelect } from "@/components/dropdown-select";
import { getFisherTypeLabel, getPreferredWaterLabel } from "@/i18n/labels";
import { MARINE_ACTIVITY_CACHE_KEY } from "@/lib/fish-activity";
import { PUBLIC_ADVISORY_CACHE_KEY } from "@/lib/map-advisories";
import {
  clearLocalFishingData,
  exportCatchBackup,
  JournalNotEmptyError,
  listCatches,
  listFishingTrips,
  restoreCatchBackup,
} from "@/lib/storage/catches";
import "./settings.css";

const LAST_BACKUP_KEY = "bangwit.last-backup";

type JournalSize = { catches: number; trips: number; lastBackup: string | null; newSince: number };

async function readJournalSize(): Promise<JournalSize> {
  const [catches, trips] = await Promise.all([listCatches(), listFishingTrips()]);
  let lastBackup: string | null = null;
  try {
    const stored = localStorage.getItem(LAST_BACKUP_KEY);
    if (stored && !Number.isNaN(Date.parse(stored))) lastBackup = stored;
  } catch {
    /* Without preferences the page simply says there is no backup. */
  }
  const newSince = lastBackup
    ? [...catches, ...trips].filter((record) => record.savedAt > (lastBackup as string)).length
    : 0;
  return { catches: catches.length, trips: trips.length, lastBackup, newSince };
}

export default function SettingsPage() {
  const { profile, openProfile, startTour, showMessage, lang, setLang, themeChoice, setThemeChoice, dict } =
    useBangwit();
  const text = dict.settingsPage;
  const [journal, setJournal] = useState<JournalSize | null>(null);
  const [busy, setBusy] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [eraseOpen, setEraseOpen] = useState(false);
  const [eraseComplete, setEraseComplete] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [importKey, setImportKey] = useState(0);
  const backupDialogRef = useRef<HTMLDialogElement>(null);
  const restoreDialogRef = useRef<HTMLDialogElement>(null);
  const eraseDialogRef = useRef<HTMLDialogElement>(null);
  const copy =
    lang === "fil"
      ? {
          backupTitle: "Gumawa ng backup?",
          backupText:
            "Magda-download ng file na may catch details, fishing trips, optional na spot label, at photos. Ingatan ito dahil pribado ang laman.",
          backupCancel: "Huwag muna",
          backupConfirm: "I-download ang backup",
          restoreTitle: "I-restore ang backup?",
          restoreText:
            "Kasama sa file ang pribadong catch entries, fishing trips, photos, at optional na spot label. Sa empty journal lang puwedeng mag-restore; hindi nito ihahalo o papalitan ang laman.",
          restoreCancel: "Huwag muna",
          restoreConfirm: "I-restore ang file",
          backupSuccess:
            "Nagawa ang backup file sa device mo. Ingatan ito dahil may pribadong catch details, fishing trips, at photos.",
          restoreSuccess: (count: number) =>
            `${count} ${count === 1 ? "fishing record" : "fishing records"} ang na-restore sa device na ito.`,
          eraseTitle: "Burahin ang lahat ng Bangwit data?",
          eraseText:
            "Permanenteng mabubura ang catch logs, fishing trips, photos, preferences, at policy acknowledgment na naka-save ng Bangwit sa browser na ito. Hindi na ito maibabalik.",
          eraseCancel: "Panatilihin ang data",
          eraseConfirm: "Burahin ang data",
          eraseSuccess: "Nabura ang local Bangwit data. Babalik sa simula…",
          close: "Isara",
          saving: "Sandali…",
        }
      : {
          backupTitle: "Create a backup?",
          backupText:
            "This downloads a file with catch details, fishing trips, optional spot labels, and photos. Keep it safe because it contains private information.",
          backupCancel: "Cancel",
          backupConfirm: "Download backup",
          restoreTitle: "Restore this backup?",
          restoreText:
            "The file includes private catch entries, fishing trips, photos, and optional spot labels. Restore works only when this journal is empty; it will not merge with or replace existing records.",
          restoreCancel: "Cancel",
          restoreConfirm: "Restore backup",
          backupSuccess:
            "Backup file downloaded to this device. Keep it safe; it contains private catch details, fishing trips, and photos.",
          restoreSuccess: (count: number) =>
            `${count} ${count === 1 ? "fishing record" : "fishing records"} restored on this device.`,
          eraseTitle: "Erase all Bangwit data?",
          eraseText:
            "This permanently removes catch logs, fishing trips, photos, preferences, and policy acknowledgments stored by Bangwit in this browser. It cannot be undone.",
          eraseCancel: "Keep my data",
          eraseConfirm: "Erase data",
          eraseSuccess: "Local Bangwit data erased. Returning to the start…",
          close: "Close",
          saving: "Working…",
        };

  const refreshJournal = useCallback(async () => {
    try {
      setJournal(await readJournalSize());
    } catch {
      setJournal(null);
    }
  }, []);
  useEffect(() => {
    void refreshJournal();
  }, [refreshJournal]);

  useEffect(() => {
    const dialog = backupDialogRef.current;
    if (!dialog) return;
    if (backupOpen && !dialog.open) dialog.showModal();
    else if (!backupOpen && dialog.open) dialog.close();
  }, [backupOpen]);

  useEffect(() => {
    const dialog = restoreDialogRef.current;
    if (!dialog) return;
    if (restoreFile && !dialog.open) dialog.showModal();
    else if (!restoreFile && dialog.open) dialog.close();
  }, [restoreFile]);

  useEffect(() => {
    const dialog = eraseDialogRef.current;
    if (!dialog) return;
    if (eraseOpen && !dialog.open) dialog.showModal();
    else if (!eraseOpen && dialog.open) dialog.close();
  }, [eraseOpen]);

  async function downloadBackup() {
    setBusy(true);
    setFeedback("");
    try {
      const startedAt = new Date().toISOString();
      const content = await exportCatchBackup();
      const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `bangwit-catches-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      try {
        localStorage.setItem(LAST_BACKUP_KEY, startedAt);
      } catch {
        /* The file is still saved; only the reminder cannot be updated. */
      }
      await refreshJournal();
      setFeedback(copy.backupSuccess);
      showMessage(copy.backupSuccess);
      setBackupOpen(false);
    } catch (error) {
      const message =
        lang === "fil"
          ? error instanceof Error
            ? error.message
            : "Hindi nagawa ang backup."
          : "Failed to create backup.";
      setFeedback(message);
      showMessage(message);
    } finally {
      setBusy(false);
    }
  }

  async function importBackup() {
    if (!restoreFile || busy) return;
    setBusy(true);
    setFeedback("");
    try {
      const restored = await restoreCatchBackup(restoreFile);
      try {
        // The restored file is itself a backup of everything in the journal now.
        localStorage.setItem(LAST_BACKUP_KEY, new Date().toISOString());
      } catch {
        /* The journal is restored; only the reminder cannot be updated. */
      }
      const message = copy.restoreSuccess(restored);
      setFeedback(message);
      showMessage(message);
      setRestoreFile(null);
      setImportKey((value) => value + 1);
      await refreshJournal();
    } catch (error) {
      const message =
        lang === "fil"
          ? error instanceof Error
            ? error.message
            : "Hindi na-restore ang backup."
          : error instanceof JournalNotEmptyError
            ? "Your journal already has entries, so nothing was restored. Download a backup of it first."
            : "This file could not be restored. Choose a Bangwit backup file.";
      setFeedback(message);
      showMessage(message);
      setRestoreFile(null);
      setImportKey((value) => value + 1);
    } finally {
      setBusy(false);
    }
  }

  async function eraseLocalData() {
    if (busy) return;
    setBusy(true);
    setFeedback("");
    try {
      await clearLocalFishingData();
      for (const key of [
        "bangwit.policy.2026-09-prototype",
        "bangwit.profile",
        "bangwit.onboarding.seen",
        "bangwit.tour.done",
        "bangwit.theme",
        "bangwit.lang",
        "bangwit.sidebar",
        LAST_BACKUP_KEY,
        PUBLIC_ADVISORY_CACHE_KEY,
        MARINE_ACTIVITY_CACHE_KEY,
      ]) {
        localStorage.removeItem(key);
      }
      setEraseComplete(true);
      setFeedback(copy.eraseSuccess);
      showMessage(copy.eraseSuccess);
      window.setTimeout(() => window.location.assign("/"), 1400);
    } catch (error) {
      const message =
        lang === "fil"
          ? error instanceof Error
            ? error.message
            : "Hindi nabura ang local data."
          : "Failed to erase local data.";
      setFeedback(message);
      showMessage(message);
      setBusy(false);
    }
  }

  const locked = busy || eraseComplete;

  return (
    <main className="ui-page settings-page">
      <header className="settings-header">
        <Link href="/catches" aria-label={dict.journal.backToJournal} className="settings-back">
          <ChevronLeft aria-hidden="true" size={24} strokeWidth={1.75} />
        </Link>
        <h1>{dict.settings.title}</h1>
      </header>

      {feedback && (
        <p className="settings-feedback" role="status">
          {feedback}
        </p>
      )}

      <section className="settings-section" aria-labelledby="settings-backup-heading" aria-busy={busy}>
        <h2 id="settings-backup-heading">{text.backup}</h2>
        <div>
          <p>{text.backupWhy}</p>
          {journal && <BackupStatus journal={journal} />}
          <div className="settings-actions">
            <button
              type="button"
              className="ui-button"
              disabled={locked}
              onClick={() => {
                setFeedback("");
                setBackupOpen(true);
              }}
            >
              <Download aria-hidden="true" size={20} strokeWidth={1.75} />
              {dict.settings.downloadBackupBtn}
            </button>
            <label className="ui-button ui-button--secondary settings-file-button" data-disabled={locked || undefined}>
              <Upload aria-hidden="true" size={20} strokeWidth={1.75} />
              {dict.settings.restoreBackupBtn}
              <input
                key={importKey}
                type="file"
                accept="application/json,.json"
                disabled={locked}
                onChange={(event) => {
                  setFeedback("");
                  setRestoreFile(event.currentTarget.files?.[0] ?? null);
                  event.currentTarget.value = "";
                }}
                className="sr-only"
              />
            </label>
          </div>
          <p className="settings-hint">{text.restoreRule}</p>
        </div>
      </section>

      <section className="settings-section" aria-labelledby="settings-app-heading">
        <h2 id="settings-app-heading">{dict.common.appName}</h2>
        <div className="settings-rows">
          <div className="settings-row">
            <span>{dict.common.language}</span>
            <DropdownSelect
              id="settings-language"
              label={dict.common.language}
              value={lang}
              options={[
                { value: "fil", label: "Filipino", icon: Globe2 },
                { value: "en", label: "English", icon: Globe2 },
              ]}
              onValueChange={(value) => setLang(value === "en" ? "en" : "fil")}
            />
          </div>
          <div className="settings-row">
            <span>{dict.common.theme}</span>
            <DropdownSelect
              id="settings-theme"
              label={dict.common.theme}
              value={themeChoice}
              options={[
                { value: "system", label: text.followDevice, icon: MonitorSmartphone },
                { value: "light", label: dict.common.light, icon: Sun },
                { value: "dark", label: dict.common.dark, icon: Moon },
              ]}
              onValueChange={(value) => setThemeChoice(value as ThemeChoice)}
            />
          </div>
          <button type="button" className="settings-row" aria-haspopup="dialog" disabled={locked} onClick={openProfile}>
            <span>
              {dict.settings.profileTag}
              <small>
                {profile
                  ? `${getFisherTypeLabel(profile.type, lang)} · ${getPreferredWaterLabel(profile.water, lang)}`
                  : dict.settings.profileUnset}
              </small>
            </span>
            <ChevronRight aria-hidden="true" size={20} strokeWidth={1.75} />
          </button>
          <button type="button" className="settings-row" disabled={locked} onClick={startTour}>
            <span>{text.tour}</span>
            <ChevronRight aria-hidden="true" size={20} strokeWidth={1.75} />
          </button>
          <Link href="/policies" className="settings-row">
            <span>{dict.policy.title}</span>
            <ChevronRight aria-hidden="true" size={20} strokeWidth={1.75} />
          </Link>
        </div>
      </section>

      <button
        type="button"
        className="settings-danger-button"
        disabled={locked}
        onClick={() => {
          setFeedback("");
          setEraseOpen(true);
        }}
      >
        <Trash2 aria-hidden="true" size={20} strokeWidth={1.75} />
        {dict.settings.eraseBtn}
      </button>

      <dialog
        ref={backupDialogRef}
        className="settings-confirm-dialog"
        aria-labelledby="settings-backup-title"
        aria-describedby="settings-backup-description"
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        onClose={() => setBackupOpen(false)}
      >
        <div className="settings-dialog-content">
          <header>
            <span className="settings-dialog-icon">
              <Database aria-hidden="true" size={19} />
            </span>
            <button type="button" aria-label={copy.close} onClick={() => setBackupOpen(false)} disabled={busy}>
              <X aria-hidden="true" size={18} />
            </button>
          </header>
          <h2 id="settings-backup-title">{copy.backupTitle}</h2>
          <p id="settings-backup-description">{copy.backupText}</p>
          {feedback && (
            <p className="settings-dialog-feedback" role="alert">
              {feedback}
            </p>
          )}
          <div className="settings-dialog-actions">
            <button
              type="button"
              className="ui-button ui-button--secondary"
              onClick={() => setBackupOpen(false)}
              disabled={busy}
            >
              {copy.backupCancel}
            </button>
            <button type="button" className="ui-button" onClick={() => void downloadBackup()} disabled={busy}>
              {busy && <LoaderCircle className="settings-spinner" aria-hidden="true" size={15} />}
              {busy ? copy.saving : copy.backupConfirm}
            </button>
          </div>
        </div>
      </dialog>

      <dialog
        ref={restoreDialogRef}
        className="settings-confirm-dialog"
        aria-labelledby="settings-restore-title"
        aria-describedby="settings-restore-description"
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        onClose={() => setRestoreFile(null)}
      >
        <div className="settings-dialog-content">
          <header>
            <span className="settings-dialog-icon">
              <Database aria-hidden="true" size={19} />
            </span>
            <button type="button" aria-label={copy.close} onClick={() => setRestoreFile(null)} disabled={busy}>
              <X aria-hidden="true" size={18} />
            </button>
          </header>
          <h2 id="settings-restore-title">{copy.restoreTitle}</h2>
          <p id="settings-restore-description">{copy.restoreText}</p>
          {restoreFile && <p className="settings-dialog-filename">{restoreFile.name}</p>}
          {feedback && (
            <p className="settings-dialog-feedback" role="alert">
              {feedback}
            </p>
          )}
          <div className="settings-dialog-actions">
            <button
              type="button"
              className="ui-button ui-button--secondary"
              onClick={() => setRestoreFile(null)}
              disabled={busy}
            >
              {copy.restoreCancel}
            </button>
            <button
              type="button"
              className="ui-button"
              onClick={() => void importBackup()}
              disabled={busy || !restoreFile}
            >
              {busy && <LoaderCircle className="settings-spinner" aria-hidden="true" size={15} />}
              {busy ? copy.saving : copy.restoreConfirm}
            </button>
          </div>
        </div>
      </dialog>

      <dialog
        ref={eraseDialogRef}
        className="settings-confirm-dialog settings-confirm-dialog--danger"
        aria-labelledby="settings-erase-title"
        aria-describedby="settings-erase-description"
        onCancel={(event) => {
          if (busy || eraseComplete) event.preventDefault();
        }}
        onClose={() => {
          if (!eraseComplete) setEraseOpen(false);
        }}
      >
        <div className="settings-dialog-content">
          <header>
            <span className="settings-dialog-icon">
              <Trash2 aria-hidden="true" size={19} />
            </span>
            {!eraseComplete && (
              <button type="button" aria-label={copy.close} onClick={() => setEraseOpen(false)} disabled={busy}>
                <X aria-hidden="true" size={18} />
              </button>
            )}
          </header>
          <h2 id="settings-erase-title">{eraseComplete ? dict.settings.eraseDone : copy.eraseTitle}</h2>
          <p id="settings-erase-description">{eraseComplete ? copy.eraseSuccess : copy.eraseText}</p>
          {feedback && !eraseComplete && (
            <p className="settings-dialog-feedback" role="alert">
              {feedback}
            </p>
          )}
          {!eraseComplete && (
            <div className="settings-dialog-actions">
              <button
                type="button"
                className="ui-button ui-button--secondary"
                onClick={() => setEraseOpen(false)}
                disabled={busy}
              >
                {copy.eraseCancel}
              </button>
              <button
                type="button"
                className="settings-danger-button"
                onClick={() => void eraseLocalData()}
                disabled={busy}
              >
                {busy ? (
                  <LoaderCircle className="settings-spinner" aria-hidden="true" size={15} />
                ) : (
                  <Trash2 aria-hidden="true" size={15} />
                )}
                {busy ? copy.saving : copy.eraseConfirm}
              </button>
            </div>
          )}
        </div>
      </dialog>
    </main>
  );
}

function BackupStatus({ journal }: { journal: JournalSize }) {
  const { dict, lang } = useBangwit();
  const text = dict.settingsPage;
  if (journal.catches + journal.trips === 0) return <p className="settings-backup-status">{text.nothingToBackup}</p>;
  const date =
    journal.lastBackup &&
    new Intl.DateTimeFormat(lang === "fil" ? "fil-PH" : "en-US", { dateStyle: "long" }).format(
      new Date(journal.lastBackup),
    );
  const due = !date || journal.newSince > 0;
  return (
    <p className="settings-backup-status" data-due={due || undefined}>
      {due ? (
        <Clock3 aria-hidden="true" size={18} strokeWidth={1.75} />
      ) : (
        <CircleCheck aria-hidden="true" size={18} strokeWidth={1.75} />
      )}
      {date
        ? [text.lastBackup(date), journal.newSince > 0 && text.newSince(journal.newSince)].filter(Boolean).join(" · ")
        : text.noBackup(`${dict.journal.catches(journal.catches)}, ${dict.journal.trips(journal.trips)}`)}
    </p>
  );
}
