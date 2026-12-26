<script lang="ts">
  import { onDestroy } from 'svelte';
  import type * as LeafletNS from 'leaflet';
  import type { City, FocusRequest, Listing } from '../types';
  import { formatPLN, formatPLNCompact, pluralPL } from '../format';
  import { sourceLabel } from '../listing-utils';
  import Icon from './Icon.svelte';

  interface Props {
    listings: Listing[];
    city: City;
    focusRequest?: FocusRequest | null;
    radiusKm?: number | null;
    mode?: 'dialog' | 'embedded';
    onOpenOffer?: (listing: Listing) => void;
  }

  let { listings, city, focusRequest = null, radiusKm = null, mode = 'dialog', onOpenOffer }: Props = $props();

  /**
   * Default tiles: OpenStreetMap standard tile servers. They require no API key, but their
   * tile usage policy requires a valid Referer (or User-Agent) — so tile images are requested
   * with `referrerPolicy = 'origin'`, overriding the page-wide no-referrer policy. This sends
   * only the site origin (e.g. https://user.github.io), never the full URL or query/hash.
   * For heavier traffic, point VITE_TILE_URL at another open tile server or your own.
   */
  const CUSTOM_TILE_URL = ((import.meta.env.VITE_TILE_URL as string | undefined) ?? '').trim();
  const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const TILE_URL = CUSTOM_TILE_URL || OSM_TILE_URL;
  const TILE_ATTRIBUTION =
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';
  const TILE_PROVIDER_LABEL = CUSTOM_TILE_URL ? 'własny serwer kafelków' : 'OpenStreetMap';

  let mapEl: HTMLDivElement | undefined = $state();
  let loadingMap = $state(false);
  let mapReady = $state(false);
  let mapError = $state('');
  let tileError = $state(false);

  let L: typeof LeafletNS | null = null;
  let map: LeafletNS.Map | null = null;
  let tileLayer: LeafletNS.TileLayer | null = null;
  let radiusLayer: LeafletNS.Circle | null = null;
  let markerLayer: LeafletNS.LayerGroup | null = null;
  let markers = new Map<string, LeafletNS.Marker>();
  let resizeObserver: ResizeObserver | null = null;
  let lastWidth = 0;
  let lastFitKey = '';
  let tileErrors = 0;

  const geocoded = $derived(listings.filter((l) => l.latitude != null && l.longitude != null));

  function hasCoords(l: Listing): boolean {
    return l.latitude != null && l.longitude != null;
  }

  function updateZoomClass(): void {
    if (!map || !mapEl) return;
    mapEl.classList.toggle('zoom-close', map.getZoom() >= 12.5);
  }

  function fitToListings(c: City, ls: Listing[], r: number | null, force = false): void {
    if (!L || !map) return;
    const key = `${mode}|${c.id}|${r ?? ''}|${ls.map((l) => l.id).sort().join(',')}`;
    if (!force && key === lastFitKey) return;
    lastFitKey = key;
    const pts = ls.filter(hasCoords).map((l) => [l.latitude!, l.longitude!] as [number, number]);
    if (!pts.length) {
      if (c.center) {
        const zoom =
          r != null && r > 0
            ? Math.max(7, Math.min(14, Math.round(14 - Math.log2(Math.max(r, 1) / 1.5))))
            : 11;
        map.setView([c.center.lat, c.center.lon], zoom, { animate: false });
      } else map.setView([52.0, 19.4], 5, { animate: false });
      return;
    }
    if (pts.length === 1) {
      map.setView(pts[0], mode === 'embedded' ? 15 : 13, { animate: false });
      return;
    }
    const bounds = L.latLngBounds(pts);
    map.fitBounds(bounds.pad(0.22), { maxZoom: 13, animate: false });
  }

  function renderRadius(c: City, r: number | null): void {
    if (!L || !map) return;
    if (radiusLayer) {
      map.removeLayer(radiusLayer);
      radiusLayer = null;
    }
    if (!c.center || r == null || r <= 0) return;
    const color =
      getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#3f7d4e';
    radiusLayer = L.circle([c.center.lat, c.center.lon], {
      radius: r * 1000,
      color,
      weight: 2,
      opacity: 0.85,
      dashArray: '7 6',
      fillColor: color,
      fillOpacity: 0.07,
      interactive: false
    }).addTo(map);
  }

  function partsSummary(l: Listing): string {
    const parts = [`${formatPLN(l.price.basePrice)} najem`];
    for (const e of l.price.extras) parts.push(`${formatPLN(e.amount)} ${e.label.toLowerCase()}`);
    if (l.price.variable.length) parts.push(l.price.variable.join(' · '));
    if (l.price.allInclusive) parts.push('wszystkie opłaty w cenie');
    return parts.join(' + ');
  }

  function buildPopup(l: Listing): HTMLElement {
    const root = document.createElement('div');
    root.className = 'popup-card';

    const badges = document.createElement('div');
    badges.className = 'popup-badges';
    const src = document.createElement('span');
    src.className = `badge badge--source badge--${l.source}`;
    const dot = document.createElement('span');
    dot.className = 'badge__dot';
    src.append(dot, document.createTextNode(sourceLabel(l.source)));
    badges.append(src);
    const seller = document.createElement('span');
    seller.className = `badge ${l.isPrivate ? 'badge--private' : 'badge--agency'}`;
    seller.textContent = l.isPrivate ? 'Bezpośrednio' : 'Agencja';
    badges.append(seller);
    if (l.geoPrecision === 'approx') {
      const approx = document.createElement('span');
      approx.className = 'badge badge--neutral';
      approx.textContent = 'lokalizacja przybliżona';
      badges.append(approx);
    }
    root.append(badges);

    const title = document.createElement('div');
    title.className = 'popup-title';
    title.textContent = l.title;
    root.append(title);

    const addr = document.createElement('div');
    addr.className = 'popup-address';
    addr.textContent = l.address.display;
    root.append(addr);

    const price = document.createElement('div');
    price.className = 'popup-price';
    const strong = document.createElement('strong');
    strong.className = 'tabular';
    strong.textContent = formatPLN(l.price.total);
    const unit = document.createElement('span');
    unit.textContent = '/ mies.';
    price.append(strong, unit);
    root.append(price);

    const parts = document.createElement('div');
    parts.className = 'popup-parts';
    parts.textContent = partsSummary(l);
    root.append(parts);

    if (onOpenOffer && mode !== 'embedded') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn--filled btn--sm popup-btn';
      btn.textContent = 'Zobacz szczegóły';
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        map?.closePopup();
        onOpenOffer?.(l);
      });
      root.append(btn);
    }
    return root;
  }

  function renderMarkers(ls: Listing[]): void {
    if (!L || !markerLayer || !map) return;
    markerLayer.clearLayers();
    markers.clear();
    for (const l of ls) {
      if (l.latitude == null || l.longitude == null) continue;
      const isApprox = l.geoPrecision === 'approx';
      const wrap = document.createElement('span');
      wrap.className = `map-marker source-${l.source} ${isApprox ? 'is-approx' : 'is-exact'}`;
      const dot = document.createElement('span');
      dot.className = 'map-marker__dot';
      dot.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.className = 'map-marker__price';
      label.textContent = formatPLNCompact(l.price.total);
      wrap.append(dot, label);

      const title = `${sourceLabel(l.source)} · ${formatPLN(l.price.total)}/mies. · ${l.title}${isApprox ? ' (lokalizacja przybliżona)' : ''}`;
      const marker = L.marker([l.latitude, l.longitude], {
        icon: L.divIcon({ className: 'map-marker-host', html: wrap, iconSize: [0, 0], iconAnchor: [0, 0] }),
        title,
        alt: `Oferta na mapie: ${l.title}, ${formatPLN(l.price.total)} miesięcznie, ${sourceLabel(l.source)}${isApprox ? ', lokalizacja przybliżona' : ''}`,
        keyboard: true,
        riseOnHover: true,
        riseOffset: 600
      });
      if (mode !== 'embedded') {
        marker.bindPopup(buildPopup(l), {
          className: 'klucz-popup',
          maxWidth: 300,
          minWidth: 240,
          offset: [0, -6],
          autoPanPadding: [24, 24]
        });
      }
      marker.addTo(markerLayer);
      markers.set(l.id, marker);
    }
  }

  function applyFocus(req: FocusRequest | null): void {
    if (!req || !map) return;
    const l = req.listing;
    if (l.latitude == null || l.longitude == null) return;
    const marker = markers.get(l.id);
    map.setView([l.latitude, l.longitude], Math.max(map.getZoom(), 14), { animate: false });
    updateZoomClass();
    if (marker && mode !== 'embedded') {
      marker.openPopup();
    }
  }

  function styleAttribution(): void {
    if (!map) return;
    const container = map.attributionControl.getContainer();
    container?.querySelectorAll('a').forEach((a) => {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    });
  }

  function buildTileLayer(): LeafletNS.TileLayer | null {
    if (!L) return null;
    const layer = L.tileLayer(TILE_URL, { maxZoom: 19, minZoom: 4, attribution: TILE_ATTRIBUTION, updateWhenIdle: true });
    const hooks = layer as unknown as {
      createTile: (coords: LeafletNS.Coords, done: (error?: Error, tile?: HTMLElement) => void) => HTMLElement;
      getTileUrl: (coords: LeafletNS.Coords) => string;
    };
    hooks.createTile = (coords, done) => {
      const tile = document.createElement('img');
      tile.alt = '';
      tile.setAttribute('role', 'presentation');
      tile.setAttribute('aria-hidden', 'true');
      // OSM's tile usage policy requires a valid Referer; `origin` sends only the site origin.
      tile.referrerPolicy = 'origin';
      tile.onload = () => done(undefined, tile);
      tile.onerror = () => {
        tileErrors++;
        if (tileErrors >= 4) tileError = true;
        done(new Error('Nie udało się wczytać kafelka mapy.'), tile);
      };
      tile.src = hooks.getTileUrl(coords);
      return tile;
    };
    return layer;
  }

  function attachTiles(): void {
    if (!map) return;
    if (tileLayer) {
      map.removeLayer(tileLayer);
      tileLayer = null;
    }
    tileErrors = 0;
    tileError = false;
    const layer = buildTileLayer();
    if (!layer) return;
    tileLayer = layer;
    layer.addTo(map);
    styleAttribution();
  }

  async function initMap(): Promise<void> {
    if (map || loadingMap || mapError) return;
    loadingMap = true;
    try {
      const mod = await import('leaflet');
      await import('leaflet/dist/leaflet.css');
      L = (mod.default ?? mod) as unknown as typeof LeafletNS;
      if (!mapEl || !mapEl.isConnected) return;

      const instance = L.map(mapEl, {
        zoomControl: false,
        attributionControl: true,
        minZoom: 4,
        maxZoom: 19,
        zoomSnap: 0.5,
        zoomDelta: 0.75,
        worldCopyJump: false
      });
      map = instance;
      mapReady = true;
      mapEl.classList.toggle('custom-tiles', Boolean(CUSTOM_TILE_URL));
      instance.attributionControl.setPrefix(false);

      attachTiles();

      markerLayer = L.layerGroup().addTo(instance);
      instance.on('zoomend', updateZoomClass);
      updateZoomClass();

      renderRadius(city, radiusKm);
      renderMarkers(listings);
      fitToListings(city, listings, radiusKm, true);
      applyFocus(focusRequest);

      resizeObserver = new ResizeObserver(() => {
        if (!map || !mapEl) return;
        const width = mapEl.clientWidth;
        const height = mapEl.clientHeight;
        if (width > 0 && height > 0) {
          map.invalidateSize();
          if (lastWidth === 0) {
            fitToListings(city, listings, radiusKm, true);
            applyFocus(focusRequest);
          }
          lastWidth = width;
        }
      });
      if (mapEl) resizeObserver.observe(mapEl);
    } catch {
      mapError = 'Nie udało się wczytać mapy. Sprawdź połączenie z internetem.';
    } finally {
      loadingMap = false;
    }
  }

  function destroyMap(): void {
    resizeObserver?.disconnect();
    resizeObserver = null;
    if (map) {
      map.remove();
      map = null;
    }
    tileLayer = null;
    radiusLayer = null;
    markerLayer = null;
    markers.clear();
    mapReady = false;
    lastFitKey = '';
    lastWidth = 0;
    tileErrors = 0;
    tileError = false;
    mapError = '';
  }

  function zoomBy(delta: number): void {
    if (!map) return;
    map.setZoom(map.getZoom() + delta, { animate: false });
  }

  function fitView(): void {
    fitToListings(city, listings, radiusKm, true);
  }

  $effect(() => {
    // Load automatically as soon as the map container exists — no consent gate.
    if (mapEl && !map && !loadingMap && !mapError) {
      void initMap();
    }
  });

  $effect(() => {
    const ls = listings;
    const c = city;
    const r = radiusKm;
    if (map) {
      renderRadius(c, r);
      renderMarkers(ls);
      fitToListings(c, ls, r);
    }
  });

  $effect(() => {
    const req = focusRequest;
    if (req && map) applyFocus(req);
  });

  onDestroy(destroyMap);
</script>

<section
  class="map-panel card {mode === 'embedded' ? 'map-panel--embedded' : 'map-panel--dialog'}"
  aria-label="Mapa ofert"
>
  <div class="map-stage {mode === 'embedded' ? 'map-stage--embedded' : 'map-stage--dialog'}">
    <div class="map-canvas {mode === 'embedded' ? 'map-canvas--embedded' : ''}" bind:this={mapEl}></div>

    {#if (loadingMap || !mapReady) && !mapError}
      <div class="map-loading" role="status">
        <span class="spinner" aria-hidden="true"></span>
        Wczytujemy mapę…
      </div>
    {/if}

    {#if mapError}
      <div class="map-overlay-msg" role="alert">
        <Icon name="alert" size={18} />
        <span>{mapError}</span>
      </div>
    {:else if tileError}
      <div class="map-overlay-msg map-overlay-msg--small" role="status">
        <Icon name="info" size={15} />
        <span>Kafelki mapy się nie wczytały — pinezki nadal działają.</span>
      </div>
    {/if}

    {#if mode !== 'embedded' && geocoded.length === 0 && mapReady}
      <div class="map-overlay-msg" role="status">
        <Icon name="info" size={18} />
        <span>Żadna oferta z tych filtrów nie ma współrzędnych.</span>
      </div>
    {/if}

    {#if mapReady && !mapError}
      <div class="map-zoom" role="group" aria-label="Sterowanie mapą">
        <button class="map-zoom__btn" type="button" aria-label="Przybliż mapę" title="Przybliż" onclick={() => zoomBy(1)}>
          <Icon name="plus" size={18} />
        </button>
        <button class="map-zoom__btn" type="button" aria-label="Oddal mapę" title="Oddal" onclick={() => zoomBy(-1)}>
          <Icon name="minus" size={18} />
        </button>
        <button class="map-zoom__btn" type="button" aria-label="Dopasuj widok do ofert" title="Dopasuj widok" onclick={fitView}>
          <Icon name="fit" size={17} />
        </button>
      </div>
    {/if}
  </div>
</section>

<style>
  .map-panel {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    height: 100%;
  }

  .map-panel--embedded {
    border-radius: var(--r-md);
    box-shadow: none;
    height: auto;
  }

  .map-panel--dialog {
    border: 0;
    border-radius: 0;
    box-shadow: none;
    background: var(--surface-1);
  }

  .map-stage {
    position: relative;
    flex: 1;
    min-height: 430px;
    background: var(--surface-2);
  }

  .map-stage--dialog {
    min-height: 0;
  }

  .map-stage--embedded {
    min-height: 250px;
    height: 250px;
    flex: none;
  }

  .map-canvas {
    position: absolute;
    inset: 0;
    background: #e9e7e1;
    z-index: 0;
  }

  :global([data-theme='dark']) .map-canvas {
    background: #161a17;
  }

  .map-loading {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    z-index: 20;
    display: flex;
    align-items: center;
    gap: 0.55rem;
    padding: 0.6rem 0.95rem;
    border-radius: var(--r-full);
    background: color-mix(in srgb, var(--surface) 94%, transparent);
    border: 1px solid var(--outline-variant);
    box-shadow: var(--shadow-2);
    font-size: 0.85rem;
    font-weight: 620;
    color: var(--on-surface-variant);
  }

  .map-overlay-msg {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    z-index: 15;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    max-width: calc(100% - 32px);
    padding: 0.65rem 0.95rem;
    border-radius: var(--r-md);
    background: var(--surface);
    border: 1px solid var(--outline-variant);
    box-shadow: var(--shadow-2);
    font-size: 0.86rem;
    color: var(--on-surface-variant);
    text-align: left;
  }

  .map-overlay-msg--small {
    top: auto;
    bottom: 14px;
    left: 14px;
    transform: none;
    padding: 0.4rem 0.65rem;
    font-size: 0.77rem;
    border-radius: var(--r-full);
  }

  .map-zoom {
    position: absolute;
    right: 12px;
    top: 12px;
    z-index: 20;
    display: flex;
    flex-direction: column;
    border-radius: var(--r-md);
    overflow: hidden;
    border: 1px solid var(--outline-variant);
    background: var(--surface);
    box-shadow: var(--shadow-2);
  }

  .map-zoom__btn {
    width: 38px;
    height: 38px;
    display: grid;
    place-items: center;
    color: var(--on-surface);
    background: var(--surface);
    transition: background-color var(--dur-fast) var(--ease);
  }

  .map-zoom__btn + .map-zoom__btn {
    border-top: 1px solid var(--outline-variant);
  }

  .map-zoom__btn:hover {
    background: var(--surface-2);
  }

  /* Leaflet dynamic DOM (tiles, popups, markers) is global by nature */
  .map-canvas :global(.leaflet-pane),
  .map-canvas :global(.leaflet-control) {
    font-family: var(--font-sans);
  }

  /* OSM standard tiles are light-only; tone them down in dark mode. */
  :global([data-theme='dark'] .map-canvas .leaflet-tile-pane) {
    filter: brightness(0.78) contrast(1.06) saturate(0.74) hue-rotate(5deg);
  }

  .map-canvas :global(.leaflet-control-attribution) {
    background: color-mix(in srgb, var(--surface) 88%, transparent) !important;
    color: var(--on-surface-variant);
    font-size: 10.5px;
    padding: 1px 6px;
    border-top-left-radius: 8px;
  }

  .map-canvas :global(.leaflet-control-attribution a) {
    color: var(--primary);
  }

  .map-canvas :global(.map-marker-host) {
    background: transparent;
    border: 0;
  }

  .map-canvas :global(.map-marker) {
    position: absolute;
    left: 0;
    top: 0;
    transform: translate(-50%, -50%);
    display: flex;
    align-items: center;
    gap: 5px;
    border-radius: var(--r-full);
    color: var(--marker-fg);
    font: 720 11.5px/1 var(--font-sans);
    white-space: nowrap;
    transition: transform var(--dur-fast) var(--ease);
  }

  .map-canvas :global(.map-marker.source-olx) {
    --marker-dot: var(--olx);
    --marker-bg: var(--olx-container);
    --marker-fg: var(--on-olx-container);
    --marker-border: color-mix(in srgb, var(--olx) 58%, transparent);
  }

  .map-canvas :global(.map-marker.source-otodom) {
    --marker-dot: var(--otodom);
    --marker-bg: var(--otodom-container);
    --marker-fg: var(--on-otodom-container);
    --marker-border: color-mix(in srgb, var(--otodom) 58%, transparent);
  }

  .map-canvas :global(.map-marker__dot) {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--marker-dot);
    border: 2px solid #fff;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.42);
    flex: none;
  }

  .map-canvas :global(.map-marker.is-approx .map-marker__dot) {
    background: var(--surface);
    border: 2.5px solid var(--marker-dot);
  }

  .map-canvas :global(.map-marker__price) {
    display: none;
  }

  :global(.map-canvas.zoom-close .map-marker) {
    background: var(--marker-bg);
    border: 1.5px solid var(--marker-border);
    padding: 3px 8px 3px 5px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
  }

  :global(.map-canvas.zoom-close .map-marker.is-approx) {
    border-style: dashed;
  }

  :global(.map-canvas.zoom-close .map-marker__price) {
    display: inline;
  }

  :global(.map-canvas.zoom-close .map-marker__dot) {
    width: 9px;
    height: 9px;
    border-width: 1.5px;
  }

  :global(.map-canvas .leaflet-marker-icon:focus-visible) {
    outline: none;
  }

  :global(.map-canvas .leaflet-marker-icon:focus-visible .map-marker) {
    outline: 3px solid var(--primary);
    outline-offset: 3px;
  }

  :global(.map-canvas .leaflet-marker-icon:focus-visible .map-marker__price) {
    display: inline;
  }

  .map-canvas :global(.klucz-popup .leaflet-popup-content-wrapper) {
    background: var(--surface);
    color: var(--on-surface);
    border-radius: var(--r-md);
    border: 1px solid var(--outline-variant);
    box-shadow: var(--shadow-3);
  }

  .map-canvas :global(.klucz-popup .leaflet-popup-content) {
    margin: 12px 14px;
    width: auto !important;
    min-width: 224px;
    line-height: 1.4;
  }

  .map-canvas :global(.klucz-popup .leaflet-popup-tip) {
    background: var(--surface);
    box-shadow: var(--shadow-1);
  }

  .map-canvas :global(.klucz-popup .leaflet-popup-close-button) {
    color: var(--on-surface-variant);
    font-size: 20px;
    padding: 5px 7px 0 0;
  }

  .map-canvas :global(.popup-badges) {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-bottom: 6px;
  }

  .map-canvas :global(.popup-title) {
    font-size: 0.9rem;
    font-weight: 690;
    line-height: 1.3;
    color: var(--on-surface);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .map-canvas :global(.popup-address) {
    margin-top: 3px;
    font-size: 0.78rem;
    color: var(--on-surface-variant);
  }

  .map-canvas :global(.popup-price) {
    display: flex;
    align-items: baseline;
    gap: 4px;
    margin-top: 7px;
  }

  .map-canvas :global(.popup-price strong) {
    font-size: 1.25rem;
    font-weight: 760;
    letter-spacing: -0.02em;
    color: var(--on-surface);
  }

  .map-canvas :global(.popup-price span) {
    font-size: 0.76rem;
    color: var(--on-surface-muted);
  }

  .map-canvas :global(.popup-parts) {
    margin-top: 3px;
    font-size: 0.76rem;
    line-height: 1.45;
    color: var(--on-surface-variant);
  }

  .map-canvas :global(.popup-btn) {
    margin-top: 10px;
    width: 100%;
  }

  @media (max-width: 640px) {
    .map-stage {
      min-height: 380px;
    }

    .map-stage--dialog {
      min-height: 0;
    }

    .map-stage--embedded {
      min-height: 230px;
      height: 230px;
    }
  }
</style>
