import type { Film } from '../../types/film';
import type { TeamMember } from '../../types/team';
import { POPCORN_POD_FACTS } from '../../config/retrospective';
import { COPPER } from '../../utils/chartTheme';
import { getFilmBackdrops } from '../../utils/filmUtils';
import { isImageSource } from '../../utils/imageUrl';
import { stillsFor } from '../../utils/retrospectiveArt';
import type { ClubRetrospective, MemberRetrospective } from '../../utils/retrospectiveUtils';
import { canvasUrl, keyArtOrder, shelfPicks } from './posterImage';
import type { SlideImage } from './preload';
import type { StorySlide } from './Story';
import ClubCalendar from './slides/ClubCalendar';
import ClubClosing from './slides/ClubClosing';
import ClubCount from './slides/ClubCount';
import ClubFaces from './slides/ClubFaces';
import ClubFavourites from './slides/ClubFavourites';
import ClubOffDocket from './slides/ClubOffDocket';
import ClubPlaces from './slides/ClubPlaces';
import ClubPodFact from './slides/ClubPodFact';
import ClubPopcornPods, { POPCORN_PODS_HOLD_MS } from './slides/ClubPopcornPods';
import ClubReturning from './slides/ClubReturning';
import ClubSelections from './slides/ClubSelections';
import ClubStandout from './slides/ClubStandout';
import ClubThemselves from './slides/ClubThemselves';
import ClubTogether from './slides/ClubTogether';
import ClubTrophies from './slides/ClubTrophies';
import ClubWelcome from './slides/ClubWelcome';
import MemberAge from './slides/MemberAge';
import MemberBreakaway from './slides/MemberBreakaway';
import MemberCharacter from './slides/MemberCharacter';
import MemberClosing from './slides/MemberClosing';
import MemberCount from './slides/MemberCount';
import MemberFavourites from './slides/MemberFavourites';
import MemberLog from './slides/MemberLog';
import MemberPeople from './slides/MemberPeople';
import MemberPicks from './slides/MemberPicks';
import MemberRoster from './slides/MemberRoster';
import MemberScores from './slides/MemberScores';
import MemberSendoff from './slides/MemberSendoff';
import MemberShelf from './slides/MemberShelf';
import MemberStandout from './slides/MemberStandout';
import MemberTaste from './slides/MemberTaste';
import MemberWorld from './slides/MemberWorld';
import TitleCard from './slides/TitleCard';
import WordsSlide from './slides/WordsSlide';
import {
    faceSteps,
    headshotFor,
    headshotOf,
    holdFor,
    isScoreStandout,
    offDocketSteps,
    peopleSteps,
    returningSteps,
    rosterSteps,
    rosterStrips,
    twinPortrait,
} from './slides/format';

/**
 * The two decks, slide by slide, in the plan's order. Each report field is one
 * slide, and a field with nothing to say (null) is simply not added — the deck
 * shrinks rather than showing a zero.
 *
 * A slide about a film carries that film's stills, which the deck plays behind
 * it; the title and closing slides lean on the year's wall of art instead.
 */

/** The art behind the title card and the closing slide; the rest keep it faint. */
const TITLE_ART = 0.6;
const CLOSING_ART = 0.32;

/**
 * Key art picked by hand, by member and year, for when the favourite's first
 * still doesn't suit their poster. Tried ahead of the rest.
 */
const PINNED_KEY_ART: Record<string, Record<number, string>> = {
    Joey: { 2026: 'https://image.tmdb.org/t/p/w1280/7AgPZV34QJYiasClUJvv684HsE9.jpg' },
};

/** A club film's own stills, read off the record the report already holds. */
const filmStills = (film: Film): string[] => getFilmBackdrops(film).filter(isImageSource);

/** These films' posters, for those with one (see `StorySlide.images`). */
const postersOf = (films: { poster?: string | null }[]): string[] =>
    films.map((f) => f.poster).filter(isImageSource);

/** The headshots a slide shows beside these people's names, where there are any. */
const headshotsOf = (names: string[], films: Film[]): string[] =>
    names.map((name) => headshotFor(name, films)).filter(isImageSource);

/** What a member's closing poster loads, as it loads it: for the canvas, asking for CORS. */
const sheetImages = (art: string | undefined, films: { poster?: string | null }[]): SlideImage[] =>
    [...(art ? [art] : []), ...postersOf(films)].map((url) => ({
        url: canvasUrl(url),
        cors: true,
    }));

/** Stills of films known only by id (logged films, reviews), interleaved. */
const stillsOfIds = (ids: string[]): string[] =>
    stillsOfFilms(ids.map((id) => ({ stills: stillsFor(id) })));

/** Stills of several films, interleaved, so a slide about two films shows both. */
const stillsOfFilms = (films: (Film | { stills: string[] })[]): string[] => {
    const lists = films.map((f) => ('stills' in f ? f.stills : filmStills(f)));
    const out: string[] = [];
    for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)); i++) {
        lists.forEach((list) => list[i] && out.push(list[i]));
    }
    return out.slice(0, 12);
};

/**
 * The club's deck. `following` is the next year with a report after this one,
 * which a past year's closing slide points on to.
 */
export const clubDeck = (
    report: ClubRetrospective,
    following: number | null = null
): StorySlide[] => {
    const accent = COPPER;
    // Every film of the year, a frame or two each, for the reels.
    const yearReel = stillsOfFilms(report.films);
    const slides: StorySlide[] = [
        {
            id: 'title',
            reel: yearReel,
            artStrength: TITLE_ART,
            node: (
                <TitleCard
                    eyebrow="The Criterion Club"
                    title={String(report.year)}
                    accent={accent}
                    reel={yearReel}
                />
            ),
        },
    ];
    const add = (slide: StorySlide | null | false) => slide && slides.push(slide);

    add(
        !!report.count && {
            id: 'count',
            reel: [...yearReel].reverse(),
            node: (
                <ClubCount
                    year={report.year}
                    inProgress={report.inProgress}
                    count={report.count}
                    accent={accent}
                    hideAverage={isScoreStandout(report.standout)}
                    reel={[...yearReel].reverse()}
                />
            ),
        }
    );
    report.welcomes?.forEach((welcome) =>
        slides.push({
            id: `welcome-${welcome.member.name.toLowerCase()}`,
            stills: welcome.first ? filmStills(welcome.first) : undefined,
            images: [welcome.member.image].filter(isImageSource),
            node: <ClubWelcome year={report.year} welcome={welcome} accent={accent} />,
        })
    );
    add(
        !!report.calendar && {
            id: 'calendar',
            images: postersOf(report.films),
            stills: stillsOfFilms([report.calendar.first, report.calendar.last]),
            node: (
                <ClubCalendar
                    calendar={report.calendar}
                    films={report.films}
                    inProgress={report.inProgress}
                    accent={accent}
                />
            ),
        }
    );
    add(
        !!report.standout && {
            id: 'standout',
            // A score's films, best or worst first, would give the favourites
            // away; it keeps to the year's art.
            stills: isScoreStandout(report.standout)
                ? undefined
                : stillsOfFilms(report.standout.films.slice(0, 4)),
            node: (
                <ClubStandout
                    year={report.year}
                    inProgress={report.inProgress}
                    standout={report.standout}
                    accent={accent}
                />
            ),
        }
    );
    add(
        !!report.places && {
            id: 'places',
            images: postersOf([report.places.oldest, report.places.newest]),
            stills: stillsOfFilms([report.places.oldest, report.places.newest]),
            node: <ClubPlaces places={report.places} accent={accent} />,
        }
    );
    add(
        !!report.together && {
            id: 'together',
            images: report.together.leastLoved ? postersOf([report.together.leastLoved.film]) : [],
            stills: filmStills(report.together.loved.film),
            hero: true,
            node: <ClubTogether together={report.together} stillsOf={filmStills} accent={accent} />,
        }
    );
    add(
        !!report.favourites && {
            id: 'favourites',
            // Each one's poster, and the frame of it they're given.
            images: report.favourites.flatMap(({ loved }) => [
                ...postersOf([loved.film]),
                ...filmStills(loved.film).slice(0, 2),
            ]),
            node: (
                <ClubFavourites
                    favourites={report.favourites}
                    stillsOf={filmStills}
                    accent={accent}
                />
            ),
        }
    );
    add(
        !!report.selections && {
            id: 'picks',
            images: postersOf(report.selections.flatMap((s) => s.films)),
            reel: stillsOfFilms(report.selections.flatMap((s) => s.films)),
            node: (
                <ClubSelections
                    selections={report.selections}
                    accent={accent}
                    reel={stillsOfFilms(report.selections.flatMap((s) => s.films))}
                />
            ),
        }
    );
    if (report.popcornPods) {
        const pods = [...report.popcornPods.watched, ...report.popcornPods.upcoming];
        slides.push({
            id: 'popcorn-pods',
            images: postersOf(pods),
            stills: stillsOfFilms(pods),
            holdMs: POPCORN_PODS_HOLD_MS,
            node: <ClubPopcornPods pods={report.popcornPods} />,
        });
        const fact = POPCORN_POD_FACTS[report.year];
        if (fact) {
            slides.push({
                id: 'popcorn-pod-fact',
                images: [fact.person.image].filter(isImageSource),
                stills: fact.credits.map((c) => c.still),
                node: <ClubPodFact fact={fact} accent={accent} />,
            });
        }
    }
    if (report.faces) {
        const films = report.faces.flatMap((f) => f.credits.map((c) => c.film));
        slides.push({
            id: 'faces',
            images: [
                ...headshotsOf(
                    report.faces.map((f) => f.name),
                    films
                ),
                ...postersOf(films),
            ],
            reel: stillsOfFilms(films),
            stills: stillsOfFilms(films),
            // Each face's films come in one at a time, so it plays out longer.
            holdMs: holdFor(faceSteps(report.faces.map((f) => f.credits.length)).last),
            node: <ClubFaces faces={report.faces} reel={stillsOfFilms(films)} accent={accent} />,
        });
    }
    if (report.themselves) {
        const films = report.themselves.map((t) => t.film);
        slides.push({
            id: 'themselves',
            images: postersOf(films),
            reel: stillsOfFilms(films),
            stills: stillsOfFilms(films),
            node: (
                <ClubThemselves
                    themselves={report.themselves}
                    reel={stillsOfFilms(films)}
                    accent={accent}
                />
            ),
        });
    }
    if (report.returning) {
        const now = report.returning.flatMap((r) => r.now.map((c) => c.film));
        const before = report.returning.flatMap((r) => r.before.map((c) => c.film));
        slides.push({
            id: 'returning',
            images: [
                ...headshotsOf(
                    report.returning.map((r) => r.name),
                    [...now, ...before]
                ),
                ...postersOf([...now, ...before]),
            ],
            reel: stillsOfFilms([...before, ...now]),
            stills: stillsOfFilms(now),
            holdMs: holdFor(returningSteps(report.returning.length).last),
            node: (
                <ClubReturning
                    year={report.year}
                    returning={report.returning}
                    reel={stillsOfFilms([...before, ...now])}
                    accent={accent}
                />
            ),
        });
    }
    add(
        !!report.trophies && {
            id: 'trophies',
            node: <ClubTrophies trophies={report.trophies} accent={accent} />,
        }
    );
    add(
        !!report.offDocket && {
            id: 'off-docket',
            images: postersOf(report.offDocket.sharedFilms),
            stills: report.offDocket.sharedFilms.length
                ? stillsFor(report.offDocket.sharedFilms[0].imdbID)
                : undefined,
            // Its parts come in one at a time, so a long tally plays out longer.
            holdMs: holdFor(
                offDocketSteps(
                    report.offDocket.byMember.length,
                    report.offDocket.sharedFilms.length > 0,
                    Math.max(0, report.offDocket.sharedFilms.length - 1)
                ).last
            ),
            node: (
                <ClubOffDocket
                    offDocket={report.offDocket}
                    sharedStills={
                        report.offDocket.sharedFilms.length
                            ? stillsFor(report.offDocket.sharedFilms[0].imdbID).slice(1)
                            : []
                    }
                    accent={accent}
                />
            ),
        }
    );
    if (report.words) {
        const clips = report.words.highlights;
        slides.push({
            id: 'words',
            stills: stillsOfIds(clips.map((c) => c.imdbID)),
            node: (
                <WordsSlide
                    count={report.words.count}
                    detail={
                        report.words.hadLogs
                            ? `${report.words.club} for the club, ${report.words.log} in our own logs`
                            : undefined
                    }
                    clips={clips}
                    fromFuture={report.words.future.length}
                    stillsOf={stillsFor}
                    who="we"
                    moreTo={report.words.hadLogs ? '/log' : undefined}
                    accent={accent}
                />
            ),
        });
    }
    slides.push({
        id: 'closing',
        reel: yearReel,
        artStrength: CLOSING_ART,
        node: (
            <ClubClosing
                year={report.year}
                inProgress={report.inProgress}
                following={following}
                roster={report.roster}
                reports={report.reports}
                guests={report.guests}
                accent={accent}
                reel={yearReel}
            />
        ),
    });
    return slides;
};

/**
 * A member's deck. `following` is their next year with a report after this
 * one, which a past year's sendoff points on to.
 */
export const memberDeck = (
    report: MemberRetrospective,
    others: TeamMember[],
    accent: string,
    following: number | null = null
): StorySlide[] => {
    // Everything they saw this year, club and log, a frame or two each.
    const yearReel = stillsOfFilms([...report.films.club, ...report.films.log]);
    const slides: StorySlide[] = [
        {
            id: 'title',
            reel: yearReel,
            artStrength: TITLE_ART,
            node: (
                <TitleCard
                    eyebrow={`The Criterion Club · ${report.year}`}
                    title={`${report.member.name}'s year`}
                    subtitle={report.member.title}
                    accent={accent}
                    reel={yearReel}
                    avatar={{ src: report.member.image, name: report.member.name }}
                />
            ),
        },
        {
            id: 'count',
            reel: [...yearReel].reverse(),
            node: (
                <MemberCount
                    year={report.year}
                    inProgress={report.inProgress}
                    count={report.count}
                    films={report.films}
                    accent={accent}
                    reel={[...yearReel].reverse()}
                />
            ),
        },
    ];
    const add = (slide: StorySlide | null | false) => slide && slides.push(slide);

    if (report.scores) {
        const favourite = report.scores.highest.film;
        slides.push({
            id: 'favourites',
            images: postersOf([favourite]),
            stills: filmStills(favourite),
            hero: true,
            node: <MemberFavourites scores={report.scores} accent={accent} />,
        });
        slides.push({
            id: 'scores',
            node: <MemberScores scores={report.scores} accent={accent} />,
        });
    }
    add(
        !!report.picks && {
            id: 'picks',
            images: postersOf(report.picks),
            stills: stillsOfFilms(report.picks),
            node: <MemberPicks picks={report.picks} bestPick={report.bestPick} accent={accent} />,
        }
    );
    add(
        !!report.breakaway && {
            id: 'breakaway',
            images: postersOf([report.breakaway.film]),
            stills: filmStills(report.breakaway.film),
            node: <MemberBreakaway breakaway={report.breakaway} accent={accent} />,
        }
    );
    add(
        !!report.world && {
            id: 'world',
            images: postersOf([report.world.film]),
            stills: report.world.film.stills.filter(isImageSource),
            node: <MemberWorld world={report.world} accent={accent} />,
        }
    );
    add(
        !!report.standout && {
            id: 'standout',
            stills: stillsOfFilms(report.standout.films.slice(0, 4)),
            node: (
                <MemberStandout
                    year={report.year}
                    inProgress={report.inProgress}
                    standout={report.standout}
                    accent={accent}
                />
            ),
        }
    );
    add(
        !!report.log && {
            id: 'log',
            images: postersOf([report.log.first, report.log.last]),
            reel: stillsOfFilms(report.films.log),
            stills: stillsOfFilms([report.log.first, report.log.last]),
            node: (
                <MemberLog
                    log={report.log}
                    onOwn={report.count.onOwn}
                    accent={accent}
                    reel={stillsOfFilms(report.films.log)}
                />
            ),
        }
    );
    add(
        !!report.taste && {
            id: 'taste',
            node: <MemberTaste taste={report.taste} accent={accent} />,
        }
    );
    // Who they kept coming back to: a slide each for directors, actors, and
    // writers and cinematographers, where any came back.
    (['directors', 'cast', 'crew'] as const).forEach((kind) => {
        const people = report.people?.[kind] ?? [];
        if (!people.length) return;
        const films = people.flatMap((person) => person.films.map((f) => f.film));
        const reel = stillsOfFilms([...new Map(films.map((f) => [f.imdbID, f])).values()]);
        slides.push({
            id: kind,
            images: [...people.map(headshotOf).filter(isImageSource), ...postersOf(films)],
            reel,
            stills: reel,
            holdMs: holdFor(peopleSteps(people).last),
            node: (
                <MemberPeople
                    kind={kind}
                    people={people}
                    logAverage={report.people!.logAverage}
                    reel={reel}
                    accent={accent}
                />
            ),
        });
    });
    if (report.words) {
        const clips = report.words.highlights;
        slides.push({
            id: 'words',
            stills: stillsOfIds(clips.map((c) => c.imdbID)),
            node: (
                <WordsSlide
                    count={report.words.count}
                    clips={clips}
                    stillsOf={stillsFor}
                    who="you"
                    moreTo={report.words.hadLogs ? `/watched/${report.member.name}` : undefined}
                    accent={accent}
                />
            ),
        });
    }
    add(
        (!!report.trophies?.received.length || !!report.lists) && {
            id: 'shelf',
            images: postersOf(report.trophies?.received.map((t) => t.film) ?? []),
            node: <MemberShelf trophies={report.trophies} lists={report.lists} accent={accent} />,
        }
    );
    const { age, character, roster } = report.persona;
    /** The character's own still first, then the rest of their film's. */
    const characterStills = character
        ? [...new Set([character.still, ...character.film.stills].filter(isImageSource))]
        : [];
    add(
        !!age && {
            id: 'age',
            images: [
                ...postersOf(age.shelf.map((s) => s.film)),
                ...[age.twin && twinPortrait(age.twin)].filter(isImageSource),
            ],
            stills: stillsOfFilms(age.shelf.map((s) => s.film)),
            node: <MemberAge age={age} accent={accent} />,
        }
    );
    add(
        !!character && {
            id: 'character',
            images: characterStills.slice(0, 1),
            stills: characterStills.slice(0, 1),
            hero: true,
            node: <MemberCharacter character={character} year={report.year} accent={accent} />,
        }
    );
    add(
        !!roster && {
            id: 'roster',
            images: rosterStrips(roster).flatMap((s) => s.stills.slice(0, 1)),
            // The picks are cut in one by one, then read down.
            holdMs: holdFor(rosterSteps(roster.picks.length, !!roster.coach).last),
            node: <MemberRoster member={report.member.name} roster={roster} accent={accent} />,
        }
    );
    const keyArt = [
        ...keyArtOrder([
            PINNED_KEY_ART[report.member.name]?.[report.year] ?? '',
            ...(report.closing.favourite ? filmStills(report.closing.favourite.film) : []),
        ]),
        ...keyArtOrder(yearReel),
    ];
    /** Each face's key art: its own film's stills first, then the one-sheet's. */
    const faceArt = {
        sheet: keyArt,
        age: [...keyArtOrder(age ? stillsOfFilms(age.shelf.map((s) => s.film)) : []), ...keyArt],
        character: [...keyArtOrder(characterStills), ...keyArt],
        // The team's art is its photo, cut from its picks' stills (see `rosterStrips`).
        team: [],
    };
    slides.push({
        id: 'closing',
        reel: yearReel,
        artStrength: CLOSING_ART,
        // The keepsake: a deck playing itself tours its faces, then waits here.
        stop: true,
        images: [
            ...sheetImages(keyArt[0], [
                ...(report.closing.favourite ? [report.closing.favourite.film] : []),
                ...shelfPicks(report.picks ?? []).shown,
            ]),
            // The other faces', so turning the card doesn't wait on them.
            ...(age
                ? sheetImages(faceArt.age[0], [
                      ...age.shelf.map((s) => s.film),
                      { poster: age.twin && twinPortrait(age.twin) },
                  ])
                : []),
            ...(character ? sheetImages(faceArt.character[0], []) : []),
            ...(roster ? rosterStrips(roster).flatMap((s) => sheetImages(s.stills[0], [])) : []),
        ],
        node: (
            <MemberClosing
                year={report.year}
                member={report.member}
                closing={report.closing}
                accent={accent}
                keyArt={faceArt}
                picks={report.picks}
                persona={report.persona}
                reel={yearReel}
            />
        ),
    });
    slides.push({
        id: 'sendoff',
        reel: yearReel,
        artStrength: CLOSING_ART,
        node: (
            <MemberSendoff
                year={report.year}
                member={report.member}
                inProgress={report.inProgress}
                following={following}
                others={others}
                accent={accent}
                reel={yearReel}
            />
        ),
    });
    return slides;
};
