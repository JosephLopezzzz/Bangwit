"use client";

import { BriefcaseBusiness, Compass, Droplets, Fish, Users, Waves } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { DropdownSelect } from "@/components/dropdown-select";
import { StartScreen } from "@/components/start-screen";
import { CAVITE_AREAS } from "@/data/cavite-areas";
import { DEFAULT_PROVINCE_ID, PHILIPPINE_PROVINCES, type ProvinceId } from "@/data/phl-provinces";
import { getBrowserPreferredLanguage } from "@/i18n/browser-language";
import { enDictionary } from "@/i18n/dictionaries/en";
import { filDictionary } from "@/i18n/dictionaries/fil";
import type { Dictionary, Language } from "@/i18n/types";
import type { FisherProfile } from "@/types/catch";

const POLICY_KEY = "bangwit.policy.2026-09-prototype";
const POLICY_VERSION = "prototype-6";
const PROFILE_KEY = "bangwit.profile";
const TOUR_KEY = "bangwit.tour.done";
const THEME_KEY = "bangwit.theme";
const LANG_KEY = "bangwit.lang";
const TOUR_PATH_TARGETS = [
  { path: "/", target: "#areaPicker" },
  { path: "/species", target: "#fish-guide-picker" },
  { path: "/catches", target: "#journal-entries" },
  { path: "/my-species", target: "#journal-tabs" },
];

type ColorTheme = "light" | "dark";
export type ThemeChoice = ColorTheme | "system";
type NativeViewTransition = { finished: Promise<void> };

type BangwitContextValue = {
  selectedArea: string;
  setSelectedArea: (area: string) => void;
  selectedProvince: ProvinceId;
  setSelectedProvince: (province: string) => void;
  themeChoice: ThemeChoice;
  setThemeChoice: (choice: ThemeChoice) => void;
  lang: Language;
  setLang: (lang: Language) => void;
  dict: Dictionary;
  profile: FisherProfile | null;
  openProfile: () => void;
  showMessage: (message: string) => void;
  startTour: () => void;
};

const BangwitContext = createContext<BangwitContextValue | null>(null);

export function useBangwit() {
  const context = useContext(BangwitContext);
  if (!context) throw new Error("useBangwit must be used inside BangwitProvider.");
  return context;
}

function readProfile(): FisherProfile | null {
  try {
    const value = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null") as Partial<FisherProfile> | null;
    if (
      value &&
      ["exploring", "angler", "livelihood", "both"].includes(value.type ?? "") &&
      ["any", "saltwater", "freshwater", "brackish"].includes(value.water ?? "")
    ) {
      return value as FisherProfile;
    }
  } catch {
    /* Keep first use available when preferences are missing or unreadable. */
  }
  return null;
}

function hasCurrentPolicyAcceptance(): boolean {
  try {
    const acknowledgment = JSON.parse(localStorage.getItem(POLICY_KEY) || "null") as { version?: string } | null;
    return acknowledgment?.version === POLICY_VERSION;
  } catch {
    return false;
  }
}

export function BangwitProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const isPolicyPage = pathname === "/policies" || pathname === "/terms" || pathname === "/privacy";
  const [ready, setReady] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [profile, setProfile] = useState<FisherProfile | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [fisherType, setFisherType] = useState<FisherProfile["type"]>("exploring");
  const [preferredWater, setPreferredWater] = useState<FisherProfile["water"]>("any");
  const [selectedArea, setSelectedAreaState] = useState(CAVITE_AREAS[0]);
  const [selectedProvince, setSelectedProvinceState] = useState<ProvinceId>(DEFAULT_PROVINCE_ID);
  const [themeChoice, setThemeChoiceState] = useState<ThemeChoice>("system");
  const [lang, setLangState] = useState<Language>("fil");
  const themeRef = useRef<ColorTheme>("light");
  const themeTransitionRef = useRef(0);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [message, setMessage] = useState("");

  const dict = useMemo(() => (lang === "en" ? enDictionary : filDictionary), [lang]);

  useEffect(() => {
    const initialTheme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    themeRef.current = initialTheme;
    try {
      const storedTheme = localStorage.getItem(THEME_KEY);
      if (storedTheme === "light" || storedTheme === "dark") setThemeChoiceState(storedTheme);
    } catch {
      /* Follow the device when local preferences are unavailable. */
    }

    let savedLang = getBrowserPreferredLanguage(
      navigator.languages?.length ? navigator.languages : [navigator.language],
    );
    try {
      const stored = localStorage.getItem(LANG_KEY);
      if (stored === "en" || stored === "fil") savedLang = stored;
    } catch {
      /* Keep the browser language when local preferences are unavailable. */
    }
    setLangState(savedLang);
    document.documentElement.lang = savedLang;
    document.documentElement.dataset.lang = savedLang;

    const didAccept = hasCurrentPolicyAcceptance();
    setProfile(readProfile());
    setAccepted(didAccept);
    setReady(true);
  }, []);

  const setLang = useCallback((nextLang: Language) => {
    setLangState(nextLang);
    document.documentElement.lang = nextLang;
    document.documentElement.dataset.lang = nextLang;
    try {
      localStorage.setItem(LANG_KEY, nextLang);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 3800);
    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (!ready || (accepted ? !profileOpen : isPolicyPage)) return;
    const dialog = document.querySelector<HTMLElement>("[data-bangwit-dialog]");
    if (!dialog) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const shell = document.querySelector<HTMLElement>(".app-shell");
    const previousInert = shell?.inert ?? false;
    const previousOverflow = document.body.style.overflow;
    if (shell) shell.inert = true;
    document.body.style.overflow = "hidden";
    const focusable = () =>
      Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'summary, a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);
    dialog.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    function keepFocusInside(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        return;
      }
      if (event.key !== "Tab") return;
      const elements = focusable();
      if (elements.length === 0) {
        event.preventDefault();
        return;
      }
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (!dialog?.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", keepFocusInside);
    return () => {
      document.removeEventListener("keydown", keepFocusInside);
      if (shell) shell.inert = previousInert;
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [accepted, isPolicyPage, profileOpen, ready]);

  useEffect(() => {
    if (tourStep === null) return;
    const stepTarget = TOUR_PATH_TARGETS[tourStep];
    if (pathname !== stepTarget.path) {
      router.push(stepTarget.path);
      return;
    }
    const target = document.querySelector<HTMLElement>(stepTarget.target);
    if (!target) return;
    target.classList.add("tour-spotlight");
    target.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      block: "center",
    });
    return () => target.classList.remove("tour-spotlight");
  }, [pathname, router, tourStep]);

  const setSelectedArea = useCallback((area: string) => {
    if (CAVITE_AREAS.includes(area)) setSelectedAreaState(area);
  }, []);

  const setSelectedProvince = useCallback((province: string) => {
    if (PHILIPPINE_PROVINCES.some(({ id }) => id === province)) {
      setSelectedProvinceState(province as ProvinceId);
    }
  }, []);

  const openProfile = useCallback(() => {
    setFisherType(profile?.type ?? "exploring");
    setPreferredWater(profile?.water ?? "any");
    setProfileOpen(true);
  }, [profile]);

  const startTour = useCallback(() => setTourStep(0), []);

  const setThemeChoice = useCallback(
    (choice: ThemeChoice) => {
      const nextTheme =
        choice === "system" ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : choice;
      const root = document.documentElement;
      const unchanged = themeRef.current === nextTheme;
      themeRef.current = nextTheme;

      const commitTheme = () => {
        root.dataset.theme = nextTheme;
        let storageError = false;
        try {
          if (choice === "system") localStorage.removeItem(THEME_KEY);
          else localStorage.setItem(THEME_KEY, choice);
        } catch {
          storageError = true;
        }
        flushSync(() => {
          setThemeChoiceState(choice);
          if (storageError) {
            setMessage(
              lang === "fil"
                ? "Hindi na-save ang theme preference. Maaaring sumunod ito sa device sa susunod na bukas."
                : "Could not save theme preference.",
            );
          }
        });
      };

      const startViewTransition = (
        document as Document & {
          startViewTransition?: (updateCallback: () => void) => NativeViewTransition;
        }
      ).startViewTransition;
      const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      const supportsWave =
        typeof CSS !== "undefined" && CSS.supports("clip-path", "polygon(0 100%, 100% 100%, 100% 0%)");

      if (unchanged || !startViewTransition || reduceMotion || !supportsWave) {
        root.removeAttribute("data-theme-transition");
        commitTheme();
        return;
      }

      root.dataset.themeTransition = nextTheme === "dark" ? "rise" : "recede";
      const transitionId = ++themeTransitionRef.current;
      const clearTransitionDirection = () => {
        if (transitionId === themeTransitionRef.current) root.removeAttribute("data-theme-transition");
      };

      try {
        const transition = startViewTransition.call(document, commitTheme);
        void transition.finished.then(clearTransitionDirection, clearTransitionDirection);
      } catch {
        clearTransitionDirection();
        commitTheme();
      }
    },
    [lang],
  );

  useEffect(() => {
    if (themeChoice !== "system") return;
    const device = window.matchMedia("(prefers-color-scheme: dark)");
    const followDevice = () => {
      themeRef.current = device.matches ? "dark" : "light";
      document.documentElement.dataset.theme = themeRef.current;
    };
    device.addEventListener("change", followDevice);
    return () => device.removeEventListener("change", followDevice);
  }, [themeChoice]);

  const contextValue = useMemo(
    () => ({
      selectedArea,
      setSelectedArea,
      selectedProvince,
      setSelectedProvince,
      themeChoice,
      setThemeChoice,
      lang,
      setLang,
      dict,
      profile,
      openProfile,
      showMessage: setMessage,
      startTour,
    }),
    [
      selectedArea,
      setSelectedArea,
      selectedProvince,
      setSelectedProvince,
      themeChoice,
      setThemeChoice,
      lang,
      setLang,
      dict,
      profile,
      openProfile,
      startTour,
    ],
  );

  function acceptPolicies() {
    try {
      localStorage.setItem(
        POLICY_KEY,
        JSON.stringify({ acceptedAt: new Date().toISOString(), version: POLICY_VERSION }),
      );
      setAccepted(true);
      if (pathname === "/") router.replace("/catches");
    } catch {
      setMessage(
        lang === "fil"
          ? "Hindi ma-save ang pag-acknowledge. Tingnan ang browser storage settings at subukan ulit."
          : "Could not save policy agreement.",
      );
    }
  }

  function finishProfile(save: boolean) {
    if (save) {
      const next = { type: fisherType, water: preferredWater } satisfies FisherProfile;
      try {
        localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
        setProfile(next);
      } catch {
        setMessage(
          lang === "fil"
            ? "Hindi na-save ang preferences; maaari mo pa ring gamitin ang app."
            : "Could not save preferences.",
        );
      }
    }
    setProfileOpen(false);
  }

  function closeTour(markDone: boolean) {
    setTourStep(null);
    if (markDone) {
      try {
        localStorage.setItem(TOUR_KEY, "yes");
      } catch {
        /* The tour remains available from Help. */
      }
    }
  }

  function advanceTour(direction: -1 | 1) {
    if (tourStep === null) return;
    const next = tourStep + direction;
    if (next < 0) return;
    if (next >= TOUR_PATH_TARGETS.length) closeTour(true);
    else setTourStep(next);
  }

  const preferenceFields = profileOpen && (
    <>
      <label className="ui-field-label mt-4 block" htmlFor="fisherType">
        {dict.onboarding.fisherTypeLabel}
      </label>
      <DropdownSelect
        initialFocus
        id="fisherType"
        label={dict.onboarding.fisherTypeLabel}
        value={fisherType}
        onValueChange={(value) => setFisherType(value as FisherProfile["type"])}
        className="mt-2"
        options={[
          { value: "exploring", label: dict.onboarding.types.exploring, icon: Compass },
          { value: "angler", label: dict.onboarding.types.angler, icon: Fish },
          { value: "livelihood", label: dict.onboarding.types.livelihood, icon: BriefcaseBusiness },
          { value: "both", label: dict.onboarding.types.both, icon: Users },
        ]}
      />
      <label className="ui-field-label mt-3 block" htmlFor="preferredWater">
        {dict.onboarding.preferredWaterLabel}
      </label>
      <DropdownSelect
        id="preferredWater"
        label={dict.onboarding.preferredWaterLabel}
        value={preferredWater}
        onValueChange={(value) => setPreferredWater(value as FisherProfile["water"])}
        className="mt-2"
        options={[
          { value: "any", label: dict.onboarding.waters.any, icon: Waves },
          { value: "saltwater", label: dict.onboarding.waters.saltwater, icon: Waves },
          { value: "freshwater", label: dict.onboarding.waters.freshwater, icon: Droplets },
          { value: "brackish", label: dict.onboarding.waters.brackish, icon: Waves },
        ]}
      />
    </>
  );

  return (
    <BangwitContext.Provider value={contextValue}>
      {children}
      {ready && !accepted && !isPolicyPage && (
        <StartScreen dict={dict} lang={lang} setLang={setLang} onAccept={acceptPolicies} />
      )}

      {ready && accepted && profileOpen && (
        <div className="app-dialog-scrim fixed inset-0 z-50 grid place-items-center overflow-y-auto p-4 backdrop-blur-sm">
          <section
            data-bangwit-dialog
            role="dialog"
            aria-modal="true"
            aria-labelledby="profileTitle"
            onKeyDown={(event) => {
              if (event.key !== "Escape" || event.defaultPrevented) return;
              event.preventDefault();
              event.stopPropagation();
              finishProfile(false);
            }}
            className="ui-dialog my-auto max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto"
          >
            <h2 id="profileTitle" className="ui-section-title">
              {dict.settings.profileTag}
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted">{dict.onboarding.desc}</p>
            {preferenceFields}
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" className="ui-button" onClick={() => finishProfile(true)}>
                {dict.onboarding.saveBtn}
              </button>
              <button type="button" className="ui-button ui-button--secondary" onClick={() => finishProfile(false)}>
                {dict.onboarding.closeBtn}
              </button>
            </div>
          </section>
        </div>
      )}

      {tourStep !== null && accepted && !profileOpen && (
        <section
          role="dialog"
          aria-modal="false"
          aria-labelledby="tourTitle"
          aria-describedby="tourText"
          className="ui-dialog app-tour fixed inset-x-4 z-50 mx-auto max-w-xl"
        >
          <div className="flex items-center justify-between text-sm font-semibold text-teal">
            <span>{dict.tour.header}</span>
            <span>
              {tourStep + 1} / {TOUR_PATH_TARGETS.length}
            </span>
          </div>
          <h2 id="tourTitle" className="ui-section-title mt-3">
            {dict.tour.steps[tourStep]?.title}
          </h2>
          <p id="tourText" className="mt-2 text-sm leading-6 text-muted">
            {dict.tour.steps[tourStep]?.text}
          </p>
          <div className="mt-4 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={tourStep === 0}
              onClick={() => advanceTour(-1)}
              className="ui-button ui-button--secondary"
            >
              {dict.common.back}
            </button>
            <button type="button" onClick={() => closeTour(true)} className="ui-button ui-button--secondary">
              {dict.onboarding.endTour}
            </button>
            <button type="button" onClick={() => advanceTour(1)} className="ui-button">
              {tourStep === TOUR_PATH_TARGETS.length - 1 ? dict.common.done : dict.common.next}
            </button>
          </div>
        </section>
      )}

      {message && (
        <div
          role="status"
          aria-live="polite"
          className="app-status-message fixed left-1/2 z-[60] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 rounded-xl px-4 py-3 text-center text-sm font-semibold shadow-xl"
        >
          {message}
        </div>
      )}
    </BangwitContext.Provider>
  );
}
