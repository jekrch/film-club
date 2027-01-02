# Criterion Club

[![criterionclub.org](https://img.shields.io/website?url=https%3A%2F%2Fcriterionclub.org&label=criterionclub.org)](https://criterionclub.org)
[![Deploy](https://github.com/jekrch/film-club/actions/workflows/deploy.yml/badge.svg)](https://github.com/jekrch/film-club/actions/workflows/deploy.yml)
[![Tests](https://github.com/jekrch/film-club/actions/workflows/run-tests-on-commit.yml/badge.svg)](https://github.com/jekrch/film-club/actions/workflows/run-tests-on-commit.yml)
[![Version](https://img.shields.io/badge/version-1.2-blue)](https://github.com/jekrch/film-club/releases)

The website of the Criterion Club, a group of friends who watch films from the Criterion Channel and discuss them over Zoom. It catalogs every film the club has watched, with each member's ratings and reviews, member profiles, personal lists and watch logs, and club statistics.

![The Criterion Club home page](.github/screenshot.png)

## Features

- A searchable catalog of club films, with details, crew, cast, and stills from OMDb and TMDb
- Per-member ratings, reviews, and club trophies
- Member profiles, personal film lists, and watch logs
- Watch-alongs: members record timed reactions while they watch a film, and anyone can play them back in step with their own copy
- An almanac of club statistics and a yearly retrospective
- Editing on the site for signed-in members, with no admin backend to run
- Installable as a progressive web app

## Architecture

The site is a static single-page app on GitHub Pages. The JSON files in `src/assets/` act as its database, and a small Cloudflare Worker handles writes to them.

```mermaid
flowchart LR
    A[Browser] -- Google ID token --> B[Cloudflare Worker]
    B -- commit --> C[main branch]
    C --> D[GitHub Actions]
    D -- OMDb / TMDb / closet-picks.com --> D
    D -- build --> E[GitHub Pages]
    E --> A
```

1. A member signs in with Google and edits something on the site.
2. The Worker verifies the token, checks that the email belongs to a member, validates the change, and commits it to `main` through the GitHub API.
3. The push triggers a deploy. CI fetches any missing film data, merges member edits into `films.json`, builds, and publishes. The change is live in about a minute.

Page loads never touch the Worker. It is only involved while someone is editing. See [worker/README.md](worker/README.md) for its endpoints, secrets, and deployment.

## Tech Stack

| Area          | Tools                                           |
| ------------- | ----------------------------------------------- |
| Frontend      | React 19, TypeScript, Vite 8, Tailwind CSS 4    |
| Runtime       | Bun (runtime and package manager)               |
| Testing       | Jest, React Testing Library                     |
| Editing API   | Cloudflare Workers, Google Identity, GitHub API |
| CI and data   | GitHub Actions, Python 3.10 scripts             |
| External data | OMDb, TMDb, closet-picks.com                    |
| Hosting       | GitHub Pages                                    |

## Getting Started

### Prerequisites

- [Bun](https://bun.sh) (latest). A separate Node.js install isn't required.

### Setup

```bash
git clone https://github.com/jekrch/film-club.git
cd film-club
bun install
bun run dev
```

The site runs at `http://localhost:5173`. `bun install` also installs the git hooks described under [Contributing](#contributing).

Without any configuration the site runs read-only, with sign-in and the editors hidden. To work on editing features, copy `.env.example` to `.env.local` and set `VITE_GOOGLE_CLIENT_ID` and `VITE_EDITOR_API_URL` to point at a deployed Worker.

### Scripts

| Command             | Description                                  |
| ------------------- | -------------------------------------------- |
| `bun run dev`       | Start the development server                 |
| `bun run build`     | Typecheck and build for production           |
| `bun run preview`   | Preview the production build locally         |
| `bun run test`      | Run the test suite                           |
| `bun run lint`      | Run Oxlint                                   |
| `bun run typecheck` | Run the TypeScript compiler without emitting |
| `bun run format`    | Format the codebase with Prettier            |
| `bun run deploy`    | Deploy manually (normally done by CI)        |

## Data

All club data is stored as JSON under `src/assets/`. Each file has a single writer, so edits never need merging.

| File                     | Written by | Contents                                                               |
| ------------------------ | ---------- | ---------------------------------------------------------------------- |
| `films.json`             | CI         | Club films: OMDb and TMDb details plus watch dates, selectors, reviews |
| `listFilms.json`         | CI         | Poster and title cache for films outside the club                      |
| `closetPicks.json`       | CI         | Which Criterion Closet visits picked each film                         |
| `screenings.json`        | CI         | Upcoming screenings of our films at nearby theaters                    |
| `screenings-manual.json` | By hand    | Screenings at theaters whose calendars can't be read                   |
| `overrides.json`         | Worker     | Member edits to ratings, reviews, and film details, merged at build    |
| `club.json`              | Worker     | Member profiles                                                        |
| `trophies.json`          | Worker     | Club awards                                                            |
| `lists.json`             | Worker     | Member film lists                                                      |
| `watched/<member>.json`  | Worker     | Personal watch logs                                                    |
| `responses.json`         | Worker     | Reactions and comments                                                 |
| `watchalongs/<member>/`  | Worker     | Published watch-along tracks, one file per film                        |
| `customReactions.json`   | Worker     | The club's uploaded reaction pictures                                  |
| `persons.json`           | CI         | Cast and crew biographies and dates from TMDb                          |

Profile pictures live in `public/images/`. Members without one get `default-avatar.png`.

Until December 2026 the club's records were kept in a [Google Sheet](https://docs.google.com/spreadsheets/d/1wGrX2xWrJlS6WFpNxzD73VrHW4ZnrfedjtK5C9EYeuw/edit?usp=sharing). Its contents were imported into `films.json`, and the site no longer reads it.

## Managing Content

Films, ratings, reviews, trophies, profiles, lists, and watch logs are all edited on the site by signed-in members. See [CONTENT.md](CONTENT.md) for a walkthrough.

## CI/CD

| Workflow                    | File                      | Trigger                                                              |
| --------------------------- | ------------------------- | -------------------------------------------------------------------- |
| Deploy to GitHub Pages      | `deploy.yml`              | Push to `main`, except watch logs only                               |
| Publish watch logs          | `data-deploy.yml`         | Push to `main` changing watch logs                                   |
| Sync Criterion Closet picks | `sync-closet-picks.yml`   | Mondays, or manually                                                 |
| Sync screenings             | `sync-screenings.yml`     | Daily, manually, or push to `main` changing `screenings-manual.json` |
| Run Frontend Tests          | `run-tests-on-commit.yml` | Push to `main`, pull requests                                        |

Before building, **Deploy to GitHub Pages** runs the scripts in `.github/scripts/`:

1. `create_submitted_films.py` creates a `films.json` entry for each film added on the site, using OMDb and TMDb.
2. `apply_overrides.py` merges `overrides.json` into `films.json`.
3. `enrich_list_films.py` caches posters and titles for films the club hasn't watched.
4. `fetch_closet_picks.py` looks up Criterion Closet picks for new films, and for every film when a new Closet visit is posted.

Each step does nothing if nothing has changed. In this table, watch logs include published watch-alongs.

**Publish watch logs** publishes the generated data files without a full build, in about 30 seconds. If a newly logged film has Closet picks, it starts a full deploy.

**Sync screenings** reads theater calendars in the Twin Cities, Los Angeles, and the Durham area, and publishes matches the same way. It fails, after publishing the rest, when a theater can't be read. The Trylon, the Carolina Theatre and AMC refuse automated requests, so add theirs to `src/assets/screenings-manual.json` (times are the theater's own; `url` and `note` are optional):

```json
{
    "screenings": [
        {
            "imdbID": "tt0084787",
            "venue": "trylon",
            "start": "2027-02-05T19:00",
            "url": "https://www.trylon.org/",
            "note": "35mm"
        }
    ]
}
```

Venue names are the keys of `VENUES` in `fetch_screenings.py`, which also lists every theater it reads. To add one on a ticketing system it already knows, such as Filmbot or Alamo Drafthouse, add entries to `VENUES` and `SOURCES`, and a photo in `public/images/venues/`.

The deploy needs two repository secrets: `OMDB_API_KEY` and `TMDB_KEY` (a TMDb bearer token).

## Contributing

Branch from `main` and open a pull request. Merged changes deploy automatically.

The repository's git hooks, installed by `bun install`, format staged files with Prettier on commit and typecheck on push. Either can be skipped with `--no-verify`.

Content changes should be made on the site rather than in code. See [CONTENT.md](CONTENT.md).

## Acknowledgements

- Film data from [OMDb](https://www.omdbapi.com) and [TMDb](https://www.themoviedb.org). This product uses the TMDB API but is not endorsed or certified by TMDB.
- Criterion Closet data from [closet-picks.com](https://closet-picks.com).

## Disclaimer

The Criterion Club is an independent group of friends. It is not affiliated with or endorsed by The Criterion Collection or the Criterion Channel.

## License

No license has been granted. All rights reserved.
