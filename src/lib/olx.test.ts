import { describe, expect, it } from 'vitest';
import { mapOlxAd } from './olx';

describe('mapOlxAd – structured rent', () => {
  it('reads OLX "Czynsz (dodatkowo)" param and adds it to total', () => {
    const listing = mapOlxAd({
      id: 1078767920,
      title: 'Zadbana kawalerka do wynajęcia ul Bierutowska',
      description: 'Zadbana kawalerka do wynajęcia ul Bierutowska. Nowe budownictwo winda.',
      url: 'https://www.olx.pl/d/oferta/zadbana-kawalerka-do-wynajecia-ul-bierutowska-nowe-budownictwo-winda-spokojna-cicha-okolica-CID3-ID1b0oOA.html',
      price: { regularPrice: { value: 1600, currencyCode: 'PLN' } },
      params: [
        { key: 'm', name: 'Powierzchnia', value: '24 m²', normalizedValue: '24' },
        { key: 'rooms', name: 'Liczba pokoi', value: 'Kawalerka', normalizedValue: 'one' },
        { key: 'rent', name: 'Czynsz (dodatkowo)', value: '800 zł', normalizedValue: '800' }
      ],
      location: { cityName: 'Wrocław' }
    });
    expect(listing).not.toBeNull();
    expect(listing!.basePrice).toBe(1600);
    expect(listing!.rentPrice).toBe(800);
    expect(listing!.price.total).toBe(2400);
    expect(listing!.price.extras).toEqual([
      expect.objectContaining({ key: 'admin', label: 'Czynsz administracyjny', amount: 800, source: 'structured' })
    ]);
  });

  it('prefers normalizedValue and falls back to formatted value', () => {
    const base = {
      id: 1,
      title: 'Kawalerka',
      description: 'Kawalerka',
      url: 'https://www.olx.pl/d/oferta/kawalerka-CID3-IDabc.html',
      price: { regularPrice: { value: 2000, currencyCode: 'PLN' } },
      params: [
        { key: 'm', value: '30 m²', normalizedValue: '30' },
        { key: 'rooms', value: 'Kawalerka', normalizedValue: 'one' }
      ]
    };
    expect(
      mapOlxAd({ ...base, params: [...base.params, { key: 'rent', value: '650 zł', normalizedValue: '650' }] })!.price.total
    ).toBe(2650);
    expect(
      mapOlxAd({ ...base, params: [...base.params, { key: 'rent', value: '650 zł', normalizedValue: null }] })!.price.total
    ).toBe(2650);
  });
});
