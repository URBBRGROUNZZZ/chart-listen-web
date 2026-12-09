"""Refresh validated chart snapshots and index official videos for the web player."""
import json
import re
import sys
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from bs4 import BeautifulSoup

DOCS = Path(__file__).resolve().parents[1] / "docs"


def read(name):
    return json.loads((DOCS / (name + ".json")).read_text())


def save(name, data):
    (DOCS / (name + ".json")).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")


def fetch(url):
    request = Request(url, headers={"User-Agent": "Mozilla/5.0", "Accept-Language": "en-US,en;q=0.9"})
    with urlopen(request, timeout=12) as response:
        return response.read().decode("utf-8")


def chart(name):
    bb = name == "bb"
    url = "https://www.billboard.com/charts/hot-100/" if bb else "https://kworb.net/spotify/country/us_daily.html"
    doc = BeautifulSoup(fetch(url), "html.parser")
    songs = []
    if bb:
        date = re.search(r"Week of ([A-Z][a-z]+ \d{1,2}, \d{4})", doc.get_text(" ", strip=True))[1]
        for row in doc.select(".o-chart-results-list-row-container"):
            rank = int(row.select_one("span.c-label").get_text(strip=True))
            prev = next(s for s in row.select("span") if s.get_text(strip=True) == "LW").find_next_sibling().get_text(strip=True)
            songs.append(dict(title=row.h3.get_text(strip=True), artist=row.select_one("span.a-no-trucate").get_text(strip=True), rank=rank,
                              delta=int(prev)-rank if prev.isdigit() else 0, fresh=any(s.get_text(strip=True) == "NEW" for s in row.select("span"))))
    else:
        date = re.search(r"\d{4}/\d\d/\d\d", doc.select_one(".pagetitle").get_text())[0]
        for row in doc.select("tbody tr"):
            cells = row.select("td")
            track = row.select_one('a[href*="track/"]')
            movement = cells[1].get_text(strip=True)
            songs.append(dict(title=track.get_text(strip=True), artist=", ".join(a.get_text(strip=True) for a in row.select('a[href*="artist/"]')),
                              rank=int(cells[0].get_text(strip=True)), delta=int(movement) if re.fullmatch(r"[+-]?\d+", movement) else 0, fresh=movement == "NEW"))
    if [s["rank"] for s in songs] != list(range(1, (101 if bb else 201))) or any(not s["artist"] or not s["title"] for s in songs):
        raise ValueError("incomplete chart")
    save(name, dict(date=date, songs=songs))
    print(name, date, len(songs), flush=True)


def norm(text):
    return "".join(c for c in unicodedata.normalize("NFKD", text.casefold()) if c.isalnum())


def rank_options(items):
    def score(item):
        label = item["label"].lower()
        if re.search("伴奏|翻唱|串烧|混剪|合集|盘点|reaction|cover|remix|karaoke|教学|舞蹈|加长|降调", label):
            return -1
        return 2 if re.search("official|官方|原版", label) else 1
    return sorted((item for item in items if score(item) >= 0), key=score, reverse=True)[:3]


def renderers(data):
    if isinstance(data, list):
        for child in data:
            yield from renderers(child)
    elif isinstance(data, dict):
        if "videoRenderer" in data:
            yield data["videoRenderer"]
        else:
            for child in data.values():
                yield from renderers(child)


def find(song):
    artist, title = song
    lead = re.split(r" featuring | feat\.? | with | x | & |, ", artist, flags=re.I)[0]
    short = re.split(r"\s*\((?:feat|with)\b", title, flags=re.I)[0]
    query = urlencode({"search_query": f"{lead} {short} official music video"})
    try:
        html = fetch("https://www.youtube.com/results?" + query)
        marker = re.search(r"var ytInitialData\s*=\s*", html)
        data = json.JSONDecoder().raw_decode(html[marker.end():])[0]
        for item in renderers(data):
            label = "".join(x["text"] for x in item["title"]["runs"])
            owner = "".join(x["text"] for x in item.get("ownerText", {}).get("runs", []))
            if norm(short) not in norm(label) or norm(lead) not in norm(owner):
                continue
            if not re.fullmatch(r"[\w-]{11}", item.get("videoId", "")):
                continue
            return artist + " / " + title, dict(id=item["videoId"], label=label)
    except (OSError, KeyError, AttributeError, ValueError):
        pass
    return None


def bili_options(song):
    artist, title = song
    lead = re.split(r" featuring | feat\.? | with | x | & |, ", artist, flags=re.I)[0]
    short = re.split(r"\s*\((?:feat|with)\b", title, flags=re.I)[0]
    query = urlencode({"keyword": f"{lead} {short} MV"})
    matches = {}
    try:
        doc = BeautifulSoup(fetch("https://search.bilibili.com/all?" + query), "html.parser")
        for h in doc.select("a[href] h3[title]"):
            label = h["title"]
            bv = re.search(r"\bBV[A-Za-z0-9]{10}\b", h.find_parent("a")["href"])
            if bv and norm(short) in norm(label) and norm(lead) in norm(label):
                matches[bv[0]] = dict(id=bv[0], label=label, type="bili")
    except (ValueError, OSError):
        pass
    if matches:
        return artist + " / " + title, rank_options(matches.values())


def update_bili():
    pool_songs = [(s["artist"], s["title"]) for n in ("bb", "sp") for s in read(n)["songs"]]
    classics = read("classics")["artists"]
    ui = (DOCS / "ui.js").read_text().split("const defaults = [", 1)[1].split("];", 1)[0]
    for artist in re.findall(r'"([^"]+)"', ui):
        pool_songs.extend((artist, s[0]) for s in classics.get(artist, [])[:12])
    index = read("bili") if (DOCS / "bili.json").exists() else {}
    index = {k: ranked for k, items in index.items() if (ranked := rank_options(items))}
    pool_songs.extend(("SKAI ISYOURGOD", row["title"]) for row in read("artists").get("SKAI ISYOURGOD", []))
    todo = [song for song in dict.fromkeys(pool_songs) if " / ".join(song) not in index]
    with ThreadPoolExecutor(max_workers=3) as pool:
        for result in pool.map(bili_options, todo):
            if result and result[1]:
                index[result[0]] = result[1]
    save("bili", index)
    print("Bilibili versions for", len(index), "songs")


if __name__ == "__main__":
    failed = []
    for name in ("bb", "sp"):
        try:
            chart(name)
        except Exception as error:
            failed.append(name)
            print(name, "keeping previous snapshot:", error, flush=True)
    songs = [(s["artist"], s["title"]) for n in ("bb", "sp") for s in read(n)["songs"]]
    classics = read("classics")["artists"]
    ui = (DOCS / "ui.js").read_text().split("const defaults = [", 1)[1].split("];", 1)[0]
    for artist in re.findall(r'"([^"]+)"', ui):
        songs.extend((artist, s[0]) for s in classics.get(artist, [])[:12])
    songs.extend(("SKAI ISYOURGOD", row["title"]) for row in read("artists").get("SKAI ISYOURGOD", []))
    index = read("videos") if (DOCS / "videos.json").exists() else {}
    todo = [s for s in dict.fromkeys(songs) if " / ".join(s) not in index]
    with ThreadPoolExecutor(max_workers=4) as pool:
        for result in pool.map(find, todo):
            if result:
                index[result[0]] = result[1]
    save("videos", index)
    update_bili()
    print("Indexed", len(index), "videos", flush=True)
    if len(failed) == 2:
        sys.exit("Both chart sources failed")
