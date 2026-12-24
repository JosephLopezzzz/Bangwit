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
  hairline: "#dde8ec"
  surface-white: "#ffffff"
  fin-aqua: "#40d0e0"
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
  province-land-selected: "#07677b"
  province-land-selected-hover: "#07596a"
  province-land-selected-outline: "#07596a"
  province-land-focus: "#102749"
  province-land-night: "#557984"
  province-land-outline-night: "#b3cdd4"
  province-land-hover-night: "#8bbbc4"
  province-land-hover-outline-night: "#d9f3f5"
  province-land-selected-night: "#68dce8"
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
  page-title:
    fontFamily: "Instrument Sans, system-ui, sans-serif"
    fontSize: "28px to 32px"
    fontWeight: 600
    lineHeight: "34px to 38px"
    letterSpacing: "-0.02em"
  day-number:
    fontFamily: "Instrument Sans, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 500
    lineHeight: "44px"
    letterSpacing: "-0.02em"
  section:
    fontFamily: "Instrument Sans, system-ui, sans-serif"
    fontSize: "18px to 24px"
    fontWeight: 600
    lineHeight: "26px to 30px"
  body:
    fontFamily: "Instrument Sans, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "24px"
  control:
    fontFamily: "Instrument Sans, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: "22px"
  supporting:
    fontFamily: "Instrument Sans, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "20px"
  caption:
    fontFamily: "Instrument Sans, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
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
    height: "48px"
  button-secondary:
    backgroundColor: "{colors.surface-white}"
    textColor: "{colors.deep-water-teal}"
    rounded: "{rounded.sm}"
    height: "48px"
  input-field:
    backgroundColor: "{colors.surface-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    height: "48px"
  chip-selected:
    backgroundColor: "{colors.fin-aqua}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "44px"
---

# Design System: Bangwit

## Overview

**Creative North Star: "Philippine Waters Field Guide"**

Bangwit is a private fishing journal first, with a fish guide and a map beside it. The interface is a plain white page with dark ink type and one teal action. Space and hairlines separate things, so most content needs no card.

**Key characteristics:**
- One font, a few sizes, and large day numbers that make the journal easy to scan.
- One filled button for each panel.
- Bilog appears on the start screen, in empty states and as the logo, never as a fish reference.

## Colors

White (#FFFFFF) is the light canvas. Deep Navy (#102749) carries text. Dark mode uses navy surfaces (#0C2033) with pale text and a light aqua action (#68DCE8) with navy lettering. The theme follows the device until someone picks one in Settings.

### Primary
- **Reef Teal (#07677B)** carries primary actions and links.
- **Fin Aqua (#40D0E0)** highlights the current page, selected options and selected regions. Pair it with navy lettering. Hover uses a quieter tint.
- **Fin Gold (#F5C65E)** appears in Bilog’s illustration. Keep the warning legend independent.

### Neutral
- **Ink:** The main heading and body-text color; it gives the light interface a clear anchor.
- **Muted ink:** Supporting descriptions, secondary labels, and quiet metadata.
- **Surface white:** The page canvas, fields and dialogs.
- **Tidal line:** The border of controls.
- **Hairline (`--hair`):** Dividers between rows and panels.
- **Focus aqua:** The visible keyboard-focus outline color.

### Province Map
- **Province map water / province map water night:** The quiet sea-glass canvas behind the province outlines.
- **Province land:** The unselected region fill, with a pale shoreline stroke.
- **Province land hover:** The lighter teal hover and keyboard-focus fill.
- **Province land selected:** A teal fill with a white name in light mode, and a light aqua fill with a navy name in dark mode.
- Map selection never encodes catch counts, abundance or legality. Active warnings retain their severity fills during hover, selection and keyboard focus. Unknown or clear regions may use Fin Aqua for interaction; that highlight does not indicate verified coverage or safety.
- Province names appear as plain text on their shape when the shape is wide enough to hold them. Keep hazard descriptions in the warning callout and province details.

**The Review-Color Rule.** Keep amber for review or warning information and rose for errors; neither becomes a general brand accent.

## Typography

Use Instrument Sans for everything. Headings are 600, body text is 400 at 16px, and nothing is smaller than 13px. Text of 22px and up uses -0.02em letter spacing. Scientific names use the true italic, not a slanted regular.

The WOFF2 files and their license live in `public/fonts`. Filipino and English use the same files online and offline.

## Layout

Page gutters are 20px on phones and 40px from 768px. Keep a 4px spacing base. The journal and fish guide are a list with the chosen item beside it from 1024px; below that, the chosen item replaces the list and a back arrow returns to it.

The journal is one timeline by date. A trip and its catches share a day, and linked catches sit under their trip. Logging opens a 560px drawer on the right, or a full screen on phones. Fields people often skip stay under "More details".

### Explore

From 768px the map fills the page beside a 360px panel. On phones the province picker comes first, then a 320px map, then the panel content. The panel order is fixed: what to check before going out, the sea estimate, then recorded waters.

The sea estimate is for one point in northern Manila Bay and must always say so.

Province outlines use SVG paths as pointer and keyboard targets; one path is in the Tab order at a time, arrow keys move focus between provinces, and Enter or Space selects. A searchable shared dropdown provides an alternative for small islands. Map controls keep 44px interaction targets. Cavite water rows use the shared compact scale.

`src/data/phl-province-paths.ts` is generated from the pinned geoBoundaries PHL ADM2 simplified layer. The layer represents 2020 geography, credits NAMRIA, PSA, and OCHA Philippines, and is licensed CC BY 3.0 IGO; its provenance and exclusions are recorded in `data/research/alternatives/cavite/philippine-province-map-provenance.json`. It yields 81 source-era province outlines after excluding NCR district and independent-city features. The source retains one combined Maguindanao outline and uses the former name Compostela Valley for Davao de Oro. Keep the source year and non-navigation limitation visible. Hover updates the highlight and anchored name label without moving the camera. Clicking a region changes selection and preserves the camera; choosing a search result focuses that province. Focus selected frames any province, while Fit Philippines returns to the national view without changing selection. Mouse and horizontal touch drags pan within bounded map extents; vertical touch gestures continue to scroll the page. Only Cavite lists water areas, and only Manila Bay has reviewed records to open.

Respect dark theme and reduced motion.

## Elevation & Depth

Surfaces are flat. Only popovers (`0 8px 24px rgb(16 43 53 / 12%)`) and map controls (`0 2px 6px rgb(16 43 53 / 15%)`) use a shadow.

## Shapes

Controls use an 8px radius, photos 12px, dialogs 14px, and chips are pills. Keyboard focus uses a 3px outline. Honor reduced-motion preferences.

## Components

### Buttons
- 48px high, or 56px for the main action on phones. Every target is at least 44px.
- One filled button for each panel; the rest are outlined or plain.
- Deleting is outlined in dark red and always names what is deleted.

### Chips
- `.ui-chip` is for short choices such as date, water and outcome. The selected chip is Fin Aqua with a tick.

### Fields
- White, with a tidal-line border and a visible label above.
- Error text sits by the field or above the save button, and says what to do.

### Shared UI Rule for New Screens
- Use `.ui-card`, `.ui-button`, and `.ui-input` from `src/app/globals.css` for new surfaces and controls. These classes inherit the shared spacing, color, radius, focus, and coarse-pointer tokens.
- Use `DropdownSelect` from `src/components/dropdown-select.tsx` for choice menus, including its searchable variant when a list is long, and `CatchDatePicker` from `src/components/catch-date-picker.tsx` for date and calendar controls. Do not add native selects or separate date-picker markup for new UI.
- When a screen needs a new size or behavior, add a named variant to the shared component and its token-based styles. Avoid recreating the base card, dropdown, calendar, or field styles in a page stylesheet.
- This rule keeps new cards, dropdowns, and calendars aligned automatically through the shared primitives and global tokens.

### Species Photography
- Route every canonical species image through `SpeciesImage` and `src/lib/species-images.ts`; registry entries require a local asset path, media source, explicit cleared rights, and an independent identification source.
- On a fish page, use `object-fit: contain` so the whole animal remains visible. Small thumbnails may crop, because they lead to that page. Keep the image itself unmodified unless the recorded rights allow a derivative. Do not add decorative shadows, species clip art, or AI-generated images as biological references.
- Show photo source/creator, license or permission label, and identification reference below the image. Describe visible traits in alt text. If there is no cleared, identified photo or a registered local asset fails to load, show the explicit localized fallback and hide its credits; never use another species or the Bilog mascot as a substitute.
- Personal catch photos stay in the private catch journal and `My Species` collection; they are not canonical reference images. Keep species assets out of the install precache; the bounded runtime image cache may retain recently viewed images only. See [Species Image Standard](docs/SPECIES_IMAGE_STANDARD.md).

### Navigation
- Three places: Journal, Fish guide and Explore. Settings sits at the bottom of the sidebar, or behind the gear on phones.
- 232px labeled sidebar from 1024px, 104px labeled rail from 768px, and a bottom tab bar below that.
- The current page uses a sea-glass fill, and keeps its label.

### Province Selection
- **Shape:** Use the source province polygons with thin pale strokes. Do not add numbered dots or pulse animation.
- **Hover / focus:** Highlight unknown or clear regions in Fin Aqua with a thin polygon outline. Active warnings keep their hazard fill. Keyboard focus uses a visible 3px polygon stroke without a rectangular browser focus box.
- **Selected:** The searchable dropdown, the map and the panel share one selected province. Preserve every active warning fill.
- **Dismiss:** Escape closes the urgent warning card.
- **Keyboard / touch:** Keep one outline in the Tab order; arrow keys move focus, Enter or Space selects, and touch selects by tapping. Keep the searchable dropdown as an alternative for small or hard-to-target shapes.

### Weather and Water Warning Layer
- Default to unavailable coverage until a reviewed live publisher is connected. Demonstration mode is opt-in and carries a persistent fictional-data label on the toolbar, map and province details.
- Use dedicated emergency, warning, advisory and unavailable tokens, with readable hazard labels and a static urgent-province callout. The display levels are separate from the retained official warning category. Do not pulse markers.
- Show the highest ranked matching warning as the province fill. Keep selection and keyboard focus as province-shaped outlines. Partial-area and coastal warnings retain their listed affected locations; a province-level highlight does not mean every locality is affected.
- Preserve last-known colors with a diagonal SVG hatch when updates are unavailable or stale. A neutral state requires complete, fresh coverage; unavailable coverage stays gray except for the temporary Fin Aqua interaction highlight. Hazard filters explain that they affect the map while details retain all hazards.
- Keep warning details in the "Before you go out" part of the panel. Use the shared dropdowns and buttons, existing type scale, and light/dark semantic tokens.
- Use the shared ui-button--notice variant for the urgent map callout. Small legend swatches and the DEMO badge use 3px corners; the fixed demo watermark uses 4px corners to distinguish these compact annotations from cards and controls.
- Give the urgent callout separate select and dismiss buttons. Dismissing it leaves warning fills, the legend and warning count visible; a restore action appears below the map. A changed alert identity, validity, severity, demo scenario or stale state resurfaces the callout.


## Do's and Don'ts

### Do:
- **Do** keep the map, place choices, and their selected state easy to distinguish at a glance.
- **Do** use deep teal for actions and selection, and keep headings anchored in ink.
- **Do** pair warning and error colors with direct labels or supporting text.
- **Do** separate content with space and hairlines before reaching for a card.
- **Do** keep the 3px keyboard-focus treatment visible and honor reduced motion.

### Don't:
- **Don't** add faux-nautical decoration such as ropes, anchors, weathered paper, or generic fishing clip art.
- **Don't** use amber as a general accent or let status color replace a readable label.
- **Don't** spread shadows across every surface; reserve them for popovers and map controls.
- **Don't** imply that the 2020 province outlines are current legal, municipal-water, navigation, or fishing-access boundaries.
