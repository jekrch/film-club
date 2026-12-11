# Criterion Club Website

[![Tests](https://github.com/jekrch/film-club/actions/workflows/run-tests-on-commit.yml/badge.svg)](https://github.com/jekrch/film-club/actions/workflows/run-tests-on-commit.yml)

[criterionclub.org](https://criterionclub.org)

A web app for tracking films watched and reviewed by the Criterion Club,a group of friends who watch Criterion Channel films and discuss them over Zoom. The site lets you browse the films we've watched, read each member's reviews, and explore member profiles, individually logged/listed films, and club statistics.

## Tech Stack

- React
- Vite
- Bun
- Tailwind
- TypeScript

## Getting Started

### Prerequisites

- Bun (latest version). Used as both the runtime and package manager; a separate Node.js install isn't required.

### Setup

```bash
gh repo clone jekrch/film-club
cd film-club
bun install
```

### Scripts

| Command           | Description                                                                               |
| ----------------- | ----------------------------------------------------------------------------------------- |
| `bun run dev`     | Start the development server at `http://localhost:5173`                                   |
| `bun run build`   | Build for production                                                                      |
| `bun run preview` | Preview the production build locally                                                      |
| `bun run lint`    | Run ESLint                                                                                |
| `bun run test`    | Run the test suite                                                                        |
| `bun run deploy`  | Deploy manually to GitHub Pages (normally handled by the Deploy to GitHub Pages workflow) |

## Data Sources

Film and club data lives in JSON files under `src/assets/`. Some of it is written by members on the site, the rest by CI from external APIs:

- `src/assets/films.json`: Film data, including details fetched from OMDb (plot, poster, ratings, awards, box office), extended data from TMDb (crew, meaning cinematographer, editor, production designer, composer, and costume designer, plus tagline, budget, revenue, keywords, trailer, and top-billed cast with headshots), and club-specific fields such as member reviews, watch dates, and selectors.
- `src/assets/club.json`: Club member information.
- `src/assets/trophies.json`: Club awards, recording who won what on which film. These are added by members on the film page rather than in the sheet, so the recipient is a structured field rather than free text. See [Awarding a trophy](#awarding-a-trophy).
- `src/assets/overrides.json`: Edits made by members on the site. This covers their own ratings and reviews, along with the film's shared fields (selector, watch date, alternate cover, hero background). CI merges it into `films.json` at build time. A film added on the site starts out as an entry here.
- `src/assets/closetPicks.json`: Which Criterion Closet visits took each film on the site, from [closet-picks.com](https://closet-picks.com). See [Automated Workflows](#automated-workflows).
- [Film Club Google Sheet](https://docs.google.com/spreadsheets/d/1wGrX2xWrJlS6WFpNxzD73VrHW4ZnrfedjtK5C9EYeuw/edit?usp=sharing): The club's historical data. The site no longer reads it. Everything it held when its sync was retired is in `films.json`, and editing it changes nothing on the site. `.github/scripts/sync_sheet_to_json.py` is still there to run by hand.
- Profile pictures live in `public/images/` and follow the `[firstname].jpg` convention (e.g., `jacob.jpg`). A member's `image` in `club.json` says which one to show; anyone without one gets `default-avatar.png`.

Two repository secrets support the deploy's fetches: `OMDB_API_KEY` for film details and `TMDB_KEY` (a bearer token) for extended crew data.

## Managing Content

Content is managed on the site after signing in with Google.

### Adding a new film

1. Sign in and open [Films](https://criterionclub.org/#/films).
2. **Add a club film**, then search for it by title and pick it.
3. Enter whose pick it was and, if the club has already watched it, the watch date. Optionally paste an alternate cover and a wide image for the selection committee card.
4. **Add the film.**

The film shows up on the site a minute or two later. The site only records which film was added; the rest of the entry (plot, poster, crew, cast, keywords, stills) is fetched from OMDb and TMDb by the next deploy. Until then the picker lists it as already in the club, so it can't be added twice.

Ratings, reviews, and trophies are added on the film's own page once it appears.

### Updating an existing film

Open the film's page and use **Edit film details** to change the selector, watch date, cover, or hero background. Any member can edit these, since they describe the film itself rather than one person's rating.

**Edit my rating** covers your own score and review. Admins also get a member picker there, which is useful for entering everyone's scores during a call. Either way, the rating is recorded under that member's name.

### Awarding a trophy

Trophies are awarded on the film's page rather than in the sheet. Sign in, open **Award a trophy** under the trophy gallery, pick the recipient, name the award, and add a note if there's a reason worth recording. It appears on the site about a minute later.

Any member can award a trophy to any member. Removing one is more restricted: the member who gave it, or an admin, can edit or withdraw it, but the recipient can't.

Trophy notes from the sheet's old `trophy_notes` column still render. Awards from both sources appear together on the film page and on the recipient's profile.

### Member data

Edit `src/assets/club.json` to update member names, bios, and other profile details. You can edit it [directly on GitHub](https://github.com/jekrch/film-club/blob/main/src/assets/club.json) or commit changes locally. Pushing to `main` triggers a deployment.

### Profile pictures

Add a `[firstname].jpg` image (lowercase) to `public/images/` and push to `main`. The image is included in the next deployment.

## Automated Workflows

The **Deploy to GitHub Pages** workflow runs on every push to `main`, including the commit created by an edit made on the site. Before building, it:

1. Creates a `films.json` entry for each film added on the site, using OMDb and TMDb (`create_submitted_films.py`). This is why a new film takes a minute to show up.
2. Merges `overrides.json` into `films.json` (`apply_overrides.py`), which is where a new film picks up its selector, watch date, artwork, and ratings.
3. Fills the poster/title cache for films the club never watched (`enrich_list_films.py`).
4. Looks up the Criterion Closet picks of any film that's new to the site (`fetch_closet_picks.py`), and of every film when closet-picks.com has posted a new visit.

All four steps are no-ops unless something changed.

The **Publish watch logs** workflow handles a commit that changes only watch logs. It publishes them without a build, in about half a minute. A newly logged film gets its summary and its closet picks lookup here too, and if it turns out to have closet picks, the workflow starts a full deploy to show them.

The **Sync Criterion Closet picks** workflow runs every Monday and can be triggered manually from the [Actions tab](https://github.com/jekrch/film-club/actions). It picks up new Closet videos in a week with no deploys, and starts a deploy if one of them took a film on the site.

## Contributing

For code changes, branch from `main`, make your changes, and open a pull request. Merged changes are deployed by the Deploy to GitHub Pages workflow.

`bun install` also installs two git hooks from `.githooks/`. Before each commit, Prettier formats the staged files. Before each push, the pushed commit is typechecked. Those two checks are what failed most CI runs. Skip either once with `--no-verify`.

Content changes (films, ratings, member info) should go through the site as described in [Managing Content](#managing-content) rather than through code.
