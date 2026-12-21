'use strict';
const ArchiveNavigation=(()=>{
 const {key,code,statusText,role,safeURL}=ArchiveIndex;
 const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const fold=v=>String(v??'').normalize('NFKD').replace(/\p{M}/gu,'').toLocaleLowerCase('ko');
 const has=(needle,values)=>values.some(v=>fold(v).includes(needle));
 const names={name:'현지명 · 표시명',overview:'개요',organizer:'주최·운영',eligibility:'출품 대상',judging:'심사 방식',division:'부문',season:'개최 시기',harvest:'수확 시기',production:'생두 생산',species:'재배종',variety:'품종',process:'가공',main_variety:'주력으로 명시된 품종',other_variety:'그 외 실제 재배에 대한 기록',identity:'등록 대상 유형',fermentation:'발효 조건',washing:'세척 조건',drying:'건조 조건',cupping:'해당 로트 컵노트',lineage:'계통',traits:'특징',cultivation:'재배 특성',flavor:'향미 경향',principle:'가공 원리',steps:'가공 단계'};
 const scopeLabels={farm:'농장 직접 설명',regional_reference:'지역 참고 · 농장 사실 아님',source_window:'문서에 나온 범위 · 개별 로트 아님',linked_farm:'연결 농장 달력 · 회사 전체나 다른 조달분 아님',country:'국가',territory:'영토',region:'산지',lot:'해당 로트',competition:'대회',variety:'품종 일반',process:'공정 일반'};
 const text=v=>v==null||v===''?'미확인':h(v);
 const link=(params,label,attr='')=>`<a ${attr} href="#${h(new URLSearchParams(params).toString())}">${h(label)}</a>`;
 const external=(url,label)=>safeURL(url)?`<a href="${h(safeURL(url))}" target="_blank" rel="noopener noreferrer">${h(label)} ↗</a>`:'';
 const varKey=raw=>code(raw);
 const labelFor=(field,raw)=>raw==null||raw===''?(field==='variety'?'품종 미기재':'가공 미기재'):raw;
 const distinct=rows=>[...new Map(rows.map(s=>[JSON.stringify([s.url,s.location,s.scope]),s])).values()];
 let b,world,worldError,declared=[],claimsByTarget=new Map(),loadToken=0;
 function init(archive,coeData){
  b=ArchiveIndex.build(archive,coeData.coe_results,coeData.coe_profiles);
  declared=ArchiveReference.claims(b);
  indexClaims();
 }
 function indexClaims(){
  claimsByTarget=new Map();
  const updates=world?.claims||[];
  const hasValue=c=>['confirmed','partial'].includes(c.status)&&!!(c.value?.months?.length||c.value?.labels?.length);
  const slot=c=>JSON.stringify([c.target,c.field]);
  const replaces=new Set(updates.filter(c=>c.target.startsWith('registry_farm/')&&hasValue(c)).map(slot));
  const kept=declared.filter(c=>!replaces.has(slot(c)));
  const hasExisting=new Set(kept.filter(hasValue).map(slot));
  for(const c of [...kept,...updates.filter(c=>!hasExisting.has(slot(c))||hasValue(c)||c.status==='conflict')]){if(!claimsByTarget.has(c.target))claimsByTarget.set(c.target,[]);claimsByTarget.get(c.target).push(c);}
 }
 async function loadWorld(){
  const token=++loadToken;
  try {
   const response=await fetch('data/world-roster.json',{cache:'no-cache'});
   if(!response.ok)throw Error('산지 명부 응답 실패');
   const input=ArchiveIndex.readWorld(await response.json(),b);
   if(token===loadToken){world=input;worldError=false;indexClaims();}
  }catch {if(token===loadToken){world=undefined;worldError=true;indexClaims();}}
 }
 const getClaims=(target,field)=> (claimsByTarget.get(target)||[]).filter(c=>c.field===field);
 const cultivation=c=>c.scope==='farm'&&['main_variety','other_variety'].includes(c.field);
 const linkedLabels=c=>cultivation(c)&&['confirmed','partial'].includes(c.status)&&Array.isArray(c.value?.labels)?c.value.labels.filter(raw=>typeof raw==='string'&&raw.trim()):[];
 const withCanonical=a=>{const extra=world?.canonical.get(a.original_id);return extra?{...a,sources:distinct([...a.sources,...extra.sources]),source_result_id:extra.source_result_id,relationship_id:extra.relationship_id}:a;};
 function sourcePanel(sources){
  if(!sources?.length)return '';
  return `<details class="an-evidence"><summary>출처·원문 위치·적용 범위</summary><ul>${distinct(sources).map(s=>`<li>${external(s.url,'원문 열기')||(s.original_id?`<button class="source-ref" data-source="${h(s.original_id)}">기존 출처 카드</button>`:'공개 원문 링크 미확인')}<dl><dt>원문 위치</dt><dd>${text(s.location)}</dd><dt>적용 범위</dt><dd>${text(s.scope)}</dd></dl></li>`).join('')}</ul></details>`;
 }
 function claimBox(c){
  const v=c.value;
  const numeric=c.field==='production'&&c.status==='confirmed'&&v?`<p>${h(v.species)} · ${h(v.amount)} ${h(v.unit)} · 해당 단위 자체 생산(하위 영토 미합산)</p>`:'';
  return `<div class="an-statement" data-an-item="${h(c.id)}"><strong>${h(statusText[c.status])}</strong> · ${h(scopeLabels[c.scope]||c.scope)} · ${c.year==null?'기준연도 미지정':`기준 ${h(c.year)}년`}<p>${h(c.text_ko)}</p>${numeric}${sourcePanel(c.sources)}</div>`;
 }
 const missing=(what='')=>`<p class="an-muted">${what?h(what)+' · ':''}이 판본에 확인 상태를 표시할 자료가 없습니다.</p>`;
 function fields(target,keys){return keys.map(field=>{const rows=getClaims(target,field);const shared=field==='process'?(world?.claimAliases.get(target)||[]).map(id=>world.claims.find(c=>c.id===id)):[];return `<section><h3>${h(names[field])}</h3>${rows.length?rows.map(claimBox).join(''):!shared.length?missing():''}${shared.map(c=>`<div><p>${link({nav:'origins',origin:c.target.slice('world_region/'.length)},'하위 산지의 동일 가공 사례 원기록')} · 상위 지역 전체에 적용하지 않음</p>${claimBox(c)}</div>`).join('')}</section>`;}).join('');}
 function harvest(target,rows=getClaims(target,'harvest')){
  return `<div class="an-harvest"><p>표시된 월은 출처가 설명한 범위입니다. 빈 달이 비수확을 뜻하지 않습니다.</p>${rows.length?rows.map(c=>{
   const v=c.value, valid=['confirmed','partial'].includes(c.status)&&Array.isArray(v?.months);
   const months=Array.from({length:12},(_,i)=>i+1);
   const cal=`<ol class="an-months" aria-label="1월부터 12월 수확 달력">${months.map(month=>{const on=valid&&v.months.includes(month);return `<li${on?' data-harvest="in"':''}>${month}월<span>${on?'수확 표기':'—'}</span></li>`;}).join('')}</ol>`;
   return `<article>${claimBox(c)}${valid?`<p>${v.season?`<strong>${v.season==='main'?'메인 수확':'플라이·소수확'}</strong> `:''}${v.native&&v.native!=='미기재'?`· 현지 원문 명칭: ${text(v.native)}`:''}</p>${cal}`:''}</article>`;
  }).join(''):`${missing('달력에 적용할 월')}<ol class="an-months" aria-label="1월부터 12월 수확 달력">${Array.from({length:12},(_,i)=>`<li>${i+1}월<span>—</span></li>`).join('')}</ol>`}</div>`;
 }
 function originFacts(target,awards,region){
  const visible=[]; const pending=[];
  const positive=c=>['confirmed','partial'].includes(c.status)&&c.sources.length;
  for(const field of ['variety','flavor','process','harvest','species','production','overview']){
   const rows=getClaims(target,field), confirmed=rows.filter(positive), open=rows.filter(c=>!positive(c));
   const shared=field==='process'?(world.claimAliases.get(target)||[]).map(id=>world.claims.find(c=>c.id===id)):[];
   if(confirmed.length||shared.length){
    const body=field==='harvest'?harvest(target,confirmed):confirmed.map(claimBox).join('');
    const other=shared.map(c=>`<div><p>${link({nav:'origins',origin:c.target.slice('world_region/'.length)},'하위 산지의 동일 가공 사례 원기록')} · 해당 농장 사례</p>${claimBox(c)}</div>`).join('');
    visible.push(`<section data-origin-confirmed="${h(field)}"><h3>${h(names[field])}</h3>${body}${other}</section>`);
   }
   if(open.length||!rows.length&&!shared.length)pending.push(`<section><h3>${h(names[field])}</h3>${open.length?open.map(claimBox).join(''):missing()}</section>`);
  }
  const winners=awards.length?`<section><h3>${region?'산지에 연결된 수상':'국가에 연결된 수상'}</h3><ul class="an-list">${awards.slice(0,3).map(a=>awardLine(a)).join('')}</ul>${awards.length>3?`<details><summary>관련 수상 더 보기 (${awards.length-3}건)</summary><ul class="an-list">${awards.slice(3).map(a=>awardLine(a)).join('')}</ul></details>`:''}</section>`:'';
  return `${visible.length||winners?`<section class="an-section"><h2>출처로 확인한 정보</h2><div class="an-grid">${visible.join('')}${winners}</div></section>`:''}<details class="an-section" data-origin-limits><summary>미확인·미조사와 확인 범위</summary>${pending.join('')}${awards.length?'':missing('산지와 직접 연결된 수상')}</details>`;
 }
 const farmUrl=(id,lot)=>lot?{farm:id,lot}:{farm:id};
 const coeUrl=(iso,lot)=>({coe:iso,lot});
 function returnLinks(rows){return rows.map(l=>{const r=world?.regions.get(l.region_id);return r?link({nav:'origins',origin:r.id},r.name_ko+' 산지 근거로 돌아가기'):'';}).join(' · ');}
 const resultFields={category:'부문',rank:'순위',rank_note:'순위 표기 설명',score:'점수',award_label_raw:'상격 원표기',lot_id:'원문 시료',locality_raw:'산지 원표기',farm_raw:'농장 원표기',affiliation:'소속',processing_facility:'가공 시설',variety_raw:'품종',process_raw:'가공'};
 function resultSources(a){
  const p=a.preserved_source;
  return sourcePanel(a.sources)+(p?`<details data-an-preserved-source><summary>보존 원문의 위치·적용 범위</summary><p>${h(p.location)} · ${h(p.scope)}</p><code>${h(p.url)}</code></details>`:'');
 }
 function resultDetails(a){
  const origin=world?.countries.get(a.origin_id);
  const measurements={entries:'출품',award_count:'원문 시상 집계',sample_count:'시료',producer_count:'생산자',max_score:'최고점',min_score:'최저점',mean_score:'평균점'};
  return `<dl>${Object.entries(resultFields).flatMap(([k,label])=>{let v=a[k];if(k==='score')v=a.score_raw??v;return v!=null||['category','rank','score','lot_id'].includes(k)?`<div><dt>${label}</dt><dd>${v==null?'미기재 또는 확정 보류':h(v)+(k==='score'?'점':'')}</dd></div>`:[];}).join('')}${Object.entries(a.aggregate||{}).map(([k,v])=>`<div><dt>${h(measurements[k])}</dt><dd>${h(v)}</dd></div>`).join('')}${origin?`<div><dt>원행에 표기된 국가·영토</dt><dd>${link({nav:'origins',territory:origin.id},origin.name_ko)}</dd></div>`:''}</dl><p>${h(a.text_ko)}</p>${(a.field_limits||[]).map(x=>`<p class="an-muted">${h(x)}</p>`).join('')}`;
 }
 function awardLine(a,relation=null){
  a=withCanonical(a);
  const local=a.list_type==='world_award';
  const href=local?a.farm_id?farmUrl(a.farm_id):{nav:'competitions',id:a.competition_id,country:a.iso,year:String(a.year),award:a.original_id}:a.list_type==='registry_award'?farmUrl(a.farm_id,a.lot_id):coeUrl(a.iso,a.lot_id);
  return `<li class="an-statement" data-an-award="${h(a.key)}"><b>${link(href,a.name||'대회 결과의 로트 상세')}</b> · ${h(local?role[a.role]:a.role)}${local?resultDetails(a):`<p>${a.year==null?'연도 미확인':h(a.year)+'년'} · 부문 ${text(a.category)} · 순위 ${text(a.rank)} · 점수 ${text(a.score)}${a.score!=null&&a.score!==''?'점':''}</p>`}<small>${h(statusText[a.status])} · ${h(scopeLabels[a.scope]||(a.scope==='result'?'해당 결과행만':a.scope))}</small>${resultSources(a)}${returnLinks(world?.links.filter(l=>l.award_key===a.key)||[])}${relation?claimBox(relation):''}</li>`;
 }
 function listing(container,input,items,toHTML,test){
  const target=container.querySelector('[data-an-results]'),count=container.querySelector('[data-an-count]'),size=40;
  let page=0,matches=[];
  function paint(){
   const n=matches.length,max=Math.max(0,Math.ceil(n/size)-1);
   count.textContent=`${n}건 · ${n?page+1:0}/${n?max+1:0} 페이지`;
   target.innerHTML=n?`<ul class="an-list">${matches.slice(page*size,(page+1)*size).map(toHTML).join('')}</ul><div class="an-controls"><button data-an-page="-1" ${page<=0?'disabled':''}>이전 목록</button><button data-an-page="1" ${page>=max?'disabled':''}>다음 목록</button></div>`:'<p class="an-muted">검색 조건과 일치하는 항목이 없습니다.</p>';
  }
  function filter(){page=0;const needle=fold(input.value.trim());matches=items.filter(x=>!needle||test(x,needle));paint();}
  input.addEventListener('input',filter);
  target.addEventListener('click',event=>{const btn=event.target.closest('[data-an-page]');if(!btn||btn.disabled)return;page+=Number(btn.dataset.anPage);paint();count.tabIndex=-1;count.focus();});
  filter();
 }
 const listShell=(label,id)=>`<label class="an-search" for="${id}">${label}<input id="${id}" type="search"></label><p data-an-count role="status"></p><div data-an-results></div>`;
 const intro=(title,desc,body)=>`<article class="archive-navigation"><header class="page-intro"><h1 tabindex="-1">${title}</h1><p>${desc}</p></header>${body}</article>`;
 const anchorTop=(where)=>where.querySelector('h1')?.focus();
 const countryName=iso=>b.countries.get(iso)?.name_ko||iso;
 const localId=c=>key('world_competition',c.id);
 function labelComp(c){return c.coe?'컵 오브 엑설런스 (COE)':c.names?[...c.names][0]:c.name_ko;}
 function compView(container,params){
  const id=params.get('id'),iso=params.get('country'),year=params.get('year');
  const official=[...b.competitions.values()];
  const locals=[...world?.local.values()||[]].map(c=>({...c,id:localId(c),iso:world.countries.get(c.country_id)?.iso2||'INT'}));
  const comps=[...official,...locals];
  const c=comps.find(x=>x.id===id);
  const worldName=code=>code==='INT'?'국제·권역 대회':[...world?.countries.values()||[]].find(x=>x.iso2===code)?.name_ko||countryName(code);
  const countryHome=code=>[...world?.countries.values()||[]].find(x=>x.iso2===code);
  const compLink=(entry)=>link({nav:'competitions',country:entry.iso,id:entry.id},labelComp(entry)+(entry.results?.[0]?.edition_label?' · '+entry.results[0].edition_label:''));
  if(c&&(!iso||iso===c.iso)){
   const local=!!c.results, annual=local?c.results:[...c.annual.values()], sorted=[...annual].sort((a,b)=>(b.year??0)-(a.year??0));
   const y=sorted.find(r=>String(r.year)===year)||(!year&&local&&sorted.length===1?sorted[0]:null);
   const awardId=params.get('award');
   const localAwards=local&&y?(y.awards||[]).map(a=>world.localAwards.get(key('world_award',a.id))):[];
   const only=localAwards.find(a=>a.original_id===awardId);
   const canonical=(y?.canonical_award_keys||[]).flatMap(k=>[...b.awardsByFarm.values()].flat().filter(a=>a.key===k));
   const rows=y?(local?awardId?(only?[only]:[]):[...canonical,...localAwards]:[...y.registry||[],...y.coe||[]]):[];
   const regionLinks=world?.links.filter(l=>l.competition_id===c.id&&(!y||l.year===y.year))||[];
   const regions=[...new Set(regionLinks.map(l=>l.region_id))].map(id=>regionLinks.find(l=>l.region_id===id));
   const division=y&&!local?[...new Set(rows.map(a=>a.category).filter(Boolean))].map(h).join(' · '):'';
   const context=y?.context_results||[];
   const report=y?`<h2>${h(y.edition_label||(y.year!=null?y.year+'년':'연도 미확인'))} 결과</h2>${local?`<div data-an-item="${h(y.id)}"><h3>회차 개요</h3><dl>${(y.overview||[]).map(o=>`<div><dt>${h(o.label)}</dt><dd>${h(o.value)}</dd></div>`).join('')}</dl>${sourcePanel(y.sources)}${y.limits?.length?`<details><summary>확인 범위·접근 한계</summary>${y.limits.map(r=>`<p><strong>${h(statusText[r.status])}</strong> · ${h(r.text_ko)}</p>${sourcePanel(r.sources)}`).join('')}</details>`:''}</div>`:sourcePanel(y.sources)}${division?`<p>결과표 부문: ${division}</p>`:''}${local?`<label class="an-search" for="an-result-search">결과·농장·부문·품종 검색<input id="an-result-search" type="search"></label><p data-an-row-count role="status">공식 결과 ${rows.length}행 · 별도 참고 ${context.length}행</p><p>원문 기록 행 수입니다. 고유 농장·시료 수나 전체 수상자 수가 아닙니다.</p>`:''}${rows.length?`<ul class="an-list">${rows.map(a=>awardLine(a)).join('')}</ul>`:missing('이 회차에 연결된 공식 결과')}${context.length?`<details data-an-result-context><summary>출전·경매·후보·상충 등 별도 참고 ${context.length}행</summary><ul>${context.map(x=>`<li data-an-context="${h(x.id)}"><strong>${h(x.name)}</strong> · ${h(role[x.role])}${resultDetails(x)}${resultSources(x)}</li>`).join('')}</ul></details>`:''}`:'';
   container.innerHTML=intro(h(labelComp(c)),`${h(worldName(c.iso))} · 수상과 낙찰을 구분합니다.`,
    `<p>${link({nav:'competitions',country:c.iso},c.iso==='INT'?'국제·권역 대회 목록':'이 국가의 대회')} · ${link({nav:'competitions'},'국가 목록')}</p>${local?`<p>현지명: ${h(c.name)}</p>`:`<p>기존 등록 표기: ${[...c.names].map(h).join(' · ')}</p>`}${c.iso==='INT'&&c.participant_country_ids?.length?`<p>원문에 기록된 참가·관련 국가 및 영토(수상 산지가 아님): ${c.participant_country_ids.map(id=>{const x=world.countries.get(id);return link({nav:'competitions',country:x.iso2},x.name_ko);}).join(' · ')}</p>`:''}<section class="an-section"><h2>연도별 공식 결과</h2><ul class="an-list an-inline">${sorted.map(a=>`<li>${link({nav:'competitions',country:c.iso,id:c.id,year:String(a.year)},a.year??'연도 미확인',a===y?'aria-current="page"':'')}</li>`).join('')}</ul>${year&&!y?'<p role="status">이 대회에 없는 연도입니다.</p>':''}${report}</section>${regions.length?`<h2>근거로 연결한 산지</h2><p>${returnLinks(regions)}</p>`:''}`);
   const search=container.querySelector('#an-result-search');
   if(search){
    const winNodes=[...container.querySelectorAll('[data-an-award]')], ctxNodes=[...container.querySelectorAll('[data-an-context]')];
    const filter=(source,nodes,words)=>source.reduce((n,a,i)=>{const fields=[a.name,a.category,a.rank,a.locality_raw,a.farm_raw,a.variety_raw,a.process_raw,a.affiliation,a.lot_id,a.award_label_raw];const match=words.every(w=>has(w,fields));nodes[i].hidden=!match;return n+Number(match);},0);
    search.addEventListener('input',()=>{const q=fold(search.value.trim()).split(/\s+/).filter(Boolean),wins=filter(rows,winNodes,q),other=filter(context,ctxNodes,q);container.querySelector('[data-an-row-count]').textContent=`공식 결과 ${wins}행 · 별도 참고 ${other}행`;if(q.length&&other)container.querySelector('[data-an-result-context]').open=true;});
   }
   return;
  }
  const rows=iso?comps.filter(x=>x.iso===iso):[...new Set([...comps.map(x=>x.iso),...[...world?.countries.values()||[]].map(x=>x.iso2)])].map(iso=>({iso})).sort((a,b)=>worldName(a.iso).localeCompare(worldName(b.iso),'ko'));
  const home=countryHome(iso);
  const scope=world?.countryScope.find(x=>x.iso2===iso);
  const international=home?locals.filter(x=>x.iso==='INT'&&(x.participant_country_ids?.includes(home.id)||scope?.edition_ids?.includes(x.source_edition_id))):[];
  const findings=(scope?.additional_findings||[]).map(x=>`<li data-an-country-finding="${h(x.id)}"><strong>${h(x.classification)}</strong><p>${h(x.value_ko)}</p><p>${h(x.limit_ko)}</p>${sourcePanel(x.sources)}</li>`).join('');
  container.innerHTML=intro(iso?h(worldName(iso))+(iso==='INT'?'':' 대회'):'국가별 커피 대회','출처로 연결된 대회만 표시합니다. 회차와 실제 수상, 출전 및 경매를 구분합니다.',`${iso?`<p>${link({nav:'competitions'},'국가 목록')}${home?' · '+link({nav:'origins',territory:home.id},'이 국가·영토의 커피 산지'):''}</p>${!rows.length?'<p>이 판본에서 열 수 있는 국내 대회가 없습니다. 대회가 열리지 않았다는 뜻은 아닙니다.</p>':''}`:''}${id?'<p role="status">선택한 국가와 대회의 연결을 찾지 못했습니다.</p>':''}${listShell(iso?'대회 이름 찾기':'국가 이름 찾기','an-comp-search')}${international.length?`<details><summary>참가·관련 국제·권역 회차 (국내 성적 아님)</summary><ul>${international.map(x=>`<li>${compLink(x)}</li>`).join('')}</ul></details>`:''}${scope?`<details><summary>확인한 국내 대회 범위</summary><p>${h(statusText[scope.status])} · ${h(scope.summary_ko)}</p><p>${h(scope.warning)}</p>${findings?`<ul class="an-list">${findings}</ul>`:''}</details>`:''}`);
  listing(container,container.querySelector('input'),rows,r=>`<li>${iso?compLink(r):link({nav:'competitions',country:r.iso},worldName(r.iso))}</li>`,(r,q)=>has(q,[worldName(r.iso),r.iso,b.countries.get(r.iso)?.name,r.name,r.results?.[0]?.edition_label,labelComp(r),...[...r.names||[]]]));
 }
 function caseLink(e){return e.list_type==='registry_lot'?link(farmUrl(e.farm_id,e.original_id),(b.farms.get(e.farm_id)?.name||'등록대상')+' · 등록 로트 상세'):link(coeUrl(e.iso,e.original_id),(e.name||'대회 자료')+' · 대회 로트 상세');}
 function vocabRows(field,includeDictionary=true){
  const d=Knowledge.data(), rows=new Map(b.labels[field]);
  const dictionary=field==='variety'?d?.variety_dictionary:d?.process_value_links;
  const farmClaims=new Map();
  if(field==='variety')for(const id of b.farms.keys())for(const c of claimsByTarget.get(key('registry_farm',id))||[])for(const raw of new Set(linkedLabels(c))){
   if(!rows.has(raw))rows.set(raw,[]);
   if(!farmClaims.has(raw))farmClaims.set(raw,[]);
   farmClaims.get(raw).push({id,claim:c});
  }
  if(includeDictionary)for(const r of dictionary||[])if(!rows.has(r.raw??null))rows.set(r.raw??null,[]);
  const result=[...rows].map(([raw,cases])=>({raw,cases,farmClaims:farmClaims.get(raw)||[],dictionary:includeDictionary?dictionary?.find(r=>(r.raw??null)===raw):undefined}));
  return includeDictionary?result.sort((a,b)=>String(a.raw??'').localeCompare(String(b.raw??''),'ko')):result;
 }
 const dictionaryButton=(id,label)=>id?`<button class="knowledge-link" data-knowledge-id="${h(id)}">${h(label)}</button>`:'';
 function vocabView(container,params){
  const field=params.get('nav')==='processes'?'process':'variety',k=field==='variety'?'품종':'가공',menu=params.get('nav'),codeRaw=params.get('value'),d=Knowledge.data();
  const rows=vocabRows(field), row=rows.find(x=>varKey(x.raw)===codeRaw);
  const profileRows=field==='variety'?d?.variety_reference_profiles:d?.process_dictionary;
  if(row){
   const {raw,cases,dictionary,farmClaims}=row, target=key(field,varKey(raw));
   const farmEvidence=field==='variety'&&farmClaims.length?`<section class="an-section"><h2>농장 재배 기록 · 로트 관계 아님</h2><p>재배 설명에 나온 원표기입니다. 유전적 동일성, 재배 비중이나 로트 귀속을 뜻하지 않습니다.</p><ul class="an-list">${farmClaims.map(({id,claim})=>`<li>${link(farmUrl(id),b.farms.get(id).name_ko||b.farms.get(id).name)} · ${h(names[claim.field])}${claimBox(claim)}</li>`).join('')}</ul></section>`:'';
   const filters=field==='variety'?['name','lineage','traits','cultivation','flavor']:['name','principle','steps','flavor'];
   const profile=field==='variety'?profileRows?.find(p=>p.id===dictionary?.reference_profile_id):profileRows?.find(p=>p.id===dictionary?.dictionary_ref);
   container.innerHTML=intro(h(labelFor(field,raw)),`${k} 원표기를 그대로 유지합니다. 표기·별칭 검색은 동일성이나 생산 비중을 확정하지 않습니다.`,
    `<p>${link({nav:menu},k+' 목록')} · ${h(ArchiveReference.display(raw))}</p>${dictionaryButton(dictionary?.id,k+' 원표기 해설·근거')}${dictionaryButton(profile?.id,field==='variety'?'공식 참고: 계통·재배·품질 특성':'일반 공정: 원리·단계·향미·근거')}<div class="an-grid">${fields(target,filters.filter(key=>!profile||getClaims(target,key).length||!['lineage','traits','cultivation','principle','steps'].includes(key)))}</div>${farmEvidence}<section class="an-section"><h2>실제 로트와 ${field==='variety'?'가공':'품종'} 기록</h2><p>같은 표기가 나온 기록입니다. 실제 재배 비중·향미 인과관계로 사용하지 않습니다.</p>${listShell('로트·생산자·농장 검색','an-case-search')}</section>`);
   listing(container,container.querySelector('input'),cases,e=>{
    const lot=e.list_type==='registry_lot'?b.registryLots.get(e.original_id):b.coeLots.get(e.original_id).lot;
    const coe=e.list_type==='coe_catalog_lot'?b.coeLots.get(e.original_id):null;
    return `<li data-an-relation="${h(e.id)}">${caseLink(e)}<p>품종: ${text(lot.variety)} · 가공: ${text(lot.process)}${coe?.profile?.fields?.['Processing System']?` · 소개 공정 ${text(coe.profile.fields['Processing System'])}`:''} · ${e.year==null?'연도 미확인':h(e.year)+'년'} · ${h(e.scope)}</p>${sourcePanel(e.sources)}</li>`;
   },(e,q)=>has(q,[e.original_id,e.name,b.farms.get(e.farm_id)?.name,b.farms.get(e.farm_id)?.name_ko,b.coeLots.get(e.original_id)?.lot.producer]));
   return;
  }
  container.innerHTML=intro(k+' 찾아보기',`한글 표시 이름·원명·별칭으로 찾습니다. 혼합 표기와 미기재를 합치지 않습니다.`,
   `${codeRaw?'<p role="status">선택한 원표기가 이 판본에 없습니다.</p>':''}<details class="an-section"><summary>${field==='variety'?'공식 참고 품종 설명 (계통·재배 특성)':'가공 원리·단계·향미 참고사전'}</summary>${(profileRows||[]).map(p=>dictionaryButton(p.id,ArchiveReference.titles[p.catalog_subject]||p.title_ko||p.catalog_subject)).join(' ')||missing('참고사전')}</details>${listShell(k+' 이름 검색','an-vocab-search')}`);
  listing(container,container.querySelector('input'),rows,r=>`<li data-an-label="${h(varKey(r.raw))}">${link({nav:menu,value:varKey(r.raw)},labelFor(field,r.raw))}${ArchiveReference.display(r.raw)?` <small>· ${h(ArchiveReference.display(r.raw))}</small>`:''} <small>· 원표기 관계 ${r.cases.length}건${r.farmClaims.length?` · 농장 근거 ${r.farmClaims.length}건`:''}</small></li>`,(r,q)=>has(q,[labelFor(field,r.raw),ArchiveReference.display(r.raw),...(field==='variety'?ArchiveReference.aliases(r.raw):[]),...getClaims(key(field,varKey(r.raw)),'name').flatMap(x=>[x.text_ko,...x.value?.aliases||[]])]));
 }
 function originView(container,params){
  const rid=params.get('origin'),cid=params.get('territory'),c=world?.countries.get(cid),r=world?.regions.get(rid);
  const before=worldError?'<p role="alert">산지 명부를 불러오지 못했거나 자료 형식이 맞지 않습니다. 기존 농장·대회는 그대로 이용할 수 있습니다.</p><button data-an-retry>산지 자료 다시 불러오기</button>':world?.state==='pending'?'<p role="status">커피팀 고정 명부 수신 대기 중입니다. 기존 등록자료나 수출 기록에서 생산국·산지를 추정하지 않습니다.</p>':!world?'<p role="status">산지 명부 확인 중입니다.</p>':'';
  if(before){container.innerHTML=intro('세계 커피 산지','국가·영토에서 산지를 찾아봅니다.',before+`<p>${link({nav:'competitions'},'기존 국가별 대회 보기')} · <a href="#browse">기존 농장 탐색</a></p>`);container.querySelector('[data-an-retry]')?.addEventListener('click',()=>{worldError=false;originView(container,params);loadWorld().then(()=>{if(location.hash===`#${params.toString()}`)originView(container,params);});});return;}
  const country=r?world.countries.get(r.country_id):c;
  const countryLink=(x)=>link({nav:'origins',territory:x.id},x.name_ko);
  const regionLink=(x)=>link({nav:'origins',origin:x.id},x.name_ko);
  const target=r?key('world_region',r.id):c?key('world_country',c.id):null;
  const related=r?world.links.filter(l=>l.region_id===r.id):[];
  const savedAwards=related.flatMap(l=>{
   if(world.localAwards.has(l.award_key))return [world.localAwards.get(l.award_key)];
   const a=b.competitions.get(l.competition_id)?.annual.get(l.year);return [...a?.registry||[],...a?.coe||[]].filter(x=>x.key===l.award_key);
  });
  const competitions=[...new Map(related.map(l=>[`${l.competition_id}/${l.year}`,l])).values()];
  const countryComp=!r&&c?`<p>${link({nav:'competitions',country:c.iso2},'이 국가·영토의 기록된 대회')}</p>`:'';
  const labelLink=l=>{const c=b.competitions.get(l.competition_id)||world.local.get(l.competition_id.split('/')[1]);return link({nav:'competitions',country:country.iso2,id:l.competition_id,year:l.year},labelComp(c));};
  let children;
  if(r)children=[...world.regions.values()].filter(x=>x.parent_id===r.id);
  else if(c)children=[...world.countries.values()].filter(x=>x.parent_id===c.id).concat([...world.regions.values()].filter(x=>x.country_id===c.id&&!x.parent_id));
  else children=[...world.countries.values(),...world.regions.values()];
  const countryAwards=c&&!r?[...world.localAwards.values()].filter(a=>a.origin_id===c.id):[];
  const pathLabel=`<p>${link({nav:'origins'},'전체 국가·영토·산지')} ${r?` · ${countryLink(country)}`:''}${r?.parent_id?` · ${regionLink(world.regions.get(r.parent_id))}`:''}${c?.parent_id?` · 상위국 ${countryLink(world.countries.get(c.parent_id))}`:c?.parent_reference?' · 상위국 '+h(c.parent_reference):''}</p>`;
  const details=target?`<p>현지 원명: ${h(r?.name||c.name)}</p>${countryComp}${originFacts(target,r?savedAwards:countryAwards,!!r)}${competitions.length?`<section class="an-section"><h2>이 산지의 기록된 대회</h2>${competitions.map(l=>`<div>${labelLink(l)}${sourcePanel(l.sources)}</div>`).join('')}</section>`:''}`:'';
  container.innerHTML=intro(h(r?.name_ko||c?.name_ko||'세계 커피 산지'),'확인된 사례부터 보여 드립니다. 산지 참고를 농장·로트의 사실로 보지 않습니다.',
   `${pathLabel}${(cid||rid)&&!target?'<p role="status">이 판본에 해당 산지가 없습니다.</p>':''}${details}<section class="an-section"><h2>${target?'하위 탐색':'국가·영토·산지 찾기'}</h2>${listShell('이름 또는 원명 검색','an-origin-search')}</section>`);
  listing(container,container.querySelector('input'),children,x=>`<li>${x.country_id?regionLink(x):countryLink(x)} · ${h(x.name)} <small>· ${x.country_id?'산지 · '+world.countries.get(x.country_id).name_ko:x.kind==='territory'?'영토':'국가'}</small></li>`,(x,q)=>has(q,[x.name,x.name_ko,x.iso2,...x.aliases||[],x.country_id&&world.countries.get(x.country_id)?.name_ko]));
 }
 function farmBox(farm){
  const target=key('registry_farm',farm.id),lots=b.lotsByFarm.get(farm.id)||[],awards=b.awardsByFarm.get(farm.id)||[];
  const exactVar=raw=>link({nav:'varieties',value:varKey(raw)},labelFor('variety',raw));
  const recordedNames=field=>{
   const rows=getClaims(target,field).filter(cultivation);return rows.length?rows.map(c=>`${claimBox(c)}${[...new Set(linkedLabels(c))].map(exactVar).join(' · ')}`).join(''):missing();
  };
  const newAwards=[...world?.localAwards.values()||[]].filter(a=>a.farm_id===farm.id);
  const confirmed=awards.filter(a=>a.status==='confirmed').length+newAwards.length;
  const regional=getClaims(target,'regional_variety');
  const awardRows=[...awards.map(withCanonical),...newAwards];
  const uncertain=awards.length-awards.filter(a=>a.status==='confirmed').length;
  const renderedAwards=awardRows.map(a=>{
   const local=a.list_type==='world_award';
   const comp=local?world.local.get(a.competition_id.split('/')[1]):b.competitions.get(a.competition_id);
   return `<li data-an-farm-award="${h(a.key)}"><strong>${h(statusText[a.status])}</strong> · ${link({nav:'competitions',country:a.iso,id:a.competition_id,year:String(a.year),...(local?{award:a.original_id}:{})},`${a.year??'연도 미확인'} ${labelComp(comp)}`)} · 부문 ${text(a.category)} · 순위 ${text(a.rank)} · 점수 ${text(a.score)}${a.score==null?'':'점'} · ${local?'등록 로트 미연결':link(farmUrl(a.farm_id,a.lot_id),'해당 로트')}${sourcePanel(a.sources)}${returnLinks(world?.links.filter(l=>l.award_key===a.key)||[])}</li>`;
  }).join('');
  return `<section class="archive-navigation an-farm" data-an-farm="${h(farm.id)}"><h2>재배 품종과 수확 달력</h2><p>등록 유형: ${h(role[farm.entity_type]||farm.entity_type)}. 이름이 비슷해도 농장·생산자·조합·가공소를 합치지 않습니다.</p><div class="an-grid"><section><h3>주력으로 명시된 품종</h3>${recordedNames('main_variety')}</section><section><h3>그 외 실제 재배에 대한 기록</h3>${recordedNames('other_variety')}</section><section><h3>특정 로트의 표기 · 농장 재배목록이 아님</h3>${lots.length?[...new Set(lots.map(l=>l.variety??null))].map(exactVar).join(' · '):'<p>등록 로트 없음</p>'}</section>${regional.length?`<section><h3>지역 참고 품종 · 농장 재배 아님</h3>${regional.map(claimBox).join('')}</section>`:''}</div><details><summary>농장 수확 달력 · 1~12월</summary>${harvest(target)}</details><details><summary>수상 이력 · 확인 ${confirmed}건${uncertain?` / 상충·미확인 ${uncertain}건`:''}</summary><p>대회 출품·낙찰은 수상으로 간주하지 않습니다.</p>${awardRows.length?`<ul class="an-list">${renderedAwards}</ul>`:'<p>기존 등록 수상 연결 없음. 미수상을 뜻하지 않습니다.</p>'}</details></section>`;
 }
 function lotBox(kind,id){
  const r=kind==='registry_lot'?b?.registryLots.get(id):b?.coeLots.get(id)?.lot;
  if(!r)return '';
  const hasProcessNotes=ReviewedDetails.exportData().details?.[key(kind,id)]?.process?.status==='documented';
  const values=(f,p)=>[...new Set([r[f]??null,p].filter(v=>v!==undefined))].map(raw=>link({nav:f==='variety'?'varieties':'processes',value:varKey(raw)},labelFor(f,raw))).join(' · ');
  const profile=kind==='coe_catalog_lot'?b.coeLots.get(id)?.profile:undefined;
  const a=kind==='coe_catalog_lot'?b.coeLots.get(id)?.entry:undefined;
  const cup=profile?.fields?.['Aroma / Flavor'];
  const source=cup?sourcePanel([{url:profile.source_url,location:'Aroma / Flavor',scope:'COE 공식 소개에 연결된 해당 로트의 표기 · Noel 직접 시음 아님'}]):'';
  return `<section class="archive-navigation an-lot" data-an-lot="${h(key(kind,id))}"><p>품종 원표기: ${values('variety',profile?.fields?.Variety)} · 가공 원표기: ${values('process',profile?.fields?.['Processing System'])}</p>${a?`<p>${link({nav:'competitions',country:a.iso,id:a.competition_id,year:a.year},a.year+'년 대회 결과로 돌아가기')}</p>`:''}${returnLinks(world?.links.filter(l=>l.award_key===key(kind,id))||[])}<details><summary>이 로트의 발효·세척·건조와 컵노트</summary><p>공정사전의 설명은 일반 원리입니다. 아래에는 해당 로트에 귀속할 수 있는 조건만 표시합니다.</p>${fields(key(kind,id),['fermentation','washing','drying','cupping'])}${cup?`<p>공식 소개 향미 원문: ${h(cup)} · Noel 직접 시음 아님</p>${source}`:''}${hasProcessNotes?'<p>기존 추가 공개 자료의 가공 설명은 별도 항목(아래)에서 적용 범위를 확인하세요.</p>':''}</details></section>`;
 }
 function render(container,params,focus=false){
  const nav=params.get('nav');
  if(nav==='competitions')compView(container,params);
  else if(nav==='origins')originView(container,params);
  else vocabView(container,params);
  if(focus)anchorTop(container);
 }
 const known=new Set(['competitions','varieties','processes','origins']);
 function exportData(){
  const labels=Object.fromEntries(Object.keys(b.labels).map(field=>[field,vocabRows(field,false).map(({raw,cases,farmClaims})=>({id:key(field,code(raw)),original_label:raw,text_ko:ArchiveReference.display(raw)||null,relations:cases,...(field==='variety'?{aliases:ArchiveReference.aliases(raw),farm_claim_ids:farmClaims.map(x=>x.claim.id)}:{})}))]));
  const competitions=[...b.competitions.values()].map(c=>({...c,names:[...c.names],annual:[...c.annual.values()].map(y=>({...y,registry:y.registry.map(withCanonical)}))}));
  const origin=world?{state:world.state,revision:world.revision,countries:[...world.countries.values()],regions:[...world.regions.values()],competitions:[...world.local.values()].map(c=>({...c,results:c.results.map(({awards,...r})=>({...r,award_ids:awards?.map(a=>a.id)||[]}))})),awards:[...world.localAwards.values()],links:world.links,country_scope:world.countryScope}:{state:worldError?'unavailable':'loading'};
  return {schema_version:1,labels,competitions,origin,claims:[...claimsByTarget.values()].flat()};
 }
 function markdown(data=exportData()){
  const md=v=>String(v??'미확인').replace(/[\r\n]+/g,' ');
  const sources=rows=>rows.map(r=>`  - 출처 ${md(r.url)} · 원문 위치 ${md(r.location)} · 범위 ${md(r.scope)}`).join('\n');
  const lines=['','## 탐색 화면 관계와 근거','',`세계 고정 명부: ${md(data.origin.state)} · ${md(data.origin.revision)}`];
  function put(type,id,values){lines.push('',`<!-- navigation:${type}/${encodeURIComponent(id)} -->`,...values);}
  for(const [field,rows] of Object.entries(data.labels))for(const row of rows){put('label',row.id,[`- ${md(field)} · ${md(row.original_label)} · ${md(row.text_ko)}`,...(row.aliases?.length?[`- 검색 별칭(동일성 판정 아님): ${row.aliases.map(md).join(' / ')}`]:[]),...(row.farm_claim_ids||[]).map(id=>`- 농장 재배 근거(로트 관계 아님): ${md(id)}`)]);for(const r of row.relations)put('relation',r.id,[`- 대상 ${md(r.key)} · ${md(r.year)} · ${md(r.scope)} · ${md(statusText[r.status])}`,sources(r.sources)]);}
  for(const c of data.competitions){put('competition',c.id,[`- ${md(c.iso)} · ${c.names.map(md).join(' / ')}`]);for(const y of c.annual){put('annual',`${c.id}/${y.year}`,[`- ${md(y.year)}년`,sources(y.sources)]);for(const a of y.registry.concat(y.coe))put('award',a.key,[`- ${md(a.year)}년 · ${md(a.lot_id)} · ${md(a.farm_id)} · ${md(a.role)} · ${md(a.category)} · ${md(a.rank)} · ${md(a.score)} · ${md(statusText[a.status])} · 적용 범위: ${md(a.scope)}`,...(a.source_result_id?[`- 동일 결과 추가 근거 ID: ${md(a.source_result_id)}`]:[]),sources(a.sources)]);}}
  for(const kind of ['countries','regions','competitions','links'])for(const x of data.origin[kind]||[])put('world_'+kind,x.id,[`- ${md(x.name_ko||x.text_ko)} · ${md(x.name||x.scope)} · ${md(x.parent_id||x.region_id)} · ${md(x.country_id||x.competition_id||x.iso2)} · ${md(x.year)} · ${md(x.award_key)}`,sources(x.sources||[]),...(x.participant_country_ids?.length?[`- 참가·관련 국가(수상 산지 아님): ${x.participant_country_ids.map(md).join(' / ')}`]:[]),...(x.results||[]).flatMap(r=>[`- ${md(r.year)} · ${md(r.text_ko)}`,...(r.overview||[]).map(o=>`- ${md(o.label)}: ${md(o.value)}`),sources(r.sources),...(r.limits||[]).flatMap(q=>[`- ${md(statusText[q.status])}: ${md(q.text_ko)}`,sources(q.sources||[])])])]);
  for(const c of data.origin.country_scope||[]){put('world_country_competition_scope',c.id,[`- ${md(c.iso2)} · ${md(statusText[c.status])} · ${md(c.summary_ko)}`,`- ${md(c.warning)}`]);for(const x of c.additional_findings||[])put('country_competition_finding',x.id,[`- ${md(c.iso2)} · ${md(x.classification)} · ${md(x.value_ko)}`,`- 확인 한계: ${md(x.limit_ko)}`,sources(x.sources)]);}
  const resultLines=(a,c)=>[`- ${md(c)} · ${md(a.year)} · ${md(a.name)} · ${md(role[a.role])} · ${md(a.text_ko)}`,`- 원결과: ${md(a.source_result_id)} · 등록 농장 ${md(a.farm_id)}`,`- 적용 범위: ${a.scope==='lot'?'해당 공식 시료':'해당 결과행만'}`,...Object.entries(resultFields).map(([k,label])=>`- ${label}: ${md(k==='score'?a.score_raw??a.score:a[k])}`),...(a.origin_id?[`- 원행 국가·영토: ${md(a.origin_id)}`]:[]),...(a.field_limits||[]).map(x=>`- 확인 한계: ${md(x)}`),...(a.same_sample_source_id?[`- 같은 시료 원ID (비가산): ${md(a.same_sample_source_id)}`]:[]),...(Object.keys(a.aggregate||{}).length?[`- 원문 집계 (개별 결과 아님): ${md(JSON.stringify(a.aggregate))}`]:[]),...(a.preserved_source?[`  - 보존 원문 주소: \`${md(a.preserved_source.url)}\` · 원문 위치 ${md(a.preserved_source.location)} · 범위 ${md(a.preserved_source.scope)}`]:[]),sources(a.sources)];
  for(const a of data.origin.awards||[])put('world_award',a.original_id,resultLines(a,a.competition_id));
  for(const c of data.origin.competitions||[])for(const y of c.results||[])for(const a of y.context_results||[])put('world_result_context',a.id,resultLines(a,c.id));
  for(const c of data.claims)put('claim',c.id,[`- ${md(c.target)} · ${md(c.field==='regional_variety'?'지역 참고 품종':names[c.field])} · ${md(c.text_ko)} · ${md(c.year)} · ${md(scopeLabels[c.scope])} · ${md(statusText[c.status])}${c.value?' · '+md(JSON.stringify(c.value)):''}`,sources(c.sources)]);
  return lines.join('\n');
 }
 return {init,loadWorld,known,render,farmBox,lotBox,exportData,markdown};
})();
