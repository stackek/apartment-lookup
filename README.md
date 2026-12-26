# Klucz — wynajem bez ściemy

Static, privacy-friendly web app in **Svelte 5 + Vite** that searches apartment rentals on **OLX** and **Otodom** together. No backend. Deployable to GitHub Pages as-is.

Polish UI. The name means “key”; the tagline is “wynajem bez ściemy” (renting without the nonsense).

## What it does

- **Location tolerance & custom towns:** the city field accepts any Polish city/town — pick a predefined one or type your own. Predefined cities have fixed centres; custom towns are geocoded once through OpenStreetMap Nominatim. The **Lokalizacja** filter section takes a radius in km: the chosen city is only the centre pin, and the portal search asks for nearby offers (`search[dist]` on OLX, `distanceRadius` on Otodom) so offers from beyond the city boundary appear too. With the maximal/large radius above a portal's supported maximum, the search widens to all of Poland and is filtered locally. Listings with coordinates pass when they are inside the straight-line circle, regardless of their city; listings without coordinates pass only when the offer reveals just the selected city (no street/pin) and that city matches. All other filters still apply. The map dialog draws the active circle as a dashed outline.
- **Combined search:** fetches OLX and Otodom listing pages in parallel, normalises them into one model, enriches Otodom offers with their detail pages (description, exact address, coordinates, contact, photos), then merges duplicates that are cross-listed on both portals (both original links are kept).
- **True monthly price:** every card shows the total monthly cost and, directly below it, the components: `najem (cena z ogłoszenia) + czynsz administracyjny + media / internet / parking z opisu`. Otodom's structured “czynsz” (`rent`) and OLX's “Czynsz (dodatkowo)” parameter (`rent`) are added and de-duplicated against the description. “Wszystko w cenie”, “czynsz w cenie najmu”, advances, ranges, per-person amounts, `wg zużycia` items, explicit totals (“Razem 3 700 zł”), junk rent values (`1 zł`) and conflicting description vs. portal data are handled. The full breakdown is on the offer page, with calibration notes and the methodology link inside the price `(i)` tooltip.
- **Truly sorted, no paid promotion:** the app never uses promoted flags for ordering or labels. Sort keys: true total price ↑/↓, price per m² ↑, distance from city centre (nearest first), district A–Z, area ↓/↑, newest. Promoted ads are counted and reported inside the results `(i)` tooltip as “pominięte w sortowaniu”; they remain in the result pool and are ranked exactly like every other offer.
- **Apartment-only guard:** OLX's flat-rental category occasionally contains storage rooms, parking spaces, single rooms, hostels, short-term or per-person “worker housing” ads. A conservative heuristic removes obvious non-apartments, room-only ads, foreign-language per-bed ads and absurdly cheap per-person ads (`< 950 zł` or `< 12 zł/m²` for larger flats) while keeping normal listings, including cheap ones in smaller cities.
- **Photos fetched and shown automatically:**
  - Result cards are a 2-column grid on wide screens; each card starts with a full-width **cover photo carousel** on top (16:6.8 desktop, 16:9 mobile), a `1 / N` photo counter and prev/next arrows. Arrows and horizontal swipe on phones walk through the card's photos without opening the offer; tapping the photo still opens the offer. Missing photos show a styled placeholder.
  - OLX/Otodom images come from `ireland.apollo.olxcdn.com`. The CDN accepts an `;s=WxH` suffix, so the app requests small variants for cards (`480×360`), gallery thumbs (`640×480`) and the lightbox (`1600×1200`) instead of full-size uploads (`src/lib/images.ts`).
  - The offer page puts the **gallery at the top**: a 3-photo mosaic (large hero + two side tiles, with a `+N zdjęć` badge) and “Pokaż wszystkie zdjęcia (N)” to expand into a full grid. Up to 12 photos are kept per offer.
  - Clicking any gallery photo opens an **in-page lightbox dialog** — no new tabs. Walk with the on-image prev/next arrows, keyboard `←` / `→`, touch swipe on phones, or the thumbnail strip. `Esc`, the close button, or a backdrop click closes it. Focus starts on the close button; the dialog is modal and traps focus.
  - Images use `referrerpolicy="no-referrer"` and lazy loading below the fold.
- **Addresses & map:**
  - Structured street from Otodom, house number recovered from the description (including inflected Polish street names, e.g. `ul. Łucka` + `ul. Łuckiej 15` → `ul. Łucka 15`), or street/number extracted from title/description. OLX pins are always marked as approximate (the portal only provides an area).
  - The search page has **no map beside the results**. Results use the full width (2-column card grid), with a separate **“Mapa ofert (N)” button** in the results bar that opens a large map dialog (full-screen on phones). A map icon on each card opens the same dialog focused on that offer. When a radius filter is active, the map draws the circle as a dashed outline.
  - The map loads immediately when opened — no consent gate or extra click. Leaflet is dynamically imported (~43 KB gzip JS + 6 KB gzip CSS, separate chunks). Markers are source-coloured: filled dot = exact, hollow ring = approximate; at zoom ≥ 12.5 price pills show the true monthly total. Keyboard-focusable markers open accessible popups with price, components and “Zobacz szczegóły”.
  - Offer pages embed a single-pin mini map in the location card (also auto-loaded).
- **Contacts where possible:** phones (mobile/landline formats, `+48`, separators) and e-mails from the description are extracted, including simple obfuscations like `name (at) domain (dot) pl`. Partially masked phones are flagged, not guessed. Portal-gated contacts show original OLX/Otodom buttons; the explanation lives behind an `(i)` tooltip next to the contact name.
- **Clean interface, explanations behind `(i)`:** functional controls are always visible; value propositions, result transparency stats, map legend/tile notes, price caveats, address precision explanations, link-cleaning notes, share copy and filter tips live in small `(i)` buttons (`InfoTip.svelte`). They open on hover or keyboard focus, also on tap/click, position themselves inside the viewport (`position: fixed`), and contain clickable links/buttons (e.g. “Jak liczymy cenę?”, “Prywatność mapy”). Explanatory modals (methodology, privacy) remain detailed because the user explicitly opens them.
- **Ulubione (favourites):** a heart on every result card and offer page saves the offer. Favourites live in long-lived first-party cookies (`klucz_fav_*`, 2 years, one cookie per offer, up to 24 offers) on the device — no account, no server. Each cookie stores a compact snapshot (title, address, monthly total, area, rooms, cover image URL) so `#/ulubione` still renders after reopening the app without refetching listings; opening an offer fetches current details. Cookies are `Path=/`, `SameSite=Lax`, and `Secure` on HTTPS. Removing a heart deletes only that cookie; “Wyczyść dane aplikacji” removes all of them.
- **Share links:**
  - Search link (hash route) stores **every** search & sort option (`city` including custom towns, `q`, `sort`, `pmin`, `pmax`, `amin`, `amax`, `rooms`, `radius`, `src`, `own`, `page`). “Udostępnij wyszukiwanie” opens the native OS share sheet on mobile (Web Share API), falling back to copying the URL; desktop copies it.
  - Offer link inside the app: `#/oferta/{olx|otodom}/{id}?u={canonicalOfferUrl}`. It opens the offer detail view; if it is not in memory, the app fetches it directly from the portal. In-app links add `&back=...` so “Wróć do wyników” / “Wróć do Ulubionych” restores the previous view; copied/share links strip `back`. “Udostępnij ofertę” uses native share on mobile; the separate “Kopiuj” button always copies.
  - Original offer link on OLX/Otodom: canonical `https://www.olx.pl/...` / `https://www.otodom.pl/...` URL with all tracking query parameters removed, opened with `rel="noopener noreferrer"` and `referrerpolicy="no-referrer"`. Cross-listed flats show both original buttons.
- **No tracking components:** no analytics, ads, tracking cookies, external fonts, CDN scripts, or social widgets. No server. Uses `localStorage` for theme, a 3-hour Otodom detail cache and a 30-day geocode cache for custom towns, plus first-party cookies only for Ulubione. Privacy dialog explains every external request and lets you clear all app data and favourites.
- **Light/dark theme:** system preference on first load, explicit toggle persisted locally, no flash of wrong theme. OSM tiles and embedded maps are toned down with a CSS filter in dark mode.

## No backend — how data gets in

| Source | Transport | Notes |
| --- | --- | --- |
| OLX listing/detail HTML | Direct browser `fetch` (OLX sends `Access-Control-Allow-Origin: *`), CORS relay only as fallback if direct fetch is blocked; mobile clients request `m.olx.pl` directly because OLX redirects `www.olx.pl` there without CORS headers on the 302 | No backend, no cookies, no referrer |
| Otodom listing/detail HTML | Public CORS relay (`proxy.cors.dev`, fallback `www.codetabs.app`) | Otodom sends no CORS headers, so a static page cannot read it directly |
| Addresses / geocoding | Data supplied by the portals & regex extraction from the description; predefined cities carry their own centres | Custom towns are geocoded on demand through OpenStreetMap Nominatim (`nominatim.openstreetmap.org`), cached locally for 30 days; predefined cities never call a geocoder |
| Map tiles | **OpenStreetMap standard tiles** `https://tile.openstreetmap.org/{z}/{x}/{y}.png` by default | No API key. Policy-compliant referrer: tile images set `referrerPolicy = 'origin'`, which overrides the page-wide no-referrer meta and sends only the site origin (`https://user.github.io`). Tiles load automatically with the map. For heavier traffic set `VITE_TILE_URL` to another open tile server or your own. |
| Photos | OLX/Otodom CDN (`ireland.apollo.olxcdn.com`) | Loaded automatically: card covers, gallery thumbs and lightbox images; sized via CDN suffix; `referrerpolicy="no-referrer"` |

**Privacy trade-off, stated openly in the UI:** the relays are transport-only and see the user's IP plus the Otodom request URL. OLX sees the user's IP directly (like visiting OLX); if the direct request is blocked, the fallback relay sees it. OpenStreetMap sees the user's IP and site origin when the map is opened, and sees the entered town name plus the user's IP only when a custom town outside the predefined list is resolved (Nominatim, no cookies/referrer). OLX's CDN sees the user's IP when photos load (no referrer/cookies). Users can restrict search to OLX only in the filters, replace the relays via `VITE_RELAYS`, or replace the tile server via `VITE_TILE_URL`.

### Map tile policy

The earlier 403 from OSM happened because tile requests were sent without any `Referer` (`no-referrer`), which OSM explicitly blocks (`x-blocked: No referer sent. Access denied`). The map now:

1. uses the OSM standard tile server by default (no API key);
2. requests tiles with `referrerPolicy = 'origin'` **before** setting `src` (custom `createTile`), so OSM receives `Referer: https://<your-pages-host>/`;
3. keeps the OSM attribution with a working link (opens in a new tab, `noopener noreferrer`);
4. uses browser HTTP caching and loads tiles automatically only when the map dialog/embedded map is shown.

OSM's standard tile server is donated infrastructure; if you expect substantial traffic, set `VITE_TILE_URL` to another open provider or your own tile server.

### Custom relays / tiles

Copy `.env.example` to `.env` (or set GitHub repository variables with the same names for the workflow):

```bash
# {url} = raw target URL, {urlEncoded} = encodeURIComponent(target URL)
VITE_RELAYS=https://my-relay.example.workers.dev/?url={urlEncoded}
# Any raster XYZ tile server; you are responsible for its usage policy/attribution
VITE_TILE_URL=https://tile.openstreetmap.org/{z}/{x}/{y}.png
```

Defaults when unset:

```
VITE_RELAYS=https://proxy.cors.dev/{url},https://www.codetabs.app/v1/proxy?quest={urlEncoded}
VITE_TILE_URL=https://tile.openstreetmap.org/{z}/{x}/{y}.png
```

Public relays can rate-limit or go offline. In that case the app shows a source warning with a retry button. If both sources fail, it falls back to a clearly labelled synthetic demo dataset (never silently presented as live data). Demo offers have no photos and show the placeholder.

## URL scheme

Hash routing is used so GitHub Pages works without server-side rewrites, including project pages under `/<repo>/`.

### Search

`#/szukaj?city=warszawa&sort=price_asc&q=...&pmin=...&pmax=...&amin=...&amax=...&rooms=2,3&radius=10&src=olx&own=1&page=2`

| Param | Meaning | Default |
| --- | --- | --- |
| `city` | predefined id (`warszawa`, `krakow`, … `rzeszow`, `all`) or a custom town id `custom:<nazwa>` (e.g. `custom:Myślenice`) | `warszawa` |
| `q` | keyword(s), all tokens must occur in title/description/address | empty |
| `sort` | `price_asc`, `price_desc`, `ppm_asc`, `distance_asc`, `district_asc`, `area_desc`, `area_asc`, `newest` | `price_asc` |
| `pmin`, `pmax` | min/max **true monthly total** in PLN | none |
| `amin`, `amax` | min/max area in m² | none |
| `rooms` | comma-separated subset of `1,2,3,4` (`4` means 4+) | any |
| `radius` | location tolerance in km (0.1–500), circle around the selected city/town centre used as a pin; portal search extends beyond the city (or widens to all of Poland above portal limits), combined with all other filters | none |
| `src` | sources: `olx`, `otodom` (only written when not both) | both |
| `own` | `1` = private owners only | off |
| `page` | source page depth, 1–5 (only written when > 1) | 1 |

Defaults (`city=warszawa`, `sort=price_asc`, both sources, page 1, no optional filters) are omitted except `city` and `sort`, which are always included. Filter changes update the URL via `history.replaceState`; opening an offer pushes a history entry so browser Back works too.

### Offers

```
#/oferta/otodom/68753143?u=https%3A%2F%2Fwww.otodom.pl%2Fpl%2Foferta%2F...&back=%23%2Fszukaj%3F...
```

- `u` must be an `https://www.olx.pl/...` or `https://www.otodom.pl/...` URL; anything else is rejected.
- `back` is optional, accepted only if it points to `#/szukaj...` or `#/ulubione`, and omitted from copied offer links.
- The offer view fetches details directly when opened cold. Demo offers resolve by their `demo-...` id.

### Ulubione

`#/ulubione`

Saved offers from the persistent first-party cookies (`klucz_fav_*`). Each card opens `#/oferta/...` with `back=#/ulubione`; the detail page can return straight to Ulubione.

## How the price is calculated

Implementation: [`src/lib/cost.ts`](src/lib/cost.ts), tests: [`src/lib/cost.test.ts`](src/lib/cost.test.ts) (36 cases, many based on real listing phrasing).

1. **Base** = listing price from the offer (PLN only). Additional monthly fee comes from the portal's structured field — Otodom `rent` (`rentPrice`) or OLX param `rent` (“Czynsz (dodatkowo)”) — and junk values `≤ 1 zł` are ignored. Trailing `zł`, `PLN`, `,-`, thousands separators (`1 900,00`, `1.900,00`), ranges (`150–200 zł` → average 175, noted) and amounts without currency in cost lists (`czynsz administracyjny 805,33`) are parsed.
2. **Description scan:** HTML → plain text → sentences → clauses (parentheses-aware; `+` / `plus` split only after an amount or when not a heading like `Czynsz administracyjny + media: 650 zł`).
3. **Components:** `czynsz administracyjny`, `opłaty eksploatacyjne`, `opłaty do wspólnoty`, `opłata za części wspólne`, lump sums (`opłaty dodatkowe`, `media`, `ryczałt`, parenthetical “900 zł (zawiera: czynsz..., prąd)”), `prąd`, `gaz`, `woda`, `ogrzewanie`, `wywóz odpadów`, `internet`, `telewizja`, `parking/garaż`, `komórka lokatorska`. Per-person markers add `(za osobę)` in the component label.
4. **Exclusions:** `kaucja`, `prowizja`, `wpisowe`, `jednorazowe`, `odstępne` (when referring to the rent itself), optional items (`opcjonalnie`, `możliwość wynajęcia...`), extra-person conditional prices (`przy dodatkowej osobie...`), and clauses already included in the price.
5. **Inclusive detection:**
   - All-inclusive (`wszystkie opłaty w cenie`, `w tym wszystkie opłaty`, `media w cenie`, `bez dodatkowych opłat`, `all inclusive`, ...) → total = base, status `Wszystko w cenie`.
   - Admin-only inclusive (`w cenie najmu zawarty jest czynsz administracyjny`, `w tym czynsz administracyjny`, `z czynszem administracyjnym`, ...) → admin fee is not added again, but media variables/add-ons still are.
   - If the portal supplies a structured rent (Otodom `rent` or OLX “Czynsz (dodatkowo)”), it stays authoritative; description duplicates are dropped, and conflicting admin amounts add a note in the price `(i)` tooltip.
6. **Variable costs** (`wg zużycia`, `wg licznika`, `we własnym zakresie`, `w gestii najemcy`, trailing `+ prąd + gaz`, `plus media`, possible surcharges) become separate “poza sumą” items and are never guessed into the total. Mixed sentences are split by nearest cause marker (e.g. `prądu i gazu według zużycia oraz internet we własnym zakresie` → two separate variable items). Negated items (`brak dodatkowych opłat za gaz...`) and inclusive fragments are masked.
7. **Explicit totals** (`Razem 1860,-`, `Łącznie 4 050 zł/mies.`, `Łączny koszt miesięczny: 3 700 zł`, `3450 plus media`, `czynsz najmu 3 800 zł (w tym 2 570 zł dla właściciela oraz 1 230 zł opłat administracyjnych)`) reconcile the components. Under-counting adds the difference (or tops up the structured admin fee); over-counting from mis-parsed description items is replaced by the stated total.
8. **Confidence status:** `Wszystko w cenie`, `Cena z opłatami` (fixed extras and/or variables) or `Tylko najem — sprawdź opłaty` (nothing found; the price `(i)` tooltip explains the price may be incomplete). If the description states a rent amount different from the offer price by more than 5% / 50 zł, a note tells the user to verify.
9. **Limitations:** parsing is heuristic. The UI always says in the `(i)` tooltip that it is a calculation, not an offer, and links to the methodology dialog. No parser can know unstated costs or future price changes.

## Addresses, contacts, map, photos

- `src/lib/address.ts`: `ul.`, `al.`, `pl.`, `os.`, `rondo`, `bulwar` prefixes (with initials like `T. Korzona`), structured street + number recovery using inflected stems and first/last word matching, title fallback for forms like `Różyckiego 26`, prefix normalisation (`Józefa Chłopickiego` → `ul. Józefa Chłopickiego`, `Marywilska 60e` → `ul. Marywilska 60E`), display `street, district, city`. Precision: `exact` (structured or description with number), `approx` (street without number), `area` (district/city only). The precision badge stays visible; the longer explanation is behind `(i)`.
- `src/lib/contacts.ts`: phones/e-mails/masked phone detection, tested against prices, areas and masked OLX numbers.
- `src/lib/images.ts`: CDN variant helpers (`;s=WxH`), tested. Cards use `cardCover` (4:3 crop request at 480×360) displayed in a 16:6.8/16:9 top banner; gallery thumbs 640×480; lightbox 1600×1200.
- `MapPanel.svelte`: Leaflet; OSM tiles with `Origin` referrer; source-coloured markers, price pills, keyboard-focusable markers, accessible popups, custom zoom/fit buttons, no map animations; dark-mode tile filter. Loads automatically on mount inside the map dialog or mini map.
- `MapDialog.svelte`: native modal map dialog; desktop 1180×min(88dvh, 900px), mobile full-screen; title, mapped-offer count, close button, map `(i)` tooltip with counts, legend explanation, tile policy and privacy link. Offer popups call “Zobacz szczegóły” which closes the dialog and opens the offer.
- `InfoTip.svelte`: hover/focus/tap `(i)` button; popover rendered with `position: fixed` and auto-flipped inside viewport so it escapes scroll containers and card clipping; closes on mouse leave, focus loss, outside pointerdown or `Esc`; interactive content inside remains keyboard reachable.

## Privacy & local data

`localStorage` keys (all prefixed `klucz:`):

- `klucz:theme` — explicit light/dark choice (`null` = follow system).
- `klucz:otodom-detail:<slug>` + index — parsed Otodom detail data (no HTML), TTL 3 h, pruned to 140 entries.
- `klucz:city-geocode:<slug>` — geocoded centre and portal paths for custom towns entered outside the predefined list, TTL 30 days.

First-party cookies (app origin only, never sent to OLX/Otodom/relays because fetches use `credentials: 'omit'`):

- `klucz_fav_<source>_<id>` — one per favourite offer; compact encoded snapshot, `Max-Age` 2 years, `Path=/`, `SameSite=Lax`, `Secure` on HTTPS. Up to 24 favourites.

“Wyczyść dane aplikacji” in the privacy dialog removes every `klucz:*` localStorage key and every `klucz_fav_*` cookie, clears the in-memory offer registry and returns the theme to the system preference.

External requests are made only to:

- `www.olx.pl` (direct, fallback relays) and `proxy.cors.dev` / `www.codetabs.app` (Otodom + fallback),
- `nominatim.openstreetmap.org` only when a custom town outside the predefined list is resolved (no cookies, no referrer),
- `tile.openstreetmap.org` when a map is loaded (with `Referer: <site origin>`),
- `ireland.apollo.olxcdn.com` for listing photos (cards, gallery, lightbox; no referrer).

The document sets `<meta name="referrer" content="no-referrer">`. Fetches use `credentials: 'omit'` and `referrerPolicy: 'no-referrer'`. External anchors and photos add `referrerpolicy="no-referrer"`. Map tile images are the single intentional exception: they set `referrerPolicy = 'origin'` because OSM's tile policy requires a referrer. The only cookies are first-party `klucz_fav_*` cookies on the app origin for Ulubione; no cookies are sent to external services.

## Scripts

```bash
npm install
npm run dev       # Vite dev server on 0.0.0.0:5173
npm run build     # static output in dist/
npm run preview   # serve dist/ locally
npm run check     # svelte-check (TypeScript + Svelte a11y/CSS)
npm test          # Vitest: cost parser, routing, favourites cookies, sharing, transport, etc.
```

Current verified state: `npm run check` → 0 errors / 0 warnings; `npm test` → 108 tests passing in 13 files; `npm run build` → ~89 KB gzip initial JS + ~14 KB gzip CSS, Leaflet split into lazy chunks (~43 KB + 6.4 KB gzip).

## GitHub Pages deployment

1. Push the repository to GitHub (default branch `main`).
2. Repository **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. The included workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) runs `npm ci`, `npm run check`, `npm test`, `npm run build`, and deploys `dist/`.
4. Optional repository variables: `VITE_RELAYS`, `VITE_TILE_URL` (see `.env.example`).

Vite uses `base: './'`, so the build works at `https://<user>.github.io/<repo>/` without configuring a base path. Hash routing means no 404 fallback is needed; `public/.nojekyll` is included.

## Project structure

```
src/
  App.svelte                  routing, theme, toast, dialogs, layout shell
  app.css                     tokens (light/dark), primitives, dialogs, feedback
  lib/
    types.ts cities.ts router.ts format.ts text.ts images.ts
    geocode.ts                Nominatim lookup + cache for custom towns (pure parser + fetch)
    cost.ts                   true-price parser (pure, unit-tested)
    address.ts contacts.ts    address/contact extraction (pure, unit-tested)
    olx.ts otodom.ts          URL builders, HTML state parsers, detail fetchers, listing normalisers
    transport.ts              direct fetch, relay templates, timeout/abort, concurrency limiter
    aggregate.ts              parallel search, enrichment, merging, demo fallback, progress
    listing-utils.ts          filtering, sorting, cross-list dedupe, filter chips
    storage.ts registry.ts demo.ts
    favorites.ts share.ts scroll.ts  cookie favourites, Web Share/copy fallback, instant scroll jump
    components/               TopAppBar, SearchControls, FilterDialog, SearchView, FavoritesView,
                              ListingCard, PriceBreakdown, MapDialog, MapPanel, OfferView,
                              PrivacyDialog, MethodDialog, InfoTip, Toast, Icon
.github/workflows/deploy.yml
DESIGN.md                     design system, responsive/focus/reduced-motion/theme specification
```

## Known limits

- Otodom detail pages are fetched through public relays; rate limits or outages degrade gracefully (warning banner, partial data with “brak opisu — cena może być niepełna”, or explicit demo fallback if both sources fail).
- Up to 5 source pages per search are fetched together at once and all results are shown simultaneously (OLX ≈ 40 ads/page on desktop, ≈ 13 on mobile `m.olx.pl`; Otodom 24/page). There is no “load more” step.
- Keyword search (`q`) is passed to OLX; Otodom's embedded search URL has no keyword parameter, so Otodom results are filtered client-side over the fetched pages.
- Apartment-only filtering is heuristic. It removes obvious storage/parking/room/hostel/short-term/worker-housing ads and per-person prices, but it cannot judge every creative description.
- Custom towns rely on Nominatim geocoding and best-effort portal paths (OLX slug; Otodom region/county/municipality/town path). An unusual town name, village path or geocoder outage may yield fewer results or empty radius filtering with a warning; predefined cities are unaffected.
- Radius search uses each portal's supported distance buckets (OLX up to 100 km, Otodom up to 75 km). Larger radii — including the app's 500 km maximum — widen the fetch to all of Poland before applying the exact local circle; with the 5-page cap this is a sample of the country, not every offer within 500 km.
- Each listing keeps up to 12 photos. The mosaic preview shows the first 3; the rest are one click away.
- OLX coordinates are approximate by design of the portal; the UI never presents them as exact. No external geocoder is called for predefined cities, only for user-entered custom towns.
- On mobile (`≤ 640px`) the search/filter bar scrolls with the page instead of staying pinned to the top.
- Opening an offer/favourites view jumps instantly to the top (temporarily disabling CSS smooth scrolling and browser scroll restoration) so iOS Safari does not land at the bottom after the view swaps.
- Mobile clients request OLX through `m.olx.pl` directly (with fallback to `www.olx.pl`, then CORS relays) to avoid the CORS-less `www` → `m` redirect on iOS Safari.
- Phone numbers only revealed behind a portal login/click are not scraped; the app links to the original offer instead.
- Ulubione are stored only in this browser's cookies (up to 24 offers, 2 years). Clearing site data, private mode expiry or switching devices loses them; cards show the saved snapshot until the offer is reopened.
- Price extraction is heuristic and may miss unusual wording. The breakdown, variable items and status badge make uncertainty visible; detailed caveats live in the price `(i)` tooltip.
- `tile.openstreetmap.org` is shared, donated infrastructure. For production traffic, use `VITE_TILE_URL` with a suitable open tile provider or your own cache.
