import { describe, expect, it } from 'vitest';
import { extractPhones, extractEmails, hasMaskedPhone } from './contacts';
import { extractAddress, normalizeStreet } from './address';

describe('contacts', () => {
  it('extracts phones in common Polish formats', () => {
    expect(extractPhones('Kontakt tel. 500 600 700')).toEqual(['500 600 700']);
    expect(extractPhones('Zadzwoń: +48 600-700-800')).toEqual(['600 700 800']);
    expect(extractPhones('telefon 500600700')).toEqual(['500 600 700']);
    expect(extractPhones('tel. (22) 123-45-67')).toEqual(['22 123 45 67']);
    expect(extractPhones('kom. 512 345 678, tel. 22 123 45 67')).toEqual(['512 345 678', '22 123 45 67']);
  });

  it('does not extract prices, areas or masked numbers', () => {
    expect(extractPhones('Cena 1 500 600 zł, powierzchnia 500 m², kaucja 3 000 zł')).toEqual([]);
    expect(extractPhones('Proszę o telefony w godzinach 9-19 tel. 50*******05')).toEqual([]);
    expect(hasMaskedPhone('tel. 50*******05')).toBe(true);
    expect(hasMaskedPhone('tel. 500 600 700')).toBe(false);
  });

  it('extracts emails including obfuscated forms', () => {
    expect(extractEmails('Napisz: Jan.Kowalski@Example.pl oraz biuro (at) dom (dot) pl.')).toEqual([
      'jan.kowalski@example.pl',
      'biuro@dom.pl'
    ]);
  });
});

describe('address', () => {
  it('normalizes street prefixes', () => {
    expect(normalizeStreet('ul. Łucka')).toBe('ul. Łucka');
    expect(normalizeStreet('ulica Meander 2c')).toBe('ul. Meander 2C');
    expect(normalizeStreet('AL. Jerozolimskie 12/3')).toBe('al. Jerozolimskie 12/3');
    expect(normalizeStreet('ul.Sołtysowickiej')).toBe('ul. Sołtysowickiej');
  });

  it('uses structured street and derives number from description', () => {
    const a = extractAddress({
      title: 'Panorama Warszawy | Wola, Łucka City',
      description: 'Apartament przy ul. Łuckiej 15, w dzielnicy Wola.',
      structuredStreet: 'ul. Łucka',
      city: 'Warszawa',
      district: 'Wola',
      region: 'mazowieckie'
    });
    expect(a.street).toBe('ul. Łucka 15');
    expect(a.precision).toBe('exact');
    expect(a.source).toBe('structured');
    expect(a.display).toBe('ul. Łucka 15, Wola, Warszawa');
  });

  it('extracts address from description', () => {
    const a = extractAddress({
      title: 'Luksusowy penthouse 5-pokoi',
      description: 'Apartament przy ul. Meander 2C – bezpośrednio przy wyjściu ze stacji metra Natolin.',
      city: 'Warszawa',
      district: 'Ursynów'
    });
    expect(a.street).toBe('ul. Meander 2C');
    expect(a.precision).toBe('exact');
    expect(a.source).toBe('description');
  });

  it('extracts street without number as approx', () => {
    const a = extractAddress({
      title: 'Mieszkanie na Bemowie',
      description: 'Mieszkanie położone przy ulicy Kwiatowej, blisko parku.',
      city: 'Warszawa',
      district: 'Bemowo'
    });
    expect(a.street).toBe('ul. Kwiatowej');
    expect(a.precision).toBe('approx');
    expect(a.display).toBe('ul. Kwiatowej, Bemowo, Warszawa');
  });

  it('extracts street when ul. has no whitespace before the name', () => {
    const a = extractAddress({
      title: 'Kawalerka Wrocław',
      description: 'Lokalizacja Wrocław boczna ul.Sołtysowickiej',
      city: 'Wrocław',
      district: null
    });
    expect(a.street).toBe('ul. Sołtysowickiej');
    expect(a.precision).toBe('approx');
    expect(a.source).toBe('description');
    expect(a.display).toBe('ul. Sołtysowickiej, Wrocław');
  });

  it('falls back to district/city when no street is found', () => {
    const a = extractAddress({
      title: 'Kawalerka 25m2 w centrum Olsztyna',
      description: 'Świetna lokalizacja, cicha okolica. Kaucja 2000 zł.',
      city: 'Olsztyn',
      district: null
    });
    expect(a.street).toBeNull();
    expect(a.precision).toBe('area');
    expect(a.display).toBe('Olsztyn');
  });

  it('title-only fallback finds Różyckiego 26', () => {
    const a = extractAddress({
      title: 'Mieszkanie Różyckiego 26, okolice Politechniki Łódzkiej',
      description: 'Opłaty: 1200 zł wynajem. Kaucja 2000 zł.',
      city: 'Łódź',
      district: null
    });
    expect(a.street).toBe('ul. Różyckiego 26');
    expect(a.precision).toBe('exact');
  });
});
