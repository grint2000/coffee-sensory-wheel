'use strict';

const CoeArchive = (() => {
  const names = new Intl.DisplayNames(['ko'], {type: 'region'});
  const number = new Intl.NumberFormat('ko-KR', {maximumFractionDigits: 3});
  const money = new Intl.NumberFormat('ko-KR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  const regions = {BR:'south', PE:'south', CR:'north', SV:'north', GT:'north', HN:'north', MX:'north', NI:'north', ET:'africa', ID:'asia', TH:'asia', TW:'asia'};
  let catalog, profiles = {}, failed = false, profilesUnavailable = false;
  const farmLinks = new Map();
  let current = {iso:'', year:'', query:''};
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safeLink = url => {
    try { const u = new URL(url); return u.protocol === 'https:' ? u.href : ''; }
    catch { return ''; }
  };
  const link = (url, label) => safeLink(url) ? `<a href="${esc(safeLink(url))}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>` : '';
  const format = (n, style=number) => n != null && n !== '' && Number.isFinite(Number(n)) ? style.format(n) : '—';
  const text = x => Array.isArray(x) ? x.join(', ') : String(x ?? '');
  const term = x => text(x).normalize('NFKD').replace(/\p{M}/gu,'').trim().toLocaleLowerCase();
  const countryName = iso => names.of(iso);
  function countries(existing, continent) {
    const all = new Map(existing.map(c => [c.iso2,c]));
    for (const e of catalog?.events || []) {
      if (!all.has(e.iso2)) all.set(e.iso2,{id:'coe-'+e.iso2,iso2:e.iso2,name:e.country,name_ko:countryName(e.iso2)});
    }
    return [...all.values()].filter(c=>!continent || (regions[c.iso2] || ArchiveExplore.continent(c))===continent);
  }
  function available(iso) { return !!catalog?.events.some(e=>e.iso2===iso); }
  function countLots(continent) {
    return (catalog?.events || []).reduce((n,e)=>n+(!continent||regions[e.iso2]===continent ? e.lots.length : 0),0);
  }
  function exportData() { return catalog ? {coe_results:catalog,coe_profiles:profiles} : {}; }
  function markdown() {
    if (!catalog) return '';
    const lines=['','## Cup of Excellence 2024–2026',''];
    for (const e of catalog.events) {
      lines.push('### '+countryName(e.iso2)+' '+e.year,'',e.source_url,'');
      for (const l of e.lots) {
        const profile=profileFor(l);
        lines.push('', '<!-- archive:coe_catalog_lot/'+l.id+' -->');
        lines.push('- '+[l.category,l.lot,l.farm,l.producer,l.region,l.variety,l.process||profile?.fields?.['Processing System'],l.score!=null?l.score+'점':null,l.weight_lb!=null?l.weight_lb+' lb':null,l.final_bid_usd_per_lb!=null?'과거 경매 낙찰가 · USD '+l.final_bid_usd_per_lb+'/lb':null,l.total_value_usd!=null?'총 USD '+l.total_value_usd:null,l.buyer].filter(x=>x!=null&&x!=='').join(' · '));
        if(l.final_bid_usd_per_lb!=null) lines.push('  - 경매 출처: '+(safeLink(e.auction_url)||safeLink(e.source_url)));
        if(profile) lines.push('  '+profile.summary_ko+' '+profile.source_url);
        const notes=ReviewedDetails.markdown('coe_catalog_lot',l.id,'  ');
        if(notes) lines.push(notes.trimEnd());
      }
      lines.push('');
    }
    return lines.join('\n');
  }
  function addFarmOptions(select,iso) {
    if (!iso || !catalog) return;
    for (const e of catalog.events.filter(e=>e.iso2===iso).sort((a,b)=>b.year-a.year)) {
      const group=document.createElement('optgroup');
      group.label=e.year+' COE 입상 로트';
      for (const l of e.lots) group.append(new Option([l.lot||l.rank,l.farm,l.category].filter(Boolean).join(' · '),'coe-lot:'+l.id));
      if (group.childElementCount) select.append(group);
    }
  }
  function openLot(panel,iso,id,standalone=false) {
    const event=catalog?.events.find(e=>e.iso2===iso&&e.lots.some(l=>l.id===id));
    if (!event) return false;
    reset(iso);current.year=String(event.year);render(panel,standalone?'':iso,standalone);
    const row=panel.querySelector('[data-coe-lot="'+CSS.escape(id)+'"]');
    const details=row?.querySelector('.coe-profile');
    if(details){details.open=true;details.querySelector('summary').focus();return true;}
    return false;
  }
  function indexFarmLinks(archive) {
    farmLinks.clear();
    for (const l of archive.lots.filter(l=>l.auction)) {
      const farm=archive.farms.find(f=>f.id===l.farm_id);
      const iso=archive.countries.find(c=>c.id===farm?.country_id)?.iso2;
      if (iso) farmLinks.set([iso,l.competition_year,term(l.auction.lot),term(farm.name)].join('|'), '#farm='+encodeURIComponent(farm.id)+'&lot='+encodeURIComponent(l.id));
    }
  }
  function profileFor(lot) {
    if (!safeLink(lot.profile_url)) return;
    const url = new URL(lot.profile_url);
    url.search=''; url.hash=''; url.pathname=url.pathname.replace(/\/*$/, '/');
    const profile = profiles[url.href] || profiles[lot.profile_url];
    return profile?.lot_ids?.includes(lot.id) ? profile : null;
  }
  const fieldNames = {'Farm Name':'농장','Farmer':'생산자','Altitude':'고도','Region/Location':'지역','Variety':'품종','Processing System':'가공 방식','Aroma / Flavor':'공식 소개 향미','Farm Size':'농장 면적','Acidity':'산미','Overall':'종합 특성','Awards':'수상'};
  function detail(lot, event) {
    const profile = profileFor(lot);
    const farm = text(lot.farm) || '농장명 미공개';
    const dossier = farmLinks.get([event.iso2,event.year,term(lot.lot),term(farm)].join('|'));
    const rows = [['생산자',lot.producer],['지역',lot.region],['품종',lot.variety],['가공 방식',lot.process],['경매 로트',lot.lot],['구매자',lot.buyer],
      ['대회 출품 중량',lot.entry_weight_kg!=null ? format(lot.entry_weight_kg)+' kg' : null],
      ['고도',lot.elevation_m!=null ? text(lot.elevation_m)+' m' : null],['유기농 표기',lot.organic_marked?'공식 수상표에 표기':null],
      ['경매표 농장명',lot.auction_farm],['경매표 점수',lot.auction_score_text||lot.auction_score]];
    for (const [k,v] of Object.entries(profile?.fields || {})) {
      if (v && fieldNames[k] && !rows.some(([name,value])=>name===fieldNames[k] && text(value)===text(v))) rows.push([fieldNames[k],v]);
    }
    return `<details class="coe-profile"><summary>${esc(farm)}</summary>
      ${profile?.summary_ko ? '<p>'+esc(profile.summary_ko)+'</p>' : '<p>개별 농장 소개 원문 미확인. 아래는 대회가 공개한 로트 정보입니다.</p>'}
      <dl>${rows.filter(([,v])=>text(v).trim()).map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(text(v))}</dd>`).join('')}</dl>
      ${link(profile?.source_url,'공식 농장·로트 소개') || link(event.source_url,'공식 대회 결과')}
      ${ArchiveNavigation.lotBox('coe_catalog_lot',lot.id)}
      <p><a class="evaluate-link" href="../?archiveCoeLot=${encodeURIComponent(lot.id)}#archiveReferencePanel">이 로트로 평가하기 ↗</a></p>
      ${ReviewedDetails.html('coe_catalog_lot',lot.id)}
      ${dossier ? '<p><a href="'+esc(dossier)+'">아카이브 농장 기록</a></p>' : ''}</details>`;
  }
  function eventView(e, lots, open) {
    const count=e.lots.length;
    const auctionDate = e.auction_date ? text(e.auction_date) : '';
    const pendingAuction = auctionDate && /^\d{4}-\d{2}-\d{2}$/.test(auctionDate) && auctionDate>catalog.as_of;
    const heading=`${e.year} · ${countryName(e.iso2)}`;
    const details = lots.map(l=>{
      const weight = l.weight_lb != null ? format(l.weight_lb)+' lb' : '—';
      return `<tr data-coe-lot="${esc(l.id)}"><th scope="row">${esc(l.lot || l.rank || '—')}${l.category ? '<small>'+esc(l.category)+'</small>':''}</th>
        <td>${detail(l,e)}</td><td>${esc(text(l.producer)||'—')}<small>${esc(text(l.region))}</small></td>
        <td>${esc(text(l.variety)||'—')}<small>${esc(text(l.process || profileFor(l)?.fields?.['Processing System'])||'—')}</small></td>
        <td>${esc(format(l.score))}</td><td>${esc(weight)}</td><td>${esc(format(l.final_bid_usd_per_lb,money))}</td>
        <td>${esc(format(l.total_value_usd,money))}</td><td>${esc(text(l.buyer)||'—')}</td></tr>`;
    }).join('');
    return `<details class="coe-event"${open?' open':''}><summary>${esc(heading)} <span>${lots.length===count?count:lots.length+' / '+count}개 로트</span></summary>
      <p>${auctionDate?(pendingAuction?'경매 예정 ':'경매일 ')+esc(auctionDate)+' · ':''}${link(e.source_url,'대회 원문')} ${e.auction_url && e.auction_url!==e.source_url ? link(e.auction_url,'경매 원문'):''}</p>
      ${details ? `<div class="auction-table" tabindex="0" role="region" aria-label="${esc(heading)} 입상 로트"><table><thead><tr>${['순위·로트','농장 소개','생산자·지역','품종·가공','점수','중량','낙찰가 (USD/lb)','낙찰 총액 (USD)','구매자'].map(v=>'<th scope="col">'+v+'</th>').join('')}</tr></thead><tbody>${details}</tbody></table></div>` : '<p>공식 입상 로트 자료 확인 대기</p>'}</details>`;
  }
  function renderRows(panel, iso, year, query) {
    const needle=term(query);
    const matches=catalog.events.filter(e=>(!iso||e.iso2===iso)&&(!year||String(e.year)===year)).map(e=>{
      const lots=e.lots.filter(l=>!needle||term([l.farm,l.producer,l.region,l.variety,l.process,l.buyer,l.lot,l.category,countryName(e.iso2),e.country].join(' ')).includes(needle));
      return {event:e,lots};
    }).filter(({lots})=>!needle||lots.length).sort((a,b)=>b.event.year-a.event.year||countryName(a.event.iso2).localeCompare(countryName(b.event.iso2),'ko'));
    panel.querySelector('[data-coe-list]').innerHTML=matches.map(({event,lots})=>eventView(event,lots,!!iso||!!needle||matches.length===1)).join('')||'<p>조건에 맞는 입상 로트가 없습니다.</p>';
    panel.querySelector('[data-coe-count]').textContent=`${matches.length}개 대회 · ${matches.reduce((n,m)=>n+m.lots.length,0)}개 로트`;
  }
  function render(panel, lockedIso='', standalone=false) {
    if (!panel) return;
    if (!standalone && !lockedIso) {panel.hidden=true;panel.replaceChildren();return;}
    panel.hidden=false;
    if (!catalog) {panel.innerHTML=failed?'<p>COE 대회 자료를 불러오지 못했습니다. <button data-coe-retry>다시 불러오기</button></p>':'<p>COE 입상 자료를 불러오는 중입니다.</p>';return;}
    if (lockedIso&&!available(lockedIso)) {panel.replaceChildren();panel.hidden=true;return;}
    const iso=lockedIso||current.iso;
    const opt=(v,label,value)=>`<option value="${esc(v)}"${v===value?' selected':''}>${esc(label)}</option>`;
    const codes=[...new Set(catalog.events.map(e=>e.iso2))].sort((a,b)=>countryName(a).localeCompare(countryName(b),'ko'));
    const year=current.year;
    panel.innerHTML=`<header class="coe-header"><${standalone?'h1':'h2'}>${lockedIso?esc(countryName(lockedIso))+' ':''}COE 입상 농장</${standalone?'h1':'h2'}><p>2024–2026년 Cup of Excellence · 자료 기준 ${esc(catalog.as_of)}. 농장명을 열면 해당 로트의 소개와 출처를 볼 수 있습니다.</p></header>
      <div class="coe-filters">${lockedIso?'':`<label>국가<select data-coe-filter="iso">${opt('','전체 국가',iso)+codes.map(i=>opt(i,countryName(i),iso)).join('')}</select></label>`}
      <label>대회연도<select data-coe-filter="year">${opt('','전체 연도',year)+['2026','2025','2024'].map(y=>opt(y,y,year)).join('')}</select></label>
      <label>로트 검색<input type="search" data-coe-query placeholder="농장, 생산자, 품종, 구매자" value="${esc(current.query)}"></label></div>
      ${profilesUnavailable?'<p>농장 소개 자료를 불러오지 못했습니다. <button data-coe-retry>다시 불러오기</button></p>':''}
      <p class="small">A/B 분할 로트는 별도로 표시합니다. — 표시는 해당 항목의 공식 자료 미확인을 뜻합니다.</p><p data-coe-count role="status"></p><div data-coe-list></div>`;
    renderRows(panel,iso,year,current.query);
    panel.onchange=ev=>{ if (!ev.target.dataset.coeFilter) return;current[ev.target.dataset.coeFilter]=ev.target.value;renderRows(panel,lockedIso||current.iso,current.year,current.query); };
    panel.oninput=ev=>{if(!ev.target.hasAttribute('data-coe-query'))return;current.query=ev.target.value;renderRows(panel,lockedIso||current.iso,current.year,current.query);};
  }
  function reset(iso='') {current={iso,year:'',query:''};}
  async function load() {
    const get=async path=>{const r=await fetch(path,{cache:'no-cache'});if(!r.ok)throw Error(r.status);return r.json();};
    try {
      const data=await get('data/coe-results.json'); catalog=data;
      try {profiles=(await get('data/coe-profiles.json')).profiles;profilesUnavailable=false;} catch {profiles={};profilesUnavailable=true;}
      failed=false;
    } catch {failed=true;}
  }
  return {load,reset,available,countries,render,indexFarmLinks,addFarmOptions,openLot,countLots,exportData,markdown};
})();
