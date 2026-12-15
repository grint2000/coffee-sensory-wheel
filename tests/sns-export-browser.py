"""Run against a local HTTP server: python tests/sns-export-browser.py.

Requires Playwright, Pillow and Chromium. Saves actual downloads and evidence
outside the repository in SNS_TEST_OUTPUT (default /workspace/sns-export-check).
"""
import json
import os
from pathlib import Path
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright, expect

OUT = Path(os.environ.get('SNS_TEST_OUTPUT', '/workspace/sns-export-check'))
OUT.mkdir(parents=True, exist_ok=True)
BASE = os.environ.get('SNS_TEST_URL', 'http://127.0.0.1:8000/')
results = []

with sync_playwright() as pw:
    launch = dict(executable_path='/usr/bin/chromium', headless=True)
    if os.environ.get('HTTPS_PROXY'):
        launch['proxy'] = {'server': os.environ['HTTPS_PROXY'], 'bypass': '127.0.0.1,localhost'}
    browser = pw.chromium.launch(**launch)
    context = browser.new_context(viewport={'width': 1440, 'height': 1100}, timezone_id='Asia/Seoul', accept_downloads=True, service_workers='block')
    context.route('**/team.js', lambda r: r.fulfill(content_type='application/javascript', body="window.getCuppingAccountId=()=> 'local:default';"))
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_function('window.CuppingReports && typeof html2canvas === "function"')
    page.evaluate('''() => {
      const d=getEmptySampleData();
      Object.assign(d,{coffeeName:'에티오피아 알로 무라고 아토테 내추럴',origin:'Ethiopia',process:'Natural',roastDate:'2026-09-22',roastLevel:'medium-light',acidityLevel:'Med-High',sweetnessLevel:'Med-High',bodyLevel:'Medium',bodyDescriptors:['smooth','medium','lingering'],lotNumber:'SECRET-LOT',tastingNotes:'SECRET-NOTE',supplierName:'SECRET-SUPPLIER'});
      const notes={fragrance:['딸기','블루베리','망고','파파야','멜론'],aroma:['망고','블루베리','오렌지','베르가못','복숭아','황도','딸기'],flavor:['망고','황도','오렌지','자두','라즈베리','레몬그라스','백도'],aftertaste:['베르가못','자두','복숭아']};
      for(const[phase,names]of Object.entries(notes))d.flavorSelections[phase]=names.map(name=>{const f=FLAVOR_DATA.find(f=>f[6]===name);if(!f)throw Error('Missing fixture note '+name);return f.slice(0,3).join('|');});
      P0Production.replaceCurrentData(d);
    }''')

    def review():
        page.locator('#exportSnsImgBtn' if page.viewport_size['width'] > 640 else '#mobileQuickExportBtn').click()
        expect(page.locator('#snsDialog')).to_be_visible()
        expect(page.locator('#reportExportimage')).to_have_text('PNG 저장')
        expect(page.locator('#reportExportimage')).to_be_enabled()
        expect(page.locator('#reportFieldChoices')).to_be_hidden()
        expect(page.locator('#reportFreeze')).to_have_count(0)
        expect(page.locator('#reportExportimage')).to_be_in_viewport()
        assert page.locator('#reportPreview').evaluate('e=>e.querySelector("article").getBoundingClientRect().width<=e.clientWidth+1')
        expect(page.locator('#reportPreview .sns-title')).to_have_text('에티오피아 알로 무라고 아토테 내추럴')
        expect(page.locator('#reportPreview .sns-badge')).to_have_count(28)
        assert 'SECRET' not in page.locator('#reportPreview').inner_text()
        projection = page.evaluate('CuppingReports.getProjection()')
        for field in projection['records'][0]['fields']:
            assert field['value'] in page.locator('#reportPreview').inner_text()
        return projection

    def png(name):
        with page.expect_download(timeout=30000) as event:
            page.locator('#reportExportimage').click()
        expect(page.locator('#reportExportimage')).to_be_enabled()
        event.value.save_as(OUT / name)
        assert event.value.failure() is None
        with Image.open(OUT / name) as im:
            assert im.format == 'PNG' and im.width == 1200 and im.height > 1200
            assert im.width * im.height <= 8_000_000
            pixels = im.convert('RGB').tobytes()
            for color in [(255, 151, 161), (255, 107, 107), (81, 207, 102), (51, 154, 240), (245, 245, 220)]:
                assert pixels.count(bytes(color)) > 100, (name, color)
            return im.size

    projection = review()
    (OUT / 'projection.json').write_text(json.dumps(projection,ensure_ascii=False,indent=2))
    (OUT / 'styles.json').write_text(json.dumps(page.locator('#reportPreview .sns-report').evaluate('''e=>[e,...e.querySelectorAll('.sns-title,.sns-badge')].map(x=>({tag:x.outerHTML,background:getComputedStyle(x).backgroundColor,color:getComputedStyle(x).color}))'''),ensure_ascii=False,indent=2))
    page.screenshot(path=str(OUT / 'sns-preview-desktop.png'))
    size = png('sns-desktop.png')
    results.append({'check':'Desktop SNS card and actual PNG download', 'pixels':size})
    # The general customer report still requires explicit review.
    page.keyboard.press('Escape')
    expect(page.locator('#snsDialog')).to_be_hidden()
    page.locator('#exportCurrentSessionBtn').click()
    expect(page.locator('#reportFieldChoices input:checked')).to_have_count(0)
    expect(page.locator('#reportExportjson')).to_be_disabled()
    for key in ['1.name','1.flavor-fragrance-0']:
        page.locator(f'#reportFieldChoices input[value="{key}"]').check()
    page.locator('#reportFreeze').click()
    projection = page.evaluate('CuppingReports.getProjection()')
    assert len(projection['records'][0]['fields'])==2 and 'SECRET' not in json.dumps(projection)
    page.locator('#reportExportjson').click()
    with page.expect_download() as event:
        page.locator('#reportDownload').click()
    event.value.save_as(OUT / 'report.json')
    assert json.loads((OUT / 'report.json').read_text()) == projection
    with page.expect_download() as event:
        page.locator('#reportExportexcel').click()
    event.value.save_as(OUT / 'report.xlsx')
    results.append('JSON matches frozen projection; Excel downloaded')

    page.locator('#reportClose').click()
    page.set_viewport_size({'width':390,'height':844})
    review()
    page.screenshot(path=str(OUT / 'sns-preview-mobile.png'))
    page.locator('#reportClose').click()
    page.locator('#themeToggle').click()
    review()
    page.screenshot(path=str(OUT / 'sns-preview-mobile-dark.png'))
    assert png('sns-mobile-dark.png') == size
    # Compare exact badge bounds; glyph antialiasing can differ with the viewport.
    def color_bounds(image, color):
        masks = [channel.point(lambda value, expected=value: 255 if value == expected else 0)
                 for channel, value in zip(image.convert('RGB').split(), color)]
        return ImageChops.multiply(ImageChops.multiply(masks[0], masks[1]), masks[2]).getbbox()

    with Image.open(OUT / 'sns-desktop.png') as a, Image.open(OUT / 'sns-mobile-dark.png') as b:
        for color in [(255,151,161),(112,153,218),(253,190,52),(255,107,107),(81,207,102),(51,154,240),(245,245,220),(205,133,63)]:
            assert color_bounds(a,color) == color_bounds(b,color), color
    results.append('Mobile/dark PNG matches desktop card layout and colors')

    # An unchecked note must disappear from preview and the real PNG, not just JSON.
    page.locator('#snsEditor summary').click()
    page.locator('#reportFieldChoices input[value="1.flavor-fragrance-0"]').uncheck()
    expect(page.locator('#reportExportimage')).to_be_enabled()
    expect(page.locator('#reportDownload')).to_be_hidden()
    expect(page.locator('#reportPreview .sns-badge')).to_have_count(27)
    png('sns-note-excluded.png')
    results.append('Unchecking a note invalidates old output and removes its badge')
    page.set_viewport_size({'width':1440,'height':1100})
    page.evaluate("() => { const input=document.querySelector('#coffeeName');input.value='변경된 커피';input.dispatchEvent(new Event('input',{bubbles:true})); }")
    expect(page.locator('#reportExportimage')).to_be_disabled()
    assert page.evaluate('CuppingReports.exportReport("image")') is None
    expect(page.locator('#reportDownload')).to_be_hidden()
    results.append('Changed input blocks stale output')
    page.locator('#reportClose').click()
    page.locator('#coffeeName').fill('아직 저장하지 않은 커피')
    page.locator('#exportSnsImgBtn').click()
    expect(page.locator('#reportPreview .sns-title')).to_have_text('아직 저장하지 않은 커피')
    page.wait_for_function("!P0Production.getState().dirty")
    expect(page.locator('#reportExportimage')).to_be_enabled()
    assert '아직 저장하지 않은 커피' in page.evaluate("localStorage.getItem('noel_sca_sessions_default')")
    results.append('SNS uses current input without interrupting autosave')
    page.evaluate("window.dispatchEvent(new CustomEvent('cupping:account-changed'))")
    expect(page.locator('#snsDialog')).to_be_hidden()
    assert page.evaluate('CuppingReports.getProjection()') is None
    page.evaluate('P0Production.replaceCurrentData(getEmptySampleData())')
    page.locator('#exportSnsImgBtn').click()
    expect(page.locator('#reportExportimage')).to_be_disabled()
    expect(page.locator('#reportStatus')).to_contain_text('입력')
    results.append('Account changes discard the preview and empty samples never leak the previous card')
    page.locator('#reportClose').click()
    page.locator('#coffeeName').fill('긴 이름 ' * 17)
    page.set_viewport_size({'width':320,'height':568})
    page.locator('#mobileQuickExportBtn').click()
    expect(page.locator('#reportExportimage')).to_be_in_viewport()
    assert page.locator('#snsDialog').evaluate('e=>e.scrollWidth<=e.clientWidth')
    # Repeated input and a close during capture must not export a stale image.
    accidental=[]
    page.on('download', lambda d: accidental.append(d.suggested_filename))
    page.evaluate('''() => {
        window.captureCalls=0;
        window.html2canvas=()=>new Promise(resolve=>{
          window.captureCalls++;
          window.finishCapture=()=>resolve(document.createElement("canvas"));
        });
        document.querySelector('#reportExportimage').click();
        document.querySelector('#reportExportimage').click();
    }''')
    page.wait_for_function('window.captureCalls>0')
    assert page.evaluate('window.captureCalls')==1
    page.locator('#reportClose').click()
    page.evaluate('window.finishCapture()')
    page.wait_for_function('!document.querySelector(".report-capture")')
    page.locator('#mobileQuickExportBtn').click()
    expect(page.locator('#reportDownload')).to_be_hidden()
    assert not accidental
    results.append('Repeated click starts one capture, closing during capture cancels download')
    page.evaluate('window.html2canvas=undefined')
    page.locator('#reportExportimage').click()
    expect(page.locator('#reportStatus')).to_contain_text('이미지 모듈')
    expect(page.locator('#reportDownload')).to_be_hidden()
    expect(page.locator('#reportExportimage')).to_be_enabled()
    results.append('Narrow screen, long name, no clipping or false success when the image module is missing')
    assert not errors, errors
    (OUT / 'results.json').write_text(json.dumps({'passed':results,'page_errors':errors},ensure_ascii=False,indent=2))
    print(json.dumps(results,ensure_ascii=False,indent=2))
    browser.close()
