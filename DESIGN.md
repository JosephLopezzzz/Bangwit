---
name: Bangwit
description: A calm field guide to Philippine province discovery, Cavite waters, and personal catch stories.
colors:
  deep-water-teal: "#07677b"
  deep-current-teal: "#07596a"
  sea-glass: "#d9f3f5"
  ink: "#102749"
  muted-ink: "#455b6b"
  tidal-line: "#b7cdd5"
  Cloud: "#f7fbfc"
  surface-white: "#f7fbfc"
  focus-aqua: "#07677b"
  review-surface: "#fffbeb"
  review-copy: "#78350f"
  review-ink: "#451a03"
  error-surface: "#fff1f2"
  error-line: "#fecdd3"
  error-ink: "#881337"
  province-map-water: "#e3f1f5"
  province-map-water-night: "#123347"
  province-land: "#8aa5ad"
  province-land-outline: "#eff8fa"
  province-land-hover: "#b5d6de"
  province-land-hover-outline: "#07677b"
  province-land-selected: "#40d0e0"
  province-land-selected-hover: "#64dae7"
  province-land-selected-outline: "#07596a"
  province-land-focus: "#102749"
  province-land-night: "#557984"
  province-land-outline-night: "#b3cdd4"
  province-land-hover-night: "#8bbbc4"
  province-land-hover-outline-night: "#d9f3f5"
  province-land-selected-night: "#40d0e0"
  province-land-selected-hover-night: "#64dae7"
  province-land-selected-outline-night: "#d9f3f5"
  province-land-focus-night: "#edf6f8"
  hazard-emergency: "#b42332"
  hazard-emergency-night: "#df5660"
  hazard-warning: "#c5650c"
  hazard-warning-night: "#dd9951"
  hazard-advisory: "#e2b943"
  hazard-advisory-night: "#d9bb62"
  hazard-unknown: "#a3b4b5"
  hazard-unknown-night: "#687d84"
typography:
  display:
    fontFamily: "Spectral, Georgia, serif"
    fontSize: "clamp(34px, 4vw, 58px)"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Spectral, Georgia, serif"
    fontSize: "26px"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Spectral, Georgia, serif"
    fontSize: "18px"
    fontWeight: 500
    lineHeight: 1.35
  body:
    fontFamily: "Source Sans 3, Arial, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Source Sans 3, Arial, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    lineHeight: 1.333
    letterSpacing: "0.15em"
  explore-display:
    fontFamily: "Spectral, Georgia, serif"
    fontSize: "clamp(34px, 4vw, 58px)"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  explore-map-title:
    fontFamily: "Spectral, Georgia, serif"
    fontSize: "18px"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  explore-selector-title:
    fontFamily: "Spectral, Georgia, serif"
    fontSize: "18px"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  explore-caption:
    fontFamily: "Source Sans 3, Arial, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.636364
  sidebar-label:
    fontFamily: "Source Sans 3, Arial, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.25
  sidebar-label-active:
    fontFamily: "Source Sans 3, Arial, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.25
  location-title:
    fontFamily: "Source Sans 3, Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.025em"
rounded:
  sm: "8px"
  md: "8px"
  lg: "12px"
  xl: "14px"
  shell: "16px"
  navigation: "8px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  3xl: "32px"
  4xl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.deep-water-teal}"
    textColor: "{colors.surface-white}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "36px"
  button-secondary:
    backgroundColor: "{colors.surface-white}"
    textColor: "{colors.deep-water-teal}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "36px"
  input-field:
    backgroundColor: "{colors.surface-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "36px"
  card:
    backgroundColor: "{colors.surface-white}"
    rounded: "{rounded.lg}"
    padding: "16px"
  nav-active:
    backgroundColor: "color-mix(in srgb, var(--teal-soft) 62%, var(--white))"
    textColor: "{colors.deep-current-teal}"
    typography: "{typography.sidebar-label-active}"
    rounded: "{rounded.navigation}"
    padding: "8px 10px"
    height: "40px"
  status-chip:
    backgroundColor: "{colors.review-surface}"
    textColor: "{colors.review-copy}"
    rounded: "{rounded.pill}"
    padding: "4px 10px"
    height: "28px"
  province-map-region:
    backgroundColor: "{colors.province-land}"
    borderColor: "{colors.surface-white}"
  province-map-region-hover:
    backgroundColor: "{colors.province-land-hover}"
    borderColor: "{colors.province-land-hover-outline}"
  province-map-region-selected:
    backgroundColor: "{colors.province-land-selected}"
    borderColor: "{colors.province-land-selected-outline}"
  app-shell:
    backgroundColor: "transparent"
    rounded: "0px"
    width: "100%"
    height: "100dvh"
  app-sidebar:
    backgroundColor: "{colors.surface-white}"
    rounded: "{rounded.shell}"
    padding: "12px 10px"
    width: "212px"
  explore-map-panel:
    backgroundColor: "{colors.surface-white}"
    rounded: "{rounded.lg}"
    typography: "{typography.explore-map-title}"
    padding: "16px"
  explore-location-panel:
    backgroundColor: "{colors.surface-white}"
    rounded: "{rounded.lg}"
    typography: "{typography.explore-selector-title}"
    padding: "16px"
  location-row:
    backgroundColor: "{colors.surface-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    typography: "{typography.location-title}"
    padding: "10px"
    height: "60px"
  location-row-selected:
    backgroundColor: "color-mix(in srgb, var(--teal-soft) 42%, var(--white))"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    typography: "{typography.location-title}"
    padding: "10px"
    height: "60px"
  location-sheet:
    backgroundColor: "{colors.surface-white}"
    textColor: "{colors.ink}"
    rounded: "14px 14px 0 0"
    padding: "20px 16px max(20px, env(safe-area-inset-bottom))"
    width: "min(100%, 560px)"
---

# Design System: Bangwit

## Overview

**Creative North Star: "Philippine Waters Field Guide"**

The interface should feel like a clear, well-kept field guide: steady, local, and easy to scan. A pale Cloud canvas, dark ink typography, and deep teal accents make the page feel calm without losing the confidence needed for clear actions and selected states.

Keep the interactive province map and area selector visually legible and purposeful. Use compact, letter-spaced overlines to orient the reader, then let moderately weighted headings and quiet supporting copy establish hierarchy. Bilog appears as a small, warm illustration in the current prototype; keep that artwork supportive rather than making it the interface's main visual language.

**Key Characteristics:**
- Field-guide clarity with a calm, coastal palette.
- Compact controls and reusable surfaces leave the map room to lead.
- Friendly rounded controls and cards, kept visually restrained.

## Colors

Cloud (#F7FBFC) is the light canvas and dialog surface. Deep Navy (#102749) carries text. Dark mode uses navy surfaces with pale text. Warning colors continue to indicate severity in both themes.

### Primary
- **Reef Teal (#07677B)** carries primary actions and links.
- **Fin Aqua (#40D0E0)** highlights the current page, selected options and selected regions. Pair it with navy lettering. Hover uses a quieter tint.
- **Fin Gold (#F5C65E)** appears in Bilog’s illustration. Keep the warning legend independent.

### Neutral
- **Ink:** The main heading and body-text color; it gives the light interface a clear anchor.
- **Muted ink:** Supporting descriptions, secondary labels, and quiet metadata.
- **Cloud:** The page canvas, which separates white cards without adding a heavy frame.
- **Surface white:** Cards, fields, and raised content surfaces.
- **Tidal line:** The thin border and divider color used to define card and control edges.
- **Focus aqua:** The visible keyboard-focus outline color.

### Province Map
- **Province map water / province map water night:** The quiet sea-glass canvas behind the province outlines.
- **Province land:** The unselected region fill, with a pale shoreline stroke.
- **Province land hover:** The lighter teal hover and keyboard-focus fill.
- **Province land selected:** A Fin Aqua fill with a thin polygon outline; use the dedicated Fin Aqua tokens for light and dark themes.
- Map selection never encodes catch counts, abundance or legality. Active warnings retain their severity fills during hover, selection and keyboard focus. Unknown or clear regions may use Fin Aqua for interaction; that highlight does not indicate verified coverage or safety.
- Province names appear as unboxed text anchored beside their map shape, with a subtle water-colored text halo for readability. Keep hazard descriptions in the warning callout and province details.

**The Review-Color Rule.** Keep amber for review or warning information and rose for errors; neither becomes a general brand accent.

## Typography

Use Spectral Medium (500) for the Bangwit wordmark, page titles, and section headings. Page titles start at 34px on phones and scale up to 58px. Set scientific names in Spectral Italic (400) at 16px.

Use Source Sans 3 for body copy, map labels, forms, and navigation. Body text starts at 16px. Shared buttons and selected navigation use 15px semibold (600). Captions retain their compact scale.

The three Latin WOFF2 files and their licenses live in `public/fonts`. Both Filipino and English use these same fonts online and offline.

## Layout

Use a centered content area capped at 1440px on secondary pages. Explore fills the available content width. Shared page gutters are 24px and tighten to 16px below 768px; Explore and the catchbook use their own 20px desktop gutters. Keep a 4px spacing base, with common component gaps and padding drawn from 8px, 12px, 16px, 20px, and 24px steps.

The catch journal fills the page content area. “Log a catch” opens a right-hand native dialog drawer while keeping the journal behind it; below 600px, the drawer fills the screen. Policy pages cap at 768px; the offline page caps at 576px.

### Map-first Explore reference

The app shell reserves a sidebar column and floats its white, bordered panel 14px from the viewport edges. The expanded sidebar is 212px wide and the icon-only state is 64px; desktop content scrolls independently. Below 768px, a compact sticky header opens the same navigation in a native modal drawer and the page scrolls as one column.

At 1200px and wider, the province map and selected-area panel form a 1.87:1 grid with a 16px gap and a 280px minimum panel width. Dismissing the panel gives the map the full available content width. From 768px to 1199px, the panel follows the map and the three Cavite water choices share a row. Below 768px, the panel remains below the map, the searchable province selector expands to the available width, and province details collapse behind a compact disclosure. The map is 300px tall on mobile, 420–540px on tablet and 420–640px on desktop.

Province outlines use SVG paths as pointer and keyboard targets; one path is in the Tab order at a time, arrow keys move focus between provinces, and Enter or Space selects. A searchable shared dropdown provides an alternative for small islands. Map controls keep 44px interaction targets. Cavite water rows use the shared compact scale.

`src/data/phl-province-paths.ts` is generated from the pinned geoBoundaries PHL ADM2 simplified layer. The layer represents 2020 geography, credits NAMRIA, PSA, and OCHA Philippines, and is licensed CC BY 3.0 IGO; its provenance and exclusions are recorded in `data/research/alternatives/cavite/philippine-province-map-provenance.json`. It yields 81 source-era province outlines after excluding NCR district and independent-city features. The source retains one combined Maguindanao outline and uses the former name Compostela Valley for Davao de Oro. Keep the source year and non-navigation limitation visible. Hover updates the highlight and anchored name label without moving the camera. Clicking a region changes selection and preserves the camera; choosing a search result focuses that province. Focus selected frames any province, while Fit Philippines returns to the national view without changing selection. Mouse and horizontal touch drags pan within bounded map extents; vertical touch gestures continue to scroll the page. Cavite remains the only pilot with water-area choices; other provinces display unavailable coverage beside the selected province.

Use the shared Spectral and Source Sans 3 families, teal/ink palette, white surfaces and Lucide icons. Respect dark theme and reduced motion. Keep advisories and journal actions below the primary map workspace.

## Elevation & Depth

The visual system is mostly flat. White surfaces, a fine tidal-line border, and the difference between bay mist and white do most of the separation work. Shadows remain soft and sparse: the floating sidebar and popovers use diffuse shadows. Cards stay flat at rest; the map uses flat region fills and clean outlines.

### Shadow Vocabulary
- **Floating shell** (`0 4px 18px rgb(16 43 53 / 6%)`): A light shadow beneath the independent sidebar panel.
- **Popover** (`0 8px 24px rgb(16 43 53 / 12%)`): Separates dropdown surfaces from nearby content.
- **Map-control lift** (`0 2px 6px rgb(16 43 53 / 15%)`): Keeps reset and zoom controls clear over the province map.

The floating sidebar uses a soft 0 4px 18px shadow, and popovers use 0 8px 24px. Cards remain flat at rest; province outlines use restrained fills and borders.

**The Border-First Rule.** Use the border and surface contrast to define a resting card; reserve shadows for floating navigation, popovers and map controls.

## Shapes

Use soft, deliberate rounding rather than sharp corners. Small chips are fully pill-shaped; buttons, inputs, dropdowns and navigation links use an 8px radius; cards use 12px; dialogs use 14px; the floating sidebar uses 16px. Keep borders thin and light. Clip map art inside its rounded frame, while its coast shapes remain organic and irregular.

The app shell fills the viewport while the sidebar floats inside its grid column. Map and location panels use 12px corners, and the location sheet rounds only its upper corners.

Keyboard focus uses a 3px aqua outline with a 3px offset. Honor reduced-motion preferences: transitions and animation should become effectively immediate when the system requests reduced motion.

## Components

### Buttons
- **Character:** Clear and steady, with restrained friendly details.
- **Shape:** Softly rounded corners (8px).
- **Primary:** Deep-water teal fill, white semibold text, 36px visual height and 12px horizontal padding; coarse-pointer controls rise to 44px.
- **Secondary:** White fill with a teal border and teal bold text; the hover surface changes to sea-glass.
- **Hover / Focus:** Darken the primary action on hover. Keep keyboard focus visibly outlined in aqua.

### Chips
- **Style:** Compact capsule with a pale amber surface and dark amber text for pending or review status.
- **State:** Use Fin Aqua with Deep Navy for selected location or navigation states.

### Cards / Containers
- **Corner Style:** Cards use 12px corners; nested surfaces follow the 8px control radius.
- **Background:** White on the Cloud page canvas.
- **Shadow Strategy:** A fine border leads; cards stay flat at rest.
- **Border:** One-pixel tidal-line outline.
- **Internal Padding:** 16px, with tighter 12px padding for small-screen catch-gallery surfaces.

### Inputs / Fields
- **Style:** White field, one-pixel tidal-line border, 8px corners and 12px horizontal padding; controls are 36px tall on fine pointers and at least 44px on coarse pointers.
- **Focus:** Shift the border toward teal and retain a visible keyboard focus treatment.
- **Error:** Use the rose surface, border, and ink colors together so the state stays clear without relying on color alone.

### Shared UI Rule for New Screens
- Use `.ui-card`, `.ui-button`, and `.ui-input` from `src/app/globals.css` for new surfaces and controls. These classes inherit the shared spacing, color, radius, focus, and coarse-pointer tokens.
- Use `DropdownSelect` from `src/components/dropdown-select.tsx` for choice menus, including its searchable variant when a list is long, and `CatchDatePicker` from `src/components/catch-date-picker.tsx` for date and calendar controls. Do not add native selects or separate date-picker markup for new UI.
- When a screen needs a new size or behavior, add a named variant to the shared component and its token-based styles. Avoid recreating the base card, dropdown, calendar, or field styles in a page stylesheet.
- This rule keeps new cards, dropdowns, and calendars aligned automatically through the shared primitives and global tokens.

### Species Photography
- Route every canonical species image through `SpeciesImage` and `src/lib/species-images.ts`; registry entries require a local asset path, media source, explicit cleared rights, and an independent identification source.
- Use a quiet 4:3 Cloud frame, 1px line, 8px corners, and `object-fit: contain` so the whole animal remains visible. Keep the image itself unmodified unless the recorded rights allow a derivative. Do not add decorative shadows, species clip art, or AI-generated images as biological references.
- Show photo source/creator, license or permission label, and identification reference below the image. Describe visible traits in alt text. If there is no cleared, identified photo or a registered local asset fails to load, show the explicit localized fallback and hide its credits; never use another species or the Bilog mascot as a substitute.
- Personal catch photos stay in the private catch journal and `My Species` collection; they are not canonical reference images. Keep species assets out of the install precache; the bounded runtime image cache may retain recently viewed images only. See [Species Image Standard](docs/SPECIES_IMAGE_STANDARD.md).

### Navigation
- **Style:** A labeled sidebar contains Explore, Species, My Catches, My Species and Settings. Language, theme and guide controls sit at the bottom, below a fine divider. Smaller widths expose the same navigation through a visible Menu button and a native drawer.
- **States:** Desktop navigation expands to 212px or collapses to a 64px icon rail; the first desktop visit starts expanded, and the choice persists. Navigation rows are 40px, with 18px Lucide icons and 13px labels. The active link uses a Fin Aqua fill, Deep Navy text and a 600 weight. Inactive links use muted ink; hover introduces a lighter sea-glass mix. Tablet defaults to the icon rail; below 768px the same routes live in a floating native dialog drawer.
- **Treatment:** Keep language accessible through its native select, and retain accessible labels on icon-only theme, guide and close controls. Preserve the existing route and state behavior when changing layout.

### Province Selection
- **Shape:** Use the source province polygons with thin pale strokes. Do not add numbered dots or pulse animation.
- **Hover / focus:** Highlight unknown or clear regions in Fin Aqua with a thin polygon outline. Active warnings keep their hazard fill. Keyboard focus uses a visible 3px polygon stroke without a rectangular browser focus box.
- **Selected:** Synchronize the searchable dropdown and detail panel. Use the Fin Aqua selected tokens and thin outline for regions without active hazards; preserve every active warning fill. Show only the province name as unboxed anchored text.
- **Dismiss / restore:** The panel X, heading toolbar toggle, or Escape within the map workspace hides the whole region sidebar and urgent callout. Expand the map to the available width and return focus to the heading toggle. That toggle reopens details; selecting a province by map, dropdown or callout also reopens them. Preserve selected province and camera state when dismissing.
- **Keyboard / touch:** Keep one outline in the Tab order; arrow keys move focus, Enter or Space selects, and touch selects by tapping. Keep the searchable dropdown as an alternative for small or hard-to-target shapes.

### Weather and Water Warning Layer
- Default to unavailable coverage until a reviewed live publisher is connected. Demonstration mode is opt-in and carries a persistent fictional-data label on the toolbar, map and province details.
- Use dedicated emergency, warning, advisory and unavailable tokens, with readable hazard labels and a static urgent-province callout. The display levels are separate from the retained official warning category. Do not pulse markers.
- Show the highest ranked matching warning as the province fill. Keep selection and keyboard focus as province-shaped outlines. Partial-area and coastal warnings retain their listed affected locations; a province-level highlight does not mean every locality is affected.
- Preserve last-known colors with a diagonal SVG hatch when updates are unavailable or stale. A neutral state requires complete, fresh coverage; unavailable coverage stays gray except for the temporary Fin Aqua interaction highlight. Hazard filters explain that they affect the map while details retain all hazards.
- While the region sidebar is open, keep warning details above the collapsible species/water-area content on mobile. The sidebar can be dismissed entirely. Use the shared dropdowns and buttons, existing type scale, and light/dark semantic tokens.
- Use the shared ui-button--notice variant for the urgent map callout. Small legend swatches and the DEMO badge use 3px corners; the fixed demo watermark uses 4px corners to distinguish these compact annotations from cards and controls.
- Give the urgent callout separate select and dismiss buttons. Dismissing it leaves warning fills, the legend and warning count visible; a restore action appears below the map. A changed alert identity, validity, severity, demo scenario or stale state resurfaces the callout.

### Explore Map Panel
- **Character:** The national SVG map is the dominant discovery surface, framed by a white rounded panel and a quiet heading row.
- **Controls:** One searchable dropdown, province paths, and the detail panel share one selected-province state. Focus selected frames the chosen province; Fit Philippines restores the national overview without changing selection. Zoom and pan affect only the camera and never imply navigation or GPS.
- **Caption:** Show the 2020 outline year, source/license attribution, and non-navigation limitation. Keep the coverage notice beside the selected province and Cavite water area choices.
- **Dark theme:** Use the dedicated night canvas, Fin Aqua selection and hazard tokens with clear pale borders. Preserve active warning fills and indicate their selection with a thin polygon outline.

### Province Selector and Cavite Water Areas
- **Rows:** Native radio inputs sit beside a compact numbered badge, bold location name and muted subtitle. Rows are 60px high; selection uses a teal border and Fin Aqua fill.
- **Focus:** Place the visible focus outline around the full row. Preserve native radio semantics and keep the selected Cavite water area separate from the selected province.
- **Province choices:** The searchable dropdown and map update the same selected province. Only Cavite exposes the three pilot water-area choices.

## Do's and Don'ts

### Do:
- **Do** keep the map, place choices, and their selected state easy to distinguish at a glance.
- **Do** use deep teal for actions and selection, and keep headings anchored in ink.
- **Do** pair warning and error colors with direct labels or supporting text.
- **Do** preserve the light border, flat resting cards, sparse floating shadows, and rounded controls.
- **Do** keep the 3px keyboard-focus treatment visible and honor reduced motion.

### Don't:
- **Don't** add faux-nautical decoration such as ropes, anchors, weathered paper, or generic fishing clip art.
- **Don't** use amber as a general accent or let status color replace a readable label.
- **Don't** spread shadows across every surface; reserve them for floating navigation, popovers and map controls.
- **Don't** imply that the 2020 province outlines are current legal, municipal-water, navigation, or fishing-access boundaries.
