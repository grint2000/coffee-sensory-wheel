const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {createHash} = require('node:crypto');
const A = require('../archive-reference.js');
const S = require('../archive-search.js');
const file = name => readFileSync(require.resolve('../farms/data/' + name), 'utf8');
const raw = file('archive.json'), registry = A.parse(raw);
const coeRaw = file('coe-results.json'), coeData = JSON.parse(coeRaw), coe = S.coeIndex(coeData);
const registryRows = S.entries(registry, 'registry'), coeRows = S.entries(coe, 'coe');
const rows = [...registryRows, ...coeRows];
const sha = text => createHash('sha256').update(text).digest('hex');
const checksums = new Map([[registry,sha(raw)], [coe,sha(coeRaw)]]);
const ref = (farmId, lotId = null, db = registry) => A.prepare(db, {
  farmId, lotId, archiveSha256: checksums.get(db), referencedAt: '2026-12-15T00:00:00.000Z'
});
const apply = (data, snapshot) => A.apply(data, snapshot, {
  acknowledgedFarmId:snapshot.farm.id, acknowledgedLotId:snapshot.selected_lot?.id || null
});
const plan = (data, snapshot) => S.filling(data, snapshot, registry.farms.get(snapshot.farm.id));

test('every published registry entry is searchable including previously deferred entries', () => {
  const source = JSON.parse(raw);
  assert.equal(registryRows.length, source.farms.length);
  for (const f of source.farms) {
    const r = ref(f.id);
    assert.ok(S.search(registryRows, f.name).some(x => x.farmId === f.id), f.name);
    assert.equal(r.selected_lot, null);
    assert.deepEqual(r.linked_awards, []);
    if (f.evaluation_status === 'deferred') assert.ok(r.warnings.some(w => w.startsWith('확인 필요')));
    A.validateRecord(apply({}, r));
  }
  for (const lot of source.lots) {
    const r = ref(lot.farm_id, lot.id);
    A.validateRecord(apply({}, r));
    assert.equal(r.selected_lot.id, lot.id);
    assert.equal(r.selected_lot.farm_id, lot.farm_id);
    for (const award of r.linked_awards) {
      assert.equal(award.id, lot.award_id);
      assert.equal(award.lot_id, lot.id);
    }
  }
});

test('Korean, spacing, aliases, case, accents, regional labels and linked people are searchable', () => {
  for (const q of ['은가차','은 가 차','은가챠','Martin Muriuki','NGACHA coffee','케냐 키린야가']) {
    assert.equal(S.search(rows,q)[0].farmId, 'farm-000117', q);
  }
  assert.equal(S.search(rows, '로즈마')[0].farmId, 'farm-000001');
  assert.equal(S.search(rows, 'Montana Alta')[0].farmId, 'farm-000044');
  assert.ok(S.search(registryRows, 'Don Alejandro Morales').some(r=>r.farmId==='farm-000001'));
  assert.deepEqual(S.search(rows, '  '), []);
  assert.deepEqual(S.search(rows, '한글명 미확인'), []);
});

test('same-name farms stay distinguishable by country, region and producer, with exact lot IDs', () => {
  const siblings = S.search(registryRows, 'El Mirador').filter(r => r.label === 'El Mirador');
  assert.ok(siblings.length >= 4);
  assert.equal(new Set(siblings.map(r=>r.detail)).size,siblings.length);
  assert.ok(siblings.every(r=>!r.lotId));
  const a = ref('farm-000068','lot-000071'), b = ref('farm-000068','lot-000072');
  assert.match(a.selected_lot.label, /1A/);
  assert.match(b.selected_lot.label, /1B/);
  assert.notEqual(a.linked_awards[0].id, b.linked_awards[0].id);
  assert.throws(()=>ref('farm-000021','lot-000071'), /속하지/);
  assert.throws(()=>apply({record_identity:{farm_id:'farm-000021'}},a), /farm_id/);
  const prior = apply({tastingNotes:'메모', score:8, record_identity:{evaluation_id:'e1'}},a);
  const updated = apply(prior,b);
  assert.deepEqual(updated.archive_reference_history,[a]);
  assert.equal(updated.tastingNotes,'메모');
  assert.equal(updated.score,8);
  assert.deepEqual(updated.record_identity,prior.record_identity);
  assert.equal(prior.archive_reference_history,undefined);
});

test('only empty fields are filled and a farm never guesses the variety, crop or awards', () => {
  const r = ref('farm-000068'), lot = ref('farm-000068','lot-000071');
  assert.deepEqual(plan({},r).fields,{farmName:'El Mirador',origin:'Peru',coffeeName:'El Mirador'});
  const data = {coffeeName:'블라인드 A',farmName:'EL MIRADOR',origin:'Peru',harvestYear:'23/24',lotNumber:'A-099'};
  const p = plan(data,lot);
  assert.deepEqual(p.conflicts,[]);
  assert.deepEqual(p.fields, {variety:lot.selected_lot.variety,process:'Washed'});
  assert.deepEqual(plan({record_identity:{confirmed_context:{}}},lot).fields,{});
  assert.deepEqual(plan({farmName:'은가차 커피 에스테이트'},ref('farm-000117')).conflicts,[]);
  const existing = {archive_reference:r, coffeeName:'원래 이름', origin:'Kenya', variety:'Typica'};
  const conflict = plan(existing,lot);
  assert.deepEqual(conflict.fields,{});
  assert.deepEqual(conflict.conflicts,['원산지','품종']);
  assert.deepEqual(conflict.changes.map(c=>c.key),['farmName','origin','variety','process']);
  assert.equal(existing.origin,'Kenya');
  assert.equal(existing.coffeeName,'원래 이름');
});

test('provisional lots keep their distinct details, exporters are not farms', () => {
  const company = ref('farm-000116');
  assert.deepEqual(plan({},company).fields,{});
  assert.ok(company.warnings.some(w=>w.includes('수출사')));
  assert.equal(S.search(registryRows,'카마빈디')[0].type,'생산자·업체');
  const a=ref('farm-000054','lot-000055'), b=ref('farm-000054','lot-000061');
  assert.ok(a.warnings.some(w=>w.startsWith('잠정')));
  assert.equal(plan({},a).fields.variety,'Typica');
  assert.equal(plan({},b).fields.variety,'Geisha');
  assert.equal(a.selected_lot.competition_year,null);
  assert.deepEqual(a.linked_awards,[]);
});

test('each COE record has its own lot-specific reference, no inferred harvest, rank or purchase details', () => {
  assert.equal(coeRows.length,coeData.events.reduce((n,e)=>n+e.lots.length,0));
  for (const row of coeRows) {
    const r = ref(row.farmId,row.lotId,coe);
    A.validateRecord(apply({},r));
    assert.equal(r.archive.id,'noel-coe-results');
    assert.equal(r.archive.sha256,checksums.get(coe));
    assert.equal(r.selected_lot.id,row.lotId);
    assert.equal(r.farm.id,'coe-entry-'+r.selected_lot.id);
    assert.equal(r.selected_lot.crop_year,null);
    assert.equal(r.selected_lot.competition_year,Number(row.lotId.split('-')[1]));
    assert.equal(r.sources.length,1);
    assert.deepEqual(r.linked_awards,[]);
    const fill=S.filling({},r,coe.farms.get(row.farmId));
    assert.ok(Object.keys(fill.fields).every(k=>['coffeeName','farmName','origin','variety','process'].includes(k)));
    assert.doesNotMatch(JSON.stringify(fill.fields),/:"pending"/i);
  }
});

test('deep links separate data sources and reject duplicate, partial or malformed IDs', () => {
  assert.equal(S.linkSelection('?irrelevant=123'),null);
  assert.deepEqual(S.linkSelection('?archiveFarm=farm-000068&archiveLot=lot-000071'),
    {source:'registry',farmId:'farm-000068',lotId:'lot-000071'});
  assert.deepEqual(S.linkSelection('?archiveCoeLot=BR-2026-washedhoney-1'),
    {source:'coe',farmId:'coe-entry-BR-2026-washedhoney-1',lotId:'BR-2026-washedhoney-1'});
  for (const q of ['archiveFarm=a&archiveFarm=b','archiveFarm=','archiveLot=x','archiveFarm=a&archiveCoeLot=b',
    'archiveFarm=%2E%2E%2F','archiveCoeLot=x&archiveLot=y']) assert.throws(()=>S.linkSelection('?'+q));
  assert.throws(()=>A.parse(' '.repeat(A.MAX_BYTES+1)), /8MiB/);
  assert.throws(()=>S.coeIndex({as_of:'2025-01-01',events:[{iso2:'BR',year:2025,country:'Brazil',lots:[{id:'BR-2024-1',farm:'A'}]}]}));
});

test('a repeated selection reuses the snapshot only when all source fields still match', () => {
  const stored = ref('farm-000068','lot-000071');
  const again = {...stored,referenced_at:'2026-12-15T12:12:12.000Z'};
  assert.equal(A.sameReference(stored,again),true);
  assert.equal(A.sameReference(null,again),false);
  assert.equal(A.sameReference(stored,{...again,farm:{...again.farm,name:'Imported label'}}),false);
  assert.equal(A.sameReference(stored,{...again,selected_lot:{...again.selected_lot,process:'Imported value'}}),false);
  assert.equal(A.sameReference(stored,ref('farm-000068','lot-000072')),false);
});
