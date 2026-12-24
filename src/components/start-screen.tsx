"use client";

import { LockKeyhole, TriangleAlert } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { Dictionary, Language } from "@/i18n/types";
import "./start-screen.css";

type StartScreenProps = {
  dict: Dictionary;
  lang: Language;
  setLang: (lang: Language) => void;
  onAccept: () => void;
};

/** First use: what the journal keeps, what it cannot tell you, and the notices to agree to. */
export function StartScreen({ dict, lang, setLang, onAccept }: StartScreenProps) {
  const [checked, setChecked] = useState(false);
  const copy = dict.start;

  return (
    <section
      data-bangwit-dialog
      role="dialog"
      aria-modal="true"
      aria-labelledby="startTitle"
      aria-describedby="startIntro"
      className="start-screen"
    >
      <fieldset className="start-language">
        <legend className="sr-only">{dict.policy.selectLanguage}</legend>
        {(["fil", "en"] as const).map((value) => (
          <button key={value} type="button" lang={value} aria-pressed={lang === value} onClick={() => setLang(value)}>
            {value === "fil" ? "Filipino" : "English"}
          </button>
        ))}
      </fieldset>
      <div className="start-story">
        <Image src="/assets/bilog.png" width={176} height={176} unoptimized alt="" className="start-bilog" />
        <h1 id="startTitle" tabIndex={-1} data-initial-focus>
          {copy.headline}
        </h1>
        <p id="startIntro">{copy.intro}</p>
      </div>
      <div className="start-terms">
        <h2>{copy.heading}</h2>
        <ul>
          <li>
            <LockKeyhole aria-hidden="true" size={20} strokeWidth={1.75} />
            <div>
              <strong>{copy.deviceTitle}</strong>
              <p>{copy.deviceText}</p>
            </div>
          </li>
          <li>
            <TriangleAlert aria-hidden="true" size={20} strokeWidth={1.75} />
            <div>
              <strong>{copy.adviceTitle}</strong>
              <p>{copy.adviceText}</p>
            </div>
          </li>
        </ul>
        <div className="start-agree">
          <Link href="/policies">{copy.readNotices}</Link>
          <label>
            <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />
            {copy.agree}
          </label>
          <button type="button" className="ui-button" disabled={!checked} onClick={onAccept}>
            {dict.policy.agreeBtn}
          </button>
        </div>
      </div>
    </section>
  );
}
