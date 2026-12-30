import { entryTitle, type Continent, type Entry, type Language } from './model.ts';

// Natural Earth Admin 0 (1:110m) with the Maldives, which falls below that map's resolution.
const codes: Record<Continent, string> = {
  africa: 'AO BF BI BJ BW CD CF CG CI CM DJ DZ EG EH ER ET GA GH GM GN GQ GW KE LR LS LY MA MG ML MR MW MZ NA NE NG RW SD SL SN SO SS SZ TD TG TN TZ UG ZA ZM ZW',
  antarctica: 'AQ',
  asia: 'AE AF AM AZ BD BN BT CN CY GE ID IL IN IQ IR JO JP KG KH KP KR KW KZ LA LB LK MM MN MV MY NP OM PH PK PS QA SA SY TH TJ TL TM TR TW UZ VN YE',
  europe: 'AL AT BA BE BG BY CH CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LT LU LV MD ME MK NL NO PL PT RO RS RU SE SI SK UA XK',
  north_america: 'BS BZ CA CR CU DO GL GT HN HT JM MX NI PA PR SV TT US',
  oceania: 'AU FJ NC NZ PG SB VU',
  south_america: 'AR BO BR CL CO EC FK GY PE PY SR UY VE',
};
const byCode = new Map<string, Continent>(
  Object.entries(codes).flatMap(([continent, list]) => list.split(' ').map(code => [code, continent as Continent])),
);
const names = new Map<string, string>([['inggris', 'GB'], ['england', 'GB'], ['skotlandia', 'GB'], ['scotland', 'GB']]);
for (const locale of ['id', 'en', 'zh-Hans']) {
  const display = new Intl.DisplayNames(locale, { type: 'region' });
  for (const code of byCode.keys()) {
    const name = display.of(code);
    if (name && name !== code) names.set(name.toLocaleLowerCase(), code);
  }
}

export function destinationCountry(entry: Entry) {
  return entry.kind === 'indonesia' ? 'Indonesia' : entry.kind === 'international' ? entry.data.country_or_region ?? entry.data.country_code : undefined;
}

export function destinationTitle(entry: Entry, language: Language) {
  return entryTitle(entry.data, language).replace(/^(?:\p{Regional_Indicator}{2}|🏴\p{Cf}*)\s*/u, '');
}

export function destinationContinent(entry: Entry): Continent | undefined {
  if (entry.kind === 'indonesia') return 'asia';
  return entry.data.continent ?? byCode.get(destinationCode(entry) ?? '');
}

export function destinationCode(entry: Entry) {
  if (entry.kind === 'indonesia') return 'ID';
  const name = destinationCountry(entry)?.trim().toLocaleLowerCase();
  return entry.data.country_code ?? names.get(name ?? '');
}

export function highlightKey(entry: Entry) {
  const label = destinationCountry(entry)?.trim().toLowerCase();
  if (label === 'skotlandia' || label === 'scotland') return 'GB-SCT';
  if (label === 'inggris' || label === 'england') return 'GB-ENG';
  return destinationCode(entry);
}

const islandRules = {
  sumatra: /^(Aceh|Sumat[er]+a|Riau|Jambi|Bengkulu|Lampung|Kepulauan (?:Riau|Bangka Belitung))/i,
  java: /^(Jawa|Banten|(?:DKI )?Jakarta|(?:DI )?Yogyakarta|Daerah Istimewa Yogyakarta)/i,
  kalimantan: /^Kalimantan/i,
  sulawesi: /^(Sulawesi|Gorontalo)/i,
  baliNusa: /^(Bali|Nusa Tenggara)/i,
  maluku: /^Maluku/i,
  papua: /^Papua/i,
};
export type Island = keyof typeof islandRules;
export function destinationIsland(entry: Entry): Island | undefined {
  if (entry.kind !== 'indonesia' || !entry.data.province) return;
  return (Object.keys(islandRules) as Island[]).find(island => islandRules[island].test(entry.data.province!));
}
