#!/usr/bin/env python3
"""Find upcoming screenings, at venues near the club, of films the site shows.

That is every club film, plus every film a member has logged or put on a list
(the page's "Off the docket" section). Run daily by sync-screenings.yml.

Output, `src/assets/screenings.json`, holds matched, upcoming screenings only:

    {
      "venues": {"vidiots": {"name": "Vidiots", "city": "los-angeles",
                             "url": "https://...", "address": "4884 Eagle Rock Blvd, ...",
                             "photo": {"src": "/images/venues/vidiots.webp", ...},
                             "source": "calendar"}},
      "screenings": [{"imdbID": "tt0209933", "venue": "vidiots",
                      "start": "2027-01-17T19:00:00-08:00", "url": "https://..."}]
    }

`start` is the venue's own wall-clock time with its UTC offset. The site prints
the wall clock as written and uses the offset only to drop what has passed.

**Venues.** VENUES is every theater; SOURCES is what reads their calendars, one
entry per website, which may cover several. A venue no source covers is filled
by hand from `screenings-manual.json`:

    {"screenings": [{"imdbID": "tt0084787", "venue": "trylon",
                     "start": "2027-02-05T19:00", "url": "https://...", "note": "35mm"}]}

`url` and `note` are optional. A manual entry may name any venue, and wins over
a calendar's entry for the same film, venue and time. The Trylon, the
Carolina Theatre and AMC refuse automated requests, so they are manual; don't
work around that.

**Matching.** No venue gives an IMDb id. A title match alone isn't enough, since
a remake shares its title, so it has to be backed by whatever else the venue
gives: the director, the year, or failing those the running time (`verdict`).
One with nothing to back it is reported as a warning and left out; add it to the
manual file if it's right.

**Failure.** A source that can't be read, or whose calendar yields no showtimes
at all (most likely a redesign), keeps its theaters' upcoming entries from the last run.
The file is still written, then the script exits 1 so the run shows as failed.
"""

import html
import json
import os
import re
import sys
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode, urljoin
from zoneinfo import ZoneInfo

import requests

DEFAULT_FILMS_PATH = "src/assets/films.json"
DEFAULT_WATCHED_DIR = "src/assets/watched"
DEFAULT_LISTS_PATH = "src/assets/lists.json"
DEFAULT_LIST_FILMS_PATH = "src/assets/listFilms.json"
DEFAULT_MANUAL_PATH = "src/assets/screenings-manual.json"
DEFAULT_OUTPUT_PATH = "src/assets/screenings.json"

REQUEST_DELAY_SECONDS = 0.5
HEADERS = {"User-Agent": "film-club screenings sync (static site build)"}

CENTRAL = "America/Chicago"
PACIFIC = "America/Los_Angeles"
EASTERN = "America/New_York"

# How many monthly calendar pages to read, the current month included.
MONTHS_AHEAD = 3


class FetchError(Exception):
    pass


def fetch(url):
    try:
        response = requests.get(url, headers=HEADERS, timeout=30)
        response.raise_for_status()
    except requests.exceptions.RequestException as e:
        raise FetchError(f"{url}: {e}") from e
    finally:
        time.sleep(REQUEST_DELAY_SECONDS)
    response.encoding = "utf-8"
    return response.text


def _text(fragment):
    """Visible text of an HTML fragment, entities decoded, whitespace collapsed."""
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fragment))).strip()


# --- Times -------------------------------------------------------------------


def parse_clock(text):
    """"7:00 pm" -> (19, 0), or None."""
    match = re.search(r"(\d{1,2}):(\d{2})\s*([ap])\.?m", text, re.I)
    if not match:
        return None
    hour = int(match.group(1)) % 12 + (12 if match.group(3).lower() == "p" else 0)
    return hour, int(match.group(2))


def local_start(year, month, day, clock, zone):
    return datetime(year, month, day, *clock, tzinfo=ZoneInfo(zone)).isoformat()


def infer_year(month, day, today):
    """The year of a listing that prints none: the one that puts it nearest ahead.

    A month's grace, so a listing from last week isn't read as next year's.
    """
    for year in (today.year - 1, today.year, today.year + 1):
        try:
            candidate = today.replace(year=year, month=month, day=day)
        except ValueError:  # Feb 29
            continue
        if candidate >= today - timedelta(days=31):
            return year
    return today.year


# --- Adapters ----------------------------------------------------------------
#
# A source's `read(source, today, wanted)` returns its showings, or raises. Each
# is {title, start, url} plus whatever it has of: venue (default: the source's
# first), note, director, year, runtime (minutes) and text (prose that may name
# the director). `year_is_release` marks a year that is a release date, which for
# a foreign or restored film can be much later than the film's own.
#
# When the calendar lacks those facts, `detail_url` names the page that has them.
# It is fetched only for a showing whose title matches, and read by the source's
# `details`. A site with a page per film rather than one calendar is asked only
# for the films `wanted(title)` says we have.


def _graph(page):
    """Every JSON-LD node on a page, flattened."""
    nodes = []
    for block in re.findall(r"<script[^>]*application/ld\+json[^>]*>(.*?)</script>", page, re.S):
        try:
            data = json.loads(block)
        except json.JSONDecodeError:
            continue
        for item in data if isinstance(data, list) else [data]:
            if isinstance(item, dict):
                nodes += item.get("@graph", [item])
    return nodes


def read_filmbot(source, today, wanted):
    """A site built on Filmbot: schema.org ScreeningEvents in JSON-LD."""
    return parse_events(fetch(source["calendar"]))


def parse_events(page):
    nodes = _graph(page)
    movies = {n.get("@id"): n for n in nodes if n.get("@type") == "Movie"}
    showings = []
    for node in nodes:
        if node.get("@type") != "ScreeningEvent" or not node.get("startDate"):
            continue
        if str(node.get("eventStatus", "")).endswith(("EventCancelled", "EventPostponed")):
            continue
        movie = movies.get((node.get("workPresented") or {}).get("@id"), {})
        title = movie.get("name") or re.sub(r" - \d+/\d+/\d+ @.*$", "", node.get("name", ""))
        directors = movie.get("director") or []
        if isinstance(directors, dict):
            directors = [directors]
        offers = node.get("offers") or {}
        if isinstance(offers, list):
            offers = offers[0] if offers else {}
        released = str(movie.get("dateCreated", ""))[:4]
        showings.append({
            "title": html.unescape(title),
            "start": node["startDate"],
            "url": node.get("url") or offers.get("url") or movie.get("url"),
            "director": ", ".join(html.unescape(d.get("name", "")) for d in directors),
            "year": int(released) if released.isdigit() else None,
            "year_is_release": True,
            "location": str((node.get("location") or {}).get("@id", "")),
        })
    return showings


def read_laemmle(source, today, wanted):
    """Laemmle: a page per film, with its showings at every one of their theaters."""
    titles = {}
    for path in ("/films", "/coming-soon"):
        for slug, label in re.findall(
            r'<a[^>]*href="/film/([^"#/?]+)"[^>]*>(.*?)</a>', fetch(source["calendar"] + path), re.S
        ):
            titles.setdefault(slug, {slug.replace("-", " ")}).add(_text(label))
    if not titles:
        raise FetchError("no films listed; has the page changed?")
    showings = []
    for slug, names in titles.items():
        if not any(wanted(name) for name in names):
            continue
        for showing in parse_events(fetch(f"{source['calendar']}/film/{slug}")):
            theater = re.search(r"/theater/([\w-]+)", showing["location"])
            showings.append({**showing, "venue": f"laemmle-{theater.group(1)}" if theater else None})
    return showings


def read_alamo(source, today, wanted):
    """Alamo Drafthouse: a market's whole schedule as JSON."""
    return parse_alamo(json.loads(fetch(source["calendar"]))["data"], source)


def parse_alamo(data, source):
    titles = {p["slug"]: p["show"]["title"] for p in data["presentations"]}
    showings = []
    for session in data["sessions"]:
        slug = session["presentationSlug"]
        if session["cinemaId"] not in source["cinemas"] or session.get("isHidden") or slug not in titles:
            continue
        start = datetime.fromisoformat(session["showTimeClt"])
        showing = {
            "title": titles[slug],
            "venue": source["cinemas"][session["cinemaId"]],
            "start": start.replace(tzinfo=ZoneInfo(session["cinemaTimeZoneName"])).isoformat(),
            "url": f"https://drafthouse.com/{source['market']}/show/{slug}",
            "detail_url": f"https://drafthouse.com/s/mother/v2/schedule/presentation/{slug}",
        }
        film_format = re.match(r"(35|70)mm", session.get("formatSlug") or "")
        if film_format:
            showing["note"] = film_format.group()
        showings.append(showing)
    return showings


def details_alamo(page, title):
    """Their fields are often empty, but the blurb usually names the director."""
    show = json.loads(page)["data"]["presentation"]["show"]
    directors = [d.get("name", "") if isinstance(d, dict) else str(d) for d in show.get("directors") or []]
    released = str(show.get("nationalReleaseDateUtc") or "")[:4]
    blocks = [b.get("paragraphs") or "" for b in show.get("contentBlocks") or []]
    return {
        "director": ", ".join(d for d in directors if d),
        "year": int(released) if released.isdigit() else None,
        "year_is_release": True,
        "runtime": show.get("runtimeMinutes"),
        "text": _text(" ".join([show.get("description") or "", *blocks])),
    }


def read_cinematheque(source, today, wanted):
    """The American Cinematheque: a WordPress post per showing, newest first."""
    fields = ("link,title,acf.event_details,acf.event_hero.dates,acf.event_hero.times,"
              "acf.location_section.locations")
    showings = []
    for page in range(1, 4):
        showings += parse_cinematheque(json.loads(fetch(
            f"{source['calendar']}?per_page=100&page={page}&_fields={fields}")), source)
    return showings


def parse_cinematheque(events, source):
    showings = []
    for event in events:
        fields = event.get("acf") or {}
        hero = fields.get("event_hero") or {}
        film = fields.get("event_details") or {}
        locations = (fields.get("location_section") or {}).get("locations") or []
        venue = next((source["locations"][place["location_title"]] for place in locations
                      if place.get("location_title") in source["locations"]), None)
        day = re.search(r"([A-Z]{3})[A-Z]* (\d{1,2}), (\d{4})", (hero.get("dates") or "").upper())
        if not (venue and day):
            continue
        month = datetime.strptime(day.group(1).title(), "%b").month
        year = re.search(r"\d{4}", str(film.get("release_year") or ""))
        for clock in re.findall(r"\d{1,2}:\d{2}\s*[AP]M", hero.get("times") or "", re.I):
            showings.append({
                "title": _text(event["title"]["rendered"]),
                "venue": venue,
                "start": local_start(int(day.group(3)), month, int(day.group(2)),
                                     parse_clock(clock), PACIFIC),
                "url": event["link"],
                "director": film.get("director") or "",
                "year": int(year.group()) if year else None,
            })
    return showings


def read_veezi(source, today, wanted):
    """A Veezi ticketing page: times and running times, but no director or year."""
    return parse_veezi(fetch(source["calendar"]))


def parse_veezi(page):
    showings = []
    for node in _graph(page):
        if node.get("@type") != "VisualArtsEvent" or not node.get("startDate"):
            continue
        length = re.fullmatch(r"PT(?:(\d+)H)?(?:(\d+)M)?", node.get("duration") or "")
        showing = {
            "title": html.unescape(node["name"]),
            "start": node["startDate"],
            "url": node.get("url"),
            "runtime": int(length.group(1) or 0) * 60 + int(length.group(2) or 0) if length else None,
        }
        film_format = re.search(r"\b(?:35|70)mm\b", showing["title"], re.I)
        if film_format:
            showing["note"] = film_format.group().lower()
        showings.append(showing)
    return showings


def read_mspfilm(source, today, wanted):
    """MSP Film at the Main: two lists of films, then a page each with its showtimes."""
    shows = {}
    for page in ("now-showing", "coming-soon"):
        for show in json.loads(fetch(f"{source['calendar']}?page={page}"))["shows"]:
            shows[show["permalink"]] = html.unescape(show["title"])
    if not shows:
        raise FetchError("no films listed; has the page changed?")
    showings = []
    for url, title in shows.items():
        if wanted(title):
            showings += parse_mspfilm(fetch(url), title, url, today)
    return showings


def parse_mspfilm(page, title, url, today):
    text = _text(re.sub(r"<(script|style|svg)\b.*?</\1>", " ", page, flags=re.S))
    director = re.search(r"Dir\. (.+?) \d+ min", text)
    year = re.search(r"Release Year: (\d{4})", text)
    showings, day = [], None
    for date_text, clock_text in re.findall(
        r'class="gecko-show-events__date[^"]*"[^>]*>(.*?)</|'
        r'class="gecko-show-events__showtime"[^>]*>(.*?)</button>', page, re.S
    ):
        if date_text:
            found = re.search(r"([A-Z][a-z]+) (\d{1,2})(?:st|nd|rd|th)", _text(date_text))
            try:
                day = (datetime.strptime(found.group(1), "%B").month, int(found.group(2)))
            except (AttributeError, ValueError):
                day = None
            continue
        clock = parse_clock(_text(clock_text))
        if day and clock:
            showings.append({
                "title": title,
                "start": local_start(infer_year(*day, today), *day, clock, CENTRAL),
                "url": url,
                "director": director.group(1) if director else "",
                "year": int(year.group(1)) if year else None,
            })
    return showings


def read_squarespace(source, today, wanted):
    """A Squarespace events page, which also comes as JSON."""
    return parse_squarespace(json.loads(fetch(f"{source['calendar']}?format=json")), source)


def parse_squarespace(data, source):
    site = "/".join(source["calendar"].split("/")[:3])
    showings = []
    for event in data["upcoming"]:
        if source["category"] not in (event.get("categories") or []):
            continue
        title = html.unescape(event["title"])
        start = datetime.fromtimestamp(event["startDate"] // 1000, ZoneInfo(source["zone"]))
        showing = {
            "title": re.sub(r"^sold out:\s*", "", title, flags=re.I),
            "start": start.replace(second=0).isoformat(),
            "url": site + event["fullUrl"],
            "text": _text(f"{event.get('excerpt') or ''} {event.get('body') or ''}"),
        }
        film_format = re.search(r"\b(?:35|70)mm\b", title, re.I)
        notes = [film_format.group().lower()] if film_format else []
        if showing["title"] != title:
            notes.append("sold out")
        if notes:
            showing["note"] = ", ".join(notes)
        showings.append(showing)
    return showings


def read_academy(source, today, wanted):
    """The Academy Museum: a list of everything on, then a page per film."""
    listed = [item for node in _graph(fetch(source["calendar"]))
              for item in (node.get("mainEntity") or {}).get("itemListElement", [])]
    if not listed:
        raise FetchError("nothing listed; has the page changed?")
    showings = []
    for item in listed:
        if wanted(html.unescape(item["name"])):
            showings += parse_academy(fetch(item["url"]))
    return showings


def parse_academy(page):
    """Their events name no film, but the description opens "Title (2016, PG), ..."."""
    showings = []
    about = {n.get("url"): n.get("description") or "" for n in _graph(page)}
    for showing in parse_events(page):
        text = html.unescape(about.get(showing["url"], ""))
        year = re.search(r"\((\d{4})\b", text)
        showings.append({**showing, "text": text, "year": int(year.group(1)) if year else None,
                         "year_is_release": False})
    return showings


def read_cary(source, today, wanted):
    """The Cary: a list of events, then a page per showing."""
    titles = {}
    for url, label in re.findall(
        r'<a[^>]*href="([^"]+/event/[^"]+)"[^>]*>(.*?)</a>', fetch(source["calendar"]), re.S
    ):
        titles.setdefault(url, set()).add(_text(label))
    if not titles:
        raise FetchError("no events listed; has the page changed?")
    showings = []
    for url, labels in titles.items():
        if any(wanted(label) for label in labels):
            showings += parse_cary(fetch(url), url)
    return showings


def parse_cary(page, url):
    title = re.search(r"<h1[^>]*>(.*?)</h1>", page, re.S)
    text = _text(re.sub(r"<(script|style|svg)\b.*?</\1>", " ", page, flags=re.S))
    when = re.search(r"day, ([A-Z][a-z]+ \d{1,2}, \d{4})\s+(\d{1,2})(:\d{2})?\s*([ap]m)", text, re.I)
    if not (title and when):
        return []
    day = datetime.strptime(when.group(1), "%B %d, %Y")
    clock = parse_clock(f"{when.group(2)}{when.group(3) or ':00'} {when.group(4)}")
    # "Rated R | 111 minutes | 2026 | Comedy"
    facts = re.search(r"(\d+) min\w*\s*\|\s*(\d{4})", text)
    return [{
        "title": _text(title.group(1)),
        "start": local_start(day.year, day.month, day.day, clock, EASTERN),
        "url": url,
        "runtime": int(facts.group(1)) if facts else None,
        "year": int(facts.group(2)) if facts else None,
    }]


def read_landmark(source, today, wanted):
    """Landmark: each theater's schedule by film id, then the films by those ids."""
    until = today + timedelta(days=31 * MONTHS_AHEAD)
    schedules, ids = {}, set()
    for theater, venue in source["theaters"].items():
        # Spaces in this JSON get a 500.
        where = json.dumps({"id": theater, "timeZone": VENUES[venue]["zone"]}, separators=(",", ":"))
        query = urlencode({"from": f"{today:%Y-%m-%d}T03:00:00", "to": f"{until:%Y-%m-%d}T03:00:00",
                           "theaters": where})
        data = json.loads(fetch(f"{source['calendar']}/schedule?{query}"))
        schedules[venue] = data[theater]["schedule"]
        ids |= set(schedules[venue])
    if not ids:
        return []
    query = urlencode([("basic", "false"), ("castingLimit", "3"), *(("ids", i) for i in sorted(ids))])
    films = json.loads(fetch(f"{source['calendar']}/movies?{query}"))
    return parse_landmark(schedules, films)


def parse_landmark(schedules, films):
    films = {film["id"]: film for film in films}
    showings = []
    for venue, schedule in schedules.items():
        for film_id, days in schedule.items():
            film = films.get(film_id)
            if not film:
                continue
            for time_slot in (slot for slots in days.values() for slot in slots):
                start = datetime.fromisoformat(time_slot["startsAt"])
                links = [url for ticket in (time_slot.get("data") or {}).get("ticketing") or []
                         for url in ticket.get("urls") or []]
                released = str(film.get("release") or "")[:4]
                showings.append({
                    "title": film["title"],
                    "venue": venue,
                    "start": start.replace(tzinfo=ZoneInfo(VENUES[venue]["zone"])).isoformat(),
                    "url": links[0] if links else VENUES[venue]["url"],
                    "director": ", ".join(film.get("direction") or film.get("directors") or []),
                    "year": int(released) if released.isdigit() else None,
                    "year_is_release": True,
                    "runtime": (film.get("runtime") or 0) // 60 or None,
                })
    return showings


def read_emagine(source, today, wanted):
    """Emagine: a theater's whole schedule as JSON."""
    showings = []
    for index, (theater, venue) in enumerate(source["theaters"].items()):
        if index:
            time.sleep(10)  # What their robots.txt asks for.
        data = json.loads(fetch(f"{source['calendar']}/{theater}/sessions"))["data"]
        showings += parse_emagine(data, venue)
    return showings


def parse_emagine(data, venue):
    formats = {key: re.match(r"(?:35|70)mm", str(attribute.get("shortname") or ""))
               for key, attribute in data["screen_attributes"].items()}
    showings = []
    for theater in data["sessions_by_theatre"].values():
        for films in theater["business_dates"].values():
            for film_id, showing in films.items():
                film = data["movies"][film_id]
                # "Get Carter {1971}" for the old ones; only the new have a useful opening date.
                title = re.sub(r"\{(\d{4})\}", r"(\1)", html.unescape(film["title"]))
                length = re.match(r"(?:(\d+) hrs?)?\s*(?:(\d+) min)?", film.get("runtime") or "")
                for session in (s for group in showing["groups"] for s in group["sessions"]):
                    start = datetime.strptime(session["showtime"], "%Y-%m-%d %H:%M")
                    entry = {
                        "title": title,
                        "venue": venue,
                        "start": start.replace(tzinfo=ZoneInfo(CENTRAL)).isoformat(),
                        "url": film["permalink"],
                        "year": int(film["opening_date"][:4]) if film.get("opening_date") else None,
                        "year_is_release": True,
                        "runtime": int(length.group(1) or 0) * 60 + int(length.group(2) or 0) or None,
                        "text": _text(film.get("content") or ""),
                    }
                    note = next((formats[str(a)].group() for a in session.get("session_attributes") or []
                                 if formats.get(str(a))), None)
                    if note:
                        entry["note"] = note
                    showings.append(entry)
    return showings


def read_heights(source, today, wanted):
    """The Heights: one grid page a month, a cell a day."""
    showings = []
    first = today.replace(day=1)
    for _ in range(MONTHS_AHEAD):
        url = f"{source['calendar']}/{first.strftime('%B').lower()}/{first.year}?view=grid"
        showings += parse_heights(fetch(url), first.year, first.month, CENTRAL, url)
        first = (first + timedelta(days=32)).replace(day=1)
    return showings


def parse_heights(page, year, month, zone, page_url):
    # A month that isn't up yet could answer with another month's grid, and
    # would then be read under the wrong dates.
    heading = re.search(r"<h1[^>]*>(.*?)</h1>", page, re.S)
    expected = datetime(year, month, 1).strftime("%B %Y")
    if not heading or _text(heading.group(1)) != expected:
        return []

    showings = []
    cells = re.split(r'<div id="day(\d+)"', page)
    for day, cell in zip(cells[1::2], cells[2::2]):
        for listing in re.split(r'<div class="calendar-listing[^"]*">', cell)[1:]:
            link = re.search(r'<h3>\s*<a href="([^"]+)">(.*?)</a>', listing, re.S)
            if not link:
                continue
            url = urljoin(page_url, html.unescape(link.group(1)))
            for item in re.findall(r"<li>(.*?)</li>", listing, re.S):
                clock = parse_clock(_text(item))
                if not clock:
                    continue
                showing = {
                    "title": _text(link.group(2)),
                    "start": local_start(year, month, int(day), clock, zone),
                    "url": url,
                    "detail_url": url,
                }
                film_format = re.search(r'class="film-format">(.*?)</span>', item, re.S)
                if film_format:
                    showing["note"] = _text(film_format.group(1))
                showings.append(showing)
    return showings


def details_heights(page, title):
    director = re.search(r'class="director">\s*Directed by:(.*?)</p>', page, re.S)
    year = re.search(r"Year:\s*</label>\s*(\d{4})", page)
    return {
        "director": _text(director.group(1)) if director else "",
        "year": int(year.group(1)) if year else None,
    }


def read_newbev(source, today, wanted):
    return parse_newbev(fetch(source["calendar"]), today, PACIFIC)


def parse_newbev(page, today, zone):
    """The New Beverly: a card per showing, whose date carries no year."""
    showings = []
    for card in re.findall(r'<article class="event-card.*?</article>', page, re.S):
        def part(name):
            found = re.search(rf'class="event-card__{name}"[^>]*>(.*?)</', card, re.S)
            return _text(found.group(1)) if found else ""

        link = re.search(r'<a href="([^"]+)"', card)
        try:
            month = datetime.strptime(part("month"), "%B").month
            day = int(part("numb"))
        except ValueError:
            continue
        clock = parse_clock(part("time"))
        if not (link and clock and part("title")):
            continue
        url = html.unescape(link.group(1))
        showings.append({
            "title": part("title"),
            "start": local_start(infer_year(month, day, today), month, day, clock, zone),
            "url": url,
            "detail_url": url,
        })
    return showings


def details_newbev(page, title):
    """A program page has a block per film, so a double feature has two."""
    wanted = normalize_title(title)
    for block in re.split(r'<div class="movie__content', page)[1:]:
        heading = re.search(r'class="movie__title">(.*?)</h2>', block, re.S)
        if not heading or normalize_title(_text(heading.group(1))) != wanted:
            continue
        fields = {
            _text(name).lower(): _text(value)
            for name, value in re.findall(r"<dt>(.*?)</dt>\s*<dd>(.*?)</dd>", block, re.S)
        }
        year = re.search(r"\d{4}", fields.get("year", ""))
        return {
            "director": fields.get("director") or fields.get("directors") or "",
            "year": int(year.group()) if year else None,
            "note": fields.get("format"),
        }
    return {}


# City ids are the keys of CITIES in src/types/screenings.ts. `focus` marks a venue
# with a photo at public/images/venues/<id>.webp, and is the CSS object-position
# that keeps its sign in view. `credit` is the attribution an open license asks for.
VENUES = {
    "heights": {
        "name": "Heights Theater", "city": "twin-cities", "zone": CENTRAL,
        "url": "https://heightstheater.com/",
        "address": "3951 Central Ave NE, Columbia Heights, MN 55421",
        "focus": "50% 40%",
        "credit": {"by": "AlexiusHoratius", "license": "CC BY-SA 3.0",
                   "source": "https://commons.wikimedia.org/w/index.php?curid=19338869"},
    },
    "trylon": {
        "name": "Trylon Cinema", "city": "twin-cities", "zone": CENTRAL,
        "url": "https://www.trylon.org/",
        "address": "2820 E 33rd St, Minneapolis, MN 55406",
        "focus": "30% 30%",
        "credit": {"by": "Collin Knopp-Schwyn", "license": "CC BY 4.0",
                   "source": "https://commons.wikimedia.org/w/index.php?curid=45971127"},
    },
    "main-cinema": {
        "name": "The Main Cinema", "city": "twin-cities", "zone": CENTRAL,
        "url": "https://mspfilm.org/",
        "address": "115 SE Main St, Minneapolis, MN 55414",
        "focus": "50% 60%",
    },
    "riverview": {
        "name": "Riverview Theater", "city": "twin-cities", "zone": CENTRAL,
        "url": "https://www.riverviewtheater.com/",
        "address": "3800 42nd Ave S, Minneapolis, MN 55406",
        "focus": "50% 50%",
    },
    "parkway": {
        "name": "Parkway Theater", "city": "twin-cities", "zone": CENTRAL,
        "url": "https://theparkwaytheater.com/",
        "address": "4814 Chicago Ave, Minneapolis, MN 55417",
        "focus": "50% 50%",
    },
    "lagoon": {
        "name": "Landmark Lagoon Cinema", "city": "twin-cities", "zone": CENTRAL,
        "url": "https://www.landmarktheatres.com/theaters/x01qw-landmark-lagoon-cinema-minneapolis/",
        "address": "1320 Lagoon Ave, Minneapolis, MN 55408",
        "focus": "50% 45%",
        "credit": {"by": "Michael Hicks", "license": "CC BY 2.0",
                   "source": "https://commons.wikimedia.org/wiki/File:Lagoon_Cinema_1.jpg"},
    },
    "emagine-willow-creek": {
        "name": "Emagine Willow Creek", "city": "twin-cities", "zone": CENTRAL,
        "url": "https://www.emagine-entertainment.com/theatres/emagine-willow-creek/",
        "address": "9900 Shelard Pkwy, Plymouth, MN 55441",
        "focus": "70% 30%",
    },
    "emagine-eagan": {
        "name": "Emagine Eagan", "city": "twin-cities", "zone": CENTRAL,
        "url": "https://www.emagine-entertainment.com/theatres/emagine-eagan/",
        "address": "2055 Cliff Rd, Eagan, MN 55122",
        "focus": "50% 40%",
    },
    "emagine-white-bear": {
        "name": "Emagine White Bear", "city": "twin-cities", "zone": CENTRAL,
        "url": "https://www.emagine-entertainment.com/theatres/emagine-white-bear/",
        "address": "1180 County Rd J, White Bear Township, MN 55127",
        "focus": "50% 35%",
    },
    "emagine-lakeville": {
        "name": "Emagine Lakeville", "city": "twin-cities", "zone": CENTRAL,
        "url": "https://www.emagine-entertainment.com/theatres/emagine-lakeville/",
        "address": "20653 Keokuk Ave, Lakeville, MN 55044",
        "focus": "50% 35%",
    },
    "emagine-rogers": {
        "name": "Emagine Rogers", "city": "twin-cities", "zone": CENTRAL,
        "url": "https://www.emagine-entertainment.com/theatres/emagine-rogers/",
        "address": "13692 Rogers Dr, Rogers, MN 55374",
        "focus": "50% 50%",
    },
    "amc-rosedale-14": {
        "name": "AMC Rosedale 14", "city": "twin-cities", "zone": CENTRAL,
        "url": "https://www.amctheatres.com/movie-theatres/minneapolis-st-paul/amc-rosedale-14/showtimes",
        "address": "850 Rosedale Center, Roseville, MN 55113",
    },
    "amc-inver-grove-16": {
        "name": "AMC Inver Grove 16", "city": "twin-cities", "zone": CENTRAL,
        "url": "https://www.amctheatres.com/movie-theatres/minneapolis-st-paul/amc-inver-grove-16/showtimes",
        "address": "5567 Bishop Ave, Inver Grove Heights, MN 55076",
    },
    "alamo-woodbury": {
        "name": "Alamo Drafthouse Woodbury", "city": "twin-cities", "zone": CENTRAL,
        "url": "https://drafthouse.com/twin-cities",
        "address": "9060 Hudson Rd, Woodbury, MN 55125",
        "focus": "50% 15%",
    },
    "vidiots": {
        "name": "Vidiots", "city": "los-angeles", "zone": PACIFIC,
        "url": "https://vidiotsfoundation.org/",
        "address": "4884 Eagle Rock Blvd, Los Angeles, CA 90041",
        "focus": "50% 42%",
        "credit": {"by": "Nicholas Vernacchio", "license": "public domain",
                   "source": "https://cinematreasures.org/photos/506771"},
    },
    "new-beverly": {
        "name": "New Beverly Cinema", "city": "los-angeles", "zone": PACIFIC,
        "url": "https://thenewbev.com/",
        "address": "7165 Beverly Blvd, Los Angeles, CA 90036",
        "focus": "50% 40%",
        "credit": {"by": "Coco Mault", "license": "CC BY 2.0",
                   "source": "https://www.flickr.com/photos/90957268@N00/6236334245"},
    },
    "egyptian": {
        "name": "Egyptian Theatre", "city": "los-angeles", "zone": PACIFIC,
        "url": "https://www.americancinematheque.com/",
        "address": "6712 Hollywood Blvd, Los Angeles, CA 90028",
        "focus": "50% 50%",
    },
    "aero": {
        "name": "Aero Theatre", "city": "los-angeles", "zone": PACIFIC,
        "url": "https://www.americancinematheque.com/",
        "address": "1328 Montana Ave, Santa Monica, CA 90403",
        "focus": "50% 40%",
    },
    "los-feliz": {
        "name": "Los Feliz 3", "city": "los-angeles", "zone": PACIFIC,
        "url": "https://www.americancinematheque.com/",
        "address": "1822 N Vermont Ave, Los Angeles, CA 90027",
        "focus": "50% 50%",
    },
    "vista": {
        "name": "Vista Theater", "city": "los-angeles", "zone": PACIFIC,
        "url": "https://www.vistatheaterhollywood.com/",
        "address": "4473 Sunset Dr, Los Angeles, CA 90027",
        "focus": "50% 40%",
    },
    "brain-dead": {
        "name": "Brain Dead Studios", "city": "los-angeles", "zone": PACIFIC,
        "url": "https://studios.wearebraindead.com/",
        "address": "611 N Fairfax Ave, Los Angeles, CA 90036",
    },
    "nuart": {
        "name": "Nuart Theatre", "city": "los-angeles", "zone": PACIFIC,
        "url": "https://www.landmarktheatres.com/theaters/x00cw-landmark-nuart-theatre-west-los-angeles/",
        "address": "11272 Santa Monica Blvd, Los Angeles, CA 90025",
        "focus": "50% 4%",
    },
    "academy-museum": {
        "name": "Academy Museum", "city": "los-angeles", "zone": PACIFIC,
        "url": "https://www.academymuseum.org/calendar",
        "address": "6067 Wilshire Blvd, Los Angeles, CA 90036",
        "focus": "50% 50%",
    },
    "alamo-dtla": {
        "name": "Alamo Drafthouse DTLA", "city": "los-angeles", "zone": PACIFIC,
        "url": "https://drafthouse.com/los-angeles",
        "address": "700 W 7th St, Los Angeles, CA 90017",
        "focus": "40% 50%",
    },
    "laemmle-glendale": {
        "name": "Laemmle Glendale", "city": "los-angeles", "zone": PACIFIC,
        "url": "https://www.laemmle.com/theater/glendale",
        "address": "207 N Maryland Ave, Glendale, CA 91206",
        "focus": "50% 40%",
    },
    "laemmle-noho-7": {
        "name": "Laemmle NoHo 7", "city": "los-angeles", "zone": PACIFIC,
        "url": "https://www.laemmle.com/theater/noho-7",
        "address": "5240 Lankershim Blvd, North Hollywood, CA 91601",
        "focus": "50% 40%",
    },
    "laemmle-royal": {
        "name": "Laemmle Royal", "city": "los-angeles", "zone": PACIFIC,
        "url": "https://www.laemmle.com/theater/royal",
        "address": "11523 Santa Monica Blvd, Los Angeles, CA 90025",
        "focus": "50% 40%",
    },
    "laemmle-monica-film-center": {
        "name": "Laemmle Monica Film Center", "city": "los-angeles", "zone": PACIFIC,
        "url": "https://www.laemmle.com/theater/monica-film-center",
        "address": "1332 2nd St, Santa Monica, CA 90401",
        "focus": "50% 40%",
    },
    "laemmle-town-center-5": {
        "name": "Laemmle Town Center 5", "city": "los-angeles", "zone": PACIFIC,
        "url": "https://www.laemmle.com/theater/town-center-5",
        "address": "17200 Ventura Blvd, Encino, CA 91316",
        "focus": "50% 40%",
    },
    "laemmle-newhall": {
        "name": "Laemmle Newhall", "city": "los-angeles", "zone": PACIFIC,
        "url": "https://www.laemmle.com/theater/newhall",
        "address": "22500 Lyons Ave, Santa Clarita, CA 91321",
        "focus": "50% 40%",
    },
    "carolina": {
        "name": "Carolina Theatre", "city": "durham", "zone": EASTERN,
        "url": "https://carolinatheatre.org/",
        "address": "309 W Morgan St, Durham, NC 27701",
        "focus": "50% 45%",
        "credit": {"by": "Wgreaves", "license": "CC BY-SA 3.0",
                   "source": "https://commons.wikimedia.org/wiki/File:Carolina_Theatre_at_night.jpg"},
    },
    "chelsea": {
        "name": "Chelsea Theater", "city": "durham", "zone": EASTERN,
        "url": "https://thechelseatheater.org/",
        "address": "1129 Weaver Dairy Rd, Suite AB, Chapel Hill, NC 27514",
        "focus": "50% 20%",
        "credit": {"by": "Texas2step", "license": "CC BY 3.0",
                   "source": "https://cinematreasures.org/photos/213986"},
    },
    "cary": {
        "name": "The Cary Theater", "city": "durham", "zone": EASTERN,
        "url": "https://thecarytheater.com/",
        "address": "122 E Chatham St, Cary, NC 27511",
    },
    "alamo-raleigh": {
        "name": "Alamo Drafthouse Raleigh", "city": "durham", "zone": EASTERN,
        "url": "https://drafthouse.com/raleigh",
        "address": "2116-D New Bern Ave, Raleigh, NC 27610",
        "focus": "50% 35%",
    },
}

LAEMMLE = [venue_id for venue_id in VENUES if venue_id.startswith("laemmle-")]

# One per website. `venues` is every venue it covers, whose entries are kept when
# it can't be read.
SOURCES = [
    {"name": "Heights Theater", "venues": ["heights"], "read": read_heights, "details": details_heights,
     "calendar": "https://heightstheater.com/calendar"},
    {"name": "MSP Film", "venues": ["main-cinema"], "read": read_mspfilm,
     "calendar": "https://mspfilm.org/wp-json/gecko-theme/v1/show-list"},
    {"name": "Riverview Theater", "venues": ["riverview"], "read": read_veezi,
     "calendar": "https://ticketing.useast.veezi.com/sessions/?siteToken=3taz3vkks7e11yj7r5dft9pq30"},
    {"name": "Parkway Theater", "venues": ["parkway"], "read": read_squarespace,
     "category": "Movies", "zone": CENTRAL,
     "calendar": "https://theparkwaytheater.com/all-events"},
    {"name": "Academy Museum", "venues": ["academy-museum"], "read": read_academy,
     "calendar": "https://www.academymuseum.org/calendar"},
    {"name": "The Cary Theater", "venues": ["cary"], "read": read_cary,
     "calendar": "https://thecarytheater.com/events-list/"},
    {"name": "Landmark", "venues": ["lagoon", "nuart"], "read": read_landmark,
     "calendar": "https://www.landmarktheatres.com/api/gatsby-source-boxofficeapi",
     "theaters": {"X01QW": "lagoon", "X00CW": "nuart"}},
    {"name": "Emagine", "venues": ["emagine-willow-creek", "emagine-eagan", "emagine-white-bear",
                                   "emagine-lakeville", "emagine-rogers"],
     "read": read_emagine,
     "calendar": "https://www.emagine-entertainment.com/wp-json/emagine/v1/theatres",
     "theaters": {3680: "emagine-willow-creek", 77740: "emagine-eagan", 3679: "emagine-white-bear",
                  3668: "emagine-lakeville", 3675: "emagine-rogers"}},
    {"name": "Vidiots", "venues": ["vidiots"], "read": read_filmbot,
     "calendar": "https://vidiotsfoundation.org/coming-soon/"},
    {"name": "Brain Dead Studios", "venues": ["brain-dead"], "read": read_filmbot,
     "calendar": "https://studios.wearebraindead.com/coming-soon/"},
    {"name": "Chelsea Theater", "venues": ["chelsea"], "read": read_filmbot,
     "calendar": "https://thechelseatheater.org/coming-soon/"},
    {"name": "New Beverly", "venues": ["new-beverly"], "read": read_newbev, "details": details_newbev,
     "calendar": "https://thenewbev.com/schedule/"},
    {"name": "Vista Theater", "venues": ["vista"], "read": read_veezi,
     "calendar": "https://ticketing.uswest.veezi.com/sessions/?siteToken=20xhpa3yt2hhkwt4zjvfcwsaww"},
    {"name": "American Cinematheque", "venues": ["egyptian", "aero", "los-feliz"],
     "read": read_cinematheque,
     "calendar": "https://www.americancinematheque.com/wp-json/wp/v2/event",
     "locations": {"Egyptian Theatre": "egyptian", "Aero Theatre": "aero", "Los Feliz 3": "los-feliz"}},
    {"name": "Laemmle", "venues": LAEMMLE, "read": read_laemmle,
     "calendar": "https://www.laemmle.com"},
    *({"name": f"Alamo Drafthouse {venue_id[6:]}", "venues": [venue_id], "market": market,
       "read": read_alamo, "details": details_alamo, "cinemas": {cinema: venue_id},
       "calendar": f"https://drafthouse.com/s/mother/v2/schedule/market/{market}"}
      for market, cinema, venue_id in (
          ("los-angeles", "1701", "alamo-dtla"),
          ("twin-cities", "2501", "alamo-woodbury"),
          ("raleigh", "2201", "alamo-raleigh"),
      )),
]


# --- Matching ----------------------------------------------------------------


def _fold(text):
    return unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode().lower()


def normalize_title(title):
    text = _fold(html.unescape(title)).replace("&", "and")
    text = re.sub(r"^(the|a|an)\s+", "", text.strip())
    return re.sub(r"[^a-z0-9]", "", text)


def title_variants(title):
    """The titles a listing could mean: as printed, undecorated, and split.

    "Scarface (1983) in 35mm" -> Scarface; "A / B" and "A + B", a double
    feature, -> each half.
    """
    variants = [title]
    for part in [title, *re.split(r"\s+[/+]\s+", title)]:
        part = re.sub(r"\s*[\(\[][^)\]]*[\)\]]", "", part)
        part = re.sub(r"\s+(?:(?:in|on)\s+(?:4k|3-?d|imax|vhs|dolby|technicolor)|(?:(?:in|on)\s+)?\d\d\s?mm)\b.*$", "", part, flags=re.I)
        part = re.sub(r"\s*[-–—:]?\s*\b\d+(?:st|nd|rd|th) anniversary.*$", "", part, flags=re.I)
        variants.append(part)
    return [v.strip() for v in dict.fromkeys(variants) if v.strip()]


def _people(names):
    """Each name as its word set and its last word, accents folded."""
    people = []
    for name in re.split(r",|&|;|/|\band\b", _fold(names)):
        words = re.findall(r"[a-z0-9]+", name)
        if words:
            people.append((frozenset(words), words[-1]))
    return people


def same_director(ours, theirs):
    """Whether any director is on both, by surname or by the same words reordered."""
    return any(
        a_last == b_last or a_words == b_words
        for a_words, a_last in _people(ours)
        for b_words, b_last in _people(theirs)
    )


def film_year(film):
    match = re.match(r"\d{4}", str(film.get("year") or ""))
    return int(match.group()) if match else None


def film_runtime(film):
    match = re.match(r"\d+", str(film.get("runtime") or ""))
    return int(match.group()) if match else None


def verdict(film, showing):
    """True, False, or None when the venue gives too little to tell."""
    ours = film.get("director") if film.get("director") != "N/A" else None
    # "Get Carter (1971)" says outright which one it is.
    printed = re.search(r"\((\d{4})\)", showing.get("title", ""))
    year = int(printed.group(1)) if printed else showing.get("year")
    exact = bool(printed) or not showing.get("year_is_release")
    gap = abs(film_year(film) - year) if year and film_year(film) else None

    if showing.get("director") and ours:
        if not same_director(ours, showing["director"]):
            return False
        # Directors do remake themselves. A release date proves nothing here.
        return True if gap is None or not exact else gap <= 2
    if gap is not None and exact:
        return gap <= 1
    text = f" {_fold(showing.get('text'))} "
    if ours and any(_fold(name).strip() in text for name in ours.split(",")):
        return True
    if gap is not None and gap <= 1:
        return True
    if showing.get("runtime") and film_runtime(film):
        return True if abs(showing["runtime"] - film_runtime(film)) <= 2 else None
    return None


def index_films(films):
    by_title = {}
    for film in films:
        by_title.setdefault(normalize_title(film["title"]), []).append(film)
    return by_title


def match_showings(showings, films, details):
    """(matched screenings, warnings). `details(url, title)` fills in
    a showing that came without a director or year."""
    by_title = index_films(films)
    matched, warnings = [], []
    for showing in showings:
        for variant in title_variants(showing["title"]):
            for film in by_title.get(normalize_title(variant), []):
                facts = dict(showing)
                if showing.get("detail_url"):
                    found = details(showing["detail_url"], variant)
                    facts.update({k: v for k, v in found.items() if v})
                answer = verdict(film, facts)
                if answer is None:
                    warnings.append(
                        f"\"{showing['title']}\" on {showing['start'][:10]} may be "
                        f"{film['title']} ({film.get('year')}, {film['imdbID']}), but the "
                        "listing doesn't say enough to tell"
                    )
                elif answer:
                    entry = {"imdbID": film["imdbID"], "start": facts["start"]}
                    for field in ("venue", "url", "note"):
                        if facts.get(field):
                            entry[field] = facts[field]
                    matched.append(entry)
    return matched, list(dict.fromkeys(warnings))


# --- The run -----------------------------------------------------------------


def _load_json(path, default):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def collect_films(films_path, watched_dir, lists_path, list_films_path):
    """Every film to look for: the club's, then those on a log or a list."""
    films = {f["imdbID"]: f for f in _load_json(films_path, []) if f.get("imdbID") and f.get("title")}
    entries = [e for film_list in _load_json(lists_path, []) for e in film_list.get("entries", [])]
    if os.path.isdir(watched_dir):
        for name in sorted(os.listdir(watched_dir)):
            if name.endswith(".json"):
                entries += _load_json(os.path.join(watched_dir, name), [])
    summaries = _load_json(list_films_path, {})
    for entry in entries:
        imdb_id = entry.get("imdbID")
        summary = summaries.get(imdb_id)
        if imdb_id not in films and summary and summary.get("title"):
            films[imdb_id] = summary
    return list(films.values())


def read_manual(path):
    """(screenings, problems) from the hand-kept file."""
    screenings, problems = [], []
    for index, entry in enumerate(_load_json(path, {}).get("screenings", [])):
        label = f"{os.path.basename(path)} entry {index + 1}"
        venue = VENUES.get(entry.get("venue"))
        if not venue:
            problems.append(f"{label}: unknown venue {entry.get('venue')!r}")
            continue
        if not re.fullmatch(r"tt\d{7,10}", str(entry.get("imdbID"))):
            problems.append(f"{label}: bad imdbID {entry.get('imdbID')!r}")
            continue
        try:
            start = datetime.strptime(str(entry.get("start")), "%Y-%m-%dT%H:%M")
        except ValueError:
            problems.append(f"{label}: start should look like 2027-02-05T19:00")
            continue
        url = entry.get("url") or venue["url"]
        if not url.startswith("https://"):
            problems.append(f"{label}: url should start with https://")
            continue
        screening = {
            "imdbID": entry["imdbID"],
            "venue": entry["venue"],
            "start": start.replace(tzinfo=ZoneInfo(venue["zone"])).isoformat(),
            "url": url,
        }
        if entry.get("note"):
            screening["note"] = str(entry["note"])
        screenings.append(screening)
    return screenings, problems


def main():
    env = os.environ.get
    output_path = env("SCREENINGS_PATH", DEFAULT_OUTPUT_PATH)
    films = collect_films(
        env("JSON_PATH", DEFAULT_FILMS_PATH),
        env("WATCHED_DIR", DEFAULT_WATCHED_DIR),
        env("LISTS_PATH", DEFAULT_LISTS_PATH),
        env("LIST_FILMS_PATH", DEFAULT_LIST_FILMS_PATH),
    )
    previous = _load_json(output_path, {})
    now = datetime.now(timezone.utc)

    by_title = index_films(films)

    def wanted(title):
        return any(normalize_title(variant) in by_title for variant in title_variants(title))

    def run(source):
        """(screenings, log lines, problem or None) from one source."""
        pages = {}

        def details(url, title):
            if url not in pages:
                pages[url] = fetch(url)
            return source["details"](pages[url], title)

        try:
            zone = ZoneInfo(VENUES[source["venues"][0]]["zone"])
            today = now.astimezone(zone).replace(hour=0, minute=0, second=0, microsecond=0, tzinfo=None)
            showings = source["read"](source, today, wanted)
            # One that asks film by film can honestly have none of ours.
            if not showings and source["read"] not in (read_laemmle, read_mspfilm, read_academy, read_cary):
                raise FetchError("the calendar has no showtimes; has the page changed?")
            matched, warnings = match_showings(showings, films, details)
        # Anything at all: one site's odd markup shouldn't cost the others.
        except Exception as e:  # noqa: BLE001
            kept = [s for s in previous.get("screenings", []) if s["venue"] in source["venues"]]
            return kept, [], f"{source['name']}: {e}"
        placed = [{"venue": source["venues"][0], **s} for s in matched]
        lines = [f"::warning::{source['name']}: {warning}" for warning in warnings]
        lines.append(f"{source['name']}: {len(showings)} showings read, {len(placed)} of our films")
        return [s for s in placed if s["venue"] in source["venues"]], lines, None

    found, problems = [], []
    # Different websites, so at once; each is still read one page at a time.
    with ThreadPoolExecutor(6) as pool:
        for screenings, lines, problem in pool.map(run, SOURCES):
            found += screenings
            print(*lines, sep="\n")
            if problem:
                problems.append(problem)

    manual, manual_problems = read_manual(env("SCREENINGS_MANUAL_PATH", DEFAULT_MANUAL_PATH))
    problems += manual_problems

    # Later wins, so manual goes last.
    unique = {(s["imdbID"], s["venue"], s["start"]): s for s in found + manual}
    upcoming = [s for s in unique.values() if datetime.fromisoformat(s["start"]) > now]
    upcoming.sort(key=lambda s: (datetime.fromisoformat(s["start"]), s["venue"], s["imdbID"]))

    covered = {venue_id for source in SOURCES for venue_id in source["venues"]}
    venues = {}
    for venue_id, venue in VENUES.items():
        venues[venue_id] = {k: venue[k] for k in ("name", "city", "url", "address")}
        venues[venue_id]["source"] = "calendar" if venue_id in covered else "manual"
        if "focus" in venue:
            photo = {"src": f"/images/venues/{venue_id}.webp", "focus": venue["focus"]}
            venues[venue_id]["photo"] = {**photo, **({"credit": venue["credit"]} if "credit" in venue else {})}

    result = {
        "venues": venues,
        "screenings": [
            {k: s[k] for k in ("imdbID", "venue", "start", "url", "note") if s.get(k)}
            for s in upcoming
        ],
    }
    if result != previous:
        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(result, f, indent=4, ensure_ascii=False)
            f.write("\n")
    print(f"{len(upcoming)} upcoming screenings on file.")

    for problem in problems:
        print(f"::error::{problem}")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
