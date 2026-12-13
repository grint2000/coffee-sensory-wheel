'use strict';

// Supplemental observations. Never replace the saved auction and profile records.
const ReviewedDetails = (() => {
  const labels = {
    lot_price:'현재 출하가·실거래가', market:'국내 생두 비교 · 대상 로트가 아님',
    variety:'품종 참고 향미 · 로트 컵노트 아님', process:'가공 설명',
  };
  const priceLabels = new Map([
    ['historical_auction','별도 과거 경매 기록'],
    ['historical_listing','과거 공개 상품 표시가 · 실거래가 아님'],
    ['historical_sourcing','과거 공개 소싱 기록 · 현재 판매가 아님'],
    ['public_listing','공개 상품 표시가 · 실거래가 아님'],
    ['public_reservation','공개 예약 예정가 · 실거래가 아님'],
  ]);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safe = value => {
    try { const url=new URL(value); return url.protocol==='https:'&&!url.username&&!url.password?url.href:''; }
    catch { return ''; }
  };
  let bundle;
  async function load(revision, coeAsOf) {
    bundle=undefined;
    try {
      const r=await fetch('data/reviewed-details.json',{cache:'no-cache'});
      if(!r.ok) return;
      const data=await r.json();
      if(data.archive_revision===revision && data.coe_as_of===coeAsOf && data.coverage==='selected' && data.details && !Array.isArray(data.details)) bundle=data;
    } catch { /* Baseline remains readable independently. */ }
  }
  function entries(type,id) {
    const fields=bundle?.details?.[type+'/'+id];
    return Object.entries(labels).flatMap(([key,label])=>{
      const row=fields?.[key];
      if(row?.status==='not_confirmed') return [{label,text:'공개 근거 미확인',sources:[]}];
      if(row?.status!=='documented'||!row.text||!Array.isArray(row.sources)) return [];
      const sources=row.sources.filter(s=>safe(s?.url));
      if(!sources.length) return [];
      const displayLabel=key==='lot_price'?priceLabels.get(row.kind):label;
      return displayLabel ? [{label:displayLabel,text:row.text,sources}] : [];
    });
  }
  function html(type,id) {
    const rows=entries(type,id);
    if(!rows.length) return '';
    return `<section class="reviewed-details" aria-label="추가 공개 자료">${rows.map(({label,text,sources})=>
      `<div class="reviewed-item"><strong>${esc(label)}</strong><p>${esc(text)}</p>${sources.map((s,i)=>
        `<a href="${esc(safe(s.url))}" target="_blank" rel="noopener noreferrer">출처 ${i+1} · 확인 ${esc(s.observed_on)} ↗</a>`).join(' ')}</div>`).join('')}</section>`;
  }
  function markdown(type,id,indent='') {
    return entries(type,id).map(({label,text,sources})=>`${indent}- ${label}: ${text}\n`+sources.map(s=>`${indent}  - 출처 (${s.observed_on} 확인): ${safe(s.url)}\n`).join('')).join('');
  }
  function note() {
    return bundle?'추가 공개 자료는 확인된 일부 농장·로트에 한해 표시됩니다.':'추가 공개 자료를 불러오지 못했습니다. 기존 아카이브 자료만 표시됩니다.';
  }
  return {load,html,markdown,note,exportData:()=>bundle||{coverage:'unavailable'}};
})();
