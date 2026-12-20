import json
import re
import urllib.request
from urllib.parse import urljoin, urlparse
from datetime import datetime, timezone
from pathlib import Path

from bs4 import BeautifulSoup

SOURCES = {
    "men": {
        "name": "Férfi NB I/A",
        "url": "https://hunbasket.hu/menetrend-teljes/ferfi/x2627/hun",
    },
    "women": {
        "name": "Női NB I/A",
        "url": "https://hunbasket.hu/menetrend-teljes/noi/x2627/whun",
    },
}

DATE_PATTERN = re.compile(r"20\d{2}\.\s*\d{1,2}\.\s*\d{1,2}\.")
TIME_PATTERN = re.compile(r"\b\d{1,2}:\d{2}\b")
SCORE_PATTERN = re.compile(r"\b(\d{1,3})\s*[-–:]\s*(\d{1,3})\b")

# Only official, match-specific Hunbasket URLs are stored.
MATCH_LINK_PATTERN = re.compile(
    r"/(?:merkozes|merkozesbeharangozo|merkozes-adatlap|merkozes-adatlapja)/", re.I
)

def official_match_link(row, status):
    """Read official Hunbasket match IDs from anchors or row click metadata."""
    candidates = []
    score_cell = row.select_one('.game-cell')
    anchors = (score_cell.select('a[href]') if score_cell else []) + row.select('a[href]')
    for anchor in anchors:
        href = (anchor.get('href') or '').strip()
        if href and not href.startswith(('#', 'javascript:', 'mailto:')):
            candidates.append(urljoin('https://hunbasket.hu', href))

    # Hunbasket's fixture rows can be clickable via JavaScript rather than <a>.
    # Search explicit URLs and IDs in markup, but never invent an ID.
    markup = str(row)
    for match in re.finditer(r'(?:https?://(?:www\.)?hunbasket\.hu)?/(?:merkozes|merkozesbeharangozo)/x\d{4}/(?:hun|whun)(?:_plya|_ply|_plo|_cup)?/(?:hun|whun)(?:_plya|_ply|_plo|_cup)?_\d+', markup, re.I):
        candidates.append(urljoin('https://hunbasket.hu', match.group(0)))
    for match in re.finditer(r'\b(?:hun|whun)(?:_plya|_ply|_plo|_cup)?_\d{5,7}\b', markup, re.I):
        ident = match.group(0).lower()
        league = 'whun' if ident.startswith('whun') else 'hun'
        suffix = re.search(r'_(plya|ply|plo|cup)_', ident)
        folder = league + ('_' + suffix.group(1) if suffix else '')
        candidates.append(f'https://hunbasket.hu/merkozes/x2627/{folder}/{ident}')

    valid = []
    for link in candidates:
        parsed = urlparse(link)
        if (parsed.scheme == 'https' and parsed.hostname in {'hunbasket.hu', 'www.hunbasket.hu'}
                and MATCH_LINK_PATTERN.search(parsed.path)):
            valid.append(link)
    # Prefer a completed match page to a preview.
    return sorted(set(valid), key=lambda u: ('/merkozesbeharangozo/' in u, u))[0] if valid else None


def collect(competition, strict=True):
    request = urllib.request.Request(
        competition["url"],
        headers={"User-Agent": "Mozilla/5.0 BasketballDashboard/1.0"},
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        soup = BeautifulSoup(response.read(), "html.parser")

    matches = []
    counters = {"dated_rows": 0, "missing_team": 0, "missing_date": 0,
                "missing_time": 0, "missing_result": 0}
    examples = []

    for row in soup.select("table.desktop-only tbody tr"):
        date_group = row.select_one(".data-group.game-date")
        if date_group is None:
            continue
        counters["dated_rows"] += 1

        home_el = row.select_one(".home-team-name")
        away_el = row.select_one(".away-team-name")
        if home_el is None or away_el is None:
            counters["missing_team"] += 1
            continue
        home = home_el.get_text(" ", strip=True)
        away = away_el.get_text(" ", strip=True)
        if not home or not away or home == away:
            counters["missing_team"] += 1
            continue

        date_text = date_group.get_text(" ", strip=True)
        date_match = DATE_PATTERN.search(date_text)
        time_match = TIME_PATTERN.search(date_text)
        if date_match is None:
            counters["missing_date"] += 1
            if len(examples) < 3:
                examples.append({"problem": "date", "text": date_text})
            continue
        if time_match is None:
            counters["missing_time"] += 1
            if len(examples) < 3:
                examples.append({"problem": "time", "text": date_text})
            continue

        score_el = row.select_one(".game-cell")
        score_text = score_el.get_text(" ", strip=True) if score_el else ""
        score_match = SCORE_PATTERN.search(score_text)
        if score_match:
            result = f"{score_match.group(1)}–{score_match.group(2)}"
            status = "finished"
        elif "Előzetes" in score_text or not score_text or "-" in score_text:
            result = "Előzetes"
            status = "scheduled"
        else:
            counters["missing_result"] += 1
            if len(examples) < 3:
                examples.append({"problem": "result", "text": score_text})
            continue

        cells = row.find_all("td", recursive=False)
        round_text = cells[0].get_text(" ", strip=True) if cells else ""
        match_url = official_match_link(row, status)
        matches.append({
            "round": round_text,
            "home": home,
            "away": away,
            "result": result,
            "date": date_match.group(0),
            "time": time_match.group(0),
            "status": status,
            **({"url": match_url} if match_url else {}),
        })

    unique = {}
    for match in matches:
        key = (match["date"], match["home"], match["away"])
        previous = unique.get(key)
        if previous is None or (match.get("url") and not previous.get("url")):
            unique[key] = match
    matches = sorted(unique.values(), key=lambda m: (m["date"], m["time"], m["home"]))
    finished = sum(m["status"] == "finished" for m in matches)
    linked = sum(bool(m.get("url")) for m in matches)
    print(f"Official Hunbasket links found: {linked}/{len(matches)}")
    print(f"{competition['name']}: {len(matches)} matches, {finished} finished")
    print("Diagnostics:", counters)
    if examples:
        print("Rejected examples:", json.dumps(examples, ensure_ascii=False))
    if strict and (len(matches) < 20 or finished < 5):
        raise RuntimeError(
            f"Incomplete schedule for {competition['name']}: "
            f"{len(matches)} matches, {finished} finished. Existing data preserved."
        )
    return matches


# The other phases of the season (owner 2026-12-20: "we will need those later"): Hunbasket keeps one schedule page per phase – <code>_ply playoff,
# <code>_plo (men) / <code>_plya (women) play-out (the relegation round), <code>_cup Magyar Kupa. They are empty until the phase starts. Kept apart from
# "matches" (= the regular season, which standings / mini tables / the cup rules count) in the "extra" list, every game with its "phase".
PHASES = (("_ply", "playoff"), ("_plo", "playout"), ("_plya", "playout"), ("_cup", "cup"))  # play-out: men hun_plo, women whun_plya

def collect_extra(competition):
    extra = []
    for suffix, phase in PHASES:
        url = competition["url"] + suffix
        try:
            games = collect({**competition, "url": url, "name": f"{competition['name']} – {phase}"}, strict=False)
        except Exception as exc:  # a missing / changed phase page never stops the regular season
            print(f"WARNING {phase} {url}: {exc}")
            return None
        extra += [{**g, "phase": phase} for g in games]
    return sorted(extra, key=lambda m: (m["date"], m["time"], m["home"]))


def main():
    Path("data").mkdir(exist_ok=True)
    collected, extras = {}, {}
    for key, competition in SOURCES.items():
        collected[key] = collect(competition)
        extras[key] = collect_extra(competition)

    # Only write after BOTH leagues have passed validation.
    for key, competition in SOURCES.items():
        matches = collected[key]
        path = Path(f"data/{key}.json")
        if path.exists():
            old = json.loads(path.read_text(encoding="utf-8"))
            # Preserve previously verified official links if the current markup omits them.
            old_by_key = {(m.get("date"), m.get("home"), m.get("away")): m
                          for m in old.get("matches", []) if isinstance(m, dict)}
            for match in matches:
                previous = old_by_key.get((match["date"], match["home"], match["away"]))
                if previous and not match.get("url"):
                    previous_url = previous.get("url", "")
                    parsed = urlparse(previous_url)
                    if (parsed.scheme == "https" and parsed.hostname in {"hunbasket.hu", "www.hunbasket.hu"}
                            and MATCH_LINK_PATTERN.search(parsed.path)):
                        match["url"] = previous_url
            if extras.get(key) is None: extras[key] = old.get("extra", [])  # the phase pages failed: keep what was there
            if old.get("matches") == matches and old.get("extra", []) == (extras.get(key) or []):
                print(f"{key}: unchanged ({len(matches)} matches)")
                continue
        output = {
            "competition": competition["name"],
            "source": competition["url"],
            "matches": matches,
            "extra": extras.get(key) or [],
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        path.write_text(json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"{key}: saved {len(matches)} matches")
        print("Sample:", json.dumps(matches[:2], ensure_ascii=False))


if __name__ == "__main__":
    main()
