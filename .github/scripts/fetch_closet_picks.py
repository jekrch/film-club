#!/usr/bin/env python3
"""Record which Criterion Closet visits took each film the site shows.

That is every club film, and every film a member has logged or put on a list:
those open into a details panel on their row, which shows the same strip the
film page does.

The source is closet-picks.com, a static site that scrapes criterion.com's
Closet Picks pages daily and gives every film and every visit a page of its
own. criterion.com itself refuses automated requests, so this reads the
fan site rather than the original. The film page credits it.

Output, `src/assets/closetPicks.json`:

    {
      "source": {"dateModified": "2026-11-20", "refreshedAt": "2026-12-09", "version": 1},
      "films":  {"tt0107653": {"cpId": "220", "visits": [{"id": "419"},
                                                       {"id": "1008", "via": "Essential Fellini"}]},
                 "tt0093773": null},
      "visits": {"419": {"guests": "Joanna Hogg", "date": "2018-02-27", "youtube": "d1BCAKfsoDk"}}
    }

A film maps to null when it has no page on closet-picks.com, which in practice
means Criterion never released it. That is an answer, and it is not asked again
until the next full refresh. `via` names the box set a guest took when the film
was not picked on its own. A visit is stored once however many of our films it
took, since a guest who took three of them is common.

**Cheap when nothing changed.** closet-picks.com stamps its home page with the
date of the newest visit it knows. Each run reads that one page. When the stamp
matches the one on file, only films with no entry yet are looked up (a film
added or logged since the last run). When it moved, every film's page is read again
for new visits. A visit page is fetched only for a (film, visit) pair not
already on file, because what a guest took never changes once published. So a
run that finds one new video costs the home page, the film index, one page per
matched film and the new visit's page.

Matching has no shared id to go on. closet-picks.com carries no IMDb or TMDb
id, so a film matches on its normalized title and a year within one either
way, the director's surname breaking a tie. FILM_ALIASES covers films Criterion
sells under another title. A club film's title, year and director come from
films.json; a logged or listed film's from its summary in listFilms.json, which
enrich_list_films.py writes. A film logged so recently that it has no summary
yet is left for a later run.

Runs wherever a film can be added, always after enrich_list_films.py so a new
summary is there to match on:

- deploy.yml, for a club film added on the site or a film put on a list. Also
  the full refresh when the stamp moved, since a deploy is building anyway.
- data-deploy.yml, for a newly logged film. That workflow publishes a watch log
  in half a minute without a build, so it runs this with
  CLOSET_NEW_FILMS_ONLY=1: new films are looked up, and a moved stamp is left
  for a later run rather than read as a full refresh. The file is in the
  bundle, so when a new strip turns up, data-deploy.yml starts a full deploy.
- sync-closet-picks.yml, once a week, for new Closet videos when nothing else
  has run.

Every caller allows it to fail: a closet-picks.com outage should never hold up
a deploy, and the next run retries.

When the GITHUB_OUTPUT env var is set, writes `strips_changed=true` there if any
film's strip gained, lost or changed a visit. A film newly found to have no
visits changes the file but shows nothing new, so it isn't worth a deploy.
"""

import html
import json
import os
import re
import sys
import time
import unicodedata
from datetime import date, datetime

import requests

DEFAULT_FILMS_PATH = "src/assets/films.json"
DEFAULT_WATCHED_DIR = "src/assets/watched"
DEFAULT_LISTS_PATH = "src/assets/lists.json"
DEFAULT_LIST_FILMS_PATH = "src/assets/listFilms.json"
DEFAULT_OUTPUT_PATH = "src/assets/closetPicks.json"

BASE_URL = "https://closet-picks.com"

# Bump to force a full refresh with every visit page refetched, e.g. after
# adding a field to the visit record.
VERSION = 1

# A full refresh happens at least this often even if the home page's stamp never
# moves, so a correction on closet-picks.com that adds no visit still lands.
MAX_DAYS_BETWEEN_REFRESHES = 30

# Films that Criterion sells under another title, by closet-picks.com film
# id. None would block a wrong automatic match.
FILM_ALIASES = {
    "tt0093295": "30569",  # Jane B. for Agnes V. -> Jane B. par Agnès V.
    "tt0117398": "28073",  # The Promise -> La promesse
    "tt0154683": "797",  # The Sinners of Hell -> Jigoku
}

# Polite spacing between requests. A full refresh is a hundred-odd pages at most.
REQUEST_DELAY_SECONDS = 0.3

HEADERS = {"User-Agent": "film-club closet-picks sync (static site build)"}


class FetchError(Exception):
    pass


def fetch(path):
    url = f"{BASE_URL}{path}"
    try:
        response = requests.get(url, headers=HEADERS, timeout=30)
        response.raise_for_status()
    except requests.exceptions.RequestException as e:
        raise FetchError(f"{url}: {e}") from e
    finally:
        time.sleep(REQUEST_DELAY_SECONDS)
    return response.text


# --- Parsing -----------------------------------------------------------------


def _text(fragment):
    """Visible text of an HTML fragment, entities decoded, whitespace collapsed."""
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fragment))).strip()


def parse_date_modified(home_html):
    """The `dateModified` from the home page's Dataset JSON-LD, or None."""
    for block in re.findall(r'<script type="application/ld\+json">(.*?)</script>', home_html, re.S):
        try:
            data = json.loads(block)
        except json.JSONDecodeError:
            continue
        if isinstance(data, dict) and data.get("@type") == "Dataset":
            return data.get("dateModified")
    return None


def parse_film_index(index_html):
    """Every film in the collection: [{id, title, year, directors}]."""
    films = []
    for row in re.findall(r"<tr[^>]*>.*?</tr>", index_html, re.S):
        link = re.search(r'href="/films/(\d+)/"[^>]*>([^<]+)</a>', row)
        if not link:
            continue
        year = re.search(r'class="c-year[^"]*"[^>]*>\s*(\d{4})\s*<', row)
        director_cell = re.search(r'class="c-director"[^>]*>(.*?)</td>', row, re.S)
        films.append({
            "id": link.group(1),
            "title": html.unescape(link.group(2)).strip(),
            "year": int(year.group(1)) if year else None,
            "directors": _text(director_cell.group(1)) if director_cell else "",
        })
    return films


def parse_film_page(film_html):
    """What one film page says: the visits that took it and the sets it is in.

    Returns ({visit_id: {"date", "guests"}}, {box_set_id, ...}). The visits come
    from the "Who picked it" list, which is the only place the page names them
    with an ISO date.
    """
    visits = {}
    for item in re.findall(r"<li>\s*<span class=\"who-cols__names\">(.*?)</li>", film_html, re.S):
        visit = re.search(r'href="/visits/(\d+)/">(\d{4}-\d{2}-\d{2})</a>', item)
        if not visit:
            continue
        names = re.search(r"^(.*?)</span>", item, re.S)
        visits[visit.group(1)] = {
            "date": visit.group(2),
            "guests": _text(names.group(1)) if names else "",
        }

    sets = set()
    in_sets = re.search(r'<p class="in-sets">(.*?)</p>', film_html, re.S)
    if in_sets:
        sets = set(re.findall(r'href="/boxsets/(\d+)/"', in_sets.group(1)))
    return visits, sets


def guests_from_heading(title):
    """"Joanna Hogg’s Closet Picks" -> "Joanna Hogg".

    Also "... and Todd Field’s Closet Picks", the one-off "Guillermo del Toro’s
    Mobile Closet Picks", and a repeat guest's "Bill Hader’s Closet Picks
    (2011)": the card shows the date anyway. A heading in no such shape is kept
    whole.
    """
    guests = re.sub(
        r"[’']s?\s+(?:[A-Za-z]+\s+)?Closet Picks(?:\s*\(?\d{4}\)?)?$", "", title
    ).strip()
    return guests or title


def parse_visit_page(visit_html):
    """One visit: its guests as the page titles them, its video, and its shelf.

    The shelf is read from the spine strip alone (`spine-obj` links). The page's
    prose links other films too ("the least-picked was ..."), and counting those
    would make a film look picked by a guest who never touched it.
    """
    visit = {}

    heading = re.search(r"<h1>(.*?)</h1>", visit_html, re.S)
    if heading:
        title = _text(heading.group(1))
        visit["guests"] = guests_from_heading(title)

    youtube = re.search(r"youtube(?:-nocookie)?\.com/embed/([\w-]{11})", visit_html)
    vimeo = re.search(r"vimeo\.com/(\d+)", visit_html)
    if youtube:
        visit["youtube"] = youtube.group(1)
    elif vimeo:
        visit["vimeo"] = vimeo.group(1)
        poster = re.search(r'class="video__poster"[^>]*>\s*<img src="([^"]+)"', visit_html)
        if poster:
            visit["thumb"] = html.unescape(poster.group(1))

    films = set(re.findall(r'<a href="/films/(\d+)/"[^>]*class="spine-obj"', visit_html))
    sets = {
        set_id: html.unescape(name)
        for set_id, name in re.findall(
            r'<a href="/boxsets/(\d+)/" data-tip="([^"]*)"[^>]*class="spine-obj is-set"', visit_html
        )
    }
    return visit, films, sets


# --- Matching ----------------------------------------------------------------


def normalize_title(title):
    text = unicodedata.normalize("NFKD", html.unescape(title))
    text = text.encode("ascii", "ignore").decode().lower().replace("&", "and")
    text = re.sub(r"^(the|a|an)\s+", "", text)
    return re.sub(r"[^a-z0-9]", "", text)


def _surnames(directors):
    return {name.split()[-1].lower() for name in re.split(r",|&| and ", directors or "") if name.split()}


def match_film(film, index_by_title):
    """The closet-picks.com id for a film, or None."""
    alias = FILM_ALIASES.get(film.get("imdbID"), "missing")
    if alias != "missing":
        return alias

    try:
        year = int(str(film.get("year", ""))[:4])
    except ValueError:
        return None

    candidates = [
        c for c in index_by_title.get(normalize_title(film.get("title", "")), [])
        if c["year"] is not None and abs(c["year"] - year) <= 1
    ]
    if len(candidates) <= 1:
        return candidates[0]["id"] if candidates else None

    wanted = _surnames(film.get("director"))
    candidates.sort(key=lambda c: (not (_surnames(c["directors"]) & wanted), abs(c["year"] - year)))
    return candidates[0]["id"]


# --- The run -----------------------------------------------------------------


def _load_json(path, default):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def _entry_ids(entries):
    return {
        e["imdbID"] for e in entries or []
        if isinstance(e, dict) and isinstance(e.get("imdbID"), str) and e["imdbID"].startswith("tt")
    }


def collect_films(films_path, watched_dir, lists_path, list_films_path):
    """Every film the site shows a strip for, by IMDb id.

    Returns (wanted, known): the ids that should have an entry, and for those
    with a title to match on, the record to match with. A club film's record is
    its own; a logged or listed film's is its listFilms.json summary.
    """
    club = {f["imdbID"]: f for f in _load_json(films_path, []) if isinstance(f, dict) and f.get("imdbID")}

    referenced = set()
    if os.path.isdir(watched_dir):
        for name in sorted(os.listdir(watched_dir)):
            if name.endswith(".json"):
                log = _load_json(os.path.join(watched_dir, name), [])
                referenced |= _entry_ids(log if isinstance(log, list) else [])
    for film_list in _load_json(lists_path, []):
        if isinstance(film_list, dict):
            referenced |= _entry_ids(film_list.get("entries"))

    summaries = _load_json(list_films_path, {})
    known = dict(club)
    for imdb_id in referenced - set(club):
        summary = summaries.get(imdb_id)
        if isinstance(summary, dict) and summary.get("title"):
            known[imdb_id] = {**summary, "imdbID": imdb_id}
        else:
            print(f"No summary yet for logged film {imdb_id}; leaving it for a later run.")
    return set(club) | referenced, known


def _needs_full_refresh(source, date_modified, today):
    if source.get("version") != VERSION or source.get("dateModified") != date_modified:
        return True
    try:
        last = datetime.strptime(source.get("refreshedAt", ""), "%Y-%m-%d").date()
    except ValueError:
        return True
    return (today - last).days >= MAX_DAYS_BETWEEN_REFRESHES


def build_film_entry(imdb_id, cp_id, previous, visits, visit_cache):
    """One film's entry, fetching only the visit pages it has never seen.

    `previous` is the entry on file, reused only when it matched the same
    closet-picks film: its visits keep their `via` without a refetch. `visits`
    (the shared visit records) is filled in place. Raises FetchError.
    """
    film_visits, film_sets = parse_film_page(fetch(f"/films/{cp_id}/"))

    known = {}
    if previous and previous.get("cpId") == cp_id:
        known = {v["id"]: v for v in previous.get("visits", [])}

    entries = []
    for visit_id, summary in film_visits.items():
        if visit_id in known and visit_id in visits:
            entries.append(known[visit_id])
            continue

        if visit_id not in visit_cache:
            print(f"  reading visit {visit_id}")
            visit_cache[visit_id] = parse_visit_page(fetch(f"/visits/{visit_id}/"))
        record, shelf_films, shelf_sets = visit_cache[visit_id]

        visits[visit_id] = {
            # The visit page's heading keeps a band's name ("DEVO: ..."), which
            # the film page's list of people drops.
            "guests": record.get("guests") or summary["guests"],
            "date": summary["date"],
            **{k: record[k] for k in ("youtube", "vimeo", "thumb") if k in record},
        }

        entry = {"id": visit_id}
        if cp_id not in shelf_films:
            via = [name for set_id, name in shelf_sets.items() if set_id in film_sets]
            if via:
                entry["via"] = via[0]
            else:
                # Taken, by the film page's account, but the shelf shows neither
                # the film nor a set holding it. Kept rather than dropped, since
                # the film page is the one that says the visit took it.
                print(f"  {imdb_id}: visit {visit_id} took it, but not visibly on its shelf")
        entries.append(entry)

    entries.sort(key=lambda e: (visits[e["id"]]["date"], e["id"]))
    return {"cpId": cp_id, "visits": entries}


def shown_strips(closet_file):
    """What the site draws from a closet picks file: every film with a visit,
    and the visits they point at. Two files that agree on this look the same."""
    films = {
        imdb_id: entry["visits"]
        for imdb_id, entry in (closet_file.get("films") or {}).items()
        if entry and entry.get("visits")
    }
    return films, closet_file.get("visits") or {}


def _write_github_output(name, value):
    path = os.environ.get("GITHUB_OUTPUT")
    if path:
        with open(path, "a", encoding="utf-8") as f:
            f.write(f"{name}={value}\n")


def fetch_closet_picks(
    films_path,
    output_path,
    watched_dir=DEFAULT_WATCHED_DIR,
    lists_path=DEFAULT_LISTS_PATH,
    list_films_path=DEFAULT_LIST_FILMS_PATH,
    today=None,
    new_films_only=False,
):
    """Refresh the closet picks file. Returns True on success (no-op included).

    With `new_films_only`, only films with no entry yet are looked up, even when
    the stamp says a full refresh is due. The stamp on file is then left alone,
    so the next run without the option still does that refresh.
    """
    today = today or date.today()
    wanted, films = collect_films(films_path, watched_dir, lists_path, list_films_path)
    current = _load_json(output_path, {})
    source = current.get("source") or {}
    old_films = current.get("films") or {}
    old_visits = current.get("visits") or {}

    try:
        date_modified = parse_date_modified(fetch("/"))
    except FetchError as e:
        print(f"Could not reach closet-picks.com: {e}")
        return False
    if not date_modified:
        print("closet-picks.com's home page carried no dateModified; leaving the file as it is.")
        return False

    # A version bump empties the file, so it is a full refresh whoever runs it.
    version_changed = source.get("version") != VERSION
    full = version_changed or (
        not new_films_only and _needs_full_refresh(source, date_modified, today)
    )
    if version_changed:
        old_films, old_visits = {}, {}

    def _alias_changed(imdb_id):
        """An alias added (or edited) since this film was last looked up."""
        if imdb_id not in FILM_ALIASES:
            return False
        entry = old_films.get(imdb_id)
        return (entry or {}).get("cpId") != FILM_ALIASES[imdb_id]

    todo = sorted(
        i for i in films if full or i not in old_films or _alias_changed(i)
    )
    print(f"{'Full refresh' if full else 'New films only'} ({date_modified}): {len(todo)} film(s) to look up.")

    # Kept for every film still shown, including one whose summary went
    # missing; dropped for a film nobody shows any more.
    new_films = {i: old_films[i] for i in wanted if i in old_films}
    visits = dict(old_visits)
    complete = True

    if todo:
        try:
            index = parse_film_index(fetch("/films/"))
        except FetchError as e:
            print(f"Could not read the film index: {e}")
            return False
        index_by_title = {}
        for entry in index:
            index_by_title.setdefault(normalize_title(entry["title"]), []).append(entry)

        visit_cache = {}
        for imdb_id in todo:
            film = films[imdb_id]
            cp_id = match_film(film, index_by_title)
            if not cp_id:
                new_films[imdb_id] = None
                continue
            print(f"{film.get('title')} ({film.get('year')}) -> /films/{cp_id}/")
            try:
                new_films[imdb_id] = build_film_entry(
                    imdb_id, cp_id, old_films.get(imdb_id), visits, visit_cache
                )
            except FetchError as e:
                # Keep whatever was on file, and leave the stamp unchanged below
                # so the next run tries the whole refresh again.
                print(f"  skipped: {e}")
                complete = False

    # Visits no remaining film points at, e.g. after a film left a log.
    used = {v["id"] for entry in new_films.values() if entry for v in entry["visits"]}
    visits = {vid: visits[vid] for vid in sorted(visits, key=int) if vid in used}

    new_source = dict(source)
    # A new-films-only run that saw the stamp move read none of the films
    # already on file, so recording the new stamp would skip their refresh.
    if complete and (full or source.get("dateModified") == date_modified):
        new_source["dateModified"] = date_modified
        new_source["version"] = VERSION
        if full:
            new_source["refreshedAt"] = today.isoformat()

    output = {
        "source": new_source,
        "films": {i: new_films[i] for i in sorted(new_films)},
        "visits": visits,
    }
    _write_github_output(
        "strips_changed", str(shown_strips(output) != shown_strips(current)).lower()
    )
    if output == current:
        print(f"{output_path} is already up to date.")
        return True

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(output, f, indent=2, ensure_ascii=False)
        f.write("\n")

    matched = sum(1 for e in output["films"].values() if e)
    print(f"Wrote {output_path}: {matched} of {len(films)} films on closet-picks.com, {len(visits)} visits.")
    return complete


def main():
    return fetch_closet_picks(
        os.environ.get("JSON_PATH", DEFAULT_FILMS_PATH),
        os.environ.get("CLOSET_PICKS_PATH", DEFAULT_OUTPUT_PATH),
        os.environ.get("WATCHED_DIR", DEFAULT_WATCHED_DIR),
        os.environ.get("LISTS_PATH", DEFAULT_LISTS_PATH),
        os.environ.get("LIST_FILMS_PATH", DEFAULT_LIST_FILMS_PATH),
        new_films_only=os.environ.get("CLOSET_NEW_FILMS_ONLY") == "1",
    )


if __name__ == "__main__":
    sys.exit(0 if main() else 1)
