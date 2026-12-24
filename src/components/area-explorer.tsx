"use client";

import {
  ArrowUpRight,
  ChevronRight,
  FlaskConical,
  LocateFixed,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { PageHeader } from "@/components/app-header";
import { useBangwit } from "@/components/bangwit-provider";
import { CaviteFisheriesEvidence } from "@/components/cavite-fisheries-evidence";
import { type DropdownOption, DropdownSelect } from "@/components/dropdown-select";
import { WarningCallout, WarningDetails, WarningLegend, WarningToolbar } from "@/components/map-warning-ui";
import { SeaEstimate } from "@/components/sea-estimate";
import { useMapAdvisories } from "@/components/use-map-advisories";
import { CAVITE_AREAS } from "@/data/cavite-areas";
import { type AdvisoryDemoScenario, createAdvisoryDemo, DEMO_ADVISORY_NOW } from "@/data/map-advisory-demo";
import { PHILIPPINE_PROVINCE_PATHS } from "@/data/phl-province-paths";
import { CAVITE_PROVINCE_ID, PHILIPPINE_PROVINCES, type ProvinceId } from "@/data/phl-provinces";
import { getProvinceWarning, type HazardType, WARNING_RANK } from "@/lib/map-advisories";
import "./area-explorer.css";
import "./map-warnings.css";

const MAX_ZOOM = 5;
const MIN_VIEW_HEIGHT = 90;
const provinceOptions: DropdownOption[] = PHILIPPINE_PROVINCES.map(({ id, name }) => ({
  value: id,
  label: name,
  icon: MapPin,
}));
const mapBounds = PHILIPPINE_PROVINCES.reduce(
  (bounds, province) => ({
    left: Math.min(bounds.left, province.bounds.x),
    top: Math.min(bounds.top, province.bounds.y),
    right: Math.max(bounds.right, province.bounds.x + province.bounds.width),
    bottom: Math.max(bounds.bottom, province.bounds.y + province.bounds.height),
  }),
  {
    left: Number.POSITIVE_INFINITY,
    top: Number.POSITIVE_INFINITY,
    right: Number.NEGATIVE_INFINITY,
    bottom: Number.NEGATIVE_INFINITY,
  },
);
const mapCenter = { x: (mapBounds.left + mapBounds.right) / 2, y: (mapBounds.top + mapBounds.bottom) / 2 };

type MapCamera = {
  centerX: number;
  centerY: number;
  zoom: number;
  targetProvinceId: ProvinceId | null;
};

function provinceBoundsCenter(province: (typeof PHILIPPINE_PROVINCES)[number]) {
  return {
    x: province.bounds.x + province.bounds.width / 2,
    y: province.bounds.y + province.bounds.height / 2,
  };
}

function cameraOn(provinceId: ProvinceId) {
  const province = PHILIPPINE_PROVINCES.find(({ id }) => id === provinceId) ?? PHILIPPINE_PROVINCES[0];
  const center = provinceBoundsCenter(province);
  return { centerX: center.x, centerY: center.y };
}

function clampCameraCenter(centerX: number, centerY: number, viewWidth: number, viewHeight: number) {
  const horizontalMargin = viewWidth * 0.4;
  const verticalMargin = viewHeight * 0.4;
  return {
    centerX: Math.max(mapBounds.left - horizontalMargin, Math.min(mapBounds.right + horizontalMargin, centerX)),
    centerY: Math.max(mapBounds.top - verticalMargin, Math.min(mapBounds.bottom + verticalMargin, centerY)),
  };
}

function directionalProvince(currentId: ProvinceId, direction: "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight") {
  const current = PHILIPPINE_PROVINCES.find(({ id }) => id === currentId) ?? PHILIPPINE_PROVINCES[0];
  const origin = current.center;
  const vector = {
    x: direction === "ArrowRight" ? 1 : direction === "ArrowLeft" ? -1 : 0,
    y: direction === "ArrowDown" ? 1 : direction === "ArrowUp" ? -1 : 0,
  };
  const candidates = PHILIPPINE_PROVINCES.filter(({ id }) => id !== currentId)
    .map((province) => {
      const dx = province.center.x - origin.x;
      const dy = province.center.y - origin.y;
      const forward = dx * vector.x + dy * vector.y;
      const lateral = Math.abs(dx * vector.y - dy * vector.x);
      return { province, score: forward + lateral * 1.8 };
    })
    .filter(({ province }) => {
      const dx = province.center.x - origin.x;
      const dy = province.center.y - origin.y;
      return dx * vector.x + dy * vector.y > 0;
    })
    .sort((a, b) => a.score - b.score);

  return candidates[0]?.province.id ?? currentId;
}

export function AreaExplorer() {
  const { selectedProvince, setSelectedProvince, dict, lang } = useBangwit();
  const liveAdvisories = useMapAdvisories();
  const [demoScenario, setDemoScenario] = useState<AdvisoryDemoScenario | null>(null);
  const [hazardFilter, setHazardFilter] = useState<HazardType | "all">("all");
  const [dismissedCalloutKey, setDismissedCalloutKey] = useState<string | null>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const warningSnapshot = demoScenario ? createAdvisoryDemo(demoScenario) : liveAdvisories.snapshot;
  const warningNow = demoScenario
    ? DEMO_ADVISORY_NOW + (demoScenario === "stale" ? 4 * 60 * 60 * 1000 : 0)
    : liveAdvisories.now;
  const warningConnectionUnavailable =
    demoScenario === "stale" || (!demoScenario && liveAdvisories.connection !== "ready");
  const warningsByProvince = new Map(
    PHILIPPINE_PROVINCES.map((province) => [
      province.id,
      getProvinceWarning(warningSnapshot, province.id, warningNow, warningConnectionUnavailable),
    ]),
  );
  const filteredWarnings = new Map(
    PHILIPPINE_PROVINCES.map((province) => [
      province.id,
      getProvinceWarning(warningSnapshot, province.id, warningNow, warningConnectionUnavailable, hazardFilter),
    ]),
  );
  const affectedProvinces = PHILIPPINE_PROVINCES.flatMap((province) => {
    const warning = filteredWarnings.get(province.id);
    return warning && warning.alerts.length > 0 ? [{ province, warning }] : [];
  }).sort((a, b) => WARNING_RANK[b.warning.alerts[0].level] - WARNING_RANK[a.warning.alerts[0].level]);
  const urgentProvince = affectedProvinces[0];
  const urgentAlert = urgentProvince?.warning.alerts[0];
  const warningCalloutKey = urgentAlert
    ? [
        demoScenario ?? "live",
        urgentAlert.id,
        urgentAlert.issuedAt,
        urgentAlert.expiresAt,
        urgentAlert.level,
        urgentProvince.warning.stale,
      ].join("|")
    : null;
  const visibleCalloutKey = warningCalloutKey !== dismissedCalloutKey ? warningCalloutKey : null;
  const affectedCount = [...warningsByProvince.values()].filter((warning) => warning.alerts.length > 0).length;
  const stageRef = useRef<HTMLDivElement>(null);
  const mapSvgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    centerX: number;
    centerY: number;
    viewWidth: number;
    viewHeight: number;
  } | null>(null);
  const didPanRef = useRef(false);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [hoveredProvince, setHoveredProvince] = useState<ProvinceId | null>(null);
  const [keyboardProvinceId, setKeyboardProvinceId] = useState<ProvinceId>(selectedProvince);
  const [isPanning, setIsPanning] = useState(false);
  const [camera, setCamera] = useState<MapCamera>({
    ...cameraOn(selectedProvince),
    zoom: 1,
    targetProvinceId: selectedProvince,
  });
  const selectedProvinceData =
    PHILIPPINE_PROVINCES.find(({ id }) => id === selectedProvince) ?? PHILIPPINE_PROVINCES[0];
  const targetProvinceData = PHILIPPINE_PROVINCES.find(({ id }) => id === camera.targetProvinceId);
  const aspect = stageSize.width > 0 && stageSize.height > 0 ? stageSize.width / stageSize.height : 1.2;
  const fitBounds = targetProvinceData
    ? targetProvinceData.bounds
    : {
        x: mapBounds.left,
        y: mapBounds.top,
        width: mapBounds.right - mapBounds.left,
        height: mapBounds.bottom - mapBounds.top,
      };
  const fitPadding = targetProvinceData ? 1.45 : 1.08;
  // Small provinces keep some of their neighbors in view, so the place is easy to recognize.
  const baseViewWidth = Math.max(
    fitBounds.width * fitPadding,
    fitBounds.height * aspect * fitPadding,
    targetProvinceData ? MIN_VIEW_HEIGHT * Math.min(aspect, 1.2) : 0,
  );
  const baseViewHeight = baseViewWidth / aspect;
  const viewWidth = baseViewWidth / camera.zoom;
  const viewHeight = baseViewHeight / camera.zoom;
  const viewX = camera.centerX - viewWidth / 2;
  const viewY = camera.centerY - viewHeight / 2;
  const isCavite = selectedProvince === CAVITE_PROVINCE_ID;
  const isHistoricalMaguindanao = selectedProvinceData.sourceName === "Maguindanao";
  // Name every province whose shape is wide enough on screen to hold its name.
  const scale = stageSize.width / viewWidth;
  const labelCandidates = PHILIPPINE_PROVINCES.filter(({ id, name, bounds }) => {
    if (!stageSize.width) return false;
    if (id === hoveredProvince || id === selectedProvince) return true;
    return bounds.width * scale > name.length * 8 + 12 && bounds.height * scale > 28;
  }).map((province) => ({
    ...province,
    left: (province.center.x - viewX) * scale,
    top: ((province.center.y - viewY) / viewHeight) * stageSize.height,
  }));
  const important = (id: ProvinceId) => Number(id === hoveredProvince) * 2 + Number(id === selectedProvince);
  const labels: typeof labelCandidates = [];
  for (const label of labelCandidates.sort((a, b) => important(b.id) - important(a.id))) {
    const half = label.name.length * 4;
    const outside = label.left < half || label.left > stageSize.width - half || label.top < 10;
    const covered = labels.some(
      (other) =>
        Math.abs(other.left - label.left) < half + other.name.length * 4 + 6 && Math.abs(other.top - label.top) < 20,
    );
    if (!outside && !covered) labels.push(label);
  }

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(([entry]) => {
      setStageSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        !(event.target instanceof Node) ||
        !workspaceRef.current?.contains(event.target) ||
        !visibleCalloutKey
      )
        return;
      event.preventDefault();
      setDismissedCalloutKey(visibleCalloutKey);
      setHoveredProvince(null);
    };
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [visibleCalloutKey]);

  useEffect(() => {
    const mapSvg = mapSvgRef.current;
    if (!mapSvg) return;

    const handleMapWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();

      const rect = mapSvg.getBoundingClientRect();
      if (!rect.width || !rect.height || event.deltaY === 0) return;

      const deltaMultiplier =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? rect.height
            : 1;
      const deltaPixels = event.deltaY * deltaMultiplier;
      const zoomFactor = Math.exp(-Math.max(-400, Math.min(400, deltaPixels)) * 0.0015);
      const anchorX = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) - 0.5;
      const anchorY = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) - 0.5;

      setCamera((current) => {
        const zoom = Math.max(1, Math.min(MAX_ZOOM, current.zoom * zoomFactor));
        if (zoom === current.zoom) return current;

        const currentViewWidth = baseViewWidth / current.zoom;
        const currentViewHeight = baseViewHeight / current.zoom;
        const nextViewWidth = baseViewWidth / zoom;
        const nextViewHeight = baseViewHeight / zoom;
        const mapX = current.centerX + anchorX * currentViewWidth;
        const mapY = current.centerY + anchorY * currentViewHeight;
        const clampedCenter = clampCameraCenter(
          mapX - anchorX * nextViewWidth,
          mapY - anchorY * nextViewHeight,
          nextViewWidth,
          nextViewHeight,
        );

        return { ...current, ...clampedCenter, zoom };
      });
    };

    mapSvg.addEventListener("wheel", handleMapWheel, { passive: false });
    return () => mapSvg.removeEventListener("wheel", handleMapWheel);
  }, [baseViewHeight, baseViewWidth]);

  function selectProvince(provinceId: ProvinceId) {
    setSelectedProvince(provinceId);
    setKeyboardProvinceId(provinceId);
    setHoveredProvince(null);
  }

  function focusProvince(provinceId: ProvinceId) {
    setCamera({ ...cameraOn(provinceId), zoom: 1, targetProvinceId: provinceId });
  }

  function fitPhilippines() {
    setCamera({ centerX: mapCenter.x, centerY: mapCenter.y, zoom: 1, targetProvinceId: null });
  }

  function changeZoom(direction: 1 | -1) {
    setCamera((current) => {
      const zoom = Math.max(1, Math.min(MAX_ZOOM, current.zoom + direction));
      const width = baseViewWidth / zoom;
      const height = baseViewHeight / zoom;
      const clampedCenter = clampCameraCenter(current.centerX, current.centerY, width, height);
      return { ...current, ...clampedCenter, zoom };
    });
  }

  function handleMapPointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    didPanRef.current = false;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      centerX: camera.centerX,
      centerY: camera.centerY,
      viewWidth,
      viewHeight,
    };
  }

  function handleMapPointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (Math.abs(deltaX) + Math.abs(deltaY) > 4) {
      didPanRef.current = true;
      setIsPanning(true);
      setHoveredProvince(null);
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.setPointerCapture(event.pointerId);
      }
    }
    if (!rect.width || !rect.height || !didPanRef.current) return;
    const centerX = drag.centerX - (deltaX / rect.width) * drag.viewWidth;
    const centerY = drag.centerY - (deltaY / rect.height) * drag.viewHeight;
    setCamera((current) => ({
      ...current,
      ...clampCameraCenter(centerX, centerY, drag.viewWidth, drag.viewHeight),
    }));
  }

  function handleMapPointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setIsPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function handleProvinceKeyDown(event: ReactKeyboardEvent<SVGPathElement>, provinceId: ProvinceId) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      selectProvince(provinceId);
      return;
    }

    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const province = event.key === "Home" ? PHILIPPINE_PROVINCES[0] : PHILIPPINE_PROVINCES.at(-1);
      if (!province) return;
      setKeyboardProvinceId(province.id);
      document.getElementById(`province-region-${province.id}`)?.focus({ preventScroll: true });
      focusProvince(province.id);
      return;
    }

    if (
      event.key === "ArrowUp" ||
      event.key === "ArrowDown" ||
      event.key === "ArrowLeft" ||
      event.key === "ArrowRight"
    ) {
      event.preventDefault();
      const nextId = directionalProvince(provinceId, event.key);
      setKeyboardProvinceId(nextId);
      document.getElementById(`province-region-${nextId}`)?.focus({ preventScroll: true });
      focusProvince(nextId);
    }
  }

  const showWarnings = Boolean(demoScenario || warningSnapshot);

  return (
    <div ref={workspaceRef} className="explore-layout">
      <div className="explore-top" id="areaPicker">
        <PageHeader title="Explore" />
        <DropdownSelect
          id="province-select"
          label={dict.areaExplorer.provinceSelectLabel}
          value={selectedProvince}
          onValueChange={(province) => {
            const provinceId = province as ProvinceId;
            selectProvince(provinceId);
            focusProvince(provinceId);
          }}
          options={provinceOptions}
          searchable={{
            placeholder: dict.areaExplorer.provinceSearchLabel,
            noResults: dict.areaExplorer.provinceNoResults,
            resultCountLabel: dict.areaExplorer.provinceResultsCount,
          }}
        />
      </div>

      <div className="explore-map-panel">
        <fieldset
          className="explore-map"
          aria-label={dict.areaExplorer.heading}
          aria-describedby="province-map-description map-warning-description"
        >
          <p id="province-map-description" className="sr-only">
            {dict.areaExplorer.mapDescription}
          </p>
          <p id="map-warning-description" className="sr-only">
            {demoScenario ? dict.mapWarnings.demoDescription : dict.mapWarnings.connectedDescription}{" "}
            {dict.mapWarnings.filterNotice}
          </p>
          <div ref={stageRef} className="explore-map-stage">
            {/* biome-ignore lint/a11y/useSemanticElements: SVG groups aggregate province controls under one accessible map label. */}
            <svg
              ref={mapSvgRef}
              className="province-map-svg"
              viewBox={`${viewX} ${viewY} ${viewWidth} ${viewHeight}`}
              preserveAspectRatio="xMidYMid meet"
              role="group"
              aria-label={dict.areaExplorer.heading}
              data-panning={isPanning}
              onPointerDown={handleMapPointerDown}
              onPointerMove={handleMapPointerMove}
              onPointerUp={handleMapPointerUp}
              onPointerCancel={handleMapPointerUp}
              onClickCapture={(event) => {
                if (didPanRef.current) {
                  event.preventDefault();
                  event.stopPropagation();
                  didPanRef.current = false;
                }
              }}
            >
              <title>{dict.areaExplorer.heading}</title>
              <defs>
                <pattern id="map-warning-stale-pattern" width="5" height="5" patternUnits="userSpaceOnUse">
                  <path d="M-1 1 1-1M0 5 5 0M4 6 6 4" className="map-warning-pattern-line" />
                </pattern>
              </defs>
              {PHILIPPINE_PROVINCES.map((province) => (
                // biome-ignore lint/a11y/useSemanticElements: SVG paths provide province-shaped controls that HTML buttons cannot match.
                <path
                  id={`province-region-${province.id}`}
                  key={province.id}
                  className="province-map-region"
                  d={PHILIPPINE_PROVINCE_PATHS[province.id]}
                  fillRule="evenodd"
                  clipRule="evenodd"
                  role="button"
                  tabIndex={keyboardProvinceId === province.id ? 0 : -1}
                  focusable="true"
                  aria-label={
                    dict.areaExplorer.provinceSelectLabel +
                    ": " +
                    province.name +
                    ". " +
                    (demoScenario ? `${dict.mapWarnings.demoBadge}. ` : "") +
                    (filteredWarnings.get(province.id)?.alerts[0]?.title[lang] ??
                      dict.mapWarnings.levels[filteredWarnings.get(province.id)?.level ?? "unknown"]) +
                    (filteredWarnings.get(province.id)?.stale ? `. ${dict.mapWarnings.stale}` : "")
                  }
                  aria-pressed={selectedProvince === province.id}
                  data-selected={selectedProvince === province.id}
                  data-hovered={hoveredProvince === province.id}
                  data-warning-level={filteredWarnings.get(province.id)?.level ?? "unknown"}
                  data-warning-stale={filteredWarnings.get(province.id)?.stale ?? false}
                  onPointerEnter={() => setHoveredProvince(province.id)}
                  onPointerLeave={() => setHoveredProvince(null)}
                  onFocus={() => {
                    setKeyboardProvinceId(province.id);
                    setHoveredProvince(province.id);
                  }}
                  onBlur={() => setHoveredProvince(null)}
                  onClick={() => selectProvince(province.id)}
                  onKeyDown={(event) => handleProvinceKeyDown(event, province.id)}
                />
              ))}
              {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: Decorative SVG hatching is explicitly non-focusable and has no interaction handlers. */}
              <g aria-hidden="true" pointerEvents="none" focusable="false">
                {PHILIPPINE_PROVINCES.filter((province) => {
                  const warning = filteredWarnings.get(province.id);
                  return warning?.stale && warning.alerts.length > 0;
                }).map((province) => (
                  <path
                    key={`stale-${province.id}`}
                    d={PHILIPPINE_PROVINCE_PATHS[province.id]}
                    className="map-warning-hatch"
                    fillRule="evenodd"
                    focusable="false"
                  />
                ))}
              </g>
            </svg>
            {labels.map((province) => (
              <span
                key={province.id}
                className="province-map-label"
                data-selected={province.id === selectedProvince || undefined}
                aria-hidden="true"
                style={{ left: `${province.left}px`, top: `${province.top}px` }}
              >
                {province.name}
              </span>
            ))}
          </div>

          {visibleCalloutKey && urgentProvince?.warning?.alerts[0] && (
            <WarningCallout
              provinceId={urgentProvince.province.id}
              provinceName={urgentProvince.province.name}
              alert={urgentProvince.warning.alerts[0]}
              stale={urgentProvince.warning.stale}
              demo={Boolean(demoScenario)}
              onDismiss={() => setDismissedCalloutKey(warningCalloutKey)}
              onSelect={() => {
                selectProvince(urgentProvince.province.id);
                focusProvince(urgentProvince.province.id);
              }}
            />
          )}
          {demoScenario && <span className="map-warning-demo-watermark">{dict.mapWarnings.demoBadge}</span>}
          <div className="explore-map-controls">
            <div className="explore-map-view-controls">
              <button
                type="button"
                onClick={() => focusProvince(selectedProvince)}
                aria-label={dict.areaExplorer.focusSelectedProvince}
                title={dict.areaExplorer.focusSelectedProvince}
              >
                <LocateFixed aria-hidden="true" size={18} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={fitPhilippines}
                aria-label={dict.areaExplorer.fitPhilippines}
                title={dict.areaExplorer.fitPhilippines}
              >
                <RotateCcw aria-hidden="true" size={18} strokeWidth={1.75} />
              </button>
            </div>
            <div className="explore-zoom-controls">
              <button
                type="button"
                disabled={camera.zoom >= MAX_ZOOM}
                onClick={() => changeZoom(1)}
                aria-label={dict.areaExplorer.zoomIn}
                title={dict.areaExplorer.zoomIn}
              >
                <Plus aria-hidden="true" size={20} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                disabled={camera.zoom <= 1}
                onClick={() => changeZoom(-1)}
                aria-label={dict.areaExplorer.zoomOut}
                title={dict.areaExplorer.zoomOut}
              >
                <Minus aria-hidden="true" size={20} strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </fieldset>

        <p className="explore-map-note">
          <a
            href="https://github.com/wmgeolab/geoBoundaries/raw/41af8f1/releaseData/gbOpen/PHL/ADM2/geoBoundaries-PHL-ADM2_simplified.geojson"
            target="_blank"
            rel="noreferrer"
          >
            {dict.explore.mapCredit}
          </a>
        </p>
      </div>

      <div className="explore-info">
        <section className="explore-section" aria-labelledby="before-heading">
          <h2 id="before-heading">{dict.explore.before}</h2>
          {showWarnings ? (
            <>
              <WarningToolbar
                demo={demoScenario}
                onDemoChange={(scenario) => {
                  setDemoScenario(scenario);
                  setHazardFilter("all");
                  setDismissedCalloutKey(null);
                }}
                connection={liveAdvisories.connection}
                refreshing={liveAdvisories.refreshing}
                onRefresh={() => void liveAdvisories.refresh()}
                snapshot={liveAdvisories.snapshot}
              />
              <WarningLegend
                filter={hazardFilter}
                onFilterChange={setHazardFilter}
                count={affectedCount}
                available={Boolean(warningSnapshot)}
                filteredCount={affectedProvinces.length}
                calloutHidden={Boolean(warningCalloutKey && !visibleCalloutKey)}
                onRestoreCallout={() => setDismissedCalloutKey(null)}
                stale={[...warningsByProvince.values()].some((warning) => warning.stale && warning.alerts.length > 0)}
              />
              <WarningDetails
                warning={
                  warningsByProvince.get(selectedProvince) ?? getProvinceWarning(null, selectedProvince, warningNow)
                }
                provinceId={selectedProvince}
                snapshot={warningSnapshot}
                demo={Boolean(demoScenario)}
              />
            </>
          ) : (
            <p className="explore-notice">
              <TriangleAlert aria-hidden="true" size={18} strokeWidth={1.75} />
              {dict.explore.notLive}
            </p>
          )}
          <ul className="explore-rows">
            <li>
              <a href="https://bagong.pagasa.dost.gov.ph/products-and-services" target="_blank" rel="noreferrer">
                <span>
                  PAGASA
                  <small>{dict.explore.pagasaHint}</small>
                </span>
                <ArrowUpRight aria-hidden="true" size={18} strokeWidth={1.75} />
              </a>
            </li>
            <li>
              <a href="https://www.bfar.da.gov.ph/red-tide-archives/" target="_blank" rel="noreferrer">
                <span>
                  BFAR
                  <small>{dict.explore.bfarHint}</small>
                </span>
                <ArrowUpRight aria-hidden="true" size={18} strokeWidth={1.75} />
              </a>
            </li>
          </ul>
        </section>

        <SeaEstimate />

        <section className="explore-section" aria-labelledby="waters-heading" aria-live="polite">
          <h2 id="waters-heading">{dict.explore.waters}</h2>
          {isHistoricalMaguindanao && <p>{dict.areaExplorer.historicalBoundaryNote}</p>}
          {!isCavite && <p>{dict.explore.noProvince(selectedProvinceData.name)}</p>}
          <ul className="explore-rows">
            {isCavite &&
              CAVITE_AREAS.map((area) =>
                area === "Manila Bay" ? (
                  <li key={area}>
                    <Link href="/species?habitat=seas&water=manila">
                      <span>{lang === "fil" ? "Look ng Maynila" : area}</span>
                      <ChevronRight aria-hidden="true" size={18} strokeWidth={1.75} />
                    </Link>
                  </li>
                ) : (
                  <li key={area}>
                    <span>
                      {area}
                      <small>{dict.explore.pending}</small>
                    </span>
                  </li>
                ),
              )}
            <li>
              <Link href="/species">
                <span>{dict.explore.allFish}</span>
                <ChevronRight aria-hidden="true" size={18} strokeWidth={1.75} />
              </Link>
            </li>
          </ul>
          {isCavite && (
            <details className="guide-fold">
              <summary>{dict.fisheriesEvidence.title}</summary>
              <CaviteFisheriesEvidence />
            </details>
          )}
          {!demoScenario && (
            <details className="guide-fold">
              <summary>{lang === "fil" ? "Demo ng babala" : "Warning demo"}</summary>
              <button
                type="button"
                className="ui-button ui-button--secondary"
                onClick={() => {
                  setHazardFilter("all");
                  setDismissedCalloutKey(null);
                  setDemoScenario("warnings");
                  workspaceRef.current?.scrollIntoView({ block: "start" });
                }}
              >
                <FlaskConical aria-hidden="true" size={18} strokeWidth={1.75} />
                {dict.mapWarnings.preview}
              </button>
            </details>
          )}
        </section>
      </div>
    </div>
  );
}
