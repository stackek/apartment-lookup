import { describe, expect, it } from 'vitest';
import { parsePriceBreakdown } from './cost';

function b(basePrice: number, description: string, structuredRent?: number | null) {
  return parsePriceBreakdown({ basePrice, description, structuredRent });
}

function extrasMap(desc: string, structuredRent?: number | null, basePrice = 0) {
  const r = b(basePrice, desc, structuredRent);
  return Object.fromEntries(r.extras.map((e) => [e.label, e.amount]));
}

describe('parsePriceBreakdown – inclusive offers', () => {
  it('detects "w tym wszystkie opłaty"', () => {
    const r = b(4000, '<p>Cena mieszkania: 4000 zł w tym są już wszystkie opłaty, również do wynajęcia na pokoje</p>');
    expect(r.allInclusive).toBe(true);
    expect(r.status).toBe('inclusive');
    expect(r.total).toBe(4000);
    expect(r.extras).toHaveLength(0);
    expect(r.variable).toHaveLength(0);
  });

  it('detects "(w tym media)" and "media w cenie"', () => {
    expect(b(2200, 'Koszt wynajmu wynosi 2200 zł (w tym media) + kaucja').allInclusive).toBe(true);
    expect(b(3000, 'Media w cenie. Kaucja 3500 zł.').allInclusive).toBe(true);
    expect(b(2500, 'Czynsz najmu 2500 zł, wszystkie opłaty wliczone w cenę.').allInclusive).toBe(true);
    expect(b(2500, 'Bez dodatkowych opłat. Kaucja 2500 zł.').allInclusive).toBe(true);
    expect(b(2500, 'Cena obejmuje wszystkie opłaty.').allInclusive).toBe(true);
  });

  it('does not treat "internet w cenie" as all-inclusive', () => {
    const r = b(2590, 'Czynsz najmu 2590 zł, czynsz administracyjny 799 zł, internet w cenie najmu.', 799);
    expect(r.allInclusive).toBe(false);
    expect(r.total).toBe(3389);
    expect(r.extras.map((e) => e.label)).toEqual(['Czynsz administracyjny']);
  });

  it('respects structured rent when description says everything is included', () => {
    const r = b(2000, 'Wszystkie opłaty w cenie.', 500);
    expect(r.total).toBe(2500);
    expect(r.extras).toHaveLength(1);
    expect(r.notes.join(' ')).toContain('Otodom');
  });

  it('names OLX in notes when structured rent comes from OLX', () => {
    const r = parsePriceBreakdown({
      basePrice: 2000,
      description: 'Wszystkie opłaty w cenie.',
      structuredRent: 800,
      structuredSource: 'olx'
    });
    expect(r.total).toBe(2800);
    expect(r.notes.join(' ')).toContain('OLX');
    expect(r.notes.join(' ')).not.toContain('Otodom');
  });
});

describe('parsePriceBreakdown – OLX examples', () => {
  it('parenthetical lump sum: 1900 + 900 (zawiera czynsz, media, prąd)', () => {
    const r = b(
      1900,
      'Cena wynajmu to 1.900,00 zł + 900 zł (zawiera: czynsz z wodą ciepłą i zimną, centralne ogrzewanie miejskie, wywóz śmieci, prąd). Kaucja zwrotna: 2.800 zł'
    );
    expect(r.total).toBe(2800);
    expect(r.extras).toHaveLength(1);
    expect(r.extras[0].amount).toBe(900);
    expect(r.extras[0].label).toBe('Czynsz administracyjny i media');
  });

  it('opłaty eksploatacyjne + kaucja', () => {
    const r = b(1300, 'Kwota najmu - 1300 PLN\nOpłaty eksploatacyjne przy 2 osobach - 900 PLN\nKaucja - 2200 zł');
    expect(r.total).toBe(2200);
    expect(r.extras).toEqual([expect.objectContaining({ key: 'admin', label: 'Opłaty eksploatacyjne', amount: 900 })]);
  });

  it('lump 750 + variable utilities', () => {
    const r = b(
      1400,
      '• Czynsz najmu:1400] zł / miesiąc\n• Opłaty dodatkowe (czynsz administracyjny + media): ok. 750 zł+prąd, gaz, woda (według zużycia)\n• Kaucja zwrotna: 3000 zł'
    );
    expect(r.total).toBe(2150);
    expect(r.extras).toHaveLength(1);
    expect(r.extras[0].amount).toBe(750);
    expect(r.extras[0].label).toBe('Czynsz administracyjny i media');
    expect(r.variable).toEqual(['Prąd, gaz i woda – wg zużycia']);
  });

  it('complex line with 600 + prąd 50 + internet 20 = 670 and optional parking skipped', () => {
    const r = b(
      2000,
      `<p>• możliwość wynajęcia miejsca postojowego w garażu podziemnym – 250 zł/miesiąc</p>
       <p>• czynsz najmu: 2000 zł/najem miesiecznie</p>
       <p>• opłaty: 600 zł (czynsz administracyjny, Internet, media) – przy 1 osobie, zaliczka prad 50 zł, internet 20zł-łącznie 670 zł miesiecznie</p>
       <p>• kaucja: 2000 zł</p>
       <p>Opcjonalnie: miejsce postojowe w garażu podziemnym (+250zł), komórka lokatorska (+100zł).</p>`
    );
    expect(r.total).toBe(2670);
    const map = Object.fromEntries(r.extras.map((e) => [e.label, e.amount]));
    expect(map['Czynsz administracyjny i media']).toBe(600);
    expect(map['Prąd']).toBe(50);
    expect(map['Internet']).toBe(20);
  });

  it('all-inclusive new apartment with optional parking', () => {
    const r = b(
      2500,
      `Czynsz: 2500zł + media/opłaty administracyjne: 1200zł
       Łączny koszt miesięczny: 3700zł (kwota zawiera: czynsz, media: zaliczki na wodę, ogrzewanie, prąd oraz internet).
       Kaucja: 1,5 miesięcznej opłaty
       Opcjonalnie: miejsce postojowe w garażu podziemnym (+250zł), komórka lokatorska (+100zł).`
    );
    expect(r.total).toBe(3700);
    expect(r.extras).toHaveLength(1);
    expect(r.extras[0].amount).toBe(1200);
    expect(r.variable).toEqual([]);
  });

  it('prąd/gaz variable + internet in price (Otodom-like, described on OLX)', () => {
    const r = b(
      2800,
      'Wynajem 2800 zł, czynsz administracyjny 800 zł, media (prąd, gaz, woda) wg zużycia, internet 70 zł'
    );
    expect(r.total).toBe(3670);
    expect(r.extras.map((e) => [e.label, e.amount])).toEqual([
      ['Czynsz administracyjny', 800],
      ['Internet', 70]
    ]);
    expect(r.variable).toEqual(['Prąd, gaz i woda – wg zużycia']);
  });

  it('czyszczenie: base equals price, admin 450', () => {
    const r = b(2100, '2100 zł - czynsz\n450 zł - czynsz administracyjny');
    expect(r.total).toBe(2550);
    expect(r.extras).toEqual([expect.objectContaining({ label: 'Czynsz administracyjny', amount: 450 })]);
  });

  it('opłata miesięczna + części wspólne + media lump', () => {
    const r = b(1770, '1770 zł – opłata miesięczna\n680 zł – opłata za części wspólne\n310 zł – media (prąd, woda, ogrzewanie, śmieci)\nKaucja: od 2760 zł.');
    expect(r.total).toBe(2760);
    const map = Object.fromEntries(r.extras.map((e) => [e.label, e.amount]));
    expect(map['Opłata za części wspólne']).toBe(680);
    expect(map['310 zł – media (prąd, woda, ogrzewanie, śmieci)']).toBeUndefined();
    expect(Object.values(map)).toContain(310);
  });

  it('wspólnota + variable media + odpady (Chorzów)', () => {
    const r = b(
      1800,
      'Koszt wynajmu: czynsz najmu 1800 zł + opłaty do wspólnoty (ok 250 zł) + media (woda, prąd- płatne wg zużycia) + opłata za wywóz odpadów.'
    );
    expect(r.total).toBe(2050);
    expect(r.extras).toEqual([expect.objectContaining({ key: 'admin', amount: 250 })]);
    expect(r.variable.length).toBeGreaterThanOrEqual(1);
    expect(r.variable.join(' | ')).toMatch(/wg zużycia/);
  });

  it('opłaty administracyjne i eksploatacyjne 1200', () => {
    const r = b(1700, 'Opłaty administracyjne i eksploatacyjne: około 1200 zł miesięcznie (czynsz do spółdzielni, zaliczka na ogrzewanie, prąd i gaz). Kaucja zwrotna: 4000 zł.');
    expect(r.total).toBe(2900);
    expect(r.extras).toEqual([expect.objectContaining({ key: 'admin', label: 'Czynsz administracyjny', amount: 1200 })]);
    expect(r.variable).toEqual([]);
  });

  it('czynsz + czynsz adm + energia (variable)', () => {
    const r = b(2000, 'Czynsz 2000zł + czynsz adm 500zł + energia.\nKaucja 2500zł');
    expect(r.total).toBe(2500);
    expect(r.extras).toEqual([expect.objectContaining({ label: 'Czynsz administracyjny', amount: 500 })]);
    expect(r.variable).toEqual(['Prąd – dodatkowo płatne']);
  });

  it('base 1200 + 510 + 150 = 1860 (Razem 1860)', () => {
    const r = b(
      1200,
      'Opłaty: 1200 zł wynajem + 510 zł opłat eksploatacyjnych + prąd 150 zł miesięcznie przy 1 osobie. Razem 1860,-\nPrzy dodatkowej osobie 150 zł dodatkowo.\nKaucja płatna przy podpisaniu umowy 2000 zł'
    );
    expect(r.total).toBe(1860);
    expect(r.extras.map((e) => e.amount)).toEqual([510, 150]);
  });

  it('pets? "Koszt wynajmu wynosi 2200 zł (w tym media)"', () => {
    const r = b(2200, 'Koszt wynajmu wynosi 2200 zł (w tym media) + kaucja');
    expect(r.total).toBe(2200);
    expect(r.status).toBe('inclusive');
  });

  it('admin estimate per person, no fixed media', () => {
    const r = b(2800, '- Czynsz najmu: 2800 zł miesięcznie.\n- Czynsz administracyjny: Według zużycia - szacunkowo około 600 zł dla jednej osoby lub 800 zł dla dwóch osób.\n- Kaucja zwrotna: 4000 zł (1,5-krotność czynszu najmu).');
    expect(r.extras.length).toBe(1);
    expect(r.extras[0].amount).toBe(600);
    expect(r.extras[0].label).toBe('Czynsz administracyjny (za osobę)');
    expect(r.notes.join(' ')).toContain('jednej osoby');
  });

  it('base only when only deposit is mentioned', () => {
    const r = b(2400, 'Całkowity koszt najmu 2.400 zł. Kaucja 2400 zł.');
    expect(r.total).toBe(2400);
    expect(r.status).toBe('base-only');
    expect(r.extras).toHaveLength(0);
  });

  it('handles 1.900,00 decimal/thousand formats', () => {
    const r = b(2500, 'Czynsz administracyjny: 1.900,50 zł');
    expect(r.extras[0].amount).toBe(1900.5);
    expect(r.total).toBe(4400.5);
  });
});

describe('parsePriceBreakdown – Otodom examples', () => {
  it('base 2500 + structured 900, prąd/gaz wg zużycia, internet in price', () => {
    const r = b(
      2500,
      `<p><b>KOSZTY:</b></p><ul><li>czynsz najmu: 2 500 zł/mies.,</li><li>czynsz administracyjny: 900 zł/mies.,</li><li>dodatkowo: prąd i gaz według zużycia,</li><li>internet w cenie najmu,</li><li>kaucja: 3 000 zł.</li></ul><p>Internet wliczony w cenę najmu.</p>`,
      900
    );
    expect(r.total).toBe(3400);
    expect(r.extras).toEqual([expect.objectContaining({ key: 'admin', label: 'Czynsz administracyjny', amount: 900, source: 'structured' })]);
    expect(r.variable).toEqual(['Prąd i gaz – wg zużycia']);
    expect(r.status).toBe('itemized');
  });

  it('structured 1 zł junk + 2570 for owner + 1230 admin = 3800', () => {
    const r = b(
      2570,
      'Czynsz najmu: 3 800 zł miesięcznie (w tym 2 570 zł dla właściciela oraz 1 230 zł opłat administracyjnych). Kaucja zwrotna: 4000 zł.',
      1
    );
    expect(r.total).toBe(3800);
    expect(r.extras).toEqual([expect.objectContaining({ key: 'admin', label: 'Czynsz administracyjny', amount: 1230, source: 'description' })]);
  });

  it('structured 800 + media range 150-200 -> 175 average', () => {
    const r = b(
      2600,
      `2600 PLN odstępnego dla Wynajmującego
1100 PLN czynszu administracyjnego (ogrzewanie, wywóz śmieci, woda zimna i ciepła)
150-200 PLN media – prąd, gaz, Internet.
kaucja zwrotna: 3800 PLN`,
      1100
    );
    expect(r.total).toBe(3875);
    const labels: [string, number][] = r.extras.map((e) => [e.label, e.amount] as [string, number]);
    expect(labels).toContainEqual(['Czynsz administracyjny', 1100]);
    expect(labels.some(([l, a]) => /Media|Prąd/.test(l) && a === 175)).toBe(true);
    expect(r.variable).toEqual([]);
    expect(r.notes.join(' ')).toContain('Widełki');
  });

  it('structured advance covers media, note variable usage (68316560)', () => {
    const r = b(
      2600,
      'Cena najmu to 2600 zł + 1000 zł zaliczki na czynsz administracyjny, wodę, ogrzewanie, prąd i gaz - rozliczane wg zużycia na podstawie rachunków od dostawców.',
      1000
    );
    expect(r.total).toBe(3600);
    expect(r.extras).toHaveLength(1);
    expect(r.extras[0].source).toBe('structured');
    expect(r.variable[0]).toMatch(/wg zużycia/);
  });

  it('structured 1000 + parking 100', () => {
    const r = b(
      2580,
      `czynsz najmu 2 580 zł
czynsz administracyjny ok. 740 zł - w czynszu zaliczka na wodę i centralne ogrzewanie ( dodatkowo dopłata w przypadku większego zużycia )
miejsce postojowe i komórka lokatorska dodatkowo 100 zł
Kaucja 2580 zł`,
      740
    );
    expect(r.total).toBe(3420);
    expect(r.extras.map((e) => [e.label, e.amount])).toEqual([
      ['Czynsz administracyjny', 740],
      ['Parking / garaż', 100]
    ]);
    expect(r.variable.join(' ')).toMatch(/wg zużycia.*możliwa dopłata/);
  });

  it('no structured: admin 905,67 + media 120/os', () => {
    const r = b(
      2600,
      `czynsz najmu - 2600 zł
czynsz administracyjny - 905,67 zł (w tym zaliczki na poczet wody i CO)
media - 120zł/os/m-c (prąd i ewentualne dopłaty do wody i CO)
kaucja - 3800 zł`
    );
    expect(r.total).toBe(3625.67);
    const map = Object.fromEntries(r.extras.map((e) => [e.label, e.amount]));
    expect(map['Czynsz administracyjny']).toBe(905.67);
    expect(map['Media (za osobę)']).toBe(120);
  });

  it('ryczałt za media dla jednej osoby 500', () => {
    const r = b(2600, '* czynsz najmu - 2600 zł.\n* ryczałt za media dla jednej osoby - 500 zł. (na pokrycie kosztów zużycia ogrzewania, wody, energii elektrycznej i gospodarowania odpadami)');
    expect(r.total).toBe(3100);
    expect(r.extras[0].label).toBe('Media (ryczałt, za osobę)');
    expect(r.extras[0].amount).toBe(500);
    expect(r.variable).toEqual([]);
  });

  it('explicit admin 785,47 + media 150/os without structured (68350164)', () => {
    const r = b(2600, 'Czynsz najmu: 2600 zł/m-c\nCzynsz administracyjny: ok. 785,47 zł/m-c\nMedia: zaliczkowo 150 zł/os\nKaucja: 3600 zł');
    expect(r.total).toBe(3535.47);
    expect(r.extras.map((e) => [e.label, e.amount])).toEqual([
      ['Czynsz administracyjny', 785.47],
      ['Media (za osobę)', 150]
    ]);
  });

  it('explicit total 3450 plus media overrides structured 799', () => {
    const r = b(2590, '3450 plus media', 799);
    expect(r.total).toBe(3450);
    expect(r.extras.map((e) => [e.label, e.amount])).toEqual([['Czynsz administracyjny', 860]]);
    expect(r.variable).toEqual(['Media – dodatkowo płatne']);
  });

  it('structured 1000 + "Dodatkowo płatny: czynsz administracyjny 755 zł + prąd + gaz."', () => {
    const r = b(2590, 'Kaucja – 3000 zł\nDodatkowo płatny: czynsz administracyjny 755 zł + prąd + gaz.\nTylko wynajem powyżej jednego roku.', 755);
    expect(r.total).toBe(3345);
    expect(r.extras).toHaveLength(1);
    expect(r.variable).toEqual(['Prąd i gaz – dodatkowo płatne']);
  });

  it('admin + media in sentence, internet and TV in gestii najemcy (57123976)', () => {
    const r = b(
      2600,
      'Do ceny należy doliczyć czynsz administracyjny w kwocie 900 zł, oraz opłaty za media. Internet i telewizja kablowa w gestii najemcy (w budynku operatorem jest UPC). Do mieszkania przynależy piwnica - w której można trzymać rowery. Spokojna okolica.',
      900
    );
    expect(r.total).toBe(3500);
    expect(r.extras).toHaveLength(1);
    expect(r.variable).toEqual(['Media – dodatkowo płatne', 'Internet i telewizja – we własnym zakresie']);
  });

  it('media 120 + internet 20 described as phrases', () => {
    const r = b(2000, 'Cena: 2000 zł + czynsz administracyjny 600 zł + media (prąd, gaz) wg zużycia + internet 60 zł');
    expect(r.total).toBe(2660);
    expect(r.extras.map((e) => [e.label, e.amount])).toEqual([
      ['Czynsz administracyjny', 600],
      ['Internet', 60]
    ]);
    expect(r.variable).toEqual(['Prąd i gaz – wg zużycia']);
  });

  it('"w tym" fee included in base is not added twice (no parens)', () => {
    const r = b(3200, 'Cena 3200 zł w tym czynsz administracyjny 900 zł. Kaucja 3200 zł.');
    expect(r.total).toBe(3200);
    expect(r.extras).toHaveLength(0);
    expect(r.variable).toHaveLength(0);
  });

  it('"w tym" fee included in base is not added twice (parens)', () => {
    const r = b(3200, 'Cena 3200 zł (w tym czynsz administracyjny 900 zł). Kaucja 3200 zł.');
    expect(r.total).toBe(3200);
  });

  it('different admin in description vs structured: structured wins and note is added', () => {
    const r = b(2600, 'Czynsz administracyjny: 1000 zł. Kaucja 3000 zł.', 900);
    expect(r.total).toBe(3500);
    expect(r.notes.join(' ')).toContain('inne opłaty administracyjne');
  });

  it('description "Opłaty dodatkowe: 1700 zł" duplicates structured 1700', () => {
    const r = b(23000, 'Czynsz najmu: 23 000 zł / miesięcznie\nOpłaty dodatkowe: 1 700 zł / miesięcznie\nParking: 2 miejsca parkingowe w cenie najmu', 1700);
    expect(r.total).toBe(24700);
    expect(r.extras).toHaveLength(1);
  });
});
