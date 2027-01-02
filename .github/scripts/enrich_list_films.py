#!/usr/bin/env python3
"""Build the poster/title cache for films that appear in member-authored data.

Three sources reference films the club never watched: `lists.json` (personal
rankings), the watch logs under `watched/` (what members watched on their own,
one file per member), and `club.json`
(the handful of films a member may name for their profile banner). None of those
kinds has a record in films.json. This script fetches a thin summary for each
such film from OMDB and stores it in `src/assets/listFilms.json`, keyed by IMDb
id; every side of the frontend reads that one cache.

**Neither kind may become a club film.** films.json drives the films page, the
almanac, and every statistic on the site; a personal favorite or a solo watch
appearing in it would corrupt all of them. Hence the separate cache, and hence
the rule that ids already present in films.json are never fetched or stored
here.

Three sources fill one record. OMDB supplies the identity -- title, year, poster,
and a line of context -- at one call per id, once ever. TMDb supplies what OMDB
has none of: the trailer, the tagline, a summary, the top-billed cast, and wide
scene art for the row backgrounds. JustWatch supplies where it streams in the
US, rechecked monthly because that changes on its own (see "Where to stream it"
below). Ids no list references any more are pruned,
and keys are written sorted, so the diff stays readable.

The TMDb half is two calls per film (`find` to turn an IMDb id into a TMDb one,
then one details request with credits, videos, and images appended) and is
version-stamped rather than presence-checked: a summary carrying the current
TMDB_VERSION is never fetched again, and bumping that constant is how a new
field gets backfilled across films cached before it existed. A film TMDb answered
about but has no trailer for stores `trailerKey: null` -- "asked, there is none",
which is not the same as "not asked yet". A request that *failed* stamps nothing,
so an outage costs a retry on the next deploy rather than a permanently empty
record. Without TMDB_KEY the whole half is skipped: the posters still land, and
the next deploy that has the key fills the rest in.

**The cache stays deliberately thinner than a club film.** No keywords, no
financials, no `personProfiles` index -- a person's TMDb id rides on their own
cast or crew entry. The crew is the three credits a row shows rather than the
club films' seven. The bundle carries only a slim index of this file (see
`scripts/liveData.ts`) and each full record is fetched when a row's panel
opens, but the index still grows with whatever members add, so keep the fields
a row draws before it opens few and small.

Runs in deploy.yml before the build, so a list logged on the site has its
posters by the time the site is rebuilt, and in data-deploy.yml for a watch-log
commit, which publishes the new summary without a build. The worker makes no OMDB call of
its own on save, which is what keeps a save cheap regardless of how long the
list is.
"""

import datetime
import json
import os
import re
import sys
import time
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import requests

DEFAULT_LISTS_PATH = "src/assets/lists.json"
DEFAULT_WATCHED_DIR = "src/assets/watched"
DEFAULT_CLUB_PATH = "src/assets/club.json"
DEFAULT_FILMS_PATH = "src/assets/films.json"
DEFAULT_LIST_FILMS_PATH = "src/assets/listFilms.json"

IMDB_ID_PATTERN = re.compile(r"^tt\d{7,9}$")

# Bump when the OMDB fields below change, so films cached under an older stamp
# are fetched again. The TMDb half has its own stamp for the same reason -- the
# two sources are asked at different times and drift apart otherwise.
# v1: title, year, poster, runtime, genre, director.
# v2: added writer and the external ratings.
OMDB_VERSION = 2
OMDB_VERSION_FIELD = "omdbVersion"

# OMDB response keys -> the summary fields we keep. Anything not listed here is
# dropped: see the "deliberately thin" note above. Named for the club films'
# own fields, so one panel component renders either shape.
SUMMARY_FIELDS = {
    "Title": "title",
    "Year": "year",
    "Poster": "poster",
    "Runtime": "runtime",
    "Genre": "genre",
    "Director": "director",
    "Writer": "writer",
    "imdbRating": "imdbRating",
}


def _clean(value):
    """OMDB writes "N/A" for fields it has no value for; store null instead."""
    if value is None:
        return None
    text = str(value).strip()
    if text == "" or text == "N/A":
        return None
    return text


def get_omdb_summary(imdb_id, api_key):
    """Fetch the thin summary for one IMDb id, or None if OMDB can't supply it.

    A deliberately separate, `requests`-only copy of the fetch in
    sync_sheet_to_json.py rather than an import: that module pulls in pandas,
    which would then have to be installed on every deploy for the sake of
    fifteen lines. The normalization rules are kept identical on both sides, so
    either authoring path produces the same file.
    """
    url = f"https://www.omdbapi.com/?i={imdb_id}&apikey={api_key}"
    try:
        response = requests.get(url, timeout=20)
        response.raise_for_status()
        data = response.json()
    except requests.exceptions.RequestException as e:
        print(f"Error fetching OMDB data for {imdb_id}: {e}")
        return None
    except json.JSONDecodeError as e:
        print(f"Error decoding OMDB response for {imdb_id}: {e}")
        return None

    if data.get("Response") != "True":
        print(f"OMDB has no record for {imdb_id}: {data.get('Error', 'unknown error')}")
        return None

    summary = {"imdbID": imdb_id}
    for source_key, field in SUMMARY_FIELDS.items():
        summary[field] = _clean(data.get(source_key))

    # IMDb, Rotten Tomatoes, Metacritic -- whichever OMDB has, lowercased to the
    # keys films.json uses. A score frozen at the moment the film was added: this
    # is fetched once per OMDB_VERSION, so bumping that constant is also how a
    # stale Rotten Tomatoes percentage gets refreshed.
    ratings = [
        {"source": r["Source"], "value": r["Value"]}
        for r in (data.get("Ratings") or [])
        if isinstance(r, dict) and r.get("Source") and r.get("Value")
    ]
    if ratings:
        summary["ratings"] = ratings

    summary[OMDB_VERSION_FIELD] = OMDB_VERSION

    if not summary.get("title"):
        # The frontend keys its rows on a title; a summary without one is worse
        # than no summary, which renders as a placeholder row instead.
        print(f"OMDB returned no title for {imdb_id}; not caching it.")
        return None

    return summary


# Bump this when the fields below change, so films cached under an older stamp
# are looked up again. Mirrors TMDB_FETCH_VERSION in sync_sheet_to_json.py, and
# for the same reason: a new field is worthless if only films added afterwards
# have it.
# v1: trailerKey.
# v2: added tagline, plot, cast, and backdropImages.
# v3: added cinematographer, and raised the backdrop count for the stills strip.
# v4: replaced the cinematographer string with a `crew` list carrying headshots
#     and TMDb ids, so the crew renders as person cards like the cast does.
TMDB_VERSION = 4
TMDB_VERSION_FIELD = "tmdbVersion"

# What one TMDb lookup contributes, and therefore what a re-stamp overwrites.
TMDB_FIELDS = ("trailerKey", "tagline", "plot", "cast", "backdropImages", "crew")

# Fields an older version wrote that the current one doesn't. Popped on re-stamp,
# so a retired field leaves the cache instead of lingering on whichever records
# happened to be written while it existed.
TMDB_RETIRED_FIELDS = ("cinematographer",)

# The crew jobs worth a card, in the order they should read. Taken from TMDb
# rather than OMDB even for the director, whose name OMDB also gives: only TMDb
# supplies the person id and the headshot that make a card a face and a link.
# Editor, composer and the rest are a film page's detail, not a row's.
TMDB_CREW_JOBS = ("Director", "Writer", "Screenplay", "Story", "Director of Photography")

# A film with eleven credited writers gets the first few. Bounded because every
# entry is ~120 bytes on a file the whole site downloads.
TMDB_CREW_LIMIT = 6

TMDB_PROFILE_IMAGE_BASE = "https://image.tmdb.org/t/p/w185"
TMDB_BACKDROP_IMAGE_BASE = "https://image.tmdb.org/t/p/w1280"

# Deliberately smaller than the club films' twelve. These render in a row's
# expanded panel rather than on a page of their own, and every one of them is
# bytes in the bundle for every visitor.
TMDB_CAST_LIMIT = 8

# The row wash takes the first; the panel's stills strip opens the lot in a
# lightbox. Matches the club films' limit -- a still is one short URL, and this
# is the only look at a film the site has for one the club never watched.
TMDB_BACKDROP_LIMIT = 6

# Distinguishes "TMDb answered and had nothing" from "the request failed", which
# is the difference between stamping a summary done and retrying it next deploy.
TMDB_FAILED = object()


def _tmdb_get(url, tmdb_bearer_token, what):
    """One TMDb request. Returns the parsed body, or TMDB_FAILED."""
    headers = {"Authorization": f"Bearer {tmdb_bearer_token}", "accept": "application/json"}
    try:
        response = requests.get(url, headers=headers, timeout=20)
        response.raise_for_status()
        return response.json()
    except (requests.exceptions.RequestException, json.JSONDecodeError) as e:
        print(f"Error fetching {what}: {e}")
        return TMDB_FAILED


def _pick_trailer(videos):
    """The primary YouTube trailer's key, official preferred, or None.

    The same rule get_tmdb_film_details applies to club films, so a film on a
    list and a film in the club end up pointing at the same video.
    """
    trailers = [
        v for v in videos
        if v.get("site") == "YouTube" and v.get("type") == "Trailer" and v.get("key")
    ]
    if not trailers:
        return None
    official = next((v for v in trailers if v.get("official")), None)
    return (official or trailers[0])["key"]


def _pick_cast(credits):
    """Top-billed cast, each with the TMDb id that makes the name a link.

    Club films resolve a name to an id through the per-film `personProfiles`
    map, because the club's person modal is keyed by name. Nothing here has a
    modal to open -- a cache film's cast member has no club filmography -- so the
    id rides on the entry itself and the name links straight out to TMDb.
    """
    members = sorted(credits.get("cast") or [], key=lambda c: c.get("order", 9999))
    cast = []
    for member in members[:TMDB_CAST_LIMIT]:
        name = member.get("name")
        if not name:
            continue
        profile_path = member.get("profile_path")
        cast.append({
            "name": name,
            "character": member.get("character") or None,
            "profileUrl": f"{TMDB_PROFILE_IMAGE_BASE}{profile_path}" if profile_path else None,
            "tmdbId": member.get("id"),
        })
    return cast


def _pick_backdrops(images):
    """Wide scene art for the row backgrounds, textless first.

    Same ordering as the club films' backdrops: an image with no language on it
    is a clean frame, one with a language is usually a title card.
    """
    backdrops = sorted(
        (images or {}).get("backdrops") or [],
        key=lambda b: (b.get("iso_639_1") is not None, -(b.get("vote_average") or 0)),
    )
    return [
        f"{TMDB_BACKDROP_IMAGE_BASE}{b['file_path']}"
        for b in backdrops[:TMDB_BACKDROP_LIMIT]
        if b.get("file_path")
    ]


def _pick_crew(credits):
    """The crew worth a card, each with the id and headshot that make it one.

    Ordered by job rather than by TMDb's own crew order, so every film's panel
    reads director-first. The raw job string is stored, not a display label: what
    a row calls "Cinematography" is a frontend decision, and changing it should
    not mean refetching every film.
    """
    people = []
    seen = set()
    for member in credits.get("crew") or []:
        job, name = member.get("job"), member.get("name")
        if job not in TMDB_CREW_JOBS or not name:
            continue
        # One card per person per job: TMDb credits some people twice.
        key = (name.strip().lower(), job)
        if key in seen:
            continue
        seen.add(key)
        profile_path = member.get("profile_path")
        people.append({
            "name": name,
            "job": job,
            "profileUrl": f"{TMDB_PROFILE_IMAGE_BASE}{profile_path}" if profile_path else None,
            "tmdbId": member.get("id"),
        })

    people.sort(key=lambda p: TMDB_CREW_JOBS.index(p["job"]))
    return people[:TMDB_CREW_LIMIT]


def get_tmdb_details(imdb_id, tmdb_bearer_token):
    """Everything TMDb contributes to one summary, or TMDB_FAILED.

    Two requests, because TMDb is keyed by its own ids: `find` turns the IMDb id
    into one, and a single details call appends credits, videos, and images to
    the record. Adding a field to TMDB_FIELDS costs nothing extra at request
    time -- it is already in this response.

    An id TMDb has no record of answers with empty fields rather than
    TMDB_FAILED: that is an answer, and re-asking it every deploy would be two
    requests a film forever.
    """
    found = _tmdb_get(
        f"https://api.themoviedb.org/3/find/{imdb_id}?external_source=imdb_id",
        tmdb_bearer_token,
        f"TMDb id for {imdb_id}",
    )
    if found is TMDB_FAILED:
        return TMDB_FAILED

    tmdb_id = None
    for media_type in ("movie", "tv"):
        results = found.get(f"{media_type}_results") or []
        if results:
            tmdb_id = results[0].get("id")
            break

    if not tmdb_id:
        print(f"TMDb has no record for {imdb_id}; storing an empty enrichment.")
        return {field: None for field in TMDB_FIELDS}

    data = _tmdb_get(
        f"https://api.themoviedb.org/3/{media_type}/{tmdb_id}"
        "?append_to_response=credits,videos,images"
        # Textless and English stills only, so a row's background is scene art
        # rather than a foreign title card.
        "&include_image_language=en,null",
        tmdb_bearer_token,
        f"TMDb details for {imdb_id}",
    )
    if data is TMDB_FAILED:
        return TMDB_FAILED

    credits = data.get("credits") or {}

    return {
        "trailerKey": _pick_trailer((data.get("videos") or {}).get("results") or []),
        "crew": _pick_crew(credits) or None,
        "tagline": _clean(data.get("tagline")),
        # TMDb calls it the overview; the field is named for the club films' own
        # `plot` so one panel component can render either shape.
        "plot": _clean(data.get("overview")),
        "cast": _pick_cast(credits) or None,
        "backdropImages": _pick_backdrops(data.get("images")) or None,
    }


# --- Where to stream it -------------------------------------------------------
#
# The third source, and the only one that goes stale on its own: a film leaves
# Tubi or lands on Netflix without anything in this repo changing. So instead of
# a version stamp alone, each summary records the day it was last asked about
# (`streamCheckedAt`), and anything older than STREAM_RECHECK_DAYS is asked
# again. What it stores is `streamOffers`: the services that have the film, best
# first, each marked free, library, subscription, rent or buy, so a row can list
# them and say which cost nothing. `[]` means "asked, nothing streams it";
# absent means not asked yet, the same distinction `trailerKey` keeps.
#
# JustWatch's public GraphQL endpoint (the one its own site uses) answers with
# every US offer for a title. It has no key and no published contract, so a
# failure of any kind stamps nothing and the next deploy tries again: an outage
# must not record a film as unstreamable.
#
# A member's own link on their log entry is listed above these; see
# `resolveStreamOptions` in `src/utils/streamUrl.ts`.

# Bump to recheck every film at the next deploy, whatever its date says.
# v1: streamUrl, picked from JustWatch's US offers.
# v2: streamOffers, every service that has it, in place of the one pick.
STREAM_VERSION = 2
STREAM_VERSION_FIELD = "streamVersion"
STREAM_CHECKED_FIELD = "streamCheckedAt"
STREAM_RECHECK_DAYS = 30
STREAM_OFFERS_FIELD = "streamOffers"
# Fields an older version wrote, popped when a film is checked again.
STREAM_RETIRED_FIELDS = ("streamUrl",)

# A row's list stays short: past this many the rest are rentals nobody wants.
STREAM_OFFER_LIMIT = 6

JUSTWATCH_URL = "https://apis.justwatch.com/graphql"
JUSTWATCH_QUERY = """
query Search($q: String!) {
  popularTitles(country: US, first: 5, filter: {searchQuery: $q}) {
    edges { node {
      content(country: US, language: "en") { externalIds { imdbId } }
      offers(country: US, platform: WEB) {
        monetizationType
        retailPrice(language: "en")
        audioLanguages
        package { clearName }
        standardWebURL
      }
    } }
  }
}
"""

# The order offers are listed in: free with no account, then free with a library
# card, then the major subscription services, then the smaller ones, then rent
# or buy. Within a tier, the order of the hosts listed. The first is the one the
# watch-along opens. Every host here is one the watch-along extension runs on
# (`extension/manifest.json`), so any of them can drive one; an offer anywhere
# else is ignored. The third value is what the site calls the tier.
STREAM_TIERS = (
    ({"FREE", "ADS"}, ("tubitv.com", "pluto.tv", "plex.tv", "youtube.com", "amazon.com"), "free"),
    ({"FREE", "ADS"}, ("kanopy.com", "hoopladigital.com"), "library"),
    (
        {"FLATRATE"},
        (
            "netflix.com",
            "max.com",
            "hbomax.com",
            "amazon.com",
            "hulu.com",
            "disneyplus.com",
            "tv.apple.com",
            "peacocktv.com",
            "paramountplus.com",
        ),
        "subscription",
    ),
    ({"FLATRATE"}, ("criterionchannel.com", "mubi.com", "shudder.com"), "subscription"),
    ({"RENT"}, ("amazon.com", "tv.apple.com"), "rent"),
    ({"BUY"}, ("amazon.com", "tv.apple.com"), "buy"),
)

# Hosts that are one service under two names, so it is listed once.
SAME_SERVICE = {"hbomax.com": "max.com"}

# Amazon lists add-on channels ("MGM+ Amazon Channel") under its own host. Those
# need a second subscription on top of Prime, so for each kind of offer only
# Amazon's own packages count.
AMAZON_PACKAGES = {
    "FREE": {"Amazon Prime Video Free with Ads"},
    "ADS": {"Amazon Prime Video Free with Ads"},
    "FLATRATE": {"Amazon Prime Video", "Amazon Prime Video with Ads"},
    "RENT": {"Amazon Video"},
    "BUY": {"Amazon Video"},
}

# Query parameters that only say who sent the click.
TRACKING_PARAMS = {"at", "ct", "itscg", "itsct", "source", "irmp", "irad", "searchReferral"}

# Distinguishes "JustWatch didn't answer" from "it answered with nothing".
STREAM_FAILED = object()


def _host(url):
    host = (urlsplit(url).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


def _host_matches(host, domain):
    return host == domain or host.endswith("." + domain)


def _clean_stream_url(url):
    """The offer's link in the form the site stores, or None if it can't be.

    Amazon's links become the `/gp/video/detail/<gti>` form films.json already
    uses, and Tubi's gain `start=true` as the club's Tubi links have, so the
    film starts when the page opens. Tracking parameters are dropped. https only:
    the site is served over it.
    """
    parts = urlsplit(url.strip())
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return None
    host = _host(url)

    if _host_matches(host, "amazon.com"):
        gti = dict(parse_qsl(parts.query)).get("gti")
        if not gti:
            match = re.search(r"(amzn1\.dv\.gti\.[0-9a-f-]+)", url)
            gti = match.group(1) if match else None
        return f"https://www.amazon.com/gp/video/detail/{gti}?autoplay=0" if gti else None

    query = [
        (k, v)
        for k, v in parse_qsl(parts.query, keep_blank_values=True)
        if not k.startswith("utm_") and k not in TRACKING_PARAMS
    ]
    if _host_matches(host, "tubitv.com") and not any(k == "start" for k, _ in query):
        query.append(("start", "true"))
    return urlunsplit(("https", parts.netloc, parts.path, urlencode(query), ""))


def _main_audio(offers):
    """The language most offers' audio is in, taken as the film's own.

    JustWatch says what each offer is dubbed in but not what the film was made
    in, and a free service sometimes carries only a dub (Tubi's Spanish-dubbed
    copy of a Danny Kaye musical, say). The majority is almost always the
    original. None when no offer says.
    """
    counts = {}
    for offer in offers or []:
        for lang in set(offer.get("audioLanguages") or []):
            counts[lang] = counts.get(lang, 0) + 1
    return max(counts, key=lambda lang: (counts[lang], lang)) if counts else None


def _price(text):
    """`"$3.99"` -> 3.99, for comparing; None for anything else."""
    match = re.search(r"(\d+(?:\.\d+)?)", text or "")
    return float(match.group(1)) if match else None


def collect_stream_offers(offers):
    """JustWatch's offers as the site lists them: best first, one per service.

    Each is `{"url", "kind"}`, plus `"price"` (e.g. `"$3.99"`) on a rental or a
    purchase, the lowest JustWatch lists for that service. A service with
    several offers keeps its best: Amazon free with ads beats Amazon rent.

    An offer whose audio is listed and leaves out the film's own language is a
    dub, and is passed over. One that lists none is taken on trust.
    """
    audio = _main_audio(offers)
    best = {}
    for offer in offers or []:
        url = offer.get("standardWebURL")
        kind = offer.get("monetizationType")
        package = (offer.get("package") or {}).get("clearName") or ""
        if not url or not kind:
            continue
        langs = offer.get("audioLanguages") or []
        if audio and langs and audio not in langs:
            continue
        host = _host(url)
        for tier, (kinds, domains, label) in enumerate(STREAM_TIERS):
            if kind not in kinds:
                continue
            rank = next((i for i, d in enumerate(domains) if _host_matches(host, d)), None)
            if rank is None:
                continue
            if _host_matches(host, "amazon.com") and package not in AMAZON_PACKAGES[kind]:
                break
            cleaned = _clean_stream_url(url)
            if not cleaned:
                break
            service = SAME_SERVICE.get(domains[rank], domains[rank])
            key = (tier, rank)
            price = offer.get("retailPrice") if label in ("rent", "buy") else None
            held = best.get(service)
            if held is None or key < held["key"]:
                best[service] = {"key": key, "url": cleaned, "kind": label, "price": price}
            elif key == held["key"] and price and (
                not held["price"] or (_price(price) or 0) < (_price(held["price"]) or 0)
            ):
                held["price"] = price
            break

    listed = sorted(best.values(), key=lambda o: o["key"])[:STREAM_OFFER_LIMIT]
    return [
        {"url": o["url"], "kind": o["kind"], **({"price": o["price"]} if o["price"] else {})}
        for o in listed
    ]


def get_stream_offers(imdb_id, title):
    """Where one film streams in the US, `[]` if nowhere, or STREAM_FAILED.

    JustWatch searches by title, so the hit is matched back on the IMDb id: a
    title search for "Thief" returns a dozen films, and only the id says which
    one this is. No match is an answer (it doesn't list the film), not a failure.
    """
    body = {"query": JUSTWATCH_QUERY, "variables": {"q": title}}
    try:
        response = requests.post(
            JUSTWATCH_URL,
            json=body,
            headers={"User-Agent": "Mozilla/5.0 (film club stream lookup)"},
            timeout=20,
        )
        response.raise_for_status()
        data = response.json()
    except (requests.exceptions.RequestException, json.JSONDecodeError) as e:
        print(f"Error fetching stream offers for {imdb_id}: {e}")
        return STREAM_FAILED

    if data.get("errors") or not isinstance(data.get("data"), dict):
        print(f"JustWatch answered {imdb_id} with an error: {data.get('errors')}")
        return STREAM_FAILED

    edges = ((data["data"].get("popularTitles") or {}).get("edges")) or []
    for edge in edges:
        node = edge.get("node") or {}
        ids = (node.get("content") or {}).get("externalIds") or {}
        if ids.get("imdbId") == imdb_id:
            return collect_stream_offers(node.get("offers"))
    return []


# The order kinds are listed in, matching STREAM_TIERS.
STREAM_KINDS = ("free", "library", "subscription", "rent", "buy")


def _keep_manual_offers(stored, found):
    """JustWatch's offers, plus the ones added by hand (`"manual": true`).

    A hand-added offer is there because JustWatch doesn't list it, so a recheck
    must not drop it. It replaces a found offer on the same service, and takes
    its place in the free-first order, which the bundled index relies on.
    """
    manual = [offer for offer in stored or [] if offer.get("manual")]
    if not manual:
        return found
    hosts = {_host(offer["url"]) for offer in manual}
    offers = manual + [offer for offer in found if _host(offer["url"]) not in hosts]
    return sorted(offers, key=lambda offer: STREAM_KINDS.index(offer["kind"]))


def _stream_due(summary, today):
    if summary.get(STREAM_VERSION_FIELD) != STREAM_VERSION:
        return True
    try:
        checked = datetime.date.fromisoformat(summary.get(STREAM_CHECKED_FIELD) or "")
    except ValueError:
        return True
    return (today - checked).days >= STREAM_RECHECK_DAYS


def add_stream_links(summaries, today=None, lookup=None, pause=0.25):
    """Fills `streamOffers` on every summary not checked in STREAM_RECHECK_DAYS.

    Runs over the whole cache, like the TMDb half, so a film that left a service
    drops off its list within a month however long ago it was logged. A summary
    with no title is skipped: the search has nothing to ask with.
    """
    today = today or datetime.date.today()
    lookup = lookup or get_stream_offers
    due = [
        imdb_id
        for imdb_id, summary in summaries.items()
        if summary.get("title") and _stream_due(summary, today)
    ]
    for index, imdb_id in enumerate(due):
        if index and pause:
            time.sleep(pause)
        summary = summaries[imdb_id]
        offers = lookup(imdb_id, summary["title"])
        if offers is STREAM_FAILED:
            print(f"Leaving {imdb_id}'s stream offers as they were; JustWatch did not answer.")
            continue
        offers = _keep_manual_offers(summary.get(STREAM_OFFERS_FIELD), offers)
        summary[STREAM_OFFERS_FIELD] = offers
        for field in STREAM_RETIRED_FIELDS:
            summary.pop(field, None)
        summary[STREAM_CHECKED_FIELD] = today.isoformat()
        summary[STREAM_VERSION_FIELD] = STREAM_VERSION
        listed = ", ".join(f"{_host(o['url'])} ({o['kind']})" for o in offers)
        print(f"Stream offers for {imdb_id}: {listed or 'none in the US'}")


# Distinguishes "failed to load" from a file that legitimately holds null.
LOAD_FAILED = object()


def _load_json(path, expected_type):
    """Reads a JSON file, treating a missing one as empty.

    Returns LOAD_FAILED for anything the caller can't work with — unparseable,
    or the wrong shape — so a corrupt file stops the deploy rather than silently
    pruning the whole cache.
    """
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except FileNotFoundError:
        print(f"No file at {path}; treating it as empty.")
        return expected_type()
    except json.JSONDecodeError as e:
        print(f"Error: {path} is not valid JSON: {e}")
        return LOAD_FAILED

    if not isinstance(data, expected_type):
        print(f"Error: {path} should hold a JSON {expected_type.__name__}.")
        return LOAD_FAILED
    return data


def _load_watched_dir(path):
    """Every member's watch log, keyed by file name (`jacob` for `jacob.json`).

    A missing directory is no logs at all. A file that isn't a JSON array fails
    the whole load, for the same reason `_load_json` does: pruning against a log
    that couldn't be read would evict summaries it still uses.
    """
    if not os.path.isdir(path):
        print(f"No directory at {path}; treating the watch logs as empty.")
        return {}

    logs = {}
    for name in sorted(os.listdir(path)):
        if not name.endswith(".json"):
            continue
        data = _load_json(os.path.join(path, name), list)
        if data is LOAD_FAILED:
            return LOAD_FAILED
        logs[name[: -len(".json")]] = data
    return logs


def _collect_ids(entries, source):
    """The valid IMDb ids among a sequence of `{"imdbID": ...}` records."""
    found = set()
    for entry in entries or []:
        imdb_id = entry.get("imdbID") if isinstance(entry, dict) else None
        if not imdb_id:
            continue
        if not IMDB_ID_PATTERN.match(imdb_id):
            print(f"Skipping malformed IMDb id in {source}: {imdb_id!r}")
            continue
        found.add(imdb_id)
    return found


def _collect_bare_ids(ids, source):
    """The valid IMDb ids among a sequence of plain id strings.

    The banner selection stores ids rather than records — there is nothing else
    to say about a film that is only there to supply a picture — so it needs its
    own collector rather than `_collect_ids`.
    """
    found = set()
    for imdb_id in ids or []:
        if not isinstance(imdb_id, str):
            continue
        if not IMDB_ID_PATTERN.match(imdb_id):
            print(f"Skipping malformed IMDb id in {source}: {imdb_id!r}")
            continue
        found.add(imdb_id)
    return found


def collect_referenced_ids(lists_data, watched_data, club_data):
    """Every IMDb id referenced by a list, a watch log, or a profile banner.

    The union across *all* of them matters for pruning: dropping a film from one
    list must not evict a summary another list — or somebody's watch log, or the
    banner on their profile — still uses.
    """
    referenced = set()
    for film_list in lists_data:
        if not isinstance(film_list, dict):
            continue
        referenced |= _collect_ids(film_list.get("entries"), f"list {film_list.get('id')!r}")

    for owner, entries in watched_data.items():
        if not isinstance(entries, list):
            print(f"Skipping watch log for {owner!r}: expected a list of entries.")
            continue
        referenced |= _collect_ids(entries, f"{owner}'s watch log")

    for member in club_data:
        if not isinstance(member, dict):
            continue
        referenced |= _collect_bare_ids(
            member.get("backdropFilms"), f"{member.get('name')!r}'s banner"
        )

    return referenced


def add_tmdb_details(summaries, tmdb_bearer_token):
    """Fills the TMDb half of every summary not already stamped current.

    Runs over the whole cache rather than only the films fetched this time, so
    bumping TMDB_VERSION backfills films cached before a field existed instead of
    leaving the site with two generations of record. A summary already carrying
    the current stamp is skipped, which is what keeps this one lookup per film
    per version.

    Empty fields are dropped rather than stored as null, with one exception:
    `trailerKey` keeps its null, because the frontend reads absent as "the member
    may still be waiting on CI" and null as "there is none". Everything else
    reads the same either way, and an absent key is smaller.
    """
    stale = [
        imdb_id
        for imdb_id, summary in summaries.items()
        if summary.get(TMDB_VERSION_FIELD) != TMDB_VERSION
    ]
    if not stale:
        return

    if not tmdb_bearer_token:
        print(f"TMDB_KEY is not set; leaving {len(stale)} film(s) unenriched for now.")
        return

    for imdb_id in stale:
        summary = summaries[imdb_id]
        details = get_tmdb_details(imdb_id, tmdb_bearer_token)
        if details is TMDB_FAILED:
            # Left unstamped on purpose: the next deploy tries again rather than
            # recording an outage as "this film has nothing".
            print(f"Leaving {imdb_id} unenriched; TMDb did not answer.")
            continue

        for field in TMDB_FIELDS:
            value = details.get(field)
            if value is None and field != "trailerKey":
                summary.pop(field, None)
            else:
                summary[field] = value
        for field in TMDB_RETIRED_FIELDS:
            summary.pop(field, None)
        summary[TMDB_VERSION_FIELD] = TMDB_VERSION
        print(
            f"Enriched {imdb_id}: "
            + ", ".join(f for f in TMDB_FIELDS if summary.get(f) is not None)
        )


def enrich_list_films(
    lists_path, watched_dir, films_path, list_films_path, api_key, tmdb_key=None, club_path=None
):
    """Refresh the summary cache. Returns True on success (no-op included)."""
    lists_data = _load_json(lists_path, list)
    watched_data = _load_watched_dir(watched_dir)
    films_data = _load_json(films_path, list)
    club_data = _load_json(club_path or DEFAULT_CLUB_PATH, list)
    cache = _load_json(list_films_path, dict)
    if LOAD_FAILED in (lists_data, watched_data, films_data, club_data, cache):
        return False

    club_film_ids = {f["imdbID"] for f in films_data if isinstance(f, dict) and "imdbID" in f}
    # A list, a watch log, or a banner may well name a film the club watched;
    # that one resolves against films.json in the frontend and needs no summary.
    wanted = collect_referenced_ids(lists_data, watched_data, club_data) - club_film_ids

    pruned = sorted(set(cache) - wanted)
    # Copied rather than aliased: the enrichment passes fill fields in place, and
    # a summary shared with `cache` would make the "already up to date"
    # comparison below compare the file against itself and skip the write.
    updated = {imdb_id: dict(cache[imdb_id]) for imdb_id in cache if imdb_id in wanted}
    for imdb_id in pruned:
        print(f"Pruning unreferenced summary: {imdb_id}")

    missing = sorted(wanted - set(updated))
    # Cached under an older OMDB_VERSION: the record is usable, it just predates
    # a field. Refetched like the TMDb half, and merged rather than replaced so a
    # film doesn't lose its TMDb enrichment to an OMDB refresh.
    stale = sorted(
        imdb_id
        for imdb_id, summary in updated.items()
        if summary.get(OMDB_VERSION_FIELD) != OMDB_VERSION
    )

    if not api_key:
        if missing:
            # A film with no summary at all has no title, and renders as a
            # placeholder row — worth failing the deploy over, unlike a refresh.
            print(f"Error: OMDB_API_KEY is not set; cannot fetch {len(missing)} new list film(s).")
            return False
        if stale:
            print(f"OMDB_API_KEY is not set; leaving {len(stale)} film(s) on an older record.")

    if api_key:
        for imdb_id in missing:
            print(f"Fetching OMDB summary for list film {imdb_id}...")
            summary = get_omdb_summary(imdb_id, api_key)
            if summary:
                updated[imdb_id] = summary

        for imdb_id in stale:
            print(f"Refreshing OMDB summary for {imdb_id}...")
            summary = get_omdb_summary(imdb_id, api_key)
            if summary:
                # A failed refresh leaves the old record unstamped, so the next
                # deploy tries again — the same rule the TMDb half follows.
                updated[imdb_id].update(summary)

    add_tmdb_details(updated, tmdb_key)
    add_stream_links(updated)

    # Sorted keys so the diff of a generated file stays readable.
    ordered = {imdb_id: updated[imdb_id] for imdb_id in sorted(updated)}
    if ordered == cache:
        print(f"{list_films_path} is already up to date.")
        return True

    try:
        with open(list_films_path, "w", encoding="utf-8") as f:
            json.dump(ordered, f, indent=2, ensure_ascii=False)
            f.write("\n")
    except IOError as e:
        print(f"Error writing {list_films_path}: {e}")
        return False

    print(f"Wrote {list_films_path}: {len(ordered)} summaries ({len(missing)} fetched, {len(pruned)} pruned).")
    return True


def main():
    return enrich_list_films(
        os.environ.get("LISTS_PATH", DEFAULT_LISTS_PATH),
        os.environ.get("WATCHED_DIR", DEFAULT_WATCHED_DIR),
        os.environ.get("JSON_PATH", DEFAULT_FILMS_PATH),
        os.environ.get("LIST_FILMS_PATH", DEFAULT_LIST_FILMS_PATH),
        os.environ.get("OMDB_API_KEY"),
        os.environ.get("TMDB_KEY"),
        os.environ.get("CLUB_PATH", DEFAULT_CLUB_PATH),
    )


if __name__ == "__main__":
    sys.exit(0 if main() else 1)
