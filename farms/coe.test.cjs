const {test} = require('node:test');
const assert = require('node:assert/strict');
const catalog = require('./data/coe-results.json');
const {profiles} = require('./data/coe-profiles.json');
const lots = catalog.events.flatMap(event => event.lots);

test('published 2024–2026 COE awards match the country/year index and split-lot totals', () => {
  assert.equal(new Set(catalog.events.map(e=>e.iso2)).size, 12);
  assert.equal(new Set(lots.map(l=>l.id)).size, 941);
  for (const [year, events, rows] of [[2024,11,327],[2025,10,312],[2026,10,302]]) {
    const subset = catalog.events.filter(e=>e.year===year);
    assert.equal(subset.length, events);
    assert.equal(subset.flatMap(e=>e.lots).length, rows);
  }
});

test('published auction numbers agree at the cent, and pending auctions have no price', () => {
  const priced = lots.filter(l=>l.final_bid_usd_per_lb!=null);
  assert.equal(priced.length,855);
  for (const lot of priced) {
    assert.ok(lot.weight_lb>0 && lot.total_value_usd>0 && lot.buyer);
    assert.ok(Math.abs(lot.weight_lb*lot.final_bid_usd_per_lb-lot.total_value_usd)<0.00501,lot.id);
  }
  const pending=catalog.events.filter(e=>e.status==='auction_pending');
  assert.deepEqual(pending.map(e=>e.iso2).sort(), ['BR','ID','PE']);
  for (const event of pending) {
    assert.ok(event.auction_date>catalog.as_of);
    assert.ok(event.lots.every(l=>l.final_bid_usd_per_lb==null && l.total_value_usd==null));
  }
});

test('each linked farm profile belongs to the displayed award lot and its cited URL', () => {
  const ids=new Map(lots.map(l=>[l.id,l]));
  const linked=new Set();
  for (const [address,profile] of Object.entries(profiles)) {
    // The official directory redirects some older slugs to the matching profile.
    assert.equal(new URL(profile.source_url).origin,'https://farmdirectory.cupofexcellence.org');
    assert.ok(profile.summary_ko);
    for(const id of profile.lot_ids) {
      const source=new URL(ids.get(id).profile_url);
      source.search=''; source.hash=''; source.pathname=source.pathname.replace(/\/*$/,'/');
      assert.equal(source.href,address);
      assert.ok(!linked.has(id));linked.add(id);
    }
  }
  assert.equal(linked.size,911);
});
