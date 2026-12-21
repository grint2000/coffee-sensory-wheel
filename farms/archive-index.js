'use strict';
/* Indexes over immutable archive records. IDs and original labels are never normalized for joins. */
const ArchiveIndex=(()=>{
 const key=(kind,id)=>`${kind}/${id}`;
 const code=x=>encodeURIComponent(JSON.stringify(x));
 const labelsOf=()=>({variety:new Map(),process:new Map()});
 const ko=new Intl.DisplayNames(['ko'],{type:'region'});
 const add=(m,k,v)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(v);};
 const statusText={confirmed:'확인',partial:'부분 확인',unconfirmed:'공개근거 미확인',conflict:'상충',not_researched:'미조사',access_failed:'접근실패·본문 미열람',recorded:'기존 원표기 · 추가 검증 아님'};
 const role={farm:'농장',provisional_farm:'농장명 잠정 등록 · 식별 미확인',producer_exporter_network:'생산·수출 네트워크',person_station_operator:'생산자·시설 운영자',producer_exporter_company:'생산·수출사',producer:'농가·생산자',cooperative:'조합',washing_station:'가공소',mill:'가공소',country:'국가',production_unit:'생산 단위',organization:'기관·생산자 조직',company:'회사',group:'생산자 그룹',unconfirmed:'대회표에서 유형 미확인'};
 const phrase=(x)=>typeof x==='string'&&!!x.trim();
 const safeURL=x=>{try{const url=new URL(x);return url.protocol==='https:'&&!url.username&&!url.password?url.href:'';}catch{return '';}};
 const doc=(url,location,scope)=>({url,location,scope});
 const compId=(iso,raw)=>`competition/${iso}/${['Cup of Excellence','Peru Cup of Excellence'].includes(raw)?'coe':code(raw)}`;
 function build(archive,coe={},profiles={}){
  const by=rows=>new Map(rows.map(row=>[row.id,row]));
  const farms=by(archive.farms), registryLots=by(archive.lots), countries=new Map(), competitions=new Map(), coeLots=new Map(), awardsByFarm=new Map(), lotsByFarm=new Map(), labels=labelsOf();
  const sourceMap=by(archive.sources), registryCountries=by(archive.countries);
  const registrySources=ids=>(ids||[]).map(id=>sourceMap.get(id)).filter(Boolean).map(s=>({...doc(s.url,s.location,s.fact_period||'기존 출처의 적용 범위'),original_id:s.id}));
  const ensureCountry=(iso,name)=>{if(!countries.has(iso))countries.set(iso,{iso2:iso,name_ko:ko.of(iso),name});};
  archive.countries.forEach(x=>countries.set(x.iso2,x));
  function annual(iso,raw,year){
   const id=compId(iso,raw);
   if(!competitions.has(id))competitions.set(id,{id,iso,coe:id.endsWith('/coe'),names:new Set(),annual:new Map()});
   const c=competitions.get(id);c.names.add(raw);
   if(!c.annual.has(year))c.annual.set(year,{year,registry:[],coe:[],sources:[]});
   return c.annual.get(year);
  }
  function label(field,raw,entry,origin='lot'){
   const original_label=raw??null;
   add(labels[field],original_label,{...entry,field,original_label,id:`${entry.key}/${field}/${origin}`,status:'recorded'});
  }
  for(const lot of archive.lots){
   add(lotsByFarm,lot.farm_id,lot);
   for(const f of ['variety','process'])label(f,lot[f],{key:key('registry_lot',lot.id),list_type:'registry_lot',original_id:lot.id,farm_id:lot.farm_id,year:lot.crop_year??null,scope:'등록 로트 원표기 · 연도는 수확연도',sources:registrySources(lot.source_ids)});
  }
  for(const award of archive.awards){
   const lot=registryLots.get(award.lot_id), farm=farms.get(award.farm_id), iso=registryCountries.get(farm?.country_id)?.iso2;
   if(!lot||lot.farm_id!==farm?.id||lot.award_id!==award.id||!iso)throw Error(`등록 수상 연결 오류: ${award.id}`);
   const id=compId(iso,award.event), sources=registrySources(award.source_ids);
   const entry={key:key('registry_award',award.id),list_type:'registry_award',original_id:award.id,competition_id:id,farm_id:farm.id,lot_id:lot.id,iso,year:award.event_year,category:award.category,rank:award.rank,score:award.score,name:farm.name,role:role[farm.entity_type]||'등록 유형 원문: '+farm.entity_type,status:award.status==='verified'?'confirmed':award.status==='conflict'?'conflict':'unconfirmed',scope:'등록 수상 로트에 한함 · 농장 전체의 수상이나 낙찰 아님',sources};
   const y=annual(iso,award.event,entry.year);y.registry.push(entry);y.sources.push(...sources);add(awardsByFarm,farm.id,entry);
  }
  const profileByLot=new Map();
  for(const p of Object.values(profiles))for(const id of p.lot_ids||[])profileByLot.set(id,p);
  for(const event of coe.events||[]){
   const iso=event.iso2, year=event.year, source=doc(event.source_url,'연도별 결과표 · 부문/로트 번호','해당 국가·연도 결과');
   ensureCountry(iso,event.country);
   const y=annual(iso,'Cup of Excellence',year);y.sources.push(source);
   for(const lot of event.lots){
    if(coeLots.has(lot.id))throw Error(`중복 COE 로트: ${lot.id}`);
    const p=profileByLot.get(lot.id);
    const entry={key:key('coe_catalog_lot',lot.id),list_type:'coe_catalog_lot',original_id:lot.id,lot_id:lot.id,competition_id:compId(iso,'Cup of Excellence'),iso,year,category:lot.category,rank:lot.rank,score:lot.score,name:lot.farm,role:'대회표 농장명 칸 · 실체 유형 미확인',status:'recorded',scope:'공식 대회표의 로트 · 경매 결과나 농장 전체에 적용하지 않음',sources:[source]};
    coeLots.set(lot.id,{event,lot,profile:p,entry});y.coe.push(entry);
    for(const f of ['variety','process'])label(f,lot[f],{...entry,scope:'대회 결과표 로트 원표기 · 연도는 대회연도'});
    const profileProcess=p?.fields?.['Processing System'];
    if(phrase(profileProcess))label('process',profileProcess,{...entry,scope:'공식 소개의 로트 표기 · 실제 발효·건조 조건은 별도',sources:[doc(p.source_url,'Processing System','해당 공식 소개와 연결된 로트')]},'profile');
    const profileVariety=p?.fields?.Variety;
    if(phrase(profileVariety))label('variety',profileVariety,{...entry,scope:'공식 소개의 로트 표기 · 유전적 동일성 미확인',sources:[doc(p.source_url,'Variety','해당 공식 소개와 연결된 로트')]},'profile');
   }
  }
  return {archive,farms,registryLots,coeLots,countries,registryCountries,competitions,awardsByFarm,lotsByFarm,labels,registrySources};
 }
 const scopes={world_country:new Set(['country','territory']),world_region:new Set(['region']),registry_farm:new Set(['farm','regional_reference','source_window','linked_farm']),registry_lot:new Set(['lot']),coe_catalog_lot:new Set(['lot']),competition:new Set(['competition']),world_competition:new Set(['competition']),variety:new Set(['variety']),process:new Set(['process'])};
 const fields={world_country:['production','species','variety','process','harvest','overview'],world_region:['production','species','variety','process','harvest','overview'],registry_farm:['harvest','main_variety','other_variety','regional_variety','identity'],registry_lot:['fermentation','washing','drying','cupping','harvest'],coe_catalog_lot:['fermentation','washing','drying','cupping','harvest'],competition:['overview','name','organizer','eligibility','judging','division','season'],world_competition:['overview','name','organizer','eligibility','judging','division','season'],variety:['name','lineage','traits','cultivation','flavor'],process:['name','principle','steps','flavor']};
 function readWorld(raw,index){
  const require=(condition,name)=>{if(!condition)throw Error(`산지·근거 자료 형식: ${name}`);};
  const validId=x=>phrase(x)&&/^[\p{L}\p{N}._:-]+$/u.test(x);
  const maps=(rows,name)=>{require(Array.isArray(rows),name);const out=new Map();for(const x of rows){require(x&&validId(x.id)&&!out.has(x.id),name);out.set(x.id,x);}return out;};
  const named=x=>phrase(x.name)&&phrase(x.name_ko)&&(!x.aliases||Array.isArray(x.aliases)&&x.aliases.every(phrase));
  require(raw?.version===1&&['pending','fixed'].includes(raw.state),'version/state');
  const countries=maps(raw.countries,'country'),regions=maps(raw.regions,'region'),local=maps(raw.competitions,'competition'),claims=[...maps(raw.claims,'claim').values()],links=[...maps(raw.links,'link').values()];
  require(raw.state==='fixed'?phrase(raw.revision)&&countries.size:!countries.size&&!regions.size&&!local.size&&!links.length,'roster');
  const isoCodes=new Set();
  for(const c of countries.values()){
   require(named(c)&&['country','territory'].includes(c.kind)&&/^[A-Z]{2}$/.test(c.iso2)&&!isoCodes.has(c.iso2),'country');isoCodes.add(c.iso2);
   require(c.kind==='country'?!c.parent_id:(countries.get(c.parent_id)?.kind==='country'||!c.parent_id&&phrase(c.parent_reference)),'country parent');
  }
  for(const r of regions.values()){
   require(named(r)&&countries.has(r.country_id),'region');
   const seen=new Set([r.id]);let up=r;
   while(up.parent_id){up=regions.get(up.parent_id);require(up&&up.country_id===r.country_id&&!seen.has(up.id),'region parent');seen.add(up.id);}
  }
  const preserved=s=>{try{const u=new URL(s.url);return u.protocol==='http:'&&!u.username&&!u.password&&phrase(s.location)&&phrase(s.scope);}catch{return false;}};
  const metadata=(x,name,preservedResult=false)=>{
   require(Object.hasOwn(statusText,x.status)&&x.status!=='recorded'&&(x.year===null||Number.isInteger(x.year)&&x.year>=1000&&x.year<=9999)&&phrase(x.text_ko),name);
   require(Array.isArray(x.sources)&&x.sources.every(s=>s&&safeURL(s.url)&&phrase(s.location)&&phrase(s.scope)),name+' sources');
   require(['confirmed','partial'].includes(x.status)?x.sources.length>0||preservedResult&&preserved(x.preserved_source):x.status==='conflict'?x.sources.length>=2:true,name+' sources');
  };
  const localAwards=new Map();
  for(const c of local.values()){
   require(named(c)&&(c.country_id===null||countries.has(c.country_id))&&Array.isArray(c.results),'local competition');
   require(c.participant_country_ids==null||Array.isArray(c.participant_country_ids)&&c.participant_country_ids.every(id=>countries.has(id)&&id!==c.country_id),'competition participants');
   const years=new Set(), iso=countries.get(c.country_id)?.iso2||'INT';
   for(const result of c.results){
    metadata(result,'local result');
    require(['confirmed','partial'].includes(result.status)&&result.scope==='competition'&&(Number.isInteger(result.year)||result.year===null&&phrase(result.edition_label))&&!years.has(result.year),'local result');years.add(result.year);
    for(const row of maps(result.context_results||[],'result context').values()) require(phrase(row.source_result_id)&&phrase(row.text_ko)&&Array.isArray(row.sources)&&row.sources.every(s=>safeURL(s.url)&&phrase(s.location)&&phrase(s.scope))&&(row.sources.length||preserved(row.preserved_source)),'result context');
    for(const awardKey of result.canonical_award_keys||[]) require([...index.awardsByFarm.values()].flat().some(a=>a.key===awardKey&&a.iso===iso&&a.year===result.year),'canonical result');
    for(const a of maps(result.awards||[],'local award').values()){
     metadata(a,'local award',true);
     require(a.status==='confirmed'&&(a.scope==='lot'&&phrase(a.lot_id)||a.scope==='result'&&a.lot_id==null)&&a.year===result.year&&Object.hasOwn(role,a.role)&&phrase(a.name)&&(a.category==null||phrase(a.category))&&(a.rank==null||phrase(a.rank))&&(a.score==null||Number.isFinite(a.score))&&(!a.origin_id||countries.has(a.origin_id)),'local award');
     if(a.farm_id)require(phrase(a.relationship_id)&&index.registryCountries.get(index.farms.get(a.farm_id)?.country_id)?.iso2===iso,'local award farm');
     const id=key('world_award',a.id), cId=key('world_competition',c.id);
     require(!localAwards.has(id),'local award duplicate');
     localAwards.set(id,{...a,key:id,list_type:'world_award',original_id:a.id,competition_id:cId,iso});
    }
   }
  }
  function hasTarget(kind,id){
   switch(kind){
    case 'world_country':return countries.has(id);
    case 'world_region':return regions.has(id);
    case 'world_competition':return local.has(id);
    case 'registry_farm':return index.farms.has(id);
    case 'registry_lot':return index.registryLots.has(id);
    case 'coe_catalog_lot':return index.coeLots.has(id);
    case 'competition':return index.competitions.has('competition/'+id);
    case 'variety':case 'process':return [...index.labels[kind].keys()].some(x=>x!==null&&code(x)===id);
    default:return false;
   }
  }
  for(const x of claims){
   metadata(x,'claim');
   require(phrase(x.target)&&x.target.includes('/'),'claim target');const slash=x.target.indexOf('/'),kind=x.target.slice(0,slash),id=x.target.slice(slash+1);
   require(hasTarget(kind,id)&&fields[kind].includes(x.field)&&scopes[kind].has(x.scope),'claim target/field/scope');
   if(kind==='registry_farm'&&x.field!=='harvest')require(x.scope===(x.field==='regional_variety'?'regional_reference':'farm'),'farm field scope');
   if(kind==='world_country')require(x.scope===countries.get(id).kind,'country scope');
   if(!['confirmed','partial','conflict'].includes(x.status))require(x.value==null,'unconfirmed value');
   if(x.field==='harvest'&&(x.status==='confirmed'||x.status==='partial'&&x.value!=null)){
    const v=x.value;require(v&&Array.isArray(v.months)&&v.months.length&&new Set(v.months).size===v.months.length&&v.months.every(m=>Number.isInteger(m)&&m>=1&&m<=12)&&(!v.season||['main','fly'].includes(v.season)),'harvest');
   }
   if(x.field==='production'&&x.status==='confirmed'){
    const v=x.value;require(v&&v.metric==='production'&&Number.isInteger(x.year)&&Number.isFinite(v.amount)&&v.amount>=0&&phrase(v.unit)&&phrase(v.species)&&v.includes_territories===false,'production');
   }
  }
  const pairs=new Set();
  for(const l of links){
   metadata(l,'link');const region=regions.get(l.region_id),iso=countries.get(region?.country_id)?.iso2;
   const c=index.competitions.get(l.competition_id), localComp=local.get(l.competition_id?.slice('world_competition/'.length));
   const tuple=JSON.stringify([l.region_id,l.competition_id,l.year,l.award_key??null]);
   require(region&&l.status==='confirmed'&&l.scope==='region'&&Number.isInteger(l.year)&&!pairs.has(tuple),'link');pairs.add(tuple);
   const fromLocal=l.competition_id?.startsWith('world_competition/')&&localComp&&localComp.country_id===region.country_id;
   require(c?.iso===iso&&c.annual.has(l.year)||fromLocal&&localComp.results.some(r=>r.year===l.year),'link country/year');
   if(l.award_key){
    const y=c?.annual.get(l.year);
    const a=fromLocal?localAwards.get(l.award_key):y&&[...y.registry,...y.coe].find(a=>a.key===l.award_key);
    require(a&&a.competition_id===l.competition_id&&a.year===l.year&&a.iso===iso&&a.rank!=null&&a.rank!==''&&(a.list_type==='registry_award'||a.list_type==='world_award'?a.status==='confirmed':!/national.?winner/i.test(a.category||'')),'link award');
   }
  }
  const canonical=new Map();
  for(const row of raw.canonical_awards||[]){
   require(phrase(row.source_result_id)&&phrase(row.relationship_id)&&!canonical.has(row.award_id)&&[...index.awardsByFarm.values()].flat().some(a=>a.original_id===row.award_id)&&row.sources?.length&&row.sources.every(s=>safeURL(s.url)&&phrase(s.location)&&phrase(s.scope)),'canonical award evidence');
   require(![...localAwards.values()].some(a=>a.source_result_id===row.source_result_id),'canonical award duplicate');
   canonical.set(row.award_id,row);
  }
  const claimAliases=new Map();
  const byClaim=new Map(claims.map(c=>[c.id,c]));
  for(const [target,ids] of Object.entries(raw.claim_aliases||{})){
   const region=regions.get(target.slice('world_region/'.length));
   require(target.startsWith('world_region/')&&region&&Array.isArray(ids)&&new Set(ids).size===ids.length,'claim alias');
   for(const id of ids){
    const claim=byClaim.get(id);let child=regions.get(claim?.target.slice('world_region/'.length));
    require(claim?.field==='process'&&claim.scope==='region'&&child&&child.id!==region.id,'claim alias target');
    while(child?.parent_id&&child.id!==region.id)child=regions.get(child.parent_id);
    require(child?.id===region.id,'claim alias ancestor');
   }
   claimAliases.set(target,ids);
  }
  return {state:raw.state,revision:raw.revision??null,countries,regions,local,localAwards,claims,links,canonical,claimAliases,countryScope:raw.competition_country_scope||[]};
 }
 return {build,readWorld,code,key,role,statusText,safeURL,compId};
})();
if(typeof module==='object')module.exports=ArchiveIndex;
