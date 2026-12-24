/* SNS and reviewed reports render the same immutable, allowlisted projection. */
function installReportProfiles(){
 const M=CuppingReportModel,$=id=>document.getElementById(id);
 const IMAGE_WIDTH=600,IMAGE_SCALE=2,MAX_IMAGE_PIXELS=8000000,MAX_IMAGE_SIDE=16384,PNG_LINK_MS=300000;
 let snapshot=null,candidate=null,projection=null,stamp=null,request=0,lastUrl=null,sns=false;
 let imageTicket=null,linkTimer=null,linkExpiry=0,linkTicket=null;
 const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
 const panel=node('section');panel.id='reportProfiles';panel.className='report-profiles';panel.hidden=true;
 const dialog=node('dialog');dialog.id='snsDialog';dialog.setAttribute('aria-labelledby','reportHeading');
 document.body.append(dialog);
 const heading=node('h2');heading.id='reportHeading';panel.setAttribute('aria-labelledby',heading.id);
 const head=node('div');head.className='report-heading';head.append(heading);
 const note=node('p','고객용은 기본적으로 모든 값이 제외됩니다. 원가·평가자·개인 선호·업무 판단·비공개 메모는 고객용 선택 목록에도 넣지 않습니다. 이름·로트·크롭·자유 향미 원문에 민감한 내용이 적혀 있는지는 자동 판별할 수 없습니다. 실제 값을 읽고 공개할 항목만 직접 선택하세요.');
 const controls=node('div');controls.className='report-controls';
 function select(id,label,items){const l=node('label',label),s=node('select');s.id=id;for(const[value,text]of items){const o=node('option',text);o.value=value;s.append(o);}l.append(s);controls.append(l);return s;}
 const profile=select('reportProfile','출력 프로필',[['customer','고객용 · 기본 제외'],['internal','내부용 · 비공개 정보 포함']]);
 const scope=select('reportScope','출력 범위',[['sample','현재 샘플'],['session','현재 세션'],['all','전체 세션']]);
 const choices=node('div');choices.id='reportFieldChoices';
 const review=node('button','선택한 값으로 미리보기 확정');review.type='button';review.id='reportFreeze';
 const status=node('p');status.id='reportStatus';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const preview=node('div');preview.id='reportPreview';
 const actions=node('div');actions.className='report-actions';
 const outputs={};for(const[format,label]of [['image','미리본 이미지 생성'],['excel','미리본 Excel 내보내기'],['json','미리본 리포트 JSON 생성']]){const b=node('button',label);b.type='button';b.id='reportExport'+format;b.disabled=true;b.addEventListener('click',()=>exportReport(format));outputs[format]=b;}
 const outputNotice=node('p','선택 필드 리포트 · 복구용 JSON 백업 아님 · 외부 자동 전송 없음');outputNotice.id='reportOutputNotice';
 const download=node('a');download.id='reportDownload';download.hidden=true;
 const help=node('p','세 형식은 확정한 같은 항목·값으로 만들어집니다. 다운로드 요청 뒤 실제 파일 수신·Excel 앱 표시·기기 화면은 직접 확인하세요. 이 리포트 JSON은 복구 입력으로 사용할 수 없습니다. 전체 원문은 별도의 복구용 백업을 사용하세요.');
 const close=node('button','닫기');close.type='button';close.id='reportClose';
 const editor=node('details');editor.id='snsEditor';
 editor.append(node('summary','표시 항목 편집'));
 const surface=node('div');surface.className='sns-surface';
 const footer=node('div');footer.className='sns-actions';
 const existingRows=buildSessionExcelRows;
 buildSessionExcelRows=session=>M.sanitizeRows(existingRows(session));
 function layout(){
  panel.classList.toggle('sns-mode',sns);
  heading.textContent=sns?'SNS 카드 미리보기':'출력 전 필드 검토';
  outputs.image.textContent=sns?'PNG 저장':'미리본 이미지 생성';
  editor.open=false;
  if(sns){
   head.append(close);
   editor.append(choices);
   surface.replaceChildren(preview,editor);
   footer.replaceChildren(status,outputs.image,download);
   panel.replaceChildren(head,surface,footer);
   dialog.append(panel);
  }else{
   actions.replaceChildren(outputs.image,outputs.excel,outputs.json);
   panel.replaceChildren(head,note,controls,choices,review,status,preview,actions,outputNotice,download,help,close);
   $('p0StoragePanel').after(panel);
  }
 }
 layout();
 // Read current form values without saving the sample, changing its last-edit
 // time or interrupting the normal autosave timer. Ignore unrelated optional fields.
 function snsSnapshot(){
  const state=P0Production.historySnapshot();
  const session=state.sessions.find(s=>s.id===state.currentSessionId);
  const sample=session?.samples.find(s=>s.id===state.currentSampleId);
  if(!sample)throw Error('현재 샘플을 선택하세요.');
  const data=sample.sampleData;
  for(const key of ['coffeeName','origin','process','roastDate','roastLevel','lotNumber','harvestYear'])data[key]=$(key).value;
  for(const key of Object.keys(ATTR_TO_BADGE))data[key]=getCheckedRadio(key);
  return {loadedUser:state.loadedUser,accountScope:state.accountScope,currentSessionId:session.id,
    currentSampleId:sample.id,sessions:[{id:session.id,date:session.date,samples:[sample]}]};
 }
 const adapters={internalRows:buildSessionExcelRows,phases:FLAVOR_PHASES,flavors:FLAVOR_DATA,attributes:ATTR_TO_BADGE,intensities:ATTR_VALUE_LABELS,bodyDescriptors:BODY_DESCRIPTORS};
 function sourceStamp(){
  if(sns){
   const s=snsSnapshot();
   return JSON.stringify([s.loadedUser,s.accountScope,s.currentSessionId,s.currentSampleId,M.candidates(s,'sample','customer',adapters)]);
  }
  const current=P0Production.historySnapshot();
  const fields=Array.from(document.querySelectorAll('input,textarea,select')).filter(e=>!panel.contains(e)&&!e.closest('#archiveReferencePanel')&&e.id!=='importSamplesInput').map(e=>[e.id,e.value,e.checked]);
  const stored=['noel_sca_sessions_','noel_sca_samples2_','noel_sca_current_sample_'].map(prefix=>localStorage.getItem(prefix+current.loadedUser));
  return JSON.stringify({sessions:current.sessions,session:current.currentSessionId,sample:current.currentSampleId,user:current.loadedUser,scope:current.accountScope,stored,fields});
 }
 function clearDownload(){clearTimeout(linkTimer);linkTimer=null;linkExpiry=0;linkTicket=null;if(lastUrl){URL.revokeObjectURL(lastUrl);lastUrl=null;}download.removeAttribute('href');download.removeAttribute('download');download.hidden=true;}
 function invalidate(message){
  request++;projection=null;preview.replaceChildren();preview.style.height='';
  outputs.image.textContent=sns?'PNG 저장':'미리본 이미지 생성';
  for(const b of Object.values(outputs))b.disabled=true;
  clearDownload();status.textContent=message||'';
 }
 function current(){if((sns&&!dialog.open)||!snapshot||!stamp||stamp!==sourceStamp())throw Error('기록이 바뀌었습니다. 창을 닫고 다시 열어 주세요.');}
 function fitCard(){
  const card=preview.querySelector('.sns-report');
  if(!sns||!card||!preview.clientWidth)return;
  const scale=Math.min(1,preview.clientWidth/card.offsetWidth);
  card.style.transform='scale('+scale+')';
  preview.style.height=Math.ceil(card.offsetHeight*scale)+'px';
 }
 if(window.ResizeObserver){
  const resize=new ResizeObserver(fitCard);
  resize.observe(preview);
 }
 window.addEventListener('resize',fitCard);
 document.fonts?.addEventListener('loadingdone',fitCard);
 function projectSelection(){
  invalidate();
  try{
   current();
   if(!candidate)throw Error('출력 필드를 다시 확인하세요.');
   const keys=Array.from(choices.querySelectorAll('input:checked')).map(e=>e.value);
   if(sns&&!keys.length){
    status.textContent='커피 정보나 향미를 입력하거나 표시할 항목을 선택하세요.';
    return;
   }
   projection=M.project(candidate,keys);
   render(preview,projection);
   for(const b of Object.values(outputs))b.disabled=false;
   status.textContent=sns?'카드에 보이는 내용만 저장합니다.':'이 미리보기의 항목·값을 확정했습니다. 원하는 형식으로 내보내세요.';
   fitCard();
  }catch(e){invalidate(e.message);}
 }
 function renderCandidates(){
  invalidate();
  try{
   current();
   candidate=M.candidates(snapshot,scope.value,profile.value,adapters);
   choices.replaceChildren();
   const defaults=new Set(candidate.snsKeys);
   for(const record of candidate.records){
    const group=node('fieldset');
    if(!sns)group.append(node('legend',`기록 ${record.number}`));
    for(const field of record.fields){
     const label=node('label'),check=node('input');
     check.type='checkbox';check.value=field.key;
     check.checked=sns?defaults.has(field.key):profile.value==='internal';
     label.append(check,node('span',field.label+' · '+field.value));group.append(label);
    }
    choices.append(group);
   }
   if(sns)projectSelection();
   else status.textContent=profile.value==='customer'?'값을 읽고 공개할 필드만 선택한 뒤 미리보기를 확정하세요.':'내부용에는 평가자·기존 메모·개인 판단 등 비공개 정보가 포함될 수 있습니다. 필요 없는 필드를 해제한 뒤 확정하세요.';
  }catch(e){candidate=null;choices.replaceChildren();status.textContent=e.message;}
 }
 choices.addEventListener('change',()=>{
  if(sns)projectSelection();
  else invalidate('필드 선택이 바뀌었습니다. 미리보기를 다시 확정하세요.');
 });
 // Both preview and capture use only the frozen, reviewed projection.
 function render(target,p){target.replaceChildren();
  const styled=(tag,className,text)=>{const e=node(tag,text);e.className=className;return e;};
  function badge(value,color,ink){const e=styled('span','sns-badge',value);const safe=/^#[0-9a-f]{6}$/i.test(color)?color:'#B8B2A5';e.style.backgroundColor=safe;e.style.setProperty('--sns-ink',ink||getContrastColor(safe));return e;}
  for(const record of p.records){
   const card=styled('article','sns-report'),header=styled('header','sns-header');
   const name=record.fields.find(f=>f.kind==='name');header.append(styled('h2','sns-title',name?name.value:p.title));
   const coffee=styled('div','sns-coffee'),details=record.fields.filter(f=>f.kind==='coffee');
   const roast=details.filter(f=>['로스팅 날짜','로스팅 정도','로스팅 레벨'].includes(f.label));
   for(const field of details.filter(f=>!roast.includes(f)))coffee.append(node('div',field.label+': '+field.value));
   if(roast.length)coffee.append(node('div','로스팅: '+roast.map(f=>f.value).join(' / ')));header.append(coffee);card.append(header);
   const content=styled('section','sns-profile');content.append(styled('h3','sns-profile-title','향미 프로필'));
   const groups=new Map();for(const field of record.fields.filter(f=>['flavor','flavor-list'].includes(f.kind))){if(!groups.has(field.group))groups.set(field.group,[]);groups.get(field.group).push(field);}
   function group(label){const section=styled('section','sns-group');section.append(styled('h4','sns-group-title',label));const badges=styled('div','sns-badges');section.append(badges);content.append(section);return badges;}
   for(const[label,fields]of groups){const badges=group(label);for(const field of fields){
    if(field.kind==='flavor')badges.append(badge(field.value,field.color));
    else for(const value of field.value.split(', ')){const match=FLAVOR_DATA.find(f=>f[6]===value||f[2]===value);badges.append(badge(value,match?.[3]));}
   }}
   const attributes=record.fields.filter(f=>f.kind==='attribute');if(attributes.length){const badges=group('맛 속성');badges.parentElement.classList.add('sns-divided');for(const field of attributes)badges.append(badge(field.label+': '+field.value,field.color,'#FFFFFF'));}
   const body=record.fields.filter(f=>['body','body-list'].includes(f.kind));if(body.length){const badges=group('바디감');badges.parentElement.classList.add('sns-divided');for(const field of body){
    if(field.kind==='body')badges.append(badge(field.value,field.color));
    else for(const value of field.value.split(', ')){const match=BODY_DESCRIPTORS.find(b=>b.korean===value||b.label===value);badges.append(badge(value,match?.color));}
   }}
   const extra=record.fields.filter(f=>!f.kind);if(extra.length){const section=styled('section','sns-extra sns-divided');section.append(styled('h4','sns-group-title','추가 정보'));const list=node('dl');for(const field of extra)list.append(node('dt',field.label),node('dd',field.value));section.append(list);content.append(section);}
   content.append(styled('footer','sns-footer','출력일: '+new Date(p.createdAt).toLocaleDateString('ko-KR')+' | Noel Coffee Cupping'));card.append(content);target.append(card);
  }
 }

 function open(requestedScope='sample',format='image'){
  if(dialog.open)dialog.close();
  sns=requestedScope==='sample'&&format==='image';
  invalidate();choices.replaceChildren();candidate=snapshot=stamp=null;
  layout();profile.value='customer';scope.value=requestedScope;panel.hidden=false;
  if(sns){dialog.showModal();surface.scrollTop=0;}
  try{
   snapshot=sns?snsSnapshot():P0Production.reportSnapshot();
   stamp=sourceStamp();renderCandidates();
   if(!sns)panel.scrollIntoView({block:'start'});
   return true;
  }catch(e){status.textContent=e.message;return false;}
 }
 review.addEventListener('click',projectSelection);
 profile.addEventListener('change',renderCandidates);scope.addEventListener('change',renderCandidates);
 function dismiss(){
  invalidate();snapshot=null;stamp=null;candidate=null;choices.replaceChildren();
  if(dialog.open)dialog.close();
  panel.hidden=true;
  if(sns){sns=false;layout();}
 }
 close.addEventListener('click',dismiss);
 dialog.addEventListener('cancel',event=>{event.preventDefault();dismiss();});
 dialog.addEventListener('close',()=>{if(sns&&!dialog.open&&!panel.hidden)dismiss();});
 window.addEventListener('pagehide',()=>{if(snapshot)dismiss();});
 editor.addEventListener('toggle',()=>{
  if(!dialog.open)return;
  if(editor.open)editor.scrollIntoView({block:'nearest'});
  else surface.scrollTop=0;
 });
 function expirePNG(){clearDownload();status.textContent='PNG 받기 링크가 만료되었습니다. 이미지를 다시 생성하세요.';}
 function link(blob,p,ext){
  clearDownload();const url=URL.createObjectURL(blob);lastUrl=url;
  download.href=url;download.download=M.filename(p,ext);download.textContent=ext.toUpperCase()+' 파일 받기 · 실제 수신 여부를 확인하세요';download.hidden=false;
  if(ext==='png'){linkTicket=request;linkExpiry=Date.now()+PNG_LINK_MS;linkTimer=setTimeout(()=>{if(lastUrl===url)expirePNG();},PNG_LINK_MS);}
 }
 download.addEventListener('click',event=>{
  if(!lastUrl||download.getAttribute('href')!==lastUrl||(linkTicket!==null&&linkTicket!==request)){event.preventDefault();return;}
  try{current();if(!projection)throw Error('미리보기를 다시 확정하세요.');}catch(e){event.preventDefault();invalidate(e.message);return;}
  if(linkExpiry&&Date.now()>=linkExpiry){event.preventDefault();expirePNG();}
 });
 const styleError=()=>Error('이미지에 필요한 리포트 스타일을 확인하지 못했습니다. 앱을 다시 열거나 Excel/JSON을 사용하세요.');
 function layoutError(){const e=Error('리포트 내용과 이미지 경계를 확인하지 못해 PNG를 제공하지 않았습니다. 범위를 줄이거나 Excel/JSON을 사용하세요.');e.code='report-image-layout';return e;}
 function captureStyles(){
  const href=new URL('./report-profiles.css',location.href).href;
  const sheet=Array.from(document.styleSheets).find(s=>s.href===href&&s.ownerNode?.tagName==='LINK'&&!s.disabled&&(!s.media.mediaText||matchMedia(s.media.mediaText).matches));
  const required=new Set([
   '.report-capture','.report-capture .sns-report','.report-capture .sns-report *','.sns-report','.sns-report + .sns-report',
   ...['.sns-header','.sns-title','.sns-coffee','.sns-profile','.sns-profile-title','.sns-group','.sns-group-title','.sns-badges','.sns-badge','.sns-divided','dl','dt','dd','.sns-footer'].map(s=>'.sns-report '+s)
  ]);
  const rules=[],seen=new Set();
  try{
   for(const rule of sheet.cssRules){
    const selectors=rule.selectorText?.split(',').map(s=>s.trim()).filter(s=>required.has(s));
    if(!selectors?.length)continue;
    const declarations=rule.style.cssText;if(!declarations||/\b(?:url|src|(?:-webkit-)?image-set|image)\s*\(/i.test(declarations))throw styleError();
    for(const selector of selectors)seen.add(selector);
    rules.push(selectors.join(',')+'{'+declarations+'}');
   }
  }catch(_){throw styleError();}
  if(seen.size!==required.size)throw styleError();
  return 'html,body{margin:0;padding:0}.report-capture,.report-capture *{box-sizing:border-box}.sns-report dl{margin:0}\n'+rules.join('\n')+'\n.report-capture{position:relative;left:auto;top:auto}';
 }
 function checkImageSize(element){
  const box=element.getBoundingClientRect(),width=IMAGE_WIDTH,height=Math.ceil(box.height);
  const pixelsWide=Math.ceil(width*IMAGE_SCALE),pixelsHigh=Math.ceil(height*IMAGE_SCALE);
  if(!Number.isFinite(pixelsWide)||!Number.isFinite(pixelsHigh)||pixelsWide<=0||pixelsHigh<=0||pixelsWide>MAX_IMAGE_SIDE||pixelsHigh>MAX_IMAGE_SIDE||pixelsWide*pixelsHigh>MAX_IMAGE_PIXELS){
   const error=Error('이미지 크기 한도(총 800만 픽셀, 각 변 16,384px)를 확인하세요. 범위를 줄이거나 Excel/JSON을 사용하세요. 자동 자르기·축소는 하지 않았습니다.');error.code='report-image-size';throw error;
  }
  if(box.width!==width||element.scrollWidth>width||element.scrollHeight>height)throw layoutError();
  const inside=r=>r.left>=box.left&&r.right<=box.left+width&&r.top>=box.top&&r.bottom<=box.top+height;
  const doc=element.ownerDocument,range=doc.createRange();
  for(const child of element.querySelectorAll('*')){
   const style=doc.defaultView.getComputedStyle(child),rect=child.getBoundingClientRect();
   if(!child.getClientRects().length||style.visibility!=='visible'||style.opacity==='0'||!inside(rect)||
      (child.matches('.sns-report')&&rect.width!==width)||
      (child.matches('.sns-title,.sns-footer')&&(!rect.width||!rect.height)))throw layoutError();
   for(const text of child.childNodes){
    if(text.nodeType!==3||!text.textContent.trim())continue;
    range.selectNodeContents(text);const rects=Array.from(range.getClientRects());
    if(!rects.length||rects.some(r=>!inside(r)))throw layoutError();
   }
  }
  return {width,height,pixelsWide,pixelsHigh};
 }
 function pngBlob(canvas){
  const error=()=>Error('이 브라우저에서 유효한 PNG 파일을 만들지 못했습니다. Excel/JSON을 사용하거나 다른 브라우저에서 다시 시도하세요.');
  return new Promise((resolve,reject)=>{
   if(typeof canvas.toBlob!=='function'){reject(error());return;}
   try{canvas.toBlob(blob=>{if(blob?.size>0&&blob.type==='image/png')resolve(blob);else reject(error());},'image/png');}catch(_){reject(error());}
  });
 }
 async function exportReport(format){let frame=null,ticket=null,expected=null;try{
  if(format==='image'&&imageTicket!==null&&imageTicket===request)return null;
  current();if(!projection)throw Error('필드를 선택하고 미리보기를 먼저 확정하세요.');const p=projection;expected=p;ticket=++request;
  if(format==='image'||linkExpiry)clearDownload();
  if(format==='json'){link(new Blob([JSON.stringify(p,null,2)],{type:'application/json;charset=utf-8'}),p,'json');status.textContent='리포트 JSON을 생성했습니다. 복구용 백업이 아닙니다. 파일 받기를 눌러 실제 수신을 확인하세요.';return p;}
  if(format==='excel'){if(!window.XLSX?.writeFile)throw Error('Excel 모듈을 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.');const wb=M.workbook(p);current();XLSX.writeFile(wb,M.filename(p,'xlsx'));status.textContent='Excel 다운로드를 요청했습니다. 실제 수신·Excel 앱 표시는 확인되지 않았습니다.';return wb;}
  if(format!=='image'||typeof html2canvas!=='function')throw Error('이미지 모듈을 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.');
  imageTicket=ticket;outputs.image.disabled=true;
  if(sns){outputs.image.textContent='저장 중…';status.textContent='PNG를 만들고 있습니다.';}
  const fresh=()=>{if(ticket!==request||p!==projection)throw Error('이미지 생성 중 미리보기가 바뀌었습니다. 최신 내용을 다시 검토하세요.');current();};
  const css=captureStyles();
  // html2canvas clones the owner document before onclone. Give it only the reviewed card and inline CSS.
  frame=node('iframe');frame.className='report-capture';frame.tabIndex=-1;frame.setAttribute('aria-hidden','true');
  frame.style.cssText='position:fixed;left:-10000px;top:0;width:'+IMAGE_WIDTH+'px;height:1px;border:0;padding:0;pointer-events:none';
  document.body.append(frame);
  const doc=frame.contentDocument;if(!doc)throw layoutError();
  doc.open();doc.write('<!doctype html><html lang="ko"><head></head><body></body></html>');doc.close();
  const style=doc.createElement('style');style.id='reportCaptureStyle';style.textContent=css;doc.head.append(style);
  const capture=node('div');capture.id='reportCapture';capture.className='report-capture';render(capture,p);doc.body.append(capture);
  const size=checkImageSize(capture),target=doc.createElement('canvas');target.width=size.pixelsWide;target.height=size.pixelsHigh;
  let cloneChecked=false;
  const options={canvas:target,width:size.width,height:size.height,windowWidth:size.width,windowHeight:size.height,scrollX:0,scrollY:0,backgroundColor:'#ffffff',scale:IMAGE_SCALE,logging:false,useCORS:false,onclone:cloned=>{
   fresh();const only=cloned.getElementById(capture.id),clonedStyle=cloned.getElementById(style.id);
   if(!only||!clonedStyle)throw layoutError();
   clonedStyle.textContent=css;
   const copy=checkImageSize(only);if(copy.width!==size.width||copy.height!==size.height)throw layoutError();
   cloneChecked=true;
  }};
  let canvas;
  try{canvas=await html2canvas(capture,options);}catch(e){fresh();if(e?.code==='report-image-size')throw e;throw layoutError();}
  fresh();if(!cloneChecked||canvas?.width!==size.pixelsWide||canvas.height!==size.pixelsHigh)throw layoutError();
  const png=await pngBlob(canvas);fresh();link(png,p,'png');
  if(sns){
   download.textContent='다운로드가 시작되지 않으면 다시 받기';
   download.click();
   if(ticket===request)status.textContent='PNG 다운로드를 요청했습니다.';
  }else{
   status.textContent='미리본 이미지가 생성되었습니다. 파일 받기를 눌러 실제 수신을 확인하세요.';
  }
  return p;
 }catch(e){
  if(ticket===null||(ticket===request&&expected===projection)){
   if(sns||e.code==='report-image-size'||e.code==='report-image-layout'){
    try{current();clearDownload();status.textContent=e.message;}
    catch(stale){invalidate(stale.message);}
   }else invalidate(e.message);
  }
  return null;
 }finally{
  frame?.remove();
  if(ticket!==null&&imageTicket===ticket){imageTicket=null;if(projection===expected){outputs.image.disabled=false;if(sns)outputs.image.textContent='PNG 저장';}}
 }}
 for(const event of ['input','change'])document.addEventListener(event,e=>{if(snapshot&&!panel.contains(e.target)&&!e.target.closest('#archiveReferencePanel')&&e.target.id!=='importSamplesInput')invalidate('입력이 바뀌었습니다. 출력 창을 다시 열어 최신 값을 검토하세요.');},true);
 window.addEventListener('storage',event=>{if(snapshot&&(event.key===null||['noel_sca_sessions_','noel_sca_samples2_','noel_sca_current_sample_'].some(prefix=>event.key===prefix+snapshot.loadedUser)))invalidate('저장본이 바뀌었습니다. 출력 창을 다시 열어 최신 값을 검토하세요.');});
 function checkContext(event){
  if(!snapshot)return;
  if(event.detail?.reason==='account'||event.type==='cupping:account-changed'){dismiss();return;}
  try{current();}catch(e){choices.replaceChildren();invalidate(e.message);}
 }
 for(const event of ['cupping:auth-ready','cupping:account-changed','cupping:history-changed'])window.addEventListener(event,checkContext);
 exportCurrentSessionExcel=()=>open('session','excel');
 exportToExcel=()=>open('session','excel');
 exportSessionToExcel=()=>open('session','excel');
 window.CuppingReports={open,exportReport,getProjection:()=>projection};
}
