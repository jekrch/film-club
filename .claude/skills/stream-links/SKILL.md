---
name: stream-links
description: Find, check, refresh and fill where the film club's films stream — club films' single watch link in films.json and logged/listed films' streamOffers in listFilms.json. Use when asked to fix broken or missing streaming links, audit which films have working links, refresh streaming options, add links for newly logged or newly added club films, or change how streaming options are picked.
---

# Streaming links

Two kinds of film keep their links in two places, and only one is kept fresh
automatically. Know which you're dealing with before touching anything.

| Films                                         | Stored in                   | Shape                                                                                                              | Kept fresh by                                                      |
| --------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Logged, listed, banner films (not club films) | `src/assets/listFilms.json` | `streamOffers: [{url, kind, price?}]`, best first, up to 6; plus `streamCheckedAt`, `streamVersion`                | CI, every deploy (`enrich_list_films.py`), rechecked every 30 days |
| Club films                                    | `src/assets/films.json`     | one `streamUrl`, or `noStreaming: true`, or nothing (the site then guesses a Criterion Channel URL from the title) | nobody: audit and fix by hand with this skill                      |

A member can also paste their own link on a log entry (`streamUrl` in
`src/assets/watched/<member>.json`, set from the row's edit form). It heads that
row's Stream list. Don't edit those files; they're the members' own.

Pods (`popcornPod`/`holidayPod`) without a `streamUrl` show no link at all,
never a Criterion guess.

## The script

`scripts/stream_links.py`, run from the repo root. It imports the JustWatch
lookup and the pick order from `.github/scripts/enrich_list_films.py`, so it
always agrees with CI.

```bash
S=.claude/skills/stream-links/scripts/stream_links.py

python3 $S club-audit                       # every club film's link: ok / broken / none / unverified
python3 $S club-audit --ids tt0083190       # just these
python3 $S club-fix                         # propose replacements for broken club links (dry run)
python3 $S club-fix --apply                 # ...and write them into films.json
python3 $S club-fix --include-unlinked      # also look again at noStreaming films and linkless pods
python3 $S logged                           # refresh listFilms.json films that are due (what CI does)
python3 $S logged --all                     # recheck every logged/listed film now
python3 $S logged --ids tt0037059 --dry-run # recheck these, show what would change
python3 $S verify                           # fetch every stored link and report the broken ones
```

Every network call is to JustWatch's unofficial GraphQL endpoint and the
streaming sites themselves, from this machine, so availability is for this
machine's region (US). If JustWatch doesn't answer, nothing is written; retry
later.

## Workflows

**Fix broken club links**

1. `club-audit` to see what's broken and why (HTTP 404, Amazon "no longer
   available", Netflix region notice, Tubi bouncing to its home page).
2. `club-fix` (dry run). It checks each candidate before proposing it, skips
   any that fail, and sets `noStreaming` when nothing in the US streams the
   film. Read the proposals; it also lists the other listings found.
3. `club-fix --apply` once the proposals look right. It edits only the films it
   proposed, puts `streamUrl` after `movieClubInfo`, and keeps the file's
   formatting (2-space indent, no trailing newline).
4. Show the user `git diff src/assets/films.json`.

**A new club film was added** (it has no link yet, so the site guesses
Criterion): `club-audit --ids <id>`. If the guess 404s, `club-fix --ids <id>`.
If the guess works, leave it.

**New logged films**: nothing to do. CI fills them on the deploy after they're
logged. To see options before then: `logged --ids <id>`. A film with no summary
in `listFilms.json` yet can't be looked up: CI creates the summary from OMDB
first.

**Refresh everything** (say after a service shuffle): `logged --all`, then
`club-audit`. Report the changes, not the full output.

## Pick order

Free with ads (Tubi, Pluto TV, Plex, YouTube, Amazon's free tier), then free
with a library card (Kanopy, Hoopla), then major subscriptions (Netflix, Max,
Prime, Hulu, Disney+, Apple TV+, Peacock, Paramount+), then Criterion Channel,
MUBI and Shudder, then rent, then buy. One entry per service. Only sites the
watch-along extension runs on (`extension/manifest.json`), no Amazon add-on
channels, and no dubs: an offer whose audio leaves out the language most offers
share is skipped.

To change the order or add a service, edit `STREAM_TIERS` in
`.github/scripts/enrich_list_films.py`. Then bump `STREAM_VERSION` so CI
rechecks every film, and update `SERVICES` in `src/utils/streamUrl.ts` so the
site names it. A new host also has to be in the extension's manifest for the
watch-along to follow it.

## Things to know

- Kanopy, Hoopla, Plex, Pluto TV, Max, Disney+, Hulu, Apple TV and the rest
  build their pages in the browser, so a fetch can't tell a real title from a
  missing one. The script reports these as `unverified`. Say so rather than
  calling them working.
- Stored link formats: Amazon as
  `https://www.amazon.com/gp/video/detail/<gti>?autoplay=0`, Tubi with
  `?start=true`, tracking parameters stripped. Follow them if you set a link by
  hand.
- When JustWatch has nothing and the user knows where a film streams, set
  `streamUrl` by hand in `films.json` (club films). For a logged film, the
  member pastes it into their log entry on the site.
- Commit only when the user asks. Generated data commits in this repo are
  terse and lowercase.
