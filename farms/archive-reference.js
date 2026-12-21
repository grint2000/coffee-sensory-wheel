'use strict';
/* Curated presentation of pinned archive claims; no dates derived from competition or observation. */
const ArchiveReference=(()=>{
 const {key}=ArchiveIndex;
 function claims(index){
  const won='https://cupofexcellence.org/faq/', rules='https://cupofexcellence.org/rules-protocols/';
  const official=(url,location)=>({url,location,scope:'COE 프로그램 공통 개요. 연도·국가별 규칙은 개별 원문 우선.'});
  const common=[
   ['name','Cup of Excellence (COE) · 컵 오브 엑설런스',official(won,'What is the Cup of Excellence® competition?')],
   ['overview','생산국별 커피 경연입니다. 수상은 제출한 커피 로트에 한정됩니다. 대회 수상과 그 뒤 진행되는 경매 낙찰은 별개입니다.',official(won,'What is the Cup of Excellence® competition? / How do I know…?')],
   ['organizer','Alliance for Coffee Excellence(ACE)가 프로그램을 운영하며, 현지 커피 기관과 협력합니다. 개별 현지 주최 조직은 국가·연도별 원문에서 확인하세요.',official(rules,'Personnel')],
   ['eligibility','개최국의 농가가 커피 샘플을 출품할 수 있습니다. 세부 자격은 해당 판본 규정이 우선입니다.',official(rules,'Participation')],
   ['judging','샘플을 블라인드 커핑하며, 국내와 국제 심사단이 단계별로 평가합니다.',official(rules,'Auditing / Competition Process')],
  ];
  const items=[];
  const farm=(id,field,text_ko,year,ids,value,scopeNote,status='confirmed')=>{
   const sources=index.registrySources(ids).map(x=>({...x,scope:scopeNote}));
   items.push({id,target:key('registry_farm',id.split('.')[0]),field,text_ko,year,status,scope:'farm',sources,value});
  };
  for(const c of index.competitions.values())if(c.coe)for(const [field,text_ko,s] of common)items.push({id:`program-${c.iso}-${field}`,target:c.id,field,text_ko,year:null,scope:'competition',status:'confirmed',sources:[s]});
  const anacafe=ArchiveIndex.compId('GT','Anacafé 지역 대회');
  if(index.competitions.has(anacafe)){
   const regional=[
    ['name','Competencia de Café en la Región V · 과테말라 제5지역 커피 대회'],
    ['overview','우에우에테낭고와 키체의 커피를 대상으로 한 지역 대회입니다. 2025년 5월 16일자 주최기관 발표는 제11회를 기록합니다. 발표일은 개최일이 아닙니다.'],
    ['organizer','과테말라 Anacafé가 주최한 지역 대회입니다.'],
    ['eligibility','2025년 발표 기준 우에우에테낭고·키체 생산 커피가 참가했습니다. 세부 접수 자격은 미확인입니다.'],
    ['division','공식 결과표 부문은 Highland Huehue, Otros Especiales, Procesos입니다.'],
    ['season','공식 발표일은 2025년 5월 16일입니다. 정확한 대회 개최일이나 매년의 정례 시기는 이 발표로 확인되지 않습니다.'],
   ];
   for(const [field,text_ko] of regional)items.push({id:`program-GT-2025-anacafe-${field}`,target:anacafe,field,text_ko,year:2025,scope:'competition',status:field==='season'?'unconfirmed':'confirmed',sources:[{url:'https://www.anacafe.org/competencia-huehuetenango-2025/',location:field==='division'?'공식 결과표의 부문별 제목':'2025년 5월 16일 발표 서두',scope:field==='season'?'2025년 판본 발표일 근거 · 개최일·정례 시기 근거 아님':'과테말라 Anacafé 제5지역 대회 2025년 판본'}]});
  }
  farm('farm-000001.harvest','harvest','농장 제출 소개는 1~4월 수확으로 보고합니다. 해당 로트의 실제 수확일은 아님.',2024,['src-000003'],{months:[1,2,3,4]},'2024 과테말라 Rosma 농장 제출 소개 · 적용연도가 아닌 소개 기준연도');
  farm('farm-000116.harvest.main','harvest','농장 FAQ 기준 10~12월.',null,['src-000062'],{months:[10,11,12],season:'main',native:'main harvest'},'Kamavindi 자가 농장 · 연도·로트 미지정');
  farm('farm-000116.harvest.fly','harvest','농장 FAQ 기준 5~7월. 강우에 따라 달라집니다.',null,['src-000062'],{months:[5,6,7],season:'fly',native:'fly crop'},'Kamavindi 자가 농장 · 연도·로트 미지정');
  farm('farm-000116.other','other_variety','농장 공식 소개에는 SL28·SL34·Ruiru 11이 재배 품종으로 나옵니다. 주력이나 식재 비율로 추정하지 않습니다.',null,['src-000059'],{labels:['SL28','SL34','Ruiru 11']},'Kamavindi 자가 농장 · 식재 비율·기준연도 미지정');
  farm('farm-000116.conflict','other_variety','공식 소개의 SL34와 공급 관계자 인터뷰의 SL43 표기가 다릅니다. 어느 쪽도 자동 교정하지 않습니다.',null,['src-000059','src-000061'],null,'기존 기록 clm-000142 · 재배 품종 표기 비교','conflict');
  farm('farm-000117.harvest.main','harvest','생산자 자료는 11~12월을 주 수확으로 설명합니다.',2026,['src-000066'],{months:[11,12],season:'main'},'ACT Ngacha 농장 소개 기준 · 개별 로트 수확 월 아님');
  farm('farm-000117.harvest.fly','harvest','생산자 자료는 5~6월을 작은 수확으로 설명합니다.',2026,['src-000066'],{months:[5,6],season:'fly'},'ACT Ngacha 농장 소개 기준 · 개별 로트 수확 월 아님');
  farm('farm-000117.main','main_variety','생산자는 SL28·SL34를 주 품종으로 소개합니다.',2026,['src-000066'],{labels:['SL28','SL34']},'Ngacha 가족 농장 · 협업 농가 포함 아님');
  farm('farm-000117.other','other_variety','생산자는 Ruiru 11도 일부 재배한다고 설명합니다.',2026,['src-000066'],{labels:['Ruiru 11']},'Ngacha 가족 농장 · 협업 농가 포함 아님');
  const laLima=index.coeLots.get('PE-2025-coe-21');
  const laLimaRegistry=index.registryLots.get('lot-000120');
  const laLimaURL='https://farmdirectory.cupofexcellence.org/listing/21-la-lima-peru-2025/';
  if(laLima?.event.year===2025&&laLima.lot.profile_url===laLimaURL&&laLima.lot.lot==='21'){
   const targets=['coe_catalog_lot/PE-2025-coe-21'];
   if(laLimaRegistry?.farm_id==='farm-000082'&&laLimaRegistry.competition_year===2025&&laLimaRegistry.original_lot_id==='21')targets.push('registry_lot/lot-000120');
   const values=[
    ['fermentation','공식 농장 제출 소개: 체리 상태에서 72시간, 점액질 상태에서 추가 96시간 발효. 발효 온도나 산소 조건은 소개에 없습니다.','Description · double fermentation',{cherry_hours:72,mucilage_hours:96}],
    ['washing','공식 농장 제출 소개: 발효 뒤 세척. 세척 횟수와 온도는 소개에 없습니다.','Description · after washing',null],
    ['drying','공식 농장 제출 소개: 태양열 건조기에서 22~25일 건조.','Description · solar dryer',{days_min:22,days_max:25}],
    ['cupping','공식 로트 소개: 초콜릿·과일 향, 빨강/초록 사과·캐러멜. 평가일이나 로스트·추출 조건은 소개에 없으며 Noel 직접 시음이 아닙니다.','Lot Information · Aroma / Flavor',null],
   ];
   for(const target of targets)for(const [field,text_ko,location,value] of values)items.push({id:`lalima-2025-21-${target.split('/')[0]}-${field}`,target,field,text_ko,year:2025,scope:'lot',status:'confirmed',value,sources:[{url:laLimaURL,location,scope:'2025 페루 COE La Lima 21번 출품의 공식 소개. 다른 연도나 동일 농장 다른 로트에 적용되지 않음.'}]});
  }
  return items;
 }
 // Korean search labels are display-only. Alternate spellings never drive an identity join.
 const searchable={Bourbon:'부르봉 버번',Geisha:'게이샤 게샤 Gesha',Gesha:'게샤 게이샤 Geisha',Pacamara:'파카마라','Pacamára':'파카마라 Pacamara',Caturra:'카투라 카투라',Catuai:'카투아이 Catuaí','Catuaí':'카투아이 Catuai',Typica:'티피카',Castillo:'카스티요',Colombia:'콜롬비아',Maragogipe:'마라고지페',Maracaturra:'마라카투라','Ruiru 11':'루이루 11','Batian':'바티안',Heirloom:'헤이룸',SL28:'에스엘28 SL 28','SL 28':'에스엘28 SL28',SL34:'에스엘34 SL 34','SL 34':'에스엘34 SL34',Natural:'내추럴 자연건조',Washed:'워시드 수세식',Honey:'허니',Anaerobic:'무산소'};
 const titles={'geisha-panama':'파나마 게이샤 (Gesha / Geisha)',bourbon:'부르봉 (Bourbon)',typica:'티피카 (Typica)',caturra:'카투라 (Caturra)',catuai:'카투아이 (Catuaí)',pacamara:'파카마라 (Pacamara)',maragogipe:'마라고지페 (Maragogipe)',castillo:'카스티요 (Castillo)',colombia:'콜롬비아 (Colombia)',sl28:'SL28',sl34:'SL34','ruiru-11':'루이루 11 (Ruiru 11)',batian:'바티안 (Batian)'};
 const ruiruAliases=['루이루 11','Ruiru 11','Ruiru-11'];
 const aliases=raw=>ruiruAliases.includes(raw)&&raw!=='루이루 11'?ruiruAliases:[];
 function display(raw){return raw==='Ruiru-11'?'루이루 11':Object.hasOwn(searchable,raw)?searchable[raw]:'';}
 return {claims,display,aliases,titles};
})();
