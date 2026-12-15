/* Index the public registry and the separate COE lot catalog without joining by name. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./archive-reference.js'));
  else root.ArchiveSearch = factory(root.ArchiveReference);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (A) {
  'use strict';
  const normalized = value => String(value ?? '').normalize('NFKD').replace(/\p{M}/gu, '')
    .normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const unique = values => [...new Set(values.filter(Boolean))];
  const farmLabel = farm => unique([farm.name_ko === '한글명 미확인' ? '' : farm.name_ko, farm.name]).join(' / ') || farm.id;
  const usable = value => typeof value === 'string' && value.trim() && !/^(pending|unknown|미확인|[-—])$/i.test(value.trim());
  const isFarm = farm => ['farm', 'provisional_farm', 'coe_entry'].includes(farm.entity_type);

  function linkSelection(search) {
    const p = new URLSearchParams(search);
    const read = key => {
      const values = p.getAll(key);
      if (!values.length) return null;
      if (values.length !== 1 || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,149}$/.test(values[0])) {
        throw Error('농장 또는 로트 링크를 확인해 주세요.');
      }
      return values[0];
    };
    const farmId = read('archiveFarm'), lotId = read('archiveLot'), coeLot = read('archiveCoeLot');
    if ((coeLot && (farmId || lotId)) || (lotId && !farmId)) throw Error('농장과 로트 링크가 맞지 않습니다.');
    if (coeLot) return { source: 'coe', farmId: 'coe-entry-' + coeLot, lotId: coeLot };
    return farmId ? { source: 'registry', farmId, lotId } : null;
  }

  // Each COE entry is scoped to the published lot ID. The digest supplied to
  // A.prepare is always that of the bytes read, never of this derived index.
  function coeIndex(data) {
    if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data.as_of) || !Array.isArray(data.events)) {
      throw Error('COE 자료의 판본과 대회 목록을 확인해 주세요.');
    }
    const countries = new Map(), farms = [], lots = [], sources = [], regions = [];
    const names = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['ko'], { type: 'region' }) : null;
    for (const event of data.events) {
      const { iso2, country, year, source_url } = event;
      if (!/^[A-Z]{2}$/.test(iso2) || !usable(country) || !Number.isInteger(year) || !Array.isArray(event.lots)) {
        throw Error('COE 국가와 대회 정보를 확인해 주세요.');
      }
      const countryId = 'coe-' + iso2, sourceId = countryId + '-' + year;
      countries.set(countryId, { id: countryId, name: country, name_ko: names?.of(iso2) || country });
      sources.push({ id: sourceId, access: 'public', url: source_url, title: country + ' Cup of Excellence ' + year });
      for (const lot of event.lots) {
        if (!usable(lot.farm) || typeof lot.id !== 'string' || !lot.id.startsWith(iso2 + '-' + year + '-')) {
          throw Error('COE 출품 로트의 연결 정보를 확인해 주세요.');
        }
        const farmId = 'coe-entry-' + lot.id, regionIds = [];
        if (usable(lot.region)) {
          const id = 'coe-region-' + lot.id;
          regionIds.push(id);
          regions.push({ id, name: lot.region, country_id: countryId, native_level: '대회 표기', source_ids: [sourceId] });
        }
        farms.push({ id: farmId, country_id: countryId, name: lot.farm, entity_type: 'coe_entry',
          region_ids: regionIds, source_ids: [sourceId] });
        lots.push({ id: lot.id, farm_id: farmId, label: [lot.farm, year + ' COE', lot.category, lot.lot].filter(Boolean).join(' · '),
          representative: lot.producer, original_lot_id: lot.lot, lot_id_type: 'COE 로트 표기', competition_year: year,
          variety: usable(lot.variety) ? lot.variety : null, process: usable(lot.process) ? lot.process : null, source_ids: [sourceId] });
      }
    }
    return A.parse(JSON.stringify({ schema_version: '1.0.0', archive_id: 'noel-coe-results', revision: data.as_of,
      countries: [...countries.values()], regions, farms, lots, sources }));
  }

  function entries(index, source) {
    const lotsByFarm = new Map(), peopleByFarm = new Map();
    if (Array.isArray(index.archive.people)) {
      for (const person of index.archive.people) {
        if (!usable(person?.name) || !index.farms.has(person.farm_id)) continue;
        if (!peopleByFarm.has(person.farm_id)) peopleByFarm.set(person.farm_id, []);
        peopleByFarm.get(person.farm_id).push(person.name);
      }
    }
    for (const lot of index.lots.values()) {
      if (!lotsByFarm.has(lot.farm_id)) lotsByFarm.set(lot.farm_id, []);
      lotsByFarm.get(lot.farm_id).push(lot);
    }
    return [...index.farms.values()].map(farm => {
      const country = index.countries.get(farm.country_id);
      const lots = lotsByFarm.get(farm.id) || [];
      const names = [farm.name, farm.name_ko === '한글명 미확인' ? '' : farm.name_ko, ...(Array.isArray(farm.aliases) ? farm.aliases : [])].filter(usable);
      const regions = (Array.isArray(farm.region_ids) ? farm.region_ids : []).map(id => index.regions.get(id)).filter(Boolean);
      const areas = unique([country?.name_ko || country?.name, farm.region_label_raw,
        ...regions.map(r => r.name_ko || r.name)]);
      const producers = unique(lots.map(l => l.representative).filter(usable));
      const people = peopleByFarm.get(farm.id) || [];
      const years = unique(lots.map(l => l.competition_year));
      const coe = source === 'coe';
      const summary = [...areas, ...(producers.length ? producers : people).slice(0, 2)];
      if (coe) summary.push(lots[0].label.slice(farm.name.length + 3));
      else if (years.length) summary.push(years.join(' / '));
      const haystack = [...names, farm.id, country?.name, country?.name_ko, farm.region_label_raw, ...producers, ...people,
        ...regions.flatMap(r => [r.name, r.name_ko]), ...lots.flatMap(l => [l.id, l.label, l.variety, l.process])];
      return { source, farmId: farm.id, lotId: coe ? lots[0].id : null, label: farmLabel(farm),
        type: coe ? 'COE 로트' : !isFarm(farm) ? '생산자·업체' : farm.entity_type === 'provisional_farm' ? '잠정 농장' : '농장',
        detail: summary.join(' · '), names: names.map(normalized), terms: haystack.filter(usable).map(normalized) };
    });
  }

  function search(rows, query) {
    const words = query.trim().split(/\s+/).map(normalized).filter(Boolean), whole = normalized(query);
    if (!whole) return [];
    const results = [];
    for (const row of rows) {
      const exact = row.names.includes(whole);
      const byName = exact || row.names.some(name => name.includes(whole));
      if (!byName && !words.every(w => row.terms.some(t => t.includes(w)))) continue;
      results.push({ row, score: (exact ? 0 : byName ? 2 : 4) + (row.source === 'coe' ? 1 : 0) });
    }
    return results.sort((a, b) => a.score - b.score).map(result => result.row);
  }

  // Only blank fields are eligible for a one-tap fill. On a conflict, even
  // blank fields are opt-in so an old origin cannot be mixed with a new farm.
  function filling(data, reference, farm) {
    const conflicts = [], changes = [], prior = data.archive_reference, lot = reference.selected_lot;
    const sameFarm = prior && prior.archive.id === reference.archive.id && prior.farm.id === reference.farm.id;
    if (prior && (!sameFarm || (prior.selected_lot && prior.selected_lot.id !== lot?.id))) conflicts.push('기존 연결');
    if (!isFarm(farm) || farm.id !== reference.farm.id) return { fields: {}, conflicts, changes };
    const name = reference.farm.name || reference.farm.name_ko;
    const pairs = [['farmName', '농장명', name, reference.farm.name_ko],
      ['origin', '원산지', reference.country.name, reference.country.name_ko],
      ['variety', '품종', lot?.variety], ['process', '가공방식', lot?.process]];
    // Never propose replacing a custom coffee title.
    if (!data.coffeeName || (prior && data.coffeeName === prior.farm.name)) pairs.push(['coffeeName', '커피명', name]);
    const confirmed = !!data.record_identity?.confirmed_context;
    for (const [key, label, value, alias] of pairs) {
      if (!usable(value)) continue;
      const before = data[key] ?? '';
      if (normalized(before) === normalized(value) ||
          (usable(alias) && normalized(before) === normalized(alias))) continue;
      if (before !== '') conflicts.push(label);
      if (!confirmed) changes.push({ key, label, before, value });
    }
    if (conflicts.length) return { fields: {}, conflicts, changes };
    return { fields: Object.fromEntries(changes.map(c => [c.key, c.value])), conflicts, changes: [] };
  }

  return { search, entries, coeIndex, linkSelection, filling, farmLabel, isFarm };
});
