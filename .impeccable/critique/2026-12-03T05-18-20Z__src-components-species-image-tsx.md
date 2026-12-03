---
target: Bangwit species imagery and feeding-guide photo component
total_score: 33
max_score: 40
na_heuristics: ""
p0_count: 0
p1_count: 1
target_identity: "file:C:\\Users\\Joseph T Lopez\\Documents\\Codex\\2026-09-27\\realtime-voice-chat-3\\work\\bangwit-next\\src\\components\\species-image.tsx"
target_fingerprint: "sha256:441866d415b0479824f4ee1649655ff1beb39d1253cd5b5568cda13a1396f814"
target_path: "C:\\Users\\Joseph T Lopez\\Documents\\Codex\\2026-09-27\\realtime-voice-chat-3\\work\\bangwit-next\\src\\components\\species-image.tsx"
timestamp: 2026-12-03T05-18-20Z
slug: src-components-species-image-tsx
---
Method: dual-agent (A: /root/image_design_review · B: /root/image_detector_review)

# Impeccable critique — Bangwit species image component

## Design specificity
Distinctly Bangwit: the surface ties each field-guide image to an accepted taxon, an image identification source, reuse terms, and contextual diet evidence. It avoids treating a reference photo as proof of local occurrence or catchability. Visual identity is product-specific and evidence-led.

## Design health score

| # | Heuristic | Score | Key issue |
|---|---|---:|---|
| 1 | Visibility of system status | 3/4 | Reviewed date and result count are visible; failed local image loads lack a recovery state. |
| 2 | Match system / real world | 4/4 | Fish names, profiles, study context, and limitations use relevant terms. |
| 3 | User control and freedom | 3/4 | Search, food filtering, clear actions, and collapsible source details are available. |
| 4 | Consistency and standards | 4/4 | One shared component applies the same photo, credit, and fallback pattern. |
| 5 | Error prevention | 4/4 | Cleared rights and matching taxon key/name gate canonical image display. |
| 6 | Recognition rather than recall | 4/4 | Scientific name, visible traits, and linked identification reference sit with the photo. |
| 7 | Flexibility and efficiency | 3/4 | Search and food-group filtering narrow the seven guide entries. |
| 8 | Aesthetic and minimalist design | 3/4 | The 4:3 contain frame preserves whole-fish details; credits can grow tall in the narrow column. |
| 9 | Error recovery | 2/4 | An unregistered taxon gets the fallback, but a registered file that fails to load does not. |
| 10 | Help and documentation | 3/4 | Credits and study context are useful, though the image provenance is dense. |
| **Total** |  | **33/40 — Good** | Strong safeguards; harden broken-asset handling. |

## Cognitive load
Low to moderate. Separate entries, search, and filtering make the seven guides scannable. The food filter has eight category choices plus “all”; source, creator, license, and identification details add density but stay grouped below the photo.

## Emotional journey
The verified-photo fallback and visible source trail build trust. A missing photo is safer than a mismatched fish. A broken local asset can leave an apparently empty image frame and undermine that trust.

## Strengths
- Whole-fish framing preserves fins, body shape, scale bars, and other visible details.
- Image identification and reuse rights remain separate from local occurrence evidence.
- No Bilog mascot or other fish is substituted when an approved photo is unavailable.

## Priority issue
- [P1] Broken asset recovery: the component validates the registry record and local path pattern but has no image-load error fallback. Add an `onError` state that shows the same localized unavailable-photo treatment. Consider a release-time registry-to-file integrity check for future entries.

## Persona red flags
- First-time fisher: diet evidence is distinguished from bait effectiveness, but provenance details can compete with the concise species summary.
- Accessibility-dependent user: source code provides descriptive alt text and visible linked credits; live keyboard and screen-reader behavior was not verified.

## Minor observations
- Visual inspection of all six local files found each image consistent with its registry description; this is not scientific re-identification.
- The exact `/species` browser view remained behind the prototype terms/privacy notice; the notice was not accepted because that browser origin was not authorized for this check.
- The detector reported no findings on `src/components/species-image.tsx`, `src/components/feeding-guides.tsx`, or `src/app/species/page.tsx`.
- Browser script-injection preflight was read-only, so the detector overlay could not be installed. The temporary servers and review tabs were closed.

## Provocative questions
- Can compact photo credits stay readable while preserving source, creator, license, and identification links?
- Should the photo caption explicitly say it is a general visual reference when the source locality differs from the selected fishing area?

Questions skipped: the user has already directed full species-image alignment and asked to continue; no preference is needed for the single fallback fix.
