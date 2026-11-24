"""Build the verified 2024–2026 COE snapshot from the ACE country/year result pages.

Usage: python scripts/import-coe-results.py CACHE_DIRECTORY (requires lxml).
The cache contains index.html and {ISO}-{YEAR}.html from the official URLs.
"""
import argparse
import json
import re
import unicodedata
from datetime import date, datetime
from pathlib import Path
from urllib.parse import urlsplit
from lxml import html

CODES = dict(zip("brazil costa-rica el-salvador ethiopia guatemala honduras indonesia mexico nicaragua peru taiwan thailand".split(), "BR CR SV ET GT HN ID MX NI PE TW TH".split()))
AS_OF = date(2026, 11, 24)
INDEX = "https://allianceforcoffeeexcellence.org/competition-auction-results/"
OUTPUT = Path(__file__).resolve().parents[1] / "farms/data/coe-results.json"


def clean(node):
    return " ".join(node.text_content().split())


def norm(value):
    return "".join(c for c in unicodedata.normalize("NFKD", value.lower()) if c.isalnum())


def number(raw):
    if not raw:
        return None
    val = re.sub(r"(?:/lb|lbs?|kg|[$\s])", "", raw, flags=re.I)
    if not re.fullmatch(r"\d[\d.,]*", val):
        raise ValueError(f"Unexpected numeric field {raw!r}")
    if "," in val and "." in val:
        decimal = "," if val.rindex(",") > val.rindex(".") else "."
        val = val.replace("." if decimal == "," else ",", "").replace(",", ".")
    elif raw.lower().endswith(("lb","lbs")) and re.fullmatch(r"\d{1,3}(?:,\d{3})+", val):
        val = val.replace(",", "")
    elif "," in val:
        val = val.replace(",", ".")
    return float(val)


def field(header):
    h = header.strip().lower()
    if h in ("rank", "lot"): return "lot"
    if h.startswith("farmer"): return "producer"
    if h.startswith("farm"): return "farm"
    if h.startswith(("weight", "estimated weight", "weigth", "wight")): return "weight"
    if h in ("process", "natural"): return "process"
    if h.startswith("variet"): return "variety"
    if h in ("score", "region"): return h
    if "bid" in h or "price per" in h: return "price"
    if "total" in h: return "total"
    if h in ("company name", "business name", "buyer", "winner", "winner details"): return "buyer"
    if "altitude" in h: return "elevation_m"
    raise ValueError(f"Unknown COE column {header!r}")


def rank_part(label):
    match = re.fullmatch(r"(\d+)([a-c]?)[.☘️🍀\s]*", label or "", re.I)
    if not match:
        raise ValueError(f"Invalid award lot {label!r}")
    return match[1], match[1] + match[2].upper()


def category_name(table):
    head = table.xpath("preceding-sibling::*[1] | parent::div/preceding-sibling::*[1]")
    return next((clean(node) for node in head if clean(node)), None)


def records(table):
    rows = table.xpath(".//tr")
    headers = [clean(cell) for cell in rows[0].xpath("./th|./td")]
    fields = [field(h) for h in headers]
    result = []
    for tr in rows[1:]:
        cells = tr.xpath("./td|./th")
        if len(cells) == 1 and result and result[-1].pop("_next_buyer", False):
            result[-1]["buyer"] += " / " + clean(cells[0])
            continue
        if len(cells) != len(fields):
            raise ValueError(f"Column count differs: {[clean(c) for c in cells]}")
        row = {key: clean(c) or None for key, c in zip(fields, cells)}
        if norm(row.get("farm") or "") == "totals": continue
        row["raw_lot"] = row["lot"]
        if row["lot"]: row["rank"], row["lot"] = rank_part(row["lot"])
        # A 2025 Brazilian auction cell contains a letter in the score.
        # Keep that cell verbatim; the numeric award score comes from COE Results.
        if row["score"] == "90,5o" and "price" in fields:
            row["score_text"], row["score"] = row["score"], None
        else:
            row["score"] = number(row.get("score"))
        row["profile_url"] = next((url for cell in cells for url in cell.xpath(".//a/@href")
                                   if urlsplit(url).hostname in ("farmdirectory.cupofexcellence.org","www.farmdirectory.cupofexcellence.org") and "/listing/" in url), None)
        for key in ("price","total","weight"):
            if row.get(key) is not None:
                if key == "weight":
                    header = headers[fields.index(key)].lower()
                    row["weight_unit"] = ("kg" if "kg" in header else "lb" if "lb" in header or "lb" in row[key].lower() else None)
                row[key] = number(row[key])
        if row.get("buyer") and any(c.get("rowspan") == "2" for c in cells):
            row["_next_buyer"] = True
        result.append(row)
    return result


def categories(doc, ids):
    result = {}
    for panel_id in ids:
        for table in doc.xpath(f"//div[@id='{panel_id}']//table"):
            category = category_name(table)
            if category in result: raise ValueError(f"Repeated category {category}")
            result[category] = records(table)
    return result


def match_row(au, awards):
    # Match within the competition category, including an undivided winning
    # entry which was sold as 1A and 1B. Blank auction ranks need identity evidence.
    candidates = [r for r in awards if au.get("rank") is None or r["lot"] == au["lot"] or r["lot"] == au["rank"]]
    exact = [r for r in candidates if norm(r["farm"]) == norm(au["farm"])]
    if len(exact) == 1:
        return exact[0]
    matching = [r for r in candidates if r["score"] == au["score"] and ((r["profile_url"] and r["profile_url"] == au["profile_url"]) or au.get("rank"))]
    if len(matching) != 1: raise ValueError(f"Unmatched auction row {au['lot']} {au['farm']} {au['score']}; candidates {[(r['lot'],r['farm'],r['score']) for r in candidates]}")
    return matching[0]


def event_data(cache, url, year, country):
    iso = CODES[country]
    doc = html.fromstring((cache / f"{iso}-{year}.html").read_text(encoding="utf-8-sig"))
    awards = categories(doc, ["coe-results"])
    auctions = categories(doc, ["coe-auction-results","coe-competition-results"])
    when = None
    for p in doc.xpath("//p"):
        m = re.search(r"COE Auction:\s*([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})", clean(p), re.I)
        if m and int(m[3]) == year:
            for fmt in ("%B %d %Y", "%b %d %Y"):
                try: when = datetime.strptime(" ".join(m.groups()),fmt).date(); break
                except ValueError: pass
            if when: break
    if when and when > AS_OF and auctions: raise ValueError("Results dated after the snapshot")
    links = []
    for link in doc.xpath("//a[@href]"):
        label, href = clean(link).lower(), link.get("href")
        if not href.startswith("https://") or any(k in href.lower() for k in ("national-winner","-nw-")):
            continue
        if "auction platform" in label or (country in href and str(year) in href and "/auction/" in href):
            links.append(href)
    event = dict(year=year, country=country.replace("-"," ").title(), iso2=iso, source_url=url,
                 auction_date=when.isoformat() if when else None, auction_url=links[0] if links else None,
                 status="results" if auctions else "auction_pending", lots=[])
    if (iso, year) == ("NI", 2026) and not when:
        # Country page repeats "2025". The 2026 calendar and registration agree.
        event["auction_date"] = "2026-06-25"
        event["auction_date_source_url"] = "https://allianceforcoffeeexcellence.org/product/nicaragua-2026/"
    for category, entries in awards.items():
        auction_category = "Natural + Honey" if iso=="CR" and year==2026 and category=="Honey - Natural" else category
        bidders = auctions.get(auction_category, [])
        if auctions and not bidders: raise ValueError(f"No auction category {auction_category}")
        paired = [(match_row(a, entries),a) for a in bidders]
        used = {id(r) for r,a in paired}
        paired.extend((r,{}) for r in entries if id(r) not in used)
        for r,a in paired:
            lot = a.get("lot") or r["lot"]
            record = {k:r.get(k) for k in ("farm","producer","region","score","variety","process","profile_url")}
            record.update(id=f"{iso}-{year}-{norm(category or 'coe')}-{lot}", category=category,
                          lot=lot, rank=r["rank"], weight_lb=a.get("weight") if a else r.get("weight") if r.get("weight_unit")=="lb" else None,
                          final_bid_usd_per_lb=a.get("price"), total_value_usd=a.get("total"), buyer=a.get("buyer"))
            if r.get("weight") is not None and r.get("weight_unit") == "kg": record["entry_weight_kg"] = r["weight"]
            if r.get("elevation_m"): record["elevation_m"] = r["elevation_m"]
            if "☘" in (r["raw_lot"] or "") or "☘" in (a.get("raw_lot") or ""): record["organic_marked"] = True
            if not record["profile_url"]: record["profile_url"] = a.get("profile_url")
            if a and a["farm"] != r["farm"]: record["auction_farm"] = a["farm"]
            if a and a["score"] != r["score"]: record["auction_score"] = a["score"]
            if a.get("score_text"): record["auction_score_text"] = a["score_text"]
            event["lots"].append(record)
    if not event["lots"] or len({l["id"] for l in event["lots"]}) != len(event["lots"]):
        raise ValueError(f"Missing or duplicate stable lot ID in {iso} {year}")
    if (iso, year) == ("PE", 2024):
        # The linked profiles show the opposite farm, producer and rank.
        by_lot = {row["lot"]: row for row in event["lots"]}
        a, b = by_lot["18"], by_lot["19"]
        if a["profile_url"].endswith("/19-vista-hermosa-peru-2024/") and b["profile_url"].endswith("/18-sillapata-peru-2024/"):
            a["profile_url"], b["profile_url"] = b["profile_url"], a["profile_url"]
            for row in (a, b):
                row["profile_link_note"] = "공식 입상표의 18·19위 소개 링크가 서로 바뀌어 프로필의 농장명·생산자·순위로 대조했습니다."
    return event


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("cache", type=Path)
    args = ap.parse_args()
    tree = html.fromstring((args.cache / "index.html").read_text(encoding="utf-8-sig"))
    events = []
    for a in tree.xpath("//a[@href]"):
        if clean(a) not in ("2024", "2025", "2026"): continue
        url = a.get("href"); country = urlsplit(url).path.strip("/")[:-5]
        event = event_data(args.cache, url, int(clean(a)), country)
        events.append(event)
    if len({(e["iso2"], e["year"]) for e in events}) != 31 or len(events) != 31:
        raise ValueError("Incomplete or repeated competition in the ACE result index")
    # Independent counts from the official annual tables, including A/B sales.
    counts = {year: sum(len(e["lots"]) for e in events if e["year"] == year) for year in (2024, 2025, 2026)}
    if counts != {2024: 327, 2025: 312, 2026: 302}:
        raise ValueError(f"Source lot counts changed: {counts}; review before replacing the snapshot")
    for e in events:
        for row in e["lots"]:
            price = row["final_bid_usd_per_lb"]
            if price is not None and abs(price * row["weight_lb"] - row["total_value_usd"]) > 0.011:
                raise ValueError(f"Unit price × weight disagrees with the published total: {row['id']}")
    output = dict(as_of=AS_OF.isoformat(), index_url=INDEX, events=events)
    OUTPUT.write_text(json.dumps(output, ensure_ascii=False, indent=2)+"\n", encoding="utf8")


if __name__ == "__main__":
    main()
