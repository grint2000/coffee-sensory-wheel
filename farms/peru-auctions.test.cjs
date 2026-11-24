const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const read = name => fs.readFileSync(path.join(__dirname, name));
const archive = JSON.parse(read('data/archive.json'));
const baseline = JSON.parse(read('data/snapshots/2026-11-13.continent-honduras-review-1.json'));

test('previously published records retain their IDs and contents', () => {
  for (const [key, records] of Object.entries(baseline)) {
    if (Array.isArray(records)) assert.deepEqual(archive[key].slice(0, records.length), records);
  }
});

test('each Peruvian auction lot links its award, farm and official annual source', () => {
  for (const [year, ranks, firstA, firstB] of [[2024, 25, 72.20, 72], [2025, 30, 80.10, 80.10]]) {
    const source = archive.sources.find(row => row.url === `https://allianceforcoffeeexcellence.org/peru-${year}/`);
    assert.equal(crypto.createHash('sha256').update(read(source.record_path)).digest('hex'), source.record_sha256);
    const lots = archive.lots.filter(lot => lot.auction?.source_id === source.id);
    const labels = ['1A', '1B', '2A', '2B', ...Array.from({length: ranks - 2}, (_, i) => String(i + 3))];
    assert.deepEqual(lots.map(lot => lot.auction.lot), labels);
    assert.deepEqual(lots.slice(0, 2).map(lot => lot.auction.final_bid_usd_per_lb), [firstA, firstB]);
    for (const lot of lots) {
      const award = archive.awards.find(row => row.id === lot.award_id);
      assert.equal(award.lot_id, lot.id);
      assert.equal(award.farm_id, lot.farm_id);
      assert.equal(award.event_year, year);
      assert.equal(Number(award.rank), lot.auction.rank);
      assert.ok(lot.auction.final_bid_usd_per_lb > 0);
      assert.ok(archive.farms.some(farm => farm.id === lot.farm_id));
    }
  }
});
