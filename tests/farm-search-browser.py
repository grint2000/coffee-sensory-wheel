"""Run against a local copy of the app. Firebase is replaced with a local test scope."""
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get('FARM_TEST_URL', 'http://127.0.0.1:8000/')
assert urlsplit(BASE).hostname in {'127.0.0.1', 'localhost', '::1'}
OUT = Path(os.environ.get('FARM_TEST_OUTPUT', '/workspace/farm-search-check'))
OUT.mkdir(parents=True, exist_ok=True)
errors, results = [], []


def passed(name):
    print('PASS', name, flush=True)
    results.append(name)


def sample(page):
    return page.evaluate('getCurrentSampleObj().sampleData')


def search(page, text, farm_id):
    page.locator('#archiveSearch').fill(text)
    option = page.locator(f'#archiveResults [data-farm-id="{farm_id}"]')
    expect(option).to_be_visible()
    return option


def centered(page, selector, filename):
    page.locator(selector).evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
    page.evaluate('document.fonts.ready')
    page.screenshot(path=str(OUT / filename))


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium', headless=True)

    def new_page(url='', mobile=False):
        context = browser.new_context(viewport={'width':390,'height':844} if mobile else {'width':1440,'height':1060},
                                      is_mobile=mobile, has_touch=mobile, service_workers='block',
                                      accept_downloads=True, timezone_id='Asia/Seoul')
        context.route('**/team.js', lambda r: r.fulfill(content_type='application/javascript',
                                                       body="window.getCuppingAccountId=()=> 'local:default';"))
        page = context.new_page()
        page.set_default_timeout(7000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(BASE+url, wait_until='networkidle')
        return page

    m = new_page(mobile=True)
    catalogs = []
    m.on('request', lambda r: catalogs.append(r.url) if '/farms/data/' in r.url else None)
    expect(m.locator('#archiveSearch')).to_be_visible()
    expect(m.locator('#archiveFileInput')).to_be_hidden()
    m.evaluate('''()=>{
        const d=getEmptySampleData();
        d.tastingNotes='개인 메모';d.lotNumber='T01';d.harvestYear='2023';d.supplierName='개인 거래처';
        d.flavorSelections.fragrance=['Fruity|Citrus Fruit|Orange'];
        d.bodyDescriptors=['smooth'];
        SCORE_FIELD_KEYS.forEach(k=>P0Model.assess(d,k,8.25));
        P0Production.replaceCurrentData(d);
    }''')
    before=sample(m)
    result=search(m,'은가차','farm-000117')
    centered(m,'#archiveReferencePanel','farm-search-mobile.png')
    result.tap()
    expect(m.locator('#archiveConnected')).to_contain_text('Ngacha Coffee Estate')
    expect(m.locator('#archivePreview')).to_be_hidden()
    expect(m.locator('#archiveConnected')).to_contain_text('확인 필요')
    assert len(catalogs)==2 and all('?' not in url for url in catalogs),catalogs
    after=sample(m)
    assert after['farmName']==after['coffeeName']=='Ngacha Coffee Estate' and after['origin']=='Kenya'
    assert after['archive_reference']['farm']['id']=='farm-000117'
    for key,value in before.items():
        if key not in ('farmName','coffeeName','origin'):
            assert after[key]==value,key
    centered(m,'#archiveReferencePanel','farm-linked-mobile.png')
    m.reload(wait_until='networkidle')
    expect(m.locator('#archiveConnected')).to_contain_text('Ngacha Coffee Estate')
    assert sample(m)==after
    passed('Mobile Korean search, immediate selection, no file, no query sent, scores/notes/identity and reload preserved')

    # Use the two real touch controls in sequence, with no intermediate prompt.
    m.locator('#mobileQuickExportBtn').tap()
    expect(m.locator('#reportPreview .sns-title')).to_have_text('Ngacha Coffee Estate')
    expect(m.locator('#reportPreview .sns-badge')).to_have_text(['오렌지','부드러운'])
    for private in ('개인 메모','개인 거래처','T01','2023','확인 필요'):
        assert private not in m.locator('#reportPreview').inner_text()
    with m.expect_download(timeout=20000) as png:
        m.locator('#reportExportimage').tap()
    png.value.save_as(OUT/'farm-sns-mobile.png')
    assert png.value.failure() is None and (OUT/'farm-sns-mobile.png').read_bytes().startswith(b'\x89PNG\r\n\x1a\n')
    m.locator('#reportClose').tap()
    passed('Mobile SNS to PNG with the linked name and saved flavor and no private fields')

    m.locator('#archiveChange').tap()
    search(m,'El Mirador','farm-000068').tap()
    expect(m.locator('#archivePreview')).to_be_visible()
    expect(m.locator('#archiveFieldChanges :checked')).to_have_count(0)
    m.locator('#archiveCancelBtn').tap()
    assert sample(m)==after
    m.locator('#archiveChange').tap()
    m.locator('#tastingNotes').fill('수정한 메모')
    search(m,'El Mirador','farm-000068').tap()
    m.locator('#archiveFieldChanges input[value="farmName"]').check()
    m.locator('#archiveFieldChanges input[value="origin"]').check()
    m.wait_for_function('!P0Production.getState().dirty')
    expect(m.locator('#archiveFieldChanges :checked')).to_have_count(2)
    centered(m,'#archivePreview','farm-conflict-mobile.png')
    m.locator('#archiveApplyBtn').tap()
    updated=sample(m)
    assert updated['farmName']=='El Mirador' and updated['origin']=='Peru'
    assert updated['coffeeName']=='Ngacha Coffee Estate' and updated['tastingNotes']=='수정한 메모'
    assert updated['archive_reference_history']==[after['archive_reference']]
    assert updated['scoreOverall']==8.25 and updated['lotNumber']=='T01'
    assert updated['archive_reference']['linked_awards']==[]
    m.locator('#archiveLotPicker summary').tap()
    m.locator('#archiveLotPicker [data-lot-id="lot-000072"]').tap()
    lot=sample(m)
    assert lot['process']=='Washed' and lot['variety']=='Caturra, Bourbon, Geisha'
    assert lot['harvestYear']=='2023' and lot['scoreOverall']==8.25
    assert lot['archive_reference']['linked_awards'][0]['lot_id']=='lot-000072'
    assert lot['archive_reference']['selected_lot']['competition_year']==2024
    assert len(lot['archive_reference_history'])==2
    m.reload(wait_until='networkidle')
    assert sample(m)==lot
    passed('Cancel, conflict preview surviving autosave, explicit individual changes, exact lot and history retained on reload')
    m.context.close()

    p = new_page()
    result = search(p,'El Mirador','farm-000068')
    expect(result).to_contain_text('Miguel Padilla Chinguel')
    expect(result).to_contain_text('Cajamarca')
    centered(p,'#archiveReferencePanel','farm-search-desktop.png')
    p.locator('#archiveSearch').fill('Kukurucho')
    p.locator('#archiveSearch').press('ArrowDown')
    expect(p.locator('#archiveResults [data-farm-id="farm-000054"]')).to_be_focused()
    p.keyboard.press('Enter')
    expect(p.locator('#archiveConnected')).to_contain_text('잠정')
    expect(p.locator('#archiveLotPicker [data-lot-id]')).to_have_count(2)
    assert not sample(p)['variety'] and not sample(p)['process']
    p.locator('#archiveLotPicker summary').click()
    p.locator('#archiveLotPicker [data-lot-id="lot-000061"]').click()
    assert sample(p)['variety']=='Geisha' and sample(p)['process']=='Natural'
    assert not sample(p)['harvestYear']
    passed('Desktop disambiguation, keyboard selection, provisional registration and optional lot')
    p.locator('#archiveChange').click()
    search(p,'로스마','farm-000001').click()
    expect(p.locator('#archivePreview')).to_be_visible()
    p.locator('#coffeeName').fill('직접 입력')
    expect(p.locator('#archivePreview')).to_be_hidden()
    assert sample(p)['archive_reference']['farm']['id']=='farm-000054'
    p.evaluate('P0Production.replaceCurrentData(getEmptySampleData())')
    search(p,'Kamavindi','farm-000116').click()
    expect(p.locator('#archiveConnected')).to_contain_text('생산자·운영사·수출사')
    assert not sample(p)['farmName'] and not sample(p)['coffeeName'] and not sample(p)['supplierName']
    passed('Changed input invalidates stale preview, company remains reference-only')
    p.evaluate('P0Production.replaceCurrentData(getEmptySampleData())')
    p.locator('#archiveSearch').fill('테스트 미등록 농장 137')
    p.locator('#archiveUseName').click()
    expect(p.locator('#farmName')).to_have_value('테스트 미등록 농장 137')
    p.evaluate('P0Production.saveExplicit()')
    assert sample(p)['farmName']=='테스트 미등록 농장 137' and 'archive_reference' not in sample(p)
    passed('No match uses the typed name without claiming a verified farm')
    p.context.close()
    p=new_page('farms/')
    p.locator('#search').fill('은가차')
    expect(p.locator('#farmDetail h1')).to_have_text('Ngacha Coffee Estate')
    centered(p,'#farmDetail .evaluate-link','archive-detail.png')
    p.locator('#farmDetail a[href*="archiveFarm"]').first.click()
    expect(p.locator('#archivePreview')).to_be_visible()
    assert 'archive_reference' not in sample(p)
    p.evaluate("""()=>{P0Production.accountChanged();window.dispatchEvent(new CustomEvent('cupping:auth-ready'))}""")
    expect(p.locator('#archivePreview')).to_be_visible()
    assert 'archive_reference' not in sample(p)
    p.locator('#archiveApplyBtn').click()
    expect(p.locator('#farmName')).to_have_value('Ngacha Coffee Estate')
    assert 'archiveFarm' not in p.url
    assert sample(p)['archive_reference']['farm']['id']=='farm-000117'
    p.goto(BASE+'?archiveFarm=farm-000021&archiveLot=lot-000071#archiveReferencePanel',wait_until='networkidle')
    expect(p.locator('#archiveStatus')).to_contain_text('일치하지 않습니다')
    assert sample(p)['archive_reference']['farm']['id']=='farm-000117'
    passed('Archive deep link proposes a choice after auth, cannot edit without action and rejects mismatched IDs')
    snapshot=sample(p)['archive_reference']
    p.evaluate('''()=>{
        const d=getCurrentSampleObj().sampleData;
        P0Production.replaceCurrentData({...d,coffeeName:'',origin:'',farmName:''});
    }''')
    p.locator('#archiveChange').click()
    search(p,'은가차','farm-000117').click()
    assert sample(p)['farmName']=='Ngacha Coffee Estate' and sample(p)['origin']=='Kenya'
    assert sample(p)['archive_reference']==snapshot and not sample(p).get('archive_reference_history')
    passed('Re-selecting an old reference fills blanks without duplicating the stored snapshot')
    p.context.close()

    p=new_page('farms/')
    p.locator('[data-view="coe"]').click()
    p.locator('[data-coe-query]').fill('Sitio Vargem Alegre')
    row=p.locator('[data-coe-lot="BR-2026-washedhoney-1"]')
    row.locator('.coe-profile summary').click()
    row.locator('a[href*="archiveCoeLot"]').click()
    expect(p.locator('#archivePreview')).to_be_visible()
    expect(p.locator('#archivePreviewTarget')).to_contain_text('Sitio Vargem Alegre')
    p.locator('#archiveCancelBtn').click()
    p.reload(wait_until='networkidle')
    expect(p.locator('#archivePreview')).to_be_hidden()
    assert 'archive_reference' not in sample(p)
    assert 'archiveCoeLot' not in p.url
    passed('COE catalog link shows the correct lot, cancel does not reappear on reload')
    p.context.close()

    p=new_page()
    p.route('**/farms/data/archive.json',lambda r:r.fulfill(status=503,body='unavailable'))
    choose=search(p,'Sitio Vargem Alegre','coe-entry-BR-2026-washedhoney-1')
    expect(p.locator('#archiveLoadError')).to_contain_text('농장')
    choose.click()
    d=sample(p)
    assert d['farmName']=='Sitio Vargem Alegre' and d['origin']=='Brazil' and d['variety']=='Geisha'
    assert not d['harvestYear'] and not d['lotNumber'] and not d['process']
    assert d['archive_reference']['archive']['id']=='noel-coe-results'
    assert d['archive_reference']['selected_lot']['id']=='BR-2026-washedhoney-1'
    assert d['archive_reference']['linked_awards']==[]
    assert d['scoreOverall'] is None
    p.reload(wait_until='networkidle')
    assert d==sample(p)
    passed('Independent COE lot search works when the registry is unavailable')
    p.context.close()

    p=new_page('farms/')
    p.locator('#exportButton').click()
    with p.expect_download() as download:
        p.locator('#downloadJson').click()
    filename=OUT/'optional-archive.json'
    download.value.save_as(filename)
    assert filename.stat().st_size <= 8*1024*1024
    p.goto(BASE,wait_until='networkidle')
    p.route('**/farms/data/*.json',lambda r:r.abort())
    p.locator('#archiveSearch').fill('로스마')
    expect(p.locator('#archiveOnlineBtn')).to_be_visible()
    expect(p.locator('#archiveLoadError')).to_contain_text('불러오지 못했습니다')
    p.unroute('**/farms/data/*.json')
    p.locator('#archiveOnlineBtn').click()
    expect(p.locator('#archiveResults [data-farm-id="farm-000001"]')).to_be_visible()
    p.locator('#archiveOptions summary').click()
    p.locator('#archiveFileInput').set_input_files(filename)
    expect(p.locator('#archiveFileInfo')).to_contain_text('보관 자료')
    search(p,'로스마','farm-000001').click()
    expect(p.locator('#archivePreview')).to_be_visible()
    assert 'archive_reference' not in sample(p)
    p.locator('#archiveApplyBtn').click()
    assert sample(p)['archive_reference']['farm']['id']=='farm-000001'
    assert not sample(p)['farmName'] and not sample(p)['coffeeName']
    passed('Network retry and optional manual archive read using the current export ('+str(filename.stat().st_size)+' bytes)')
    p.context.close()
    p=new_page()
    p.locator('#coffeeName').fill('이름을 유지')
    p.locator('#tastingNotes').fill('저장한 메모')
    # Commit the textarea's native change-on-blur event before taking the baseline.
    p.locator('#tastingNotes').blur()
    assert p.evaluate('P0Production.saveExplicit()')
    assert not p.evaluate('P0Production.getState().dirty')
    storage_before=p.evaluate("localStorage.getItem('noel_sca_sessions_default')")
    orig=sample(p)
    p.evaluate('''() => {
        const original=Storage.prototype.setItem;
        Storage.prototype.setItem = function(k,v) {
          if (k.startsWith('noel_sca_samples2_') && v.includes('archive_reference')) throw new DOMException('Quota','QuotaExceededError');
          return original.call(this,k,v);
        };
    }''')
    search(p,'은가차','farm-000117').click()
    expect(p.locator('#archiveStatus')).to_contain_text('연결하지 않았습니다')
    assert sample(p)==orig
    assert p.evaluate("localStorage.getItem('noel_sca_sessions_default')")==storage_before
    p.reload(wait_until='networkidle')
    assert sample(p)==orig
    passed('A simulated quota failure leaves form and stored evaluation unchanged')
    p.locator('#identityFarmId').evaluate('''e=>{e.closest("details").open=true}''')
    p.locator('#identityFarmId').fill('unconfirmed-draft')
    search(p,'은가차','farm-000117').click()
    expect(p.locator('#identityFarmId')).to_have_value('unconfirmed-draft')
    assert not sample(p)['record_identity']['farm_id']
    assert sample(p)['coffeeName']=='이름을 유지'
    saved = sample(p)
    p.evaluate('P0Production.appendEvaluation(getEmptySampleData(),"두 번째")')
    expect(p.locator('#archiveConnected')).to_be_hidden()
    assert 'archive_reference' not in sample(p)
    p.evaluate('loadSample(samples[1].id)')
    expect(p.locator('#archiveConnected')).to_contain_text('Ngacha Coffee Estate')
    assert sample(p)==saved
    passed('Unconfirmed identity inputs survive linking, and a different sample does not inherit the farm')
    p.context.close()
    assert not errors,errors
    (OUT/'farm-results.json').write_text(json.dumps({'checks':results,'errors':errors},ensure_ascii=False,indent=2))
    browser.close()
