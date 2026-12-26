const OLX_CDN_PREFIX = 'https://ireland.apollo.olxcdn.com/';

/**
 * Resize an image hosted on the OLX/Otodom CDN (ireland.apollo.olxcdn.com).
 * The CDN accepts an `;s=WxH` suffix and returns a correctly sized JPEG.
 * Other hosts are returned unchanged.
 */
export function imageVariant(url: string, width: number, height: number): string {
  if (!url) return '';
  if (url.startsWith(OLX_CDN_PREFIX)) {
    const base = url.split(';')[0];
    return `${base};s=${Math.round(width)}x${Math.round(height)}`;
  }
  return url;
}

/** Small cover image for result cards (4:3). */
export function cardCover(url: string): string {
  return imageVariant(url, 480, 360);
}

/** Gallery thumbnail in the offer view. */
export function galleryThumb(url: string): string {
  return imageVariant(url, 640, 480);
}

/** Larger image opened from the gallery. */
export function galleryFull(url: string): string {
  return imageVariant(url, 1600, 1200);
}
