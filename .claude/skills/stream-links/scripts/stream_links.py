#!/usr/bin/env python3
"""Find, check and fill where the club's films stream.

Two kinds of film keep their streaming links in two places:

- **Logged and listed films** (members' watch logs, lists, profile banners)
  get `streamOffers` in `src/assets/listFilms.json`. CI fills these on every
  deploy (`.github/scripts/enrich_list_films.py`, rechecked monthly); the
  `logged` command runs the same lookup on demand.
- **Club films** have one link each in `src/assets/films.json`: `streamUrl`,
  else `noStreaming: true`, else a Criterion Channel page guessed from the
  title (see `getFilmWatchUrl` in `src/utils/filmUtils.ts`). Nothing refreshes
  these automatically; `club-audit` finds the dead ones and `club-fix` replaces
  them.

The JustWatch lookup and the pick order (free, library card, major
subscriptions, smaller subscriptions, rent, buy; dubs skipped; only sites the
watch-along extension runs on) are imported from the CI script, so this tool
and CI never disagree about which link is best.

Run from the repo root:

    python3 .claude/skills/stream-links/scripts/stream_links.py logged [--all] [--ids tt..] [--dry-run]
    python3 .claude/skills/stream-links/scripts/stream_links.py club-audit [--ids tt..] [--json]
    python3 .claude/skills/stream-links/scripts/stream_links.py club-fix [--ids tt..] [--include-unlinked] [--apply]
    python3 .claude/skills/stream-links/scripts/stream_links.py verify [--logged] [--club] [--ids tt..]

Every check fetches the page from this machine, so "unavailable" means
unavailable *here* (Netflix and Amazon answer by region).
"""

import argparse
import datetime
import json
import os
import re
import sys
import time
import warnings

warnings.filterwarnings("ignore")  # requests' dependency-version chatter

ROOT = os.getcwd()
sys.path.insert(0, os.path.join(ROOT, ".github", "scripts"))
try:
    import enrich_list_films as ci  # noqa: E402
except ImportError:
    sys.exit("Run this from the film-club repo root (needs .github/scripts/enrich_list_films.py).")

import requests  # noqa: E402

FILMS_PATH = os.path.join(ROOT, "src/assets/films.json")
LIST_FILMS_PATH = os.path.join(ROOT, "src/assets/listFilms.json")

BROWSER_UA = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)

# Single-page apps answer 200 for any id, so a fetch proves nothing either way.
UNVERIFIABLE_HOSTS = ("kanopy.com", "hoopladigital.com", "plex.tv", "pluto.tv", "max.com",
                      "hbomax.com", "disneyplus.com", "hulu.com", "paramountplus.com",
                      "peacocktv.com", "tv.apple.com", "mubi.com", "shudder.com")


# --- JSON files, written back in the exact form they were read ------------------

def load_json(path):
    with open(path, encoding="utf-8") as f:
        raw = f.read()
    return json.loads(raw), raw.endswith("\n")


def save_json(path, data, trailing_newline):
    text = json.dumps(data, indent=2, ensure_ascii=False) + ("\n" if trailing_newline else "")
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(tmp, path)


# --- Checking a link -------------------------------------------------------------

def check_url(url):
    """(`ok` | `dead` | `unavailable` | `unverified` | `error`, detail).

    `dead` is a 4xx/5xx after redirects; `unavailable` is a page that loads but
    says the title can't be watched (Amazon's buy box, Netflix's region notice,
    Tubi bouncing to its home page). `unverified` is a site whose pages are
    filled in by script, which a plain fetch can't see into.
    """
    host = ci._host(url)
    try:
        response = requests.get(
            url,
            headers={"User-Agent": BROWSER_UA, "Accept-Language": "en-US"},
            timeout=25,
            allow_redirects=True,
        )
    except requests.exceptions.RequestException as e:
        return "error", str(e)[:80]

    if response.status_code >= 400:
        return "dead", f"HTTP {response.status_code}"
    body = response.text
    final = response.url

    if ci._host_matches(host, "amazon.com"):
        if "No longer available" in body or '"TITLE_UNAVAILABLE"' in body:
            return "unavailable", "Amazon: no longer available in this region"
        message = re.search(r'data-testid="entitlement-message"[^>]*>([^<]*)', body)
        return "ok", f"Amazon: {message.group(1).strip()}" if message else "Amazon"
    if ci._host_matches(host, "netflix.com"):
        if re.search(r"isn.t available to watch in your country", body):
            return "unavailable", "Netflix: not available in this country"
        return "ok", "Netflix"
    if ci._host_matches(host, "tubitv.com"):
        if "/movies/" not in final and "/series/" not in final:
            return "unavailable", f"Tubi redirected to {final}"
        return "ok", "Tubi"
    if ci._host_matches(host, "criterionchannel.com"):
        return "ok", "Criterion Channel"
    if any(ci._host_matches(host, h) for h in UNVERIFIABLE_HOSTS):
        return "unverified", f"{host} renders by script; open it to be sure"
    return "ok", host


# --- Club films --------------------------------------------------------------------

def is_pod(film):
    return bool(film.get("popcornPod") or film.get("holidayPod"))


def criterion_guess(title):
    slug = re.sub(r"^-+|-+$", "", re.sub(r"[^a-z0-9]+", "-", title.lower()))
    return f"https://www.criterionchannel.com/videos/{slug}"


def club_watch_url(film):
    """(url or None, source). Mirrors `getFilmWatchUrl` in src/utils/filmUtils.ts."""
    if film.get("noStreaming"):
        return None, "noStreaming"
    if film.get("streamUrl"):
        return film["streamUrl"], "streamUrl"
    if is_pod(film):
        return None, "pod (no link)"
    if film.get("title"):
        return criterion_guess(film["title"]), "guessed Criterion"
    return None, "no title"


def select(films, ids):
    if not ids:
        return films
    wanted = set(ids)
    chosen = [f for f in films if f.get("imdbID") in wanted]
    missing = wanted - {f.get("imdbID") for f in chosen}
    for imdb_id in sorted(missing):
        print(f"warning: {imdb_id} is not in this file", file=sys.stderr)
    return chosen


def audit(films, ids):
    rows = []
    for film in select(films, ids):
        url, source = club_watch_url(film)
        status, detail = check_url(url) if url else ("none", source)
        rows.append({
            "imdbID": film["imdbID"],
            "title": film.get("title"),
            "year": film.get("year"),
            "source": source,
            "url": url,
            "status": status,
            "detail": detail,
        })
        time.sleep(0.2)
    return rows


def cmd_club_audit(args):
    films, _ = load_json(FILMS_PATH)
    rows = audit(films, args.ids)
    if args.json:
        print(json.dumps(rows, indent=2, ensure_ascii=False))
        return 0
    bad = [r for r in rows if r["status"] in ("dead", "unavailable", "error")]
    none = [r for r in rows if r["status"] == "none"]
    unverified = [r for r in rows if r["status"] == "unverified"]
    print(f"{len(rows)} club films: {len(rows) - len(bad) - len(none) - len(unverified)} ok, "
          f"{len(bad)} broken, {len(none)} with no link, {len(unverified)} unverified\n")
    for label, group in (("BROKEN", bad), ("NO LINK", none), ("UNVERIFIED", unverified)):
        if not group:
            continue
        print(label)
        for r in group:
            print(f"  {r['imdbID']}  {r['title']} ({r['year']})  [{r['source']}]  {r['detail']}")
            if r["url"]:
                print(f"      {r['url']}")
        print()
    return 1 if bad else 0


def best_working_offer(imdb_id, title):
    """The first JustWatch offer, in CI's order, that checks out here.

    Returns (offer or None, all offers, notes). Offers that fail a check are
    skipped, so a stale JustWatch listing never becomes a new dead link.
    """
    offers = ci.get_stream_offers(imdb_id, title)
    if offers is ci.STREAM_FAILED:
        return None, None, ["JustWatch did not answer; try again later"]
    notes = []
    for offer in offers:
        status, detail = check_url(offer["url"])
        if status in ("ok", "unverified"):
            if status == "unverified":
                notes.append(f"picked an unverifiable site: {detail}")
            return offer, offers, notes
        notes.append(f"skipped {offer['url']}: {status} ({detail})")
    return None, offers, notes


def place_stream_fields(film, url):
    """The film with `streamUrl` set (or `noStreaming` when url is None), placed
    after `movieClubInfo` as the hand-set ones are, and the other cleared."""
    rest = {k: v for k, v in film.items() if k not in ("streamUrl", "noStreaming")}
    key, value = ("streamUrl", url) if url else ("noStreaming", True)
    out = {}
    for k, v in rest.items():
        out[k] = v
        if k == "movieClubInfo":
            out[key] = value
    if key not in out:
        out[key] = value
    return out


def cmd_club_fix(args):
    films, newline = load_json(FILMS_PATH)
    rows = audit(films, args.ids)
    targets = [r for r in rows if r["status"] in ("dead", "unavailable", "error")]
    if args.include_unlinked:
        targets += [r for r in rows if r["status"] == "none"]
    if not targets:
        print("Nothing to fix: every checked club film has a working link.")
        return 0

    changes = {}
    for r in targets:
        offer, offers, notes = best_working_offer(r["imdbID"], r["title"])
        print(f"{r['imdbID']}  {r['title']} ({r['year']})  was: {r['source']} -> {r['detail']}")
        for note in notes:
            print(f"    {note}")
        if offers is None:
            continue
        if offer:
            price = f" {offer['price']}" if offer.get("price") else ""
            print(f"    NEW  {offer['kind']}{price}  {offer['url']}")
            changes[r["imdbID"]] = offer["url"]
        elif r["status"] != "none":
            # Broken and nothing replaces it: mark it so the site stops linking
            # to a dead page.
            print("    NONE nothing streams it in the US; will set noStreaming")
            changes[r["imdbID"]] = None
        else:
            print("    NONE still nothing streams it")
        others = [o for o in (offers or []) if o is not offer]
        if others:
            print("    other listings: " + ", ".join(f"{ci._host(o['url'])} ({o['kind']})" for o in others))
        time.sleep(0.25)

    if not changes:
        print("\nNo changes to write.")
        return 0
    if not args.apply:
        print(f"\n{len(changes)} change(s) proposed. Re-run with --apply to write films.json.")
        return 0

    updated = [
        place_stream_fields(f, changes[f["imdbID"]]) if f.get("imdbID") in changes else f
        for f in films
    ]
    save_json(FILMS_PATH, updated, newline)
    print(f"\nWrote {len(changes)} change(s) to {os.path.relpath(FILMS_PATH, ROOT)}.")
    return 0


# --- Logged and listed films -------------------------------------------------------

def cmd_logged(args):
    cache, newline = load_json(LIST_FILMS_PATH)
    chosen = set(args.ids) if args.ids else None
    if chosen:
        for imdb_id in sorted(chosen - set(cache)):
            print(f"warning: {imdb_id} has no summary in listFilms.json "
                  "(CI adds one when a member logs or lists it)", file=sys.stderr)

    work = {k: dict(v) for k, v in cache.items() if chosen is None or k in chosen}
    if args.all or chosen:
        # Forget the stamps so every chosen film is asked again now.
        for summary in work.values():
            summary.pop(ci.STREAM_CHECKED_FIELD, None)
            summary.pop(ci.STREAM_VERSION_FIELD, None)
    ci.add_stream_links(work, today=datetime.date.today())

    changed = [k for k in work if work[k] != cache[k]]
    for k in changed:
        before = [ci._host(o["url"]) for o in cache[k].get("streamOffers") or []]
        after = [ci._host(o["url"]) for o in work[k].get("streamOffers") or []]
        if before != after:
            print(f"  {k} {work[k].get('title')}: {before or 'none'} -> {after or 'none'}")
    if args.dry_run:
        print(f"\nDry run: {len(changed)} summary(ies) would change.")
        return 0
    if changed:
        cache.update({k: work[k] for k in changed})
        save_json(LIST_FILMS_PATH, cache, newline)
    print(f"\n{len(changed)} summary(ies) updated in {os.path.relpath(LIST_FILMS_PATH, ROOT)}.")
    return 0


# --- Verifying what is stored ------------------------------------------------------

def cmd_verify(args):
    both = not (args.logged or args.club)
    problems = 0
    if args.logged or both:
        cache, _ = load_json(LIST_FILMS_PATH)
        print("Logged/listed films (listFilms.json streamOffers):")
        for imdb_id, summary in cache.items():
            if args.ids and imdb_id not in args.ids:
                continue
            for offer in summary.get("streamOffers") or []:
                status, detail = check_url(offer["url"])
                if status not in ("ok", "unverified"):
                    problems += 1
                    print(f"  {status.upper():11} {imdb_id} {summary.get('title')}: "
                          f"{offer['url']} ({detail})")
                time.sleep(0.15)
    if args.club or both:
        films, _ = load_json(FILMS_PATH)
        print("Club films (films.json):")
        for r in audit(films, args.ids):
            if r["status"] in ("dead", "unavailable", "error"):
                problems += 1
                print(f"  {r['status'].upper():11} {r['imdbID']} {r['title']}: {r['url']} ({r['detail']})")
    print(f"\n{problems} problem(s).")
    return 1 if problems else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("logged", help="refresh streamOffers in listFilms.json")
    p.add_argument("--all", action="store_true", help="recheck every film, ignoring the monthly stamp")
    p.add_argument("--ids", nargs="+", help="only these IMDb ids (always rechecked)")
    p.add_argument("--dry-run", action="store_true", help="show changes without writing")
    p.set_defaults(func=cmd_logged)

    p = sub.add_parser("club-audit", help="check every club film's watch link")
    p.add_argument("--ids", nargs="+")
    p.add_argument("--json", action="store_true")
    p.set_defaults(func=cmd_club_audit)

    p = sub.add_parser("club-fix", help="replace broken club film links from JustWatch")
    p.add_argument("--ids", nargs="+")
    p.add_argument("--include-unlinked", action="store_true",
                   help="also look for links for films marked noStreaming and pods with none")
    p.add_argument("--apply", action="store_true", help="write the changes to films.json")
    p.set_defaults(func=cmd_club_fix)

    p = sub.add_parser("verify", help="check that stored links still load")
    p.add_argument("--logged", action="store_true")
    p.add_argument("--club", action="store_true")
    p.add_argument("--ids", nargs="+")
    p.set_defaults(func=cmd_verify)

    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
