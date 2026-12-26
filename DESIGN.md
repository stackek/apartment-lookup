# Klucz — design specification

An original interface informed by Material Design principles, not a copy of any Google product screen and without Google branding. Implemented in Svelte 5; tokens live in [`src/app.css`](src/app.css).

## 1. Concept & identity

- **Name:** Klucz (Polish: key). **Mark:** rounded-square ember tile with a custom line key icon; serif wordmark “Klucz” (no tagline in the chrome).
- **Mood:** warm paper surfaces, editorial serif headline with an italic ember accent, calm utility typography, photo-led listing cards. The price is the visual hero of every card.
- **Information on demand:** controls and data stay visible; descriptions of app functions, tips, caveats and statistics are hidden behind small **(i) InfoTip buttons**. Hover, keyboard focus or tap reveals a compact inverse-surface tooltip. Privacy and methodology dialogs remain detailed because the user opens them explicitly.
- **Photos on top:** results are a two-column grid of cards with full-width cover photos on top (no map on the right). The offer page begins its content with a photo mosaic and full gallery. Clicking a photo opens an in-page lightbox, not a new tab.
- **Map as a separate place:** the results page has no split view. A labelled “Mapa ofert (N)” button opens a large native map dialog (full-screen on phones), with a single embedded mini map on offer pages.
- **Originality:** custom palette (ember + spruce/teal + indigo source colours on warm paper), serif/sans pairing, price-dot/pill markers, concise Polish copy, zero Material symbols or Google branding. No external fonts or icon packages.

## 2. Color tokens (role-based)

All colors are semantic CSS custom properties. `[data-theme='dark']` overrides them; components never hardcode raw colors except the brand gradient, the dark photo overlay, and the lightbox stage.

| Role | Light | Dark |
| --- | --- | --- |
| `--bg` (page) | `#f4f1ea` | `#111411` |
| `--surface` (cards, bars, dialogs) | `#fffdf8` | `#1a1e1a` |
| `--surface-1` (inset panels, price panel) | `#f8f6f0` | `#202520` |
| `--surface-2` (chips, skeletons, tracks, placeholders) | `#efebe2` | `#272d27` |
| `--surface-3` (controls track) | `#e5e0d5` | `#303730` |
| `--surface-inverse` / `--on-surface-inverse` (tooltips, snackbar) | `#242923` / `#f7f4ec` | `#e8ede7` / `#151915` |
| `--on-surface` | `#1b201c` | `#e9eee8` |
| `--on-surface-variant` | `#515950` | `#b7c0b6` |
| `--on-surface-muted` | `#6e766d` | `#919b91` |
| `--outline` | `#7d867d` | `#8b958b` |
| `--outline-variant` | `#d8d4c9` | `#3c443d` |
| `--primary` (ember) | `#b4491f` | `#ffb392` |
| `--on-primary` | `#ffffff` | `#5d1c00` |
| `--primary-hover` | `#9c3c17` | `#ffc5ab` |
| `--primary-container` / `--on-primary-container` | `#fbdccd` / `#4a1803` | `#7d2f0f` / `#ffdccb` |
| `--teal` / `--teal-container` / `--on-teal-container` | `#0b6b60` / `#d2efe8` / `#063a33` | `#79d7c8` / `#0f3c36` / `#c9f4eb` |
| `--secondary-container` / `--on-secondary-container` | `#e2ebe5` / `#22352d` | `#2a3a34` / `#d3e6dd` |
| `--success` / `--success-container` / `--on-success-container` | `#256b45` / `#d5efdf` / `#0c3a22` | `#8ed6a8` / `#16452c` / `#c8f4d7` |
| `--warning` / `--warning-container` / `--on-warning-container` | `#8a5200` / `#ffe6b0` / `#402500` | `#ffd07a` / `#4a3200` / `#ffe9c2` |
| `--error` / `--error-container` / `--on-error-container` | `#a52f27` / `#ffdad5` / `#410806` | `#ffb4ab` / `#5c1612` / `#ffdad5` |
| `--olx` / `--olx-container` / `--on-olx-container` | `#0b6b60` / `#d2efe8` / `#063a33` | `#7ed9cd` / `#0f3b36` / `#c7f3eb` |
| `--otodom` / `--otodom-container` / `--on-otodom-container` | `#2c4a86` / `#dde7fa` / `#12264d` | `#abc4ff` / `#1b315e` / `#dce6ff` |
| `--scrim` | `rgba(17,20,17,.5)` | `rgba(0,0,0,.68)` |

**Role usage**

- `primary` = main CTA (“Szczegóły”, “Pokaż wyniki”, phone buttons, focus outlines, ember accents, active info icons, photo-count contrast on mosaic).
- `primary-container` = tonal buttons (“Mapa ofert”, “Filtry”, “Kopiuj”, method trigger icon), itemized price badge (`Cena z opłatami`), count pills, highlights.
- `success-container` = “Wszystko w cenie”, “Bezpośrednio”; `warning-container` = “Tylko najem — sprawdź opłaty”, demo warning banner; `error-container` = errors, destructive clear-data button.
- `olx*` and `otodom*` are reserved for source identity (badges, source buttons, map markers).
- `secondary-container` = selected nav state and switch/chip toggles.
- `surface-inverse` = InfoTip popovers and snackbars (flips automatically in dark mode).

**Elevation**

- `--shadow-1`: resting cards, brand mark.
- `--shadow-2`: card hover/focus-within, hovered buttons, map zoom controls, popups, loading pill.
- `--shadow-3`: dialogs (filter, map, photo lightbox, privacy, method), InfoTip popovers, snackbar, skip link.
- Light uses warm green-grey shadows; dark uses deeper black shadows. Surfaces also step tonally (`bg → surface → surface-1 → surface-2 → surface-3`).

**Shape & spacing**

- Radii: `--r-xs 8`, `--r-sm 12`, `--r-md 16`, `--r-lg 22` (cards), `--r-xl 28` (dialogs), `--r-full 999` (buttons, chips, fields, badges).
- Spacing rhythm: 4/8/12/16/20/24/32/40/56 px; gutters `clamp(16px, 3vw, 32px)`; container max `1420px`.

## 3. Typography

- `--font-sans`: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif` (no webfont download).
- `--font-display`: `"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, "Times New Roman", serif` for hero h1, brand, section titles, offer h1, dialog titles.
- Scale: hero `clamp(1.9rem, 3.2vw, 2.7rem)` / 1.0 (mobile 2 rem); dialog h2 ~1.5 rem; offer h1 `clamp(1.95rem, 3.4vw, 2.9rem)` / 1.08; results h2 `clamp(1.55rem, 2.1vw, 1.95rem)`; card title `1.13rem/1.32` weight 690; card price `clamp(1.62rem, 2.2vw, 1.9rem)` weight 770; detail price `clamp(2.15rem, 3.4vw, 2.8rem)` weight 780; body 0.93–1rem; meta 0.8–0.88rem; badges 0.7–0.73rem weight 750 (sentence-case 680–720 for price/seller/neutral badges); eyebrow 0.72rem uppercase letterspaced; InfoTip body 0.8rem/1.5.
- Numeric data uses `font-variant-numeric: tabular-nums` (`.tabular`).

## 4. Component grammar & states

- **Top app bar:** 64 px, sticky, translucent `surface` with backdrop blur, bottom hairline. Brand mark + serif “Klucz” (tagline removed to keep chrome clean). Desktop navigation: “Szukaj” (selected pill, `aria-current="page"`), “Jak liczymy cenę”, “Prywatność”. Mobile: icon buttons for method, privacy and a circular outlined theme toggle (sun/moon). Hover state layers via `color-mix`.
- **Hero:** compact single row — display headline “Wynajmij mądrzej.” plus an `(i)` InfoTip. The value proposition, three principles (Pełny koszt / Czyste sortowanie / Prywatnie) live only in that tooltip. No lede paragraph or feature cards in the chrome.
- **Sticky search & filter bar:** directly under the app bar (`top: var(--appbar-h)`), translucent surface, hairline. Pill keyword field with search icon and clear button; city select with building icon; sort select; tonal “Filtry” button with count badge; second row of removable filter chips + “Wyczyść filtry” only when filters are active. Placeholders and labels stay visible (functional); placeholder examples are short.
- **InfoTip `(i)` button:** 26 px ghost icon button, muted at rest, `surface-2` + primary on hover/focus/open. Popover is a fixed-position inverse-surface card (14 px radius, shadow-3, max-width 330 px / viewport-24 px), auto-flipped above the trigger and clamped inside the viewport; opens on hover, focus or tap and closes on mouse leave, focus loss, outside pointerdown or Escape. Rich content is supported: paragraphs, `.tip-list` bullets, muted notes, inline `<code>`, underlined `.link-btn` and buttons. Used for hero, results stats, load-more, map legend/tile policy, price caveats/methodology, address precision, contact availability, link hygiene, share explanation, and filter hints.
- **Buttons:** `filled` (ember), `tonal` (primary container), `outline` (surface + outline-variant), `text`, `neutral`, `danger`, source variants `olx`/`otodom`; sizes 40/36/48 px, icon-only 40/36 px, pill shape. States: hover color mix + elevation, pressed `translateY(1px) scale(.99)`, disabled 0.5 opacity and no pointer events, visible focus ring.
- **Chips:** outlined rest; pressed/selected uses `secondary-container` with inset ring and check icon; static chips for highlights; removable filter chips with 24 px circular X button. `aria-pressed` on toggle chips.
- **Inputs/selects:** 46 px pill/12 px fields, surface fill, outline-variant border, primary border + soft ring on `:focus-visible`; native selects with custom chevron; labels visible or `.sr-only`.
- **Results bar:** `Oferty {count}` + `(i)` InfoTip (search scope, analyzed count, ignored paid promotions, offers with extra fees, variable-cost count, exact-address count, merged duplicates, page limit/end note) on the left; tonal **“Mapa ofert {N}”** button (opens map dialog, disabled before results exist) and outline **“Udostępnij wyszukiwanie”** on the right. No summary line, trust-strip chips, or Lista/Mapa toggle remain in the chrome. On phones the actions become a full row: wide map button + square share icon.
- **Listing card (photo on top):**
  - Full-width cover button at the top (`aspect-ratio: 16/6.8` desktop, 16:9 mobile) with 16 px top radius inherited from the card. Lazy-loaded 480×360 CDN variant, hover zoom (scale 1.035, normal motion only), photo-count pill (“6 zdjęć”) bottom-right when more than one photo. Offers without photos show a slim tonal placeholder banner (icon + “Brak zdjęć” / “Zdjęcie niedostępne”). Image click opens the offer.
  - Body padding 1.05×1.2 rem, 0.68 rem rhythm: badges row (source, private/agency, cross-listed, demo) + date; title button; address + precision badge; meta pills (area, rooms, floor, price/m², distance from centre); up to three highlight chips; **price panel**; footer.
  - Price panel: tonal inset with ember radial tint; true total + `/ mies.`, status badge (`Wszystko w cenie` green, `Cena z opłatami` ember, `Tylko najem — sprawdź opłaty` amber), then components directly underneath: `X zł najem + Y zł czynsz administracyjny + … + variable italic`. Redundant notes removed (no “nie znaleziono dodatkowych opłat” / “wszystkie opłaty w cenie” text; badges and components carry it). Only degraded enrichment shows “brak opisu — cena może być niepełna”. Each card exposes a full breakdown `aria-label`.
  - Footer: direct phone (`tel:`) and e-mail (`mailto:`) buttons on the left when extracted; otherwise nothing (no contact hint text). Right: map-pin icon button (opens map focused on this offer), source-branded original link, filled “Szczegóły”. Card hover/focus-within raises to shadow-2 and strengthens the border.
  - Results grid: 2 equal columns ≥ 981 px, 1 column below; `align-items:start`; gap 14 px.
- **Offer detail view:**
  - Top bar: back button (“Wróć do wyników” / “Szukaj mieszkań”) + outline “Udostępnij ofertę”.
  - Header: source/seller/cross/demo badges, display h1, address + precision badge + `(i)` precision/pin tooltip, meta pills (area, rooms, floor, price/m², distance, date).
  - Layout grid desktop: main column + sticky 330–388 px aside. Main order: **photos → price → description → location → info**. Mobile order: **photos → price → contact/share aside → description → location → info**.
  - **Photos card (top):** minimal header “Zdjęcia (N)” + text button “Pokaż wszystkie zdjęcia (N)” / “Zwiń galerię”. Default 3-photo mosaic (`grid-auto-rows:150px` desktop / 112 px mobile): first photo spans 2×2, two side tiles; last visible tile carries a dark `+N zdjęć` pill. Expanded view is a uniform 3-column grid (2 columns mobile) of up to 12 photos, lazy except first two. 1 photo = wide single; 2 = pair. All photos are buttons opening the lightbox.
  - **Photo lightbox:** native `<dialog>` on a near-black stage, 1120×min(90dvh, 920px) desktop, full-screen mobile. Top bar: “X / N” counter + close button (initial focus). Stage: contained image, circular prev/next buttons (chevron mirrored for prev), keyboard `←`/`→` wrap around with `preventDefault`, Escape/backdrop/close dismiss; focus stays inside the modal. Bottom thumbnail strip (72×54 px, 2 px primary border on active, horizontally scrollable) selects any photo directly. No new tab is opened for photos.
  - **Price card:** eyebrow “Miesięczny koszt”, status badge + `(i)` InfoTip (method summary, base-only/variable caveats, parser notes, disclaimer, “Jak liczymy cenę?” button), large total, then breakdown rows with dot/dash markers: “Najem — cena z ogłoszenia”, fixed extras, dashed variable rows with right-aligned “poza sumą”, optional “Wszystkie opłaty w cenie” row, and a “Razem miesięcznie” strip (subline only when variable items exist). Source tags and per-row notes are hidden; the `(i)` popover carries them.
  - **Contact/aside:** contact card (eyebrow, initials avatar, name, optional `(i)` explaining portal-gated/masked contact, filled phone buttons, outline e-mail buttons, “Oryginalne ogłoszenie” heading + `(i)` link-hygiene note + OLX/Otodom brand buttons). Share card (eyebrow + `(i)` explanation, read-only clean internal link + tonal “Kopiuj”). Sticky top `appbar + 16px` on desktop, static on ≤1023 px.
  - **Description card:** heading “Opis ogłoszenia”, plain text with preserved line breaks, clamped at 10 lines with “Rozwiń cały opis”.
  - **Location card:** heading + precision badge, address row + `(i)` precision/map note, embedded mini map (250 px), or a short empty-state line when coordinates are missing.
  - **Info card:** facts grid (area, rooms, floor, price/m², seller type, source) + amenity chips.
- **Map dialog:** native `<dialog class="sheet map-dialog">`; desktop 1180×min(88dvh, 900px) rounded 28 px; mobile 100vw×100dvh, radius 0. Header: “Mapa ofert”, count pill, `(i)` InfoTip (mapped/exact/approx counts, legend explanation, zoom price-pill tip, tile policy note, “Prywatność mapy” button), close button (initial focus). Body: Leaflet map only — no extra headers/legends/footers inside the map. Custom zoom +/fit controls top-right; OSM attribution bottom-right. Mobile view becomes a full-screen map.
- **Map panel (shared):** loads automatically on mount — no consent gate. Tile URLs are requested with `referrerPolicy = 'origin'` before `src` assignment so OSM receives only the site origin. Source-coloured markers: filled dot (exact) vs hollow ring (approx); at zoom ≥ 12.5 they expand to price pills showing the true total (approx pills dashed). Keyboard-focusable markers; popups with badges, title, address, large total, component summary and “Zobacz szczegóły”. No map animations.
- **Filter drawer:** native `<dialog>`; right-side drawer 430 px desktop, bottom sheet < 640 px. Header “Filtry” + `(i)` with the general filter description; close button gets initial focus. Sections: price total min/max (heading + `(i)` explaining true-price filtering), area min/max, room chips 1/2/3/4+ (heading + `(i)` about “any”), source chips OLX/Otodom (heading + `(i)` about Otodom relay; at least one stays selected), private-owner switch (label + `(i)`), inline validation alert, sticky footer (text “Wyczyść filtry” + filled “Pokaż wyniki”). All former hint paragraphs are gone from the visible surface.
- **Privacy dialog:** explains auto-loaded OSM tiles with Origin referrer, auto-loaded OLX CDN photos, OLX direct + fallback relay, Otodom public relays, `localStorage` keys (theme + Otodom detail cache), sharing hygiene, and fair sorting. Buttons: “Wyczyść dane aplikacji” only (map is not consent-gated). Bottom sheet < 640 px.
- **Methodology dialog:** formula tiles, seven numbered rules, heuristic warning callout, page-limit note. Opened from top bar, footer, or the price `(i)` tooltip.
- **Feedback patterns:** skeleton cards (photo block + body blocks, 2-column grid), progress card with per-source status pills and determinate progress bar for Otodom enrichment, warning/error/info banners, empty/error state cards, snackbar (inverse surface, optional action, close, auto-dismiss, `role="status"`), spinners, loading overlay pill on the map. Empty-state cards are capped at 720 px and centered.
- **Footer:** minimal brand mark + “Klucz” and text links (“Jak liczymy cenę”, “Prywatność i źródła”, “O aplikacji”). No mission paragraph.

## 5. Responsive behavior

| Range | Behavior |
| --- | --- |
| **≥ 1280 px** | Full-width results with 2-column photo cards (gap 14 px; container max 1420 px). One-row search/filter bar. Hero compact. Map dialog 1180×min(88dvh, 900 px). Offer view: main + sticky aside; photos first, expanded gallery 3 columns, mosaic rows 150 px. Lightbox up to 1120×920 px. |
| **1024–1279 px** | Same two-column cards and split offer view; map dialog width `calc(100vw - 32px)`; search bar still one row. |
| **981–1023 px** | Search controls switch to 2 rows (search spans full width; city, sort, Filtry on row 2). Cards remain 2 columns. Offer view becomes one column (photos → price → contact/share → description → location → info); aside static. |
| **721–980 px** | Cards collapse to 1 column; map dialog scales to viewport; hero and top controls unchanged. |
| **≤ 720 px** | Hero becomes 2 rem headline + `(i)` (12 px top padding). Search controls: search full row, city/sort 2 columns, Filtry full-width row. Results actions become a row under the heading: “Mapa ofert (N)” stretches, share button becomes a 38 px icon. Cards become single-column with 16:9 cover, body padding 0.95/1 rem, footer actions wrap under contacts. Skeleton photo switches to 16:9. |
| **≤ 640 px** | All dialogs except the map/lightbox become bottom sheets (100vw, top-rounded, max 92dvh, slide-up animation). Map dialog and photo lightbox become full-screen (100vw × 100dvh, no radius). Offer cards reduce padding; gallery mosaic rows 112 px; expanded gallery 2 columns; lightbox nav buttons 42 px; thumbnails 62×46 px. Experiences no horizontal overflow at 390×844. |
| **Touch / safe areas** | Interactive targets ≥ 36–48 px; dialog footers respect `env(safe-area-inset-bottom)`; InfoTips work via focus/tap and close on outside pointerdown; photo count/lightbox controls sized for touch. |

Verified widths: 1440×1000 desktop, 1280×800, 390×844 mobile (no horizontal page overflow).

## 6. Keyboard focus & accessibility

- Global `:focus-visible` = 3 px solid `--primary` with 2 px offset; inputs/selects use primary border + 3 px `color-mix` ring. Mouse clicks do not show rings on non-input controls.
- **Skip link** (“Przejdź do treści”) appears instantly at top-left on first Tab (no transition delay); activates `main#main-content` without changing the hash route.
- Native interactive elements only: `button`, `a`, `input`, `select`, native `<dialog>`. No clickable `div`s. Card photo button is `tabindex="-1"` + `aria-hidden` to avoid duplicate focus stops; title button and “Szczegóły” are the keyboard entries.
- **InfoTip:** real `<button aria-label="…" aria-expanded>`; popover `role="tooltip"`; opens on `mouseenter`, `focusin` and click; stays open while focus moves into interactive tooltip content; closes on `mouseleave`, `focusout` outside the wrapper, outside `pointerdown`, click on another tip, or Escape (which also blurs the trigger). No content is hover-only.
- **Dialogs:** native `showModal()` provides focus trapping, inert background and Escape dismissal; backdrop click and close buttons work. Initial focus is explicitly placed on each dialog’s close button so an InfoTip near the title does not open automatically. The hidden search view is `inert` + `aria-hidden` while an offer is shown.
- **Lightbox:** initial focus on the close button; `←` / `→` step through photos (wrapping around) with `preventDefault`; thumbnail buttons expose `aria-label="Pokaż zdjęcie N"` and `aria-current="true"` for the active one; Escape/backdrop/close dismiss; focus remains inside the modal while open.
- **Map:** Leaflet markers are `tabindex="0"` buttons with descriptive `alt`/`title`; Enter opens the popup; custom zoom/fit buttons are native buttons with labels. The map’s explanation, legend and privacy link are in the header `(i)` tooltip, reachable by keyboard.
- Dynamic regions: loading progress (`aria-live="polite"`, `role="progressbar"` with min/max/now), banners (`role="status"`/`"alert"`), toast (`role="status"`, `aria-live="polite"`), results grid (`aria-live="polite"`), source status with icons + text.
- State never colour-only: badges carry text; map markers change shape (filled vs hollow/dashed); active nav/chips use pill fills + check icons + `aria-current`/`aria-pressed`; photo count and `+N zdjęć` overlays carry text.
- After opening an offer, focus moves to the offer `h1` (`tabindex="-1"`); returning moves focus to the results heading and restores scroll position.
- Headings: one `h1` per view (search hero / offer title); sections and cards use `h2`/`h3`; dialogs use `aria-labelledby`.
- Native form semantics: switch uses `role="switch"` + `aria-checked` + label reference; inputs have labels; filter validation uses `role="alert"`.
- Forced-colors mode adds explicit `ButtonText` borders to buttons, chips, cards, inputs and selects.

## 7. Reduced-motion behavior

- `@media (prefers-reduced-motion: reduce)` sets scroll-behavior to auto and collapses animation/transition durations to 0.01 ms, disables skeleton shimmer (static surface), removes button press transforms, and shortens dialog/snackbar motions.
- JavaScript respects the same preference: Leaflet never animates (`fitBounds/setView/setZoom` use `animate: false`); map dialog/lightbox do not depend on animated opening; “Pokaż na mapie” opens a dialog rather than flying the page.
- InfoTip only fades opacity (120 ms, normally instant under reduced motion). The lightbox has no entrance animation. Photo hover zoom and card hover elevation are transition-only and become instant under reduced motion.
- No autoplay, carousels, parallax, or looping decorative motion exist.

## 8. Light/dark theme

- Theme tokens are defined for light in `:root` and overridden in `[data-theme='dark']`; `color-scheme` is set so native selects/scrollbars match.
- An inline script in `index.html` reads `localStorage['klucz:theme']` (or `prefers-color-scheme`) before first paint, sets `data-theme` and the `<meta name="theme-color">` (`#f4f1ea` light / `#111411` dark), preventing a flash.
- App default follows system changes live until the user presses the theme toggle; the toggle stores an explicit `light`/`dark` override and updates `data-theme`, `color-scheme`, and theme-color meta. Clearing app data removes the override and returns to system.
- Dark specifics: surfaces step up from `#111411` to `#1a1e1a`, `#202520`, `#272d27`; primary becomes light ember `#ffb392` on dark text; source colours become lighter tints on deep containers; OSM tiles receive `filter: brightness(.78) contrast(1.06) saturate(.74) hue-rotate(5deg)` on a dark canvas; map controls, markers and popups use theme tokens. Photo overlays and the lightbox stay near-black in both themes (photos are viewed on a neutral dark stage).
