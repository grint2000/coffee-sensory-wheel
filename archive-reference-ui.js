/* Public search stays in this tab. Only the explicitly selected reference is saved. */
function installArchiveReference() {
  if (window.ArchiveReferenceUI) return window.ArchiveReferenceUI;
  const A = ArchiveReference, S = ArchiveSearch, $ = id => document.getElementById(id);
  function node(tag, text, id) {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (id) e.id = id;
    return e;
  }
  function button(text, id, action) {
    const b = node('button', text, id);
    b.type = 'button';
    b.addEventListener('click', action);
    return b;
  }
  const label = x => x.name_ko && x.name && x.name_ko !== x.name ? x.name_ko + ' / ' + x.name : x.name_ko || x.name || x.label || x.id;
  const catalogs = new Map(), browseFarms = new Map();
  let ticket = 0, controller = null, pending = null, backupURL = null, local = false, linked = null;
  let storedRef = null, sampleKey = null, failed = [], resultLimit = 8, busy = false;
  // A public deep link can be proposed again after the initial auth callback.
  // It is never a command to edit the newly loaded account.
  let initialLink = null;
  // A choice belongs to this visit. Reloading a different sample must not
  // resurface an old URL selection after it has been accepted or dismissed.
  function finishLink() {
    initialLink = linked = null;
    if (!location.search) return;
    const url = new URL(location.href);
    if (!['archiveFarm','archiveLot','archiveCoeLot'].some(param => url.searchParams.has(param))) return;
    for (const param of ['archiveFarm','archiveLot','archiveCoeLot']) url.searchParams.delete(param);
    if (url.hash === '#archiveReferencePanel') url.hash = '';
    try { history.replaceState(history.state, '', url); } catch { /* Read-only navigation is safe. */ }
  }
  const panel = node('section', undefined, 'archiveReferencePanel');
  panel.className = 'archive-reference-panel';
  panel.setAttribute('aria-label', '농장 아카이브');
  const heading = node('div');
  heading.className = 'archive-heading';
  const searchLabel = node('label', '농장 아카이브', 'archiveSearchLabel');
  const browseLink = node('a', '아카이브 보기 ↗', 'archiveBrowseLink');
  browseLink.href = './farms/';
  heading.append(searchLabel, browseLink);
  const current = node('div', undefined, 'archiveConnected');
  const finder = node('div', undefined, 'archiveFinder');
  const search = node('input', undefined, 'archiveSearch');
  searchLabel.htmlFor = search.id;
  search.type = 'search';
  search.autocomplete = 'off';
  search.maxLength = 160;
  search.placeholder = '농장명, 생산자, 국가 검색';
  search.setAttribute('aria-controls', 'archiveResults');
  const results = node('div', undefined, 'archiveResults');
  const count = node('p', '', 'archiveResultCount');
  count.setAttribute('role', 'status');
  const retry = button('다시 불러오기', 'archiveOnlineBtn', () => loadOnline(linked));
  retry.hidden = true;
  const problem = node('p', '', 'archiveLoadError');
  const hint = node('p', '', 'archiveSearchHint');
  hint.hidden = true;
  search.setAttribute('aria-describedby', hint.id);
  finder.append(search, hint, count, results, problem, retry);
  const status = node('p', '', 'archiveStatus');
  status.setAttribute('role', 'status');
  const preview = node('section', undefined, 'archivePreview');
  preview.hidden = true;
  const target = node('strong', '', 'archivePreviewTarget');
  const notice = node('p', '', 'archiveSyncNotice');
  const changes = node('div', undefined, 'archiveFieldChanges');
  const applyBtn = button('현재 샘플에 연결', 'archiveApplyBtn', applyPending);
  changes.addEventListener('change', () => {
    applyBtn.textContent = changes.querySelector(':checked') ? '선택한 값으로 연결' : '기존 값 유지하고 참조만 연결';
  });
  applyBtn.className = 'archive-primary';
  const cancelBtn = button('취소', 'archiveCancelBtn', () => {
    clearPreview();
    finishLink();
    status.textContent = '연결을 취소했습니다.';
    finder.hidden = !!storedRef;
    if (!storedRef) search.focus();
    else $('archiveChange')?.focus();
  });
  const full = node('details');
  const referenceBody = node('div', undefined, 'archivePreviewReference');
  const beforeLink = node('a', '연결 전 기록 백업 받기', 'archiveBeforeBackup');
  full.append(node('summary', '출처와 연결 정보 보기'), referenceBody, beforeLink);
  preview.append(target, notice, changes, applyBtn, cancelBtn, full);
  const stored = node('details', undefined, 'archiveStoredReference');
  const storedBody = node('div', undefined, 'archiveStoredBody');
  stored.append(node('summary', '연결 정보와 이력'), storedBody);
  panel.append(heading, current, finder, status, preview, stored);
  $('sampleTitleInput').parentElement.after(panel);

  // Previously saved copies and the original browse path remain optional.
  const advanced = node('details', undefined, 'archiveOptions');
  const grid = node('div');
  grid.className = 'archive-reference-grid';
  const fileLabel = node('label', '보관한 아카이브 JSON 열기 · 최대 8MiB');
  const fileInput = node('input', undefined, 'archiveFileInput');
  fileInput.type = 'file';
  fileInput.accept = '.json,application/json';
  fileLabel.htmlFor = fileInput.id;
  fileLabel.append(fileInput);
  const fileInfo = node('p', '', 'archiveFileInfo');
  const release = button('자료 닫기', 'archiveRelease', () => {
    resetCatalogs();
    finishLink();
    search.value = '';
    advanced.open = false;
    status.textContent = '검색 자료를 닫았습니다. 저장된 연결은 유지됩니다.';
  });
  const previewBtn = button('선택 내용 보기', 'archivePreviewBtn', () => {
    if (!farm.value) { status.textContent = '농장을 먼저 선택하세요.'; return; }
    choose({ source: 'registry', farmId: farm.value, lotId: lot.value || null }, true);
  });
  advanced.append(node('summary', '지역별로 찾기 · 보관 자료'), grid, previewBtn, fileLabel, fileInfo, release);
  finder.append(advanced);
  function select(id, text) {
    const l = node('label', text), s = node('select', undefined, id);
    l.htmlFor = id; l.append(s); grid.append(l);
    return s;
  }
  const country = select('archiveCountry', '국가'), region = select('archiveRegion', '지역');
  const farm = select('archiveFarm', '농장'), lot = select('archiveLot', '로트 (선택)');
  function options(select, rows, placeholder = '선택') {
    select.replaceChildren(new Option(placeholder, ''));
    for (const [value, text] of rows) select.append(new Option(text, value));
    select.disabled = !rows.length;
  }
  function resetSelections() {
    browseFarms.clear();
    for (const s of [country, region, farm]) options(s, []);
    options(lot, [], '농장만 연결');
  }
  function populateRegions() {
    const index = catalogs.get('registry')?.index;
    browseFarms.clear(); options(region, []); options(farm, []); options(lot, [], '농장만 연결');
    if (!index || !country.value) return;
    const paths = new Map();
    function addPath(key, text, farmId) {
      paths.set(key, text);
      if (!browseFarms.has(key)) browseFarms.set(key, new Set());
      browseFarms.get(key).add(farmId);
    }
    for (const f of index.farms.values()) {
      if (f.country_id !== country.value) continue;
      try {
        const normalized = A.regionPaths(index, f.region_ids || [], country.value, []);
        if (!normalized.length) addPath('__unknown__', '지역 미확인', f.id);
        for (const path of normalized) addPath(path.chain.at(-1).id, path.chain.map(label).join(' → '), f.id);
      } catch { addPath('__invalid__' + f.id, '지역 확인 필요 · ' + f.id, f.id); }
    }
    options(region, [...paths]);
  }
  function populateFarms() {
    const index = catalogs.get('registry')?.index;
    options(farm, []); options(lot, [], '농장만 연결');
    if (!index || !region.value) return;
    options(farm, [...index.farms.values()].filter(f => f.country_id === country.value && browseFarms.get(region.value)?.has(f.id))
      .map(f => [f.id, S.farmLabel(f) + ' · ' + f.id]));
  }
  function lotLabel(l, index) {
    const award = index.awards.get(l.award_id);
    return [l.label || l.id, award?.rank ? award.rank + '위' : '', l.variety, l.process].filter(Boolean).join(' · ');
  }
  function populateLots() {
    const index = catalogs.get('registry')?.index;
    options(lot, index ? [...index.lots.values()].filter(l => l.farm_id === farm.value)
      .map(l => [l.id, lotLabel(l, index)]) : [], '농장만 연결');
  }
  resetSelections();
  for (const [control, update] of [[country, populateRegions], [region, populateFarms], [farm, populateLots], [lot, () => {}]]) {
    control.addEventListener('change', () => { clearPreview(); finishLink(); update(); status.textContent = ''; });
  }

  function clearPreview() {
    pending = null;
    P0Production.cancelArchiveReference();
    preview.hidden = true;
    full.open = false;
    applyBtn.disabled = true;
    referenceBody.replaceChildren();
    changes.replaceChildren();
    target.textContent = notice.textContent = '';
    if (backupURL) URL.revokeObjectURL(backupURL);
    backupURL = null;
    beforeLink.removeAttribute('href');
    beforeLink.removeAttribute('download');
  }
  function resetCatalogs() {
    ticket++;
    controller?.abort(); controller = null;
    catalogs.clear(); failed = []; local = busy = false;
    $('archiveLotPicker')?.remove();
    renderConnectionDetails();
    clearPreview();
    resetSelections();
    fileInput.value = fileInfo.textContent = problem.textContent = count.textContent = '';
    results.replaceChildren();
    hint.hidden = retry.hidden = true;
  }
  async function digest(bytes) {
    if (!window.crypto?.subtle) throw Error('HTTPS에서 아카이브를 열어 주세요.');
    const buffer = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, '0')).join('');
  }
  function register(source, index, hash) {
    catalogs.set(source, { index, hash, rows: S.entries(index, source) });
    if (source === 'registry') {
      options(country, [...index.countries.values()].map(c => [c.id, label(c)]));
      fileInfo.textContent = (local ? '보관 자료' : '공개 자료') + ' · ' + index.archive.revision + ' · SHA-256 ' + hash;
      renderLots();
    }
    renderConnectionDetails();
  }
  async function readPublic(file, signal) {
    const url = new URL('./farms/data/' + file, location.href);
    if (!['https:', 'http:'].includes(url.protocol) || url.origin !== location.origin) throw Error('온라인 평가 화면에서 열어 주세요.');
    const response = await fetch(url, { credentials: 'omit', mode: 'same-origin', redirect: 'error', cache: 'no-store', signal });
    if (!response.ok || !response.body) throw Error('공개 자료에 연결하지 못했습니다.');
    if (Number(response.headers.get('content-length')) > A.MAX_BYTES) throw Error('공개 아카이브가 너무 큽니다.');
    const reader = response.body.getReader(), chunks = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > A.MAX_BYTES) { await reader.cancel(); throw Error('공개 아카이브가 너무 큽니다.'); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.byteLength; }
    return bytes;
  }
  const decode = bytes => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  async function loadOnline(requested = null) {
    resetCatalogs();
    linked = requested;
    const request = ticket, active = new AbortController();
    controller = active;
    busy = true;
    status.textContent = '';
    count.textContent = '농장을 불러오는 중입니다…';
    const timeout = setTimeout(() => active.abort(), 15000);
    await Promise.all([['registry', 'archive.json'], ['coe', 'coe-results.json']].map(async ([source, file]) => {
      try {
        const bytes = await readPublic(file, active.signal);
        if (request !== ticket) return;
        const hash = await digest(bytes);
        if (request !== ticket) return;
        const raw = decode(bytes);
        register(source, source === 'registry' ? A.parse(raw) : S.coeIndex(JSON.parse(raw)), hash);
      } catch (error) {
        if (request !== ticket) return;
        failed.push(source === 'registry' ? '농장' : 'COE 로트');
        if (!window.crypto?.subtle || location.protocol === 'file:') problem.textContent = error.message;
      }
      if (request === ticket) {
        renderResults();
        // A slow secondary catalog must not hold up a specific archive link.
        if (linked?.source === source && catalogs.has(source)) choose(linked, true);
      }
    }));
    clearTimeout(timeout);
    if (request !== ticket) return;
    controller = null;
    busy = false;
    retry.hidden = !failed.length;
    if (failed.length && !problem.textContent) problem.textContent = failed.join('·') + ' 자료를 불러오지 못했습니다. 연결을 확인하세요.';
    renderResults();
  }
  function ensureCatalogs() {
    if (!busy && !catalogs.size && !failed.length) loadOnline();
  }
  async function loadFile(file) {
    if (!file) return;
    resetCatalogs();
    const request = ticket;
    finishLink();
    busy = local = true;
    try {
      if (!Number.isFinite(file.size) || file.size > A.MAX_BYTES) throw Error('8MiB 이하의 아카이브를 선택하세요.');
      const bytes = await file.arrayBuffer();
      if (request !== ticket) return;
      if (bytes.byteLength > A.MAX_BYTES) throw Error('아카이브가 8MiB를 넘습니다.');
      const index = A.parse(decode(bytes));
      const hash = await digest(bytes);
      if (request !== ticket) return;
      register('registry', index, hash);
      if (index.archive.coe_results) register('coe', S.coeIndex(index.archive.coe_results), hash);
      status.textContent = '보관한 자료에서 검색합니다. 공개 자료로 돌아가려면 다시 불러오세요.';
    } catch (error) {
      if (request !== ticket) return;
      catalogs.clear(); resetSelections(); renderLots(); fileInfo.textContent = '';
      problem.textContent = '보관 자료를 읽지 못했습니다. ' + error.message;
    } finally {
      if (request === ticket) { busy = false; retry.hidden = false; renderResults(); }
    }
  }
  advanced.addEventListener('toggle', () => { if (advanced.open) ensureCatalogs(); });
  fileInput.addEventListener('change', () => loadFile(fileInput.files?.[0]));

  function renderResults() {
    const query = search.value.trim();
    const active = results.contains(document.activeElement) ? document.activeElement : null;
    results.replaceChildren();
    hint.hidden = !query;
    hint.textContent = local ? '보관 자료는 확인 후 참고용으로만 연결합니다.' :
      '농장을 선택하면 빈칸만 채웁니다. 팀 사용 시 함께 동기화됩니다.';
    if (!query) { count.textContent = busy ? '농장을 불러오는 중입니다…' : ''; return; }
    const rows = S.search([...catalogs.values()].flatMap(c => c.rows), query);
    count.textContent = rows.length ? '검색 결과 ' + rows.length + '건' : busy ? '검색 중입니다…' :
      catalogs.size ? '일치하는 결과가 없습니다. 이름만 입력해도 평가할 수 있습니다.' : '';
    if (!busy && !rows.length && query && !storedRef && !$('farmName').value) {
      const manual = button('“' + query + '” 이름만 사용', 'archiveUseName', () => {
        try {
          const data = P0Production.currentDraft().sample.sampleData;
          if (data.farmName || data.archive_reference || data.record_identity?.confirmed_context) throw Error('기존 농장과 로트 정보를 유지했습니다.');
          $('farmName').value = query;
          $('farmName').dispatchEvent(new Event('input', { bubbles: true }));
          search.value = ''; renderResults();
          status.textContent = query + ' · 농장명만 입력했습니다. 아카이브 연결은 없습니다.';
          search.focus();
        } catch (e) { status.textContent = e.message; }
      });
      results.append(manual);
    }
    for (const row of rows.slice(0, resultLimit)) {
      const b = button(undefined, undefined, () => choose(row));
      b.className = 'archive-result';
      b.dataset.farmId = row.farmId;
      if (row.lotId) b.dataset.lotId = row.lotId;
      const title = node('strong', row.label);
      const kind = node('span', row.type);
      kind.className = 'archive-kind';
      const info = node('small', row.detail);
      b.append(title, kind, info);
      results.append(b);
    }
    if (rows.length > resultLimit) {
      const more = button('결과 더 보기', 'archiveMore', () => {
        const firstNew = resultLimit;
        resultLimit += 12;
        renderResults();
        results.children[firstNew]?.focus();
      });
      results.append(more);
    }
    if (active) {
      const next = Array.from(results.children).find(b => active.id ? active.id === b.id :
        b.dataset.farmId === active.dataset.farmId && b.dataset.lotId === active.dataset.lotId);
      next?.focus();
    }
  }
  search.addEventListener('focus', ensureCatalogs);
  search.addEventListener('input', () => {
    clearPreview(); finishLink(); status.textContent = ''; resultLimit = 8; results.scrollTop = 0;
    ensureCatalogs(); renderResults();
  });
  search.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229) return;
    if (['Enter', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      results.querySelector('button')?.focus();
    }
  });
  results.addEventListener('keydown', event => {
    if (!['ArrowUp', 'ArrowDown', 'Escape'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Escape') search.focus();
    if (event.key === 'ArrowUp') (event.target.previousElementSibling || search).focus();
    if (event.key === 'ArrowDown') event.target.nextElementSibling?.focus();
  });

  function caution(ref) {
    return ref.warnings.find(w => w.startsWith('생산자·')) || ref.warnings.find(w => w.startsWith('잠정')) ||
      ref.warnings.find(w => w.startsWith('확인 필요'));
  }
  function choose(row, review = false) {
    if (row !== initialLink && initialLink) finishLink();
    clearPreview(); linked = null;
    try {
      const source = catalogs.get(row.source);
      if (!source) throw Error('자료를 다시 불러오세요.');
      const { index, hash } = source, entry = index.farms.get(row.farmId);
      if (!entry || (row.lotId && index.lots.get(row.lotId)?.farm_id !== row.farmId)) {
        throw Error('농장과 로트가 일치하지 않습니다. 다시 검색하세요.');
      }
      const prepared = A.prepare(index, { farmId: row.farmId, lotId: row.lotId,
        archiveSha256: hash, referencedAt: new Date().toISOString() });
      // Re-selecting a saved reference can fill previously empty fields
      // without adding a duplicate history entry.
      const same = A.sameReference(storedRef, prepared);
      const reference = same ? storedRef : prepared;
      // Local JSON is reference-only. URLs preselect but cannot modify a record.
      pending = P0Production.prepareArchiveReference(reference, local ? null : entry);
      if (same && !pending.changes.length && !Object.keys(pending.fields).length) {
        clearPreview(); finishLink(); finder.hidden = true;
        status.textContent = '이미 연결된 항목입니다.';
        return;
      }
      if (!review && !local && !pending.conflicts.length) { applyPending(); return; }
      const ref = pending.reference;
      target.textContent = [S.farmLabel(ref.farm), ref.country.name_ko || ref.country.name, ref.selected_lot?.label].filter(Boolean).join(' · ');
      const conflict = pending.conflicts.length > 0;
      const values = [...new Set(Object.values(pending.fields))].join(' · ');
      for (const { key, label, before, value } of pending.changes) {
        const line = node('label'), check = node('input');
        check.type = 'checkbox'; check.value = key;
        line.append(check, node('span', label + ' · ' + (before || '빈칸') + ' → ' + value));
        changes.append(line);
      }
      notice.textContent = (conflict ? pending.conflicts.join('·') + ' 정보가 다릅니다. ' + (pending.changes.length ? '바꿀 항목만 선택하세요.' : '기존 입력을 유지합니다.') :
        values ? '빈칸에 추가할 정보 · ' + values : '기존 입력은 유지하고 참조만 연결합니다.') +
        ' 대상은 ‘' + pending.sampleTitle + '’입니다. 팀 사용 시 함께 동기화됩니다.';
      if (caution(ref)) notice.append(node('small', caution(ref)));
      applyBtn.textContent = conflict ? '기존 값 유지하고 참조만 연결' : '현재 샘플에 연결';
      renderReference(referenceBody, ref, 'archivePreviewText');
      backupURL = URL.createObjectURL(new Blob([pending.before], { type: 'application/json;charset=utf-8' }));
      beforeLink.href = backupURL;
      beforeLink.download = 'before-archive-reference.json';
      preview.hidden = false;
      applyBtn.disabled = false;
      finder.hidden = true;
      status.textContent = '';
      applyBtn.focus({ preventScroll: true });
      panel.scrollIntoView({ block: 'nearest' });
    } catch (error) {
      clearPreview();
      status.textContent = '연결하지 않았습니다. ' + error.message;
      status.scrollIntoView({ block: 'nearest' });
    }
  }
  function applyPending() {
    if (!pending) return;
    const { token, fields } = pending;
    const selected = Array.from(changes.querySelectorAll(':checked'), check => check.value);
    const approved = pending.changes.filter(c => selected.includes(c.key));
    try {
      P0Production.applyArchiveReference(token, selected);
      finishLink();
      clearPreview();
      search.value = '';
      advanced.open = false;
      finder.hidden = true;
      renderResults();
      renderStored();
      status.textContent = approved.length ? '변경한 항목 · ' + approved.map(c => c.label).join(' · ') :
        Object.keys(fields).length ? '연결하고 빈칸을 채웠습니다.' : '기존 입력을 유지하고 연결했습니다.';
      current.querySelector('button')?.focus({ preventScroll: true });
      panel.scrollIntoView({ block: 'nearest' });
    } catch (error) {
      clearPreview();
      finder.hidden = false;
      status.textContent = '연결하지 않았습니다. ' + error.message;
      status.scrollIntoView({ block: 'nearest' });
    }
  }

  // Offer exact lots only for the selected record, never on the basis of a name.
  function renderLots() {
    $('archiveLotPicker')?.remove();
    const source = catalogs.get('registry');
    if (!source || !storedRef || storedRef.archive.id !== source.index.archive.archive_id ||
        storedRef.archive.sha256 !== source.hash) return;
    const available = [...source.index.lots.values()].filter(l => l.farm_id === storedRef.farm.id);
    if (!available.length) return;
    const picker = node('details', undefined, 'archiveLotPicker');
    picker.append(node('summary', '로트 선택 (' + available.length + '건) · 선택 사항'));
    for (const l of available) {
      const b = button(lotLabel(l, source.index), undefined, () => choose({ source: 'registry', farmId: l.farm_id, lotId: l.id }));
      b.dataset.lotId = l.id;
      b.disabled = l.id === storedRef.selected_lot?.id;
      picker.append(b);
    }
    current.append(picker);
  }
 function renderReference(container,ref,rawId){
  const summary=node('div');summary.className='archive-reference-summary';container.append(summary);
  function row(title,value){const p=node('p');p.append(node('strong',title+' · '),node('span',String(value)));summary.append(p);}
  row('국가',label(ref.country));
  if(!ref.region_paths.length)row('지역 경로','대: 미확인 → 중: 미확인 → 소: 미확인');
  ref.region_paths.forEach((path,i)=>{const known=['large','middle','small'].map((key,j)=>['대','중','소'][j]+': '+(path.levels[key]?label(path.levels[key]):'미확인')).join(' → '),unknown=path.chain.filter(r=>r.browse_level===null).map(r=>label(r)+(r.native_level?' ('+r.native_level+')':''));row('지역 경로 '+(i+1),known+(unknown.length?' · 단계 미확인 원문: '+unknown.join(' → '):''));});
  row('등록 대상',label(ref.farm)+' · ID: '+ref.farm.id);
  const selectedLot=ref.selected_lot;
  row('선택 로트',selectedLot?(selectedLot.label||selectedLot.id)+' · ID: '+selectedLot.id:'선택한 로트 없음');
  if(selectedLot){row('품종',selectedLot.variety||'미확인');row('가공방식',selectedLot.process||'미확인');}
  row('크롭 연도',selectedLot?.crop_year??'미확인');row('대회 연도',selectedLot?.competition_year??'미확인');row('판매 연도',selectedLot?.sale_year??'미확인');
  if(!selectedLot)row('수상','선택한 수상 로트 없음 · 농장 수상은 현재 평가에 자동 상속하지 않습니다.');
  else if(!ref.linked_awards.length)row('수상','이 선택 로트에 정확히 연결된 수상 없음 · 다른 로트나 농장의 수상을 자동 상속하지 않습니다.');
  ref.linked_awards.forEach(award=>row('정확히 연결된 수상',award.event+' · 수상 대회 연도: '+award.event_year+' · 로트 ID: '+award.lot_id+(award.category?' · 부문: '+award.category:'')+(award.rank!==null?' · 순위: '+award.rank:'')+(award.score!==null?' · 원점수: '+award.score:'')));
  row('SHA-256',ref.archive.sha256);row('아카이브 판본',ref.archive.id+' · '+ref.archive.revision);row('참조 시각',ref.referenced_at);
  if(!ref.sources.length)row('공개 출처','이 참조 사본에 포함된 공개 출처 없음');
  ref.sources.forEach((source,i)=>{row('출처 '+(i+1),(source.title||'제목 미기록')+' · ID: '+source.id+' · 판본: '+(source.revision??'미기록'));row('출처 URL',source.url);});
  ref.warnings.forEach(warning=>row('참조 주의',warning));
  summary.append(node('p','읽을 당시 판본의 참조 사본입니다. 현재 커피의 사실 여부나 출처 진위를 보증하지 않습니다.'));
  const detail=node('details');detail.append(node('summary','전체 참조 데이터 보기'),node('pre',JSON.stringify(ref,null,2),rawId));container.append(detail);
 }
  function renderConnectionDetails() {
    const detail = $('archiveConnectedDetails');
    if (!storedRef || !detail) return;
    const ref = storedRef;
    const source = [...catalogs.values()].find(c => c.hash === ref.archive.sha256 && c.index.archive.archive_id === ref.archive.id);
    const match = source?.rows.find(r => r.farmId === ref.farm.id &&
      source.index.farms.get(r.farmId)?.name === ref.farm.name && source.index.farms.get(r.farmId)?.country_id === ref.farm.country_id);
    // Enrich only when catalog and saved digest match. Older or offline
    // references must remain readable from their original snapshots alone.
    const areas = ref.region_paths.map(p => p.chain.map(r => r.name_ko || r.name).join(' / '));
    const where = [ref.country.name_ko || ref.country.name, ...areas].filter(Boolean).join(' · ');
    const lot = ref.selected_lot;
    detail.textContent = [!lot && match ? match.detail : where, lot?.label, lot?.variety, lot?.process].filter(Boolean).join(' · ');
  }
  function renderStored() {
    try {
      const state = P0Production.historySnapshot();
      const key = JSON.stringify([state.loadedUser, state.accountScope, state.currentSessionId, state.currentSampleId]);
      const data = state.sessions.find(s => s.id === state.currentSessionId)?.samples.find(s => s.id === state.currentSampleId)?.sampleData;
      const changed = key !== sampleKey;
      if (changed) {
        sampleKey = key; clearPreview(); search.value = ''; status.textContent = '';
        advanced.open = stored.open = false;
        renderResults();
      }
      if (!changed && JSON.stringify(storedRef) === JSON.stringify(data?.archive_reference || null)) return;
      current.replaceChildren(); storedBody.replaceChildren();
      A.validateRecord(data);
      storedRef = data.archive_reference || null;
      stored.hidden = current.hidden = !storedRef;
      finder.hidden = !!storedRef;
      if (!storedRef) return;
      const ref = storedRef;
      const info = node('div');
      info.append(node('strong', S.farmLabel(ref.farm)), node('small', '', 'archiveConnectedDetails'));
      if (caution(ref)) info.append(node('small', caution(ref)));
      const change = button('다른 농장 찾기', 'archiveChange', () => {
        clearPreview(); finishLink(); finder.hidden = false; status.textContent = '';
        search.focus();
      });
      current.append(info, change);
      renderConnectionDetails();
      renderLots();
      if (changed && !local && !initialLink && ref.archive.id !== 'noel-coe-results') ensureCatalogs();
      if (data.record_identity?.status === 'copy-draft') storedBody.append(node('p', '복제 초안에 이전 참조 사본이 보존되어 있습니다.'));
      renderReference(storedBody, ref);
      for (const old of data.archive_reference_history || []) {
        const item = node('details');
        item.append(node('summary', '이전 연결 · ' + S.farmLabel(old.farm) + ' · ' + old.referenced_at));
        renderReference(item, old);
        storedBody.append(item);
      }
    } catch (error) {
      sampleKey = storedRef = null;
      current.replaceChildren(); storedBody.replaceChildren();
      stored.hidden = current.hidden = true;
      status.textContent = error.message;
    }
  }
  function invalidate(event) {
    const account = event.detail?.reason === 'account' || ['cupping:account-changed', 'cupping:auth-ready', 'storage'].includes(event.type);
    // The regular autosave can finish while the user reads a conflict.
    // P0 refreshes the guard only for the same, unchanged preview.
    if (pending && event.detail?.reason === 'saved' && event.detail.archiveToken === pending.token) return;
    if (pending) {
      clearPreview();
      finder.hidden = false;
      status.textContent = '기록이 바뀌었습니다. 연결할 농장을 다시 선택하세요.';
    }
    if (account) {
      if (local) resetCatalogs();
      search.value = ''; renderResults();
    }
    renderStored();
    if (event.type === 'cupping:auth-ready' && initialLink && catalogs.has(initialLink.source)) {
      choose(initialLink, true);
    }
  }
  for (const type of ['input', 'change']) document.addEventListener(type, e => {
    if (pending && !panel.contains(e.target)) { finishLink(); invalidate(e); }
  }, true);
  for (const type of ['cupping:history-changed', 'cupping:account-changed', 'cupping:auth-ready']) window.addEventListener(type, invalidate);
  window.addEventListener('storage', e => { if (!e.key || e.key.startsWith('noel_sca_')) invalidate(e); });
  try {
    const requested = initialLink = S.linkSelection(location.search);
    renderStored();
    if (requested) {
      finder.hidden = false;
      loadOnline(requested);
    }
  } catch (e) { renderStored(); status.textContent = e.message; finder.hidden = false; }
  window.ArchiveReferenceUI = { renderStored };
  return window.ArchiveReferenceUI;
}
