"""Read structured farm facts from the official directory linked by ACE.

Usage: python import-coe-profiles.py RESULTS_JSON --cache CACHE_DIRECTORY
Pass --prefetch-pages with a directory of official annual HTML files to warm
the cache while the results dataset is being prepared. Only URLs linked by
the final results are included in the published JSON. Requires requests.
"""
import argparse
import hashlib
import html
import json
import re
import threading
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor, as_completed
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

import requests

HOST = "farmdirectory.cupofexcellence.org"
BASE = "https://" + HOST
ROOT = Path(__file__).resolve().parents[1]
THREAD = threading.local()
FIELDS = {
    "Farm Name", "Farmer", "Altitude", "Farm Size", "Farm Area", "Region",
    "City", "Town", "Municipality", "Year", "Awards", "Score", "Rank",
    "Processing System", "Variety", "Overall", "Aroma / Flavor", "Acidity",
    "Other", "Region/Location",
}
# Short editorial accounts of a specific edition, read in its linked farm
# profile. Keys are original directory slugs (a few slugs name the wrong
# country even though the year's results, profile title and farm agree).
HISTORIES = {
    "1-fazenda-sobro-de-cima-brazil-2024-wet": "3대째 커피를 생산하는 비토르 마르셀루 케이로스 바르보사가 2018년에 인수한 농장이다.",
    "1-fazenda-agua-limpa-brazil-2025-wet": "생산자는 2011년 농업기술 교육을 마친 뒤 첫 커피나무를 심었고, 첫 수확부터 다양한 가공법을 시도했다고 설명한다.",
    "1-sitio-vargem-alegre-brazil-2026-wet": "클레베르송 다니엘 다 시우바가 가족의 커피 재배를 이어 2014년 미나스제라이스주 크리스치나에 세웠다.",
    "1-santa-teresa-el-salvador-2024-wet": "코스타리카 로스산토스에서 가족과 커피를 재배한 로헤르 우레냐 이달고는 열다섯 살에 직접 묘상을 만들며 자신의 재배를 시작했다.",
    "1-vista-paraiso-costa-rica-2025-wet": "코라손 데 헤수스 가족이 산후안 노르테 데 리바스에서 운영한다. 22ha의 토지에서 자생 수목의 그늘을 활용하며 15종이 넘는 커피 품종을 기른다.",
    "1-rio-blanco-costa-rica-2026-wet": "솔리스 코르데로 가족은 2022년 코페이 데 도타에 있는 이 농장을 인수했다. 자바·카투아이·게이샤를 재배한다.",
    "01-basha-bekele-butushabasha-ethiopia-2024": "생산자 바샤는 아버지에게 커피 재배법을 배워 동시다마 벤사에서 커피를 생산한다.",
    "1-la-reforma-y-anexos-guatemala-2024-wet": "1904년 페레스 가족이 매입한 토지에서 담배·옥수수·콩을 길렀다. 1939년 커피 재배를 시작한 뒤 후손들이 생산을 이어왔다.",
    "1-la-gran-manzana-guatemala-2025-one-of-a-kind": "알레한드로는 2015년 가족과 우에우에테낭고로 돌아왔다. 인근에 부지를 마련하고 수동 관개를 도입해 커피를 재배했다.",
    "1-las-macadamias-guatemala-2026-exotic-washed": "우에우에테낭고주 라리베르타드에 있는 12.4ha 규모의 시험 농장이다. 엘인헤르토 남쪽에서 전정과 비료, 잡초 관리 및 새 품종을 시험한다.",
    "1-la-salsa-honduras-2024": "벤하민 파스는 산비센테 엑스포츠와 함께 지역 생산자들을 해외 구매자와 연결해 왔으며 2022년에 이어 2024년에도 COE에서 우승했다.",
    "1-finca-dariela-honduras-2025-traditional": "부모의 커피 농장에서 자란 케일리 빅토리아 카르바할 보니야가 운영한다. 농장 이름 다리엘라는 생산자의 자매를 기려 지었다.",
    "1-la-cascada-honduras-2026-honduras-traditional": "에드라스 네에미아스 게바라 무뇨스는 부모의 커피 재배를 이어 2006년 독립했다. 옐로 카투아이·카투라·부르봉·아나카페 14·티피카를 기른다.",
    "1-ating-hermawan-indonesia-2026": "서자바 치위데이에서 아팅 헤르마완이 재배한 체리를 카발레리아 알루난 워싱스테이션이 가공했다. 48시간 동안 10°C 미만에서 발효하고 15일간 건조했다.",
    "1-la-perla-maxico-2024-wet": "베라크루스주 익수아칸 데 로스 레예스의 코아테펙 유역에 있다. 가족이 물려받은 토지는 2021년부터 농업 생산에 사용됐다.",
    "1-santa-cruz-mexico-2025-wet": "엘트리운포 생물권보전지역의 시에라 데 쿡스테페케스에 있다. 1956년 로페스 아길라르 가족이 세웠고 2013년 아르게요 가족이 인수해 재식재했다.",
    "1-finca-huehuetepan-mexico-2026-wet": "베라크루스주 코사우틀란 데 카르바할에 있다. 총 19ha 중 16ha에서 커피를 재배하고 3ha는 자생 참나무 숲으로 보존한다.",
    "1-los-alpes-nicaragua-2024": "카페탈레라 부에노스아이레스 그룹에 속한다. 그룹은 재배·생산·가공의 각 단계에 연구와 품질관리를 맡는 인력을 두고 있다.",
    "1-la-esperanza-nicaragua-2025": "사무엘 사발라 가족이 누에바세고비아주 디필토에서 운영하는 시험 농장이다. 전체 10ha 중 9ha에서 시드라·게이샤·치로소 등 여러 품종을 기른다.",
    "1-el-cambalache-nicaragua-2026-wet": "3대째 커피를 재배하는 아브네르 사무엘 사발라가 2016년부터 디필토의 가족 농장을 맡고 있다.",
    "1-el-mirador-peru-2024": "2021년에 조성한 농장이다. 솔 이 카페 협동조합에 참여하는 다른 생산자의 유기농장에서 종자를 받아 게이샤를 심었다.",
    "1-la-catarata-peru-2025": "생산자는 2020년 라 카스카리야의 오래된 커피밭을 임차해 게이샤 1,500주를 심었고 2023년 토지 매입을 마쳤다.",
    "1-la-bendicion-brazil-2023-wet": "엘살바도르 찰라테낭고주 라팔마의 엘이소탈 지역에 있다. 생산자는 상속받은 농장에 ‘축복’을 뜻하는 이름을 붙였다고 소개한다.",
    "1-santa-rosa-el-salvador-2025-wet": "리베라 형제가 1979년 농장을 세웠다. 소나무를 재배하던 부지에 2003년 커피를 심으며 파카마라 품종을 선택했다.",
    "1-la-esperanza-el-salvador-2026-wet": "카페 파카스는 2012년 로스 베요토스 농장에서 처음 구별한 베르나르디나 품종을 증식하며 서로 다른 농장과 미기후에서 시험해 왔다.",
    "1-coffee-de-hmong-bio-thailand-2024": "가족이 양배추를 재배하던 땅에 2012년부터 나무를 심어 그늘을 조성하고 커피를 들였다. 첫 재배 구역은 6라이였다.",
    "1-discovery-coffee-farm-thailand-2025": "해발 1,400~1,600m에서 게샤와 자바 등을 재배한다. 농장주는 커피 품종에 따라 재배 구획을 나누어 관리한다.",
    "1-coffee-de-hmong-bio-farm-thailand-2026": "2012년에 10라이(약 1.6ha)로 커피 재배를 시작했다. 농장 측은 파나마 아시엔다 라 에스메랄다에서 게이샤 종자를 들여왔다고 설명한다.",
    "24-mingyang-taiwan-2024": "자이현 주치향 스자오에서 차와 커피를 재배하는 농장이다. 2024년 첫 COE에 참가해 워시드 게이샤로 대통령상을 받았다.",
    "1-chi-tsai-liu-li-mountain-fresh-cafe-taiwan-2025": "아리산향 다방의 해발 1,200~1,300m에 자리한다. 장자룽이 운영하며 숲의 자연 수관 아래에서 커피를 기른다.",
}


def canonical(value):
    parsed = urlsplit(html.unescape(value.strip()))
    if parsed.scheme not in ("http", "https") or (parsed.hostname or "").removeprefix("www.") != HOST:
        return None
    path = parsed.path.strip("/")
    if not path.startswith("listing/") or len(path.split("/")) != 2:
        return None
    return BASE + "/" + path + "/"


def compact(value):
    return " ".join(value.split()).strip()


class ProfileParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.fragments = {}
        self.fields = {}
        self.label = None
        self.locations = []

    def handle_starttag(self, tag, attrs):
        if tag in ("area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"):
            if tag == "br":
                self.handle_data(" ")
            return
        attrs = dict(attrs)
        classes = set((attrs.get("class") or "").split())
        capture = None
        if "item-attr" in classes:
            capture = "label"
        elif "item-property" in classes:
            capture = "value"
        elif tag == "h1" and "case27-primary-text" in classes:
            capture = "title"
        elif "block-field-job_description" in classes:
            capture = "description"
        elif "map-block-address" in classes:
            capture = "address"
        self.stack.append((tag, capture))
        if capture:
            self.fragments[capture] = []

    def handle_data(self, data):
        for tag, capture in reversed(self.stack):
            if capture:
                self.fragments[capture].append(data)
                break

    def handle_endtag(self, tag):
        if not any(t == tag for t, _ in self.stack):
            return
        while self.stack:
            t, key = self.stack.pop()
            if key:
                value = compact(" ".join(self.fragments[key]))
                if key == "label":
                    self.label = value
                elif key == "value" and self.label in FIELDS and value:
                    if len(value) <= 240:
                        self.fields[self.label] = value
                elif key == "address":
                    address = compact(re.split(r"Get Directions", value, flags=re.I)[0])
                    if address and len(address) <= 150:
                        self.locations.append(address)
            if t == tag:
                break

    def result(self, url):
        title = compact(" ".join(self.fragments.get("title", [])))
        if not title or not self.fields:
            raise ValueError("No official farm profile fields")
        description = compact(" ".join(self.fragments.get("description", [])))
        if self.locations:
            self.fields["Region/Location"] = self.locations[0]
        labels = [
            ("Region/Location", "소재지"), ("Farmer", "생산자"), ("Altitude", "고도(원문 표기)"),
            ("Farm Size", "농장 규모"), ("Farm Area", "농장 면적"),
            ("Variety", "출품 품종"), ("Processing System", "출품 가공"),
        ]
        facts = [f"{label} {self.fields[key]}" for key, label in labels if self.fields.get(key)]
        summary = " · ".join(facts)
        detail = re.search(
            r"\b(?:the farm|the estate|this farm|this estate) was (?:founded|established) in ((?:18|19|20)\d{2})\b",
            description, re.I,
        )
        if detail:
            summary = f"농장 설립 {detail.group(1)}년. " + summary
        return dict(source_url=url, title=title, summary_ko=summary,
                    fields=self.fields, has_description=len(description.removeprefix("Description").strip()) > 35)


def read_profile(url, cache):
    dest = cache / (hashlib.sha256(url.encode()).hexdigest() + ".json")
    if dest.exists():
        return json.loads(dest.read_text(encoding="utf-8"))
    if not hasattr(THREAD, "client"):
        THREAD.client = requests.Session()
        THREAD.client.headers["User-Agent"] = "NoelCoffeeFarmArchive/1.0 (COE farm directory reference)"
    for attempt in range(3):
        try:
            response = THREAD.client.get(url, timeout=(10, 22))
            if response.status_code in (404, 410):
                return None
            response.raise_for_status()
            final = canonical(response.url)
            if final is None:
                return None
            parser = ProfileParser()
            parser.feed(response.content.decode("utf-8", errors="replace"))
            result = parser.result(final)
            dest.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
            return result
        except requests.RequestException:
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def annual_urls(directory):
    for page in sorted(directory.glob("*-*.html")):
        source = page.read_text(encoding="utf-8")
        for table in re.findall(r"<table\b[^>]*>.*?</table\s*>", source, re.I | re.S):
            for target in re.findall(r"""href\s*=\s*["']([^"']+)["']""", table, re.I):
                url = canonical(target)
                if url:
                    yield url


def key(value):
    value = unicodedata.normalize("NFKD", value or "").casefold()
    return "".join(c for c in value if c.isalnum() and not unicodedata.combining(c))


def matches(event, lot, profile):
    title = key(profile["title"])
    year = str(event["year"])
    fields = profile["fields"]
    years = set(re.findall(r"20\d{2}", profile["title"]))
    if year not in years:
        return False
    countries = {"BR": ("brazil", "brasil"), "CR": ("costarica",), "SV": ("elsalvador",),
                 "ET": ("ethiopia",), "GT": ("guatemala",), "HN": ("honduras",),
                 "ID": ("indonesia",), "MX": ("mexico",), "NI": ("nicaragua",),
                 "PE": ("peru",), "TW": ("taiwan",), "TH": ("thailand",)}
    named_countries = {code for code, forms in countries.items() if any(n in title for n in forms)}
    if named_countries and event["iso2"] not in named_countries:
        return False
    farm, producer = key(lot.get("farm")), key(lot.get("producer"))
    listed_farm, listed_producer = key(fields.get("Farm Name")), key(fields.get("Farmer"))
    name_agrees = bool(farm and (farm in title or farm == listed_farm))
    farmer_agrees = bool(producer and producer == listed_producer)
    # Some editions only put the rank in the heading. Requiring agreement
    # with that independent identifier handles spelling and script variations.
    heading_rank = re.match(r"^\s*#?0*(\d+)\b", profile["title"])
    same_rank = heading_rank and str(lot.get("rank")) == heading_rank.group(1)
    if (same_rank and lot["id"] == "NI-2024-coe-8" and farm == "jesusmountaincoffecompany"
            and listed_farm == "jesusmountaincoffeecompany"):
        # ACE spells coffee "coffe" on the results row; the producer name on
        # the same row is the company and the directory heading says rank 8.
        return True
    if fields.get("Year") and year not in fields["Year"] and not (same_rank and (name_agrees or farmer_agrees)):
        return False
    farm_with_brand = key(re.split(r"\s[–—]\s", lot.get("farm") or "")[0])
    plain_farm = key(re.sub(r"\b(?:Farm|Finca)\b", "", lot.get("farm") or "", flags=re.I))
    bilingual_producer = len(producer) >= 6 and producer in listed_producer
    if name_agrees:
        return True
    if not same_rank:
        return False
    return bool(farmer_agrees or bilingual_producer or
                (len(plain_farm) >= 5 and plain_farm == listed_farm) or
                (len(farm_with_brand) >= 6 and farm_with_brand == listed_farm) or
                (producer == listed_farm and listed_producer and listed_producer in title))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("results", type=Path, nargs="?")
    cli.add_argument("--cache", type=Path, required=True)
    cli.add_argument("--prefetch-pages", type=Path)
    options = cli.parse_args()
    if options.results:
        events = json.loads(options.results.read_text(encoding="utf-8"))["events"]
        urls = {url for e in events for lot in e["lots"] if (url := canonical(lot.get("profile_url") or ""))}
    elif options.prefetch_pages:
        urls = set(annual_urls(options.prefetch_pages))
    else:
        cli.error("supply the results JSON or --prefetch-pages")
    if not urls:
        raise SystemExit("The inputs contain no official profile links.")
    options.cache.mkdir(exist_ok=True, parents=True)
    print(f"Official directory URLs: {len(urls)}", flush=True)
    with ThreadPoolExecutor(max_workers=8) as pool:
        pending = {pool.submit(read_profile, url, options.cache): url for url in sorted(urls)}
        profiles = {}
        for number, future in enumerate(as_completed(pending), start=1):
            url = pending[future]
            try:
                record = future.result()
            except (requests.RequestException, ValueError) as exc:
                print(f"Could not read {url}: {type(exc).__name__}", flush=True)
                continue
            if record:
                profiles[url] = record
            if number % 60 == 0:
                print(f"{number}/{len(urls)} processed", flush=True)
    if options.results:
        matched = {}
        for event in events:
            for lot in event["lots"]:
                url = canonical(lot.get("profile_url") or "")
                if url not in profiles or not matches(event, lot, profiles[url]):
                    continue
                if url not in matched:
                    profile = profiles[url].copy()
                    profile["fields"] = profile["fields"].copy()
                    history = HISTORIES.get(url.strip("/").split("/")[-1])
                    if history and profile["has_description"]:
                        profile["summary_ko"] = history
                    # Annual results and profile heading can agree even when
                    # a separate metadata field on that same page is stale.
                    for field, expected, label in [("Year", event["year"], "연도"), ("Rank", lot["rank"], "순위")]:
                        if profile["fields"].get(field) and str(expected) != profile["fields"][field].lstrip("#"):
                            del profile["fields"][field]
                            profile["summary_ko"] += f" (공식 프로필의 {label} 항목과 결과표 표기가 다름.)"
                    profile["lot_ids"] = []
                    matched[url] = profile
                matched[url]["lot_ids"].append(lot["id"])
        output = ROOT / "farms/data/coe-profiles.json"
        payload = dict(as_of="2026-11-24", profiles=dict(sorted(matched.items())))
        output.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"{len(matched)} profiles safely linked to {sum(len(p['lot_ids']) for p in matched.values())} lots")
    print(f"{len(profiles)} profiles with verified fields", flush=True)


if __name__ == "__main__":
    main()
