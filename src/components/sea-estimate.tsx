"use client";

import { RefreshCw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useBangwit } from "@/components/bangwit-provider";
import {
  type ActivityEventKind,
  fetchMarineActivityForecast,
  isMarineActivityForecast,
  MARINE_ACTIVITY_CACHE_KEY,
  type MarineActivityForecast,
} from "@/lib/fish-activity";

type ActivityWindow = { start: number; end: number; cues: ActivityEventKind[] };

const FRESH_FORECAST_MS = 60 * 60 * 1000;

function parseManilaTime(value: string) {
  return new Date(/(?:Z|[+-]\d{2}:\d{2})$/u.test(value) ? value : `${value}+08:00`).getTime();
}

function formatManilaTime(value: string | number, lang: "en" | "fil", options: Intl.DateTimeFormatOptions = {}) {
  const date = typeof value === "number" ? new Date(value) : new Date(parseManilaTime(value));
  return new Intl.DateTimeFormat(lang === "fil" ? "fil-PH" : "en-PH", {
    timeZone: "Asia/Manila",
    hour: "numeric",
    minute: "2-digit",
    ...options,
  }).format(date);
}

function readForecastCache(): MarineActivityForecast | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(MARINE_ACTIVITY_CACHE_KEY) ?? "null");
    return isMarineActivityForecast(value) ? value : null;
  } catch {
    return null;
  }
}

function getActivityWindows(forecast: MarineActivityForecast | null, now: number): ActivityWindow[] {
  if (!forecast) return [];
  const windows = forecast.events
    .map((event) => {
      const eventTime = parseManilaTime(event.time);
      return { start: eventTime - 30 * 60 * 1000, end: eventTime + 30 * 60 * 1000, cues: [event.kind] };
    })
    .filter((window) => window.end >= now)
    .sort((a, b) => a.start - b.start);

  const merged: ActivityWindow[] = [];
  for (const window of windows) {
    const previous = merged.at(-1);
    if (previous && window.start <= previous.end + 5 * 60 * 1000) {
      previous.end = Math.max(previous.end, window.end);
      previous.cues = [...new Set([...previous.cues, ...window.cues])];
    } else {
      merged.push({ ...window });
    }
  }
  return merged.slice(0, 4);
}

function getCurrentMarinePoint(forecast: MarineActivityForecast | null, now: number) {
  if (!forecast?.hourly.length) return null;
  return forecast.hourly.find((point) => Math.abs(parseManilaTime(point.time) - now) <= 30 * 60 * 1000) ?? null;
}

function getSeaLevelTrend(
  forecast: MarineActivityForecast | null,
  now: number,
): "rising" | "falling" | "steady" | null {
  const points =
    forecast?.hourly.filter((point): point is typeof point & { seaLevel: number } => point.seaLevel !== null) ?? [];
  const startIndex = points.findIndex((point) => Math.abs(parseManilaTime(point.time) - now) <= 30 * 60 * 1000);
  if (startIndex < 0) return null;
  const start = points[startIndex];
  const end = points.find((point) => parseManilaTime(point.time) === parseManilaTime(start.time) + 3 * 60 * 60 * 1000);
  if (!end) return null;
  const delta = end.seaLevel - points[startIndex].seaLevel;
  if (delta > 0.03) return "rising";
  if (delta < -0.03) return "falling";
  return "steady";
}

/** Model estimates for one fixed point in Manila Bay, whatever province is chosen on the map. */
export function SeaEstimate() {
  const { dict, lang } = useBangwit();
  const copy = dict.fishActivity;
  const [forecast, setForecast] = useState<MarineActivityForecast | null>(null);
  const [forecastStatus, setForecastStatus] = useState<"loading" | "ready" | "error">("loading");
  const [forecastIsStale, setForecastIsStale] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const ageMinutes = forecast ? Math.max(0, Math.floor((now - Date.parse(forecast.fetchedAt)) / 60000)) : 0;
  const stale = forecastIsStale || ageMinutes >= FRESH_FORECAST_MS / 60000;
  const savedAge = new Intl.RelativeTimeFormat(lang === "fil" ? "fil-PH" : "en-PH", { numeric: "auto" }).format(
    ageMinutes >= 60 ? -Math.floor(ageMinutes / 60) : -ageMinutes,
    ageMinutes >= 60 ? "hour" : "minute",
  );
  const windows = useMemo(() => getActivityWindows(forecast, now), [forecast, now]);
  const point = useMemo(() => getCurrentMarinePoint(forecast, now), [forecast, now]);
  const trend = useMemo(() => getSeaLevelTrend(forecast, now), [forecast, now]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const cached = readForecastCache();
    if (cached) {
      setForecast(cached);
      setForecastStatus("ready");
      setForecastIsStale(Date.now() - new Date(cached.fetchedAt).getTime() > FRESH_FORECAST_MS);
    } else {
      setForecast(null);
      setForecastStatus("loading");
      setForecastIsStale(false);
    }
    if (cached && Date.now() - new Date(cached.fetchedAt).getTime() <= FRESH_FORECAST_MS && refreshKey === 0) {
      setRefreshing(false);
      return () => controller.abort();
    }
    setRefreshing(true);
    void fetchMarineActivityForecast(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setNow(Date.now());
        setForecast(data);
        setForecastStatus("ready");
        setForecastIsStale(false);
        try {
          localStorage.setItem(MARINE_ACTIVITY_CACHE_KEY, JSON.stringify(data));
        } catch {
          // A successful live forecast remains usable when local storage is unavailable.
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        if (cached) {
          setForecastIsStale(true);
          setForecastStatus("ready");
        } else {
          setForecastStatus("error");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setRefreshing(false);
      });
    return () => controller.abort();
  }, [refreshKey]);

  return (
    <section className="explore-section" aria-labelledby="sea-heading" aria-busy={refreshing}>
      <div className="explore-section-heading">
        <h2 id="sea-heading">{dict.explore.seaTitle}</h2>
        <button
          type="button"
          className="ui-button ui-button--quiet ui-button--icon"
          aria-label={refreshing ? copy.refreshing : copy.refresh}
          title={copy.refresh}
          disabled={refreshing}
          onClick={() => setRefreshKey((value) => value + 1)}
        >
          <RefreshCw aria-hidden="true" size={18} strokeWidth={1.75} />
        </button>
      </div>
      {forecastStatus === "loading" && <p role="status">{copy.loading}</p>}
      {forecastStatus === "error" && <p role="status">{copy.loadError}</p>}
      {forecast && (
        <dl className="sea-numbers">
          <div>
            <dt>{copy.waveHeight}</dt>
            <dd>{point?.waveHeight == null ? "—" : `${point.waveHeight.toFixed(1)} m`}</dd>
          </div>
          <div>
            <dt>{copy.currentSpeed}</dt>
            <dd>{point?.currentSpeed == null ? "—" : `${point.currentSpeed.toFixed(1)} km/h`}</dd>
          </div>
        </dl>
      )}
      {forecast && (
        <p>
          {trend && `${copy.seaLevelTrend}: ${copy[trend]}. `}
          {stale
            ? `${copy.stale} ${copy.updatedAt} ${savedAge}.`
            : `${copy.updatedAt} ${formatManilaTime(forecast.fetchedAt, lang)}.`}
        </p>
      )}
      <p>
        {dict.explore.onePoint} {copy.safetyNote}
      </p>
      {forecast && (
        <details className="guide-fold">
          <summary>{copy.timingTitle}</summary>
          <p>{copy.timingDescription}</p>
          {windows.length === 0 && <p>{copy.noWindows}</p>}
          <ul className="explore-rows">
            {windows.map((window) => (
              <li key={window.start}>
                <span>
                  {window.cues.map((cue) => copy.cues[cue]).join(" + ")}
                  <small>
                    {formatManilaTime(window.start, lang, {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                      hour: undefined,
                      minute: undefined,
                    })}
                  </small>
                </span>
                <span>
                  {formatManilaTime(window.start, lang)}–{formatManilaTime(window.end, lang)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <details className="guide-fold">
        <summary>{dict.explore.seaSource}</summary>
        <p>
          {copy.seaCoverage} {copy.estimateNote}
        </p>
        {forecast && (
          <p>
            {copy.modelCell}: {forecast.modelLatitude.toFixed(3)}, {forecast.modelLongitude.toFixed(3)}
          </p>
        )}
        <p>
          <a href="https://open-meteo.com/en/docs/marine-weather-api" target="_blank" rel="noreferrer">
            {copy.attribution}
          </a>
          {" · "}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
            {copy.dataLicense}
          </a>
        </p>
      </details>
    </section>
  );
}
