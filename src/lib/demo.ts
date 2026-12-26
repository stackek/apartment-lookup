import type { Listing, SourceId } from './types';
import { extractAddress } from './address';
import { extractEmails, extractPhones, hasMaskedPhone } from './contacts';
import { parsePriceBreakdown } from './cost';
import { round2 } from './format';
import { canonicalOfferUrl, searchableText } from './text';
import { buildSearchHash, defaultFilters } from './router';

interface DemoInput {
  source: SourceId;
  key: string;
  title: string;
  description: string;
  basePrice: number;
  structuredRent?: number | null;
  area: number;
  rooms: number;
  floor: string | null;
  city: string;
  district: string | null;
  region: string;
  structuredStreet?: string | null;
  structuredNumber?: string | null;
  lat: number;
  lon: number;
  geoPrecision: 'exact' | 'approx';
  isPrivate: boolean;
  sellerName: string;
  phoneOnPortal?: boolean;
  highlights?: string[];
  createdAt: string;
  images?: string[];
  phoneMaskedHint?: boolean;
  portalSearchUrl: string;
}

const PORTAL_SEARCH: Record<SourceId, Record<string, string>> = {
  olx: {
    Warszawa: 'https://www.olx.pl/nieruchomosci/mieszkania/wynajem/warszawa/',
    Kraków: 'https://www.olx.pl/nieruchomosci/mieszkania/wynajem/krakow/',
    Gdańsk: 'https://www.olx.pl/nieruchomosci/mieszkania/wynajem/gdansk/',
    Wrocław: 'https://www.olx.pl/nieruchomosci/mieszkania/wynajem/wroclaw/',
    Łódź: 'https://www.olx.pl/nieruchomosci/mieszkania/wynajem/lodz/'
  },
  otodom: {
    Warszawa: 'https://www.otodom.pl/pl/wyniki/wynajem/mieszkanie/mazowieckie/warszawa',
    Kraków: 'https://www.otodom.pl/pl/wyniki/wynajem/mieszkanie/malopolskie/krakow',
    Gdańsk: 'https://www.otodom.pl/pl/wyniki/wynajem/mieszkanie/pomorskie/gdansk',
    Wrocław: 'https://www.otodom.pl/pl/wyniki/wynajem/mieszkanie/dolnoslaskie/wroclaw',
    Łódź: 'https://www.otodom.pl/pl/wyniki/wynajem/mieszkanie/lodzkie/lodz'
  }
};

function demoListing(d: DemoInput): Listing {
  const id = `${d.source}-${d.key}`;
  const price = parsePriceBreakdown({ basePrice: d.basePrice, description: d.description, structuredRent: d.structuredRent ?? null, plain: true });
  const address = extractAddress({
    title: d.title,
    description: d.description,
    structuredStreet: d.structuredStreet ?? null,
    structuredNumber: d.structuredNumber ?? null,
    city: d.city,
    district: d.district,
    region: d.region
  });
  const phones = extractPhones(d.description).slice(0, 2);
  const emails = extractEmails(d.description).slice(0, 2);
  const url = canonicalOfferUrl(d.portalSearchUrl);
  const offers = [{ source: d.source, id: d.key, url }];
  return {
    id,
    source: d.source,
    sourceId: d.key,
    title: d.title,
    url,
    offers,
    description: d.description,
    basePrice: round2(d.basePrice),
    rentPrice: d.structuredRent ?? null,
    currency: 'PLN',
    price,
    area: d.area,
    rooms: d.rooms,
    floor: d.floor,
    latitude: d.lat,
    longitude: d.lon,
    geoPrecision: d.geoPrecision,
    address,
    city: d.city,
    district: d.district,
    region: d.region,
    isPrivate: d.isPrivate,
    contacts: {
      name: d.sellerName,
      sellerType: d.isPrivate ? 'private' : 'agency',
      phones,
      emails,
      phoneMasked: d.phoneMaskedHint ?? hasMaskedPhone(d.description),
      phoneOnPortal: d.phoneOnPortal ?? true
    },
    images: d.images ?? [],
    createdAt: d.createdAt,
    refreshedAt: null,
    highlights: d.highlights ?? [],
    enriched: true,
    pricePerM2: d.area > 0 ? round2(price.total / d.area) : null,
    searchText: searchableText([d.title, d.description, address.display, d.city, d.district, d.region, (d.highlights ?? []).join(' ')]),
    isDemo: true
  };
}

/** Fully synthetic fallback dataset shown only when live sources are unreachable. */
export function getDemoListings(): Listing[] {
  const items: DemoInput[] = [
    {
      source: 'otodom',
      key: 'demo-oto-waw-1',
      title: '2 pokoje | 47,6 m² | Białołęka | Balkon | Piwnica | Bez prowizji',
      description:
        'Jasne, funkcjonalne mieszkanie przy ul. Milenijnej na warszawskiej Białołęce.\nKOSZTY:\n• czynsz najmu: 2 500 zł/mies.\n• czynsz administracyjny: 900 zł/mies.\n• dodatkowo: prąd i gaz według zużycia,\n• internet w cenie najmu,\n• kaucja: 3 000 zł.\nKontakt przez Otodom.',
      basePrice: 2500,
      structuredRent: 900,
      area: 47.6,
      rooms: 2,
      floor: '1. piętro',
      city: 'Warszawa',
      district: 'Białołęka',
      region: 'mazowieckie',
      structuredStreet: 'ul. Milenijna',
      lat: 52.32247,
      lon: 20.96573,
      geoPrecision: 'exact',
      isPrivate: true,
      sellerName: 'Klaudia',
      highlights: ['Umeblowane', 'Balkon', 'Piwnica', 'Internet w cenie'],
      createdAt: '2026-12-21T08:40:00Z',
      portalSearchUrl: PORTAL_SEARCH.otodom.Warszawa
    },
    {
      source: 'olx',
      key: 'demo-olx-waw-1',
      title: 'Słoneczne 2 pokoje na Mokotowie, ul. Puławska 24',
      description:
        'Do wynajęcia od zaraz umeblowane mieszkanie przy ul. Puławskiej 24 (Mokotów).\nCzynsz najmu 3200 zł. Czynsz administracyjny 750 zł. Media (prąd, gaz, woda) według zużycia. Internet w cenie. Kaucja 3500 zł.\nKontakt: tel. 500 600 700, e-mail: anna.wynajem@example.pl.',
      basePrice: 3200,
      area: 52,
      rooms: 2,
      floor: '3. piętro',
      city: 'Warszawa',
      district: 'Mokotów',
      region: 'mazowieckie',
      lat: 52.1995,
      lon: 21.0225,
      geoPrecision: 'approx',
      isPrivate: true,
      sellerName: 'Anna',
      highlights: ['Umeblowane', 'Winda', 'Balkon'],
      createdAt: '2026-12-20T17:10:00Z',
      portalSearchUrl: PORTAL_SEARCH.olx.Warszawa
    },
    {
      source: 'olx',
      key: 'demo-olx-waw-2',
      title: 'Kawalerka 28 m² | Śródmieście | wszystkie opłaty w cenie',
      description:
        'Przytulna kawalerka przy ul. Hożej 15, 5 minut od metra. Cena 3500 zł w tym wszystkie opłaty (czynsz administracyjny, media, internet). Kaucja 3500 zł. Kontakt telefoniczny: 601-602-603.',
      basePrice: 3500,
      area: 28,
      rooms: 1,
      floor: '4. piętro',
      city: 'Warszawa',
      district: 'Śródmieście',
      region: 'mazowieckie',
      lat: 52.2261,
      lon: 21.0149,
      geoPrecision: 'exact',
      isPrivate: true,
      sellerName: 'Marek',
      highlights: ['Umeblowane', 'Winda', 'Klimatyzacja'],
      createdAt: '2026-12-19T11:05:00Z',
      portalSearchUrl: PORTAL_SEARCH.olx.Warszawa
    },
    {
      source: 'otodom',
      key: 'demo-oto-waw-2',
      title: 'Panorama Warszawy z 24. piętra | Basen i sauna | Wola, Łucka City',
      description:
        'Przestronny apartament 90 m² na 24. piętrze budynku Łucka City przy ul. Łuckiej 15, warszawska Wola (Mirów).\nKoszty najmu:\nCzynsz najmu: 8 200 zł / miesięcznie\nOpłaty dodatkowe: 1 700 zł / miesięcznie\nPrąd i gaz według zużycia.\nMiejsce postojowe w garażu podziemnym w cenie najmu.\nKaucja: 8 500 zł.\nKontakt przez Otodom.',
      basePrice: 8200,
      structuredRent: 1700,
      area: 90,
      rooms: 3,
      floor: '24. piętro',
      city: 'Warszawa',
      district: 'Wola',
      region: 'mazowieckie',
      structuredStreet: 'ul. Łucka',
      structuredNumber: '15',
      lat: 52.231876,
      lon: 20.987932,
      geoPrecision: 'exact',
      isPrivate: false,
      sellerName: 'Eastate Agency',
      highlights: ['Umeblowane', 'Winda', 'Klimatyzacja', 'Garaż', 'Basen', 'Sauna'],
      createdAt: '2026-12-18T15:20:00Z',
      portalSearchUrl: PORTAL_SEARCH.otodom.Warszawa
    },
    {
      source: 'olx',
      key: 'demo-olx-waw-3',
      title: 'Nowe 2 pokoje z balkonem, Wola, ul. Skierniewicka 14',
      description:
        'Nowe mieszkanie na Woli przy ul. Skierniewickiej 14. Czynsz: 2900 zł + media/opłaty administracyjne: 1100 zł. Łączny koszt miesięczny: 4000 zł (kwota zawiera: czynsz, media: zaliczki na wodę, ogrzewanie, prąd oraz internet). Kaucja 3000 zł. Proszę o telefony: 50*******05.',
      basePrice: 2900,
      area: 43,
      rooms: 2,
      floor: '6. piętro',
      city: 'Warszawa',
      district: 'Wola',
      region: 'mazowieckie',
      lat: 52.2364,
      lon: 20.9518,
      geoPrecision: 'approx',
      isPrivate: true,
      sellerName: 'Tomasz',
      phoneMaskedHint: true,
      highlights: ['Umeblowane', 'Winda', 'Balkon', 'Klimatyzacja'],
      createdAt: '2026-12-18T09:30:00Z',
      portalSearchUrl: PORTAL_SEARCH.olx.Warszawa
    },
    {
      source: 'otodom',
      key: 'demo-oto-waw-3',
      title: 'Mokotów 36 m², doskonała lokalizacja, klimatyzacja',
      description:
        'Mieszkanie przy ul. Woronicza 12 na Mokotowie.\nCzynsz najmu 3200 zł. Czynsz administracyjny 900 zł. Dodatkowo prąd i gaz według zużycia. Internet w cenie najmu. Kaucja 3200 zł.\nKontakt telefoniczny: +48 512 345 678, e-mail: kontakt@example.pl.',
      basePrice: 3200,
      structuredRent: 900,
      area: 36,
      rooms: 2,
      floor: '2. piętro',
      city: 'Warszawa',
      district: 'Mokotów',
      region: 'mazowieckie',
      structuredStreet: 'ul. Woronicza',
      lat: 52.1908,
      lon: 21.01,
      geoPrecision: 'exact',
      isPrivate: true,
      sellerName: 'Ewa',
      highlights: ['Umeblowane', 'Klimatyzacja', 'Winda'],
      createdAt: '2026-12-17T13:45:00Z',
      portalSearchUrl: PORTAL_SEARCH.otodom.Warszawa
    },
    {
      source: 'olx',
      key: 'demo-olx-waw-4',
      title: 'Mieszkanie 3-pokojowe, Praga-Południe, ul. Grochowska 120',
      description:
        'Do wynajęcia 3 pokoje przy ul. Grochowskiej 120. Czynsz najmu 2600 zł, czynsz administracyjny około 700 zł, prąd i gaz wg zużycia. Kaucja 2600 zł. Kontakt przez OLX.',
      basePrice: 2600,
      area: 61,
      rooms: 3,
      floor: '1. piętro',
      city: 'Warszawa',
      district: 'Praga-Południe',
      region: 'mazowieckie',
      lat: 52.244,
      lon: 21.085,
      geoPrecision: 'approx',
      isPrivate: true,
      sellerName: 'Grażyna',
      highlights: ['Umeblowane', 'Balkon'],
      createdAt: '2026-12-16T19:00:00Z',
      portalSearchUrl: PORTAL_SEARCH.olx.Warszawa
    },
    {
      source: 'otodom',
      key: 'demo-oto-waw-4',
      title: 'Apartament 2 pokoje, Żoliborz, bez prowizji',
      description:
        'Komfortowy apartament przy ul. Słowackiego 12 na Żoliborzu. Czynsz najmu 3800 zł. Czynsz administracyjny 650 zł. Media: ryczałt 180 zł/mies. Kaucja 3800 zł. Kontakt przez Otodom.',
      basePrice: 3800,
      structuredRent: 650,
      area: 49,
      rooms: 2,
      floor: '5. piętro',
      city: 'Warszawa',
      district: 'Żoliborz',
      region: 'mazowieckie',
      structuredStreet: 'ul. Słowackiego',
      lat: 52.264,
      lon: 20.973,
      geoPrecision: 'exact',
      isPrivate: false,
      sellerName: 'Biuro Lokum',
      highlights: ['Umeblowane', 'Winda', 'Balkon', 'Klimatyzacja'],
      createdAt: '2026-12-15T10:15:00Z',
      portalSearchUrl: PORTAL_SEARCH.otodom.Warszawa
    },
    {
      source: 'olx',
      key: 'demo-cross-waw-1',
      title: '2 pokoje po remoncie, Ochota, ul. Grójecka 45',
      description:
        'Odświeżone mieszkanie przy ul. Grójeckiej 45 (Ochota). Czynsz najmu 3000 zł + czynsz administracyjny 550 zł. Kaucja 3000 zł. Kontakt przez OLX.',
      basePrice: 3000,
      area: 44,
      rooms: 2,
      floor: '3. piętro',
      city: 'Warszawa',
      district: 'Ochota',
      region: 'mazowieckie',
      lat: 52.214,
      lon: 20.978,
      geoPrecision: 'approx',
      isPrivate: true,
      sellerName: 'Piotr',
      highlights: ['Umeblowane', 'Balkon'],
      createdAt: '2026-12-14T12:00:00Z',
      portalSearchUrl: PORTAL_SEARCH.olx.Warszawa
    },
    {
      source: 'otodom',
      key: 'demo-cross-waw-1',
      title: '2 pokoje po remoncie, Ochota, ul. Grójecka 45',
      description:
        'Odświeżone mieszkanie przy ul. Grójeckiej 45 (Ochota). Czynsz najmu 3000 zł. Czynsz administracyjny 550 zł. Kaucja 3000 zł. Kontakt przez Otodom.',
      basePrice: 3000,
      structuredRent: 550,
      area: 44,
      rooms: 2,
      floor: '3. piętro',
      city: 'Warszawa',
      district: 'Ochota',
      region: 'mazowieckie',
      structuredStreet: 'ul. Grójecka',
      structuredNumber: '45',
      lat: 52.214,
      lon: 20.978,
      geoPrecision: 'exact',
      isPrivate: true,
      sellerName: 'Piotr',
      highlights: ['Umeblowane', 'Balkon'],
      createdAt: '2026-12-14T11:55:00Z',
      portalSearchUrl: PORTAL_SEARCH.otodom.Warszawa
    },
    {
      source: 'olx',
      key: 'demo-olx-krk-1',
      title: 'Kawalerka 26 m², Kazimierz, ul. Starowiślna 30',
      description:
        'Kawalerka przy ul. Starowiślnej 30, Tuż obok Kazimierza. Czynsz najmu 2300 zł + czynsz administracyjny 450 zł + prąd 80 zł. Kaucja 2300 zł. Tel. 502 503 504.',
      basePrice: 2300,
      area: 26,
      rooms: 1,
      floor: '2. piętro',
      city: 'Kraków',
      district: 'Stare Miasto',
      region: 'małopolskie',
      lat: 50.0524,
      lon: 19.9468,
      geoPrecision: 'approx',
      isPrivate: true,
      sellerName: 'Jakub',
      highlights: ['Umeblowane', 'Winda'],
      createdAt: '2026-12-20T10:00:00Z',
      portalSearchUrl: PORTAL_SEARCH.olx.Kraków
    },
    {
      source: 'otodom',
      key: 'demo-oto-krk-1',
      title: '2 pokoje, Kraków, Podgórze, ul. Kalwaryjska 20',
      description:
        'Mieszkanie przy ul. Kalwaryjskiej 20 na Podgórzu. Czynsz najmu 2700 zł. Czynsz administracyjny 600 zł. Internet w cenie. Media wg zużycia. Kaucja 2700 zł. Kontakt przez Otodom.',
      basePrice: 2700,
      structuredRent: 600,
      area: 45,
      rooms: 2,
      floor: '1. piętro',
      city: 'Kraków',
      district: 'Podgórze',
      region: 'małopolskie',
      structuredStreet: 'ul. Kalwaryjska',
      lat: 50.0401,
      lon: 19.9487,
      geoPrecision: 'exact',
      isPrivate: false,
      sellerName: 'Krak Nieruchomości',
      highlights: ['Umeblowane', 'Balkon'],
      createdAt: '2026-12-18T14:20:00Z',
      portalSearchUrl: PORTAL_SEARCH.otodom.Kraków
    },
    {
      source: 'olx',
      key: 'demo-olx-gdn-1',
      title: '2 pokoje, Wrzeszcz, ul. Grunwaldzka 100',
      description:
        'Mieszkanie przy ul. Grunwaldzkiej 100 we Wrzeszczu. Czynsz najmu 3100 zł. Opłaty administracyjne 700 zł. Media (prąd, gaz, woda) według zużycia. Kaucja 3100 zł. E-mail: najem.gdansk@example.pl.',
      basePrice: 3100,
      area: 50,
      rooms: 2,
      floor: '2. piętro',
      city: 'Gdańsk',
      district: 'Wrzeszcz',
      region: 'pomorskie',
      lat: 54.382,
      lon: 18.604,
      geoPrecision: 'approx',
      isPrivate: true,
      sellerName: 'Katarzyna',
      highlights: ['Umeblowane', 'Balkon', 'Winda'],
      createdAt: '2026-12-19T08:00:00Z',
      portalSearchUrl: PORTAL_SEARCH.olx.Gdańsk
    },
    {
      source: 'otodom',
      key: 'demo-oto-gdn-1',
      title: 'Apartament 40 m², Gdańsk, Śródmieście, ul. Długa 50',
      description:
        'Apartament w kamienicy przy ul. Długiej 50. Czynsz najmu 3400 zł. Czynsz administracyjny 800 zł. Prąd według zużycia. Internet w cenie najmu. Kaucja 3400 zł. Kontakt przez Otodom.',
      basePrice: 3400,
      structuredRent: 800,
      area: 40,
      rooms: 2,
      floor: '3. piętro',
      city: 'Gdańsk',
      district: 'Śródmieście',
      region: 'pomorskie',
      structuredStreet: 'ul. Długa',
      lat: 54.3489,
      lon: 18.6531,
      geoPrecision: 'exact',
      isPrivate: true,
      sellerName: 'Michał',
      highlights: ['Umeblowane', 'Klimatyzacja'],
      createdAt: '2026-12-17T09:10:00Z',
      portalSearchUrl: PORTAL_SEARCH.otodom.Gdańsk
    },
    {
      source: 'otodom',
      key: 'demo-oto-wro-1',
      title: '2 pokoje, Wrocław, Krzyki, ul. Powstańców Śląskich 10',
      description:
        'Mieszkanie przy ul. Powstańców Śląskich 10. Czynsz najmu 2900 zł. Czynsz administracyjny 650 zł. Kaucja 2900 zł. Kontakt przez Otodom.',
      basePrice: 2900,
      structuredRent: 650,
      area: 46,
      rooms: 2,
      floor: '4. piętro',
      city: 'Wrocław',
      district: 'Krzyki',
      region: 'dolnośląskie',
      structuredStreet: 'ul. Powstańców Śląskich',
      lat: 51.086,
      lon: 17.026,
      geoPrecision: 'exact',
      isPrivate: false,
      sellerName: 'Dom i Klucz',
      highlights: ['Umeblowane', 'Winda', 'Balkon'],
      createdAt: '2026-12-16T16:30:00Z',
      portalSearchUrl: PORTAL_SEARCH.otodom.Wrocław
    },
    {
      source: 'olx',
      key: 'demo-olx-wro-1',
      title: 'Kawalerka, Wrocław, Śródmieście, ul. Świdnicka 12',
      description:
        'Kawalerka przy ul. Świdnickiej 12. Cena 2500 zł zawiera wszystkie opłaty. Kaucja 2500 zł. Tel. 511 512 513.',
      basePrice: 2500,
      area: 30,
      rooms: 1,
      floor: '2. piętro',
      city: 'Wrocław',
      district: 'Stare Miasto',
      region: 'dolnośląskie',
      lat: 51.104,
      lon: 17.038,
      geoPrecision: 'approx',
      isPrivate: true,
      sellerName: 'Agnieszka',
      highlights: ['Umeblowane', 'Winda'],
      createdAt: '2026-12-15T18:45:00Z',
      portalSearchUrl: PORTAL_SEARCH.olx.Wrocław
    },
    {
      source: 'olx',
      key: 'demo-olx-lodz-1',
      title: 'Mieszkanie Różyckiego 26, okolice Politechniki Łódzkiej',
      description:
        'Mieszkanie przy ul. Różyckiego 26, blisko Politechniki Łódzkiej. Opłaty: 1200 zł wynajem + 510 zł opłat eksploatacyjnych + prąd 150 zł miesięcznie przy 1 osobie. Razem 1860,-. Kaucja 2000 zł.',
      basePrice: 1200,
      area: 38,
      rooms: 2,
      floor: '2. piętro',
      city: 'Łódź',
      district: 'Górna',
      region: 'łódzkie',
      lat: 51.745,
      lon: 19.475,
      geoPrecision: 'approx',
      isPrivate: true,
      sellerName: 'Robert',
      highlights: ['Umeblowane'],
      createdAt: '2026-12-13T09:00:00Z',
      portalSearchUrl: PORTAL_SEARCH.olx.Łódź
    }
  ];
  return items.map(demoListing);
}

export function demoDefaultSearchHash(): string {
  return buildSearchHash({ ...defaultFilters(), city: 'warszawa' });
}
