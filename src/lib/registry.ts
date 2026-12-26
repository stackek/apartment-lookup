import type { Listing, SourceId } from './types';

const registry = new Map<string, Listing>();

function key(source: SourceId, id: string): string {
  return `${source}:${id}`;
}

/** Register a listing (and aliases for cross-listed offers) for instant detail views. */
export function rememberListing(listing: Listing): void {
  registry.set(key(listing.source, listing.sourceId), listing);
  for (const offer of listing.offers) {
    registry.set(key(offer.source, offer.id), listing);
  }
}

export function rememberListings(listings: Listing[]): void {
  for (const l of listings) rememberListing(l);
}

export function findListing(source: SourceId, id: string): Listing | null {
  return registry.get(key(source, id)) ?? null;
}

export function clearRegistry(): void {
  registry.clear();
}
