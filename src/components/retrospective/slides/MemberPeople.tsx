import React from 'react';
import { motion } from 'framer-motion';
import type { RepeatFilm, RepeatPerson } from '../../../utils/retrospectiveUtils';
import Slide, { Eyebrow, Reveal } from '../Slide';
import { useSettled } from '../slideClock';
import { give } from '../../../hooks/useSqueeze';
import {
    formatRoles,
    formatScore,
    headshotOf,
    peopleSteps,
    revealMotion,
    shownFilms,
} from './format';
import { Headshot, Poster } from './shared';

export type PeopleKind = 'directors' | 'cast' | 'crew';

interface MemberPeopleProps {
    kind: PeopleKind;
    people: RepeatPerson[];
    /** Their average across their whole log this year, to weigh each person against. */
    logAverage: number | null;
    reel: string[];
    accent: string;
}

const EYEBROWS: Record<PeopleKind, string> = {
    directors: 'Directors you kept coming back to',
    cast: 'Faces you kept seeing',
    crew: 'Behind the camera, again and again',
};

/** Closer than this to their log average is "level with" it, as one decimal shows it. */
const LEVEL = 0.05;

/** "4 films, 2 with the club": how many, and how many of those were the club's. */
const filmsLine = ({ withClub, onOwn }: RepeatPerson): string => {
    const total = withClub + onOwn;
    if (!withClub) return `${total} films`;
    if (!onOwn) return `${total} films, all with the club`;
    return `${total} films, ${withClub} with the club`;
};

/** "1.5 above your log", "level with your log": a person's average against theirs. */
const againstLog = (average: number, logAverage: number): { text: string; above: boolean } => {
    const gap = average - logAverage;
    if (Math.abs(gap) < LEVEL) return { text: 'level with your log', above: false };
    return {
        text: `${Math.abs(gap).toFixed(1)} ${gap > 0 ? 'above' : 'below'} your log`,
        above: gap > 0,
    };
};

/**
 * The line under a poster: the part an actor played, the job when a crew
 * member had more than one across the films, otherwise the year.
 */
const captionOf = (
    kind: PeopleKind,
    person: RepeatPerson,
    { film, roles, character }: RepeatFilm
): string | null => {
    if (kind === 'cast' && character) return `as ${character}`;
    if (kind === 'crew' && person.roles.length > 1) return formatRoles(roles);
    return film.year?.slice(0, 4) ?? null;
};

/** "Boris Karloff’s", "James’": a name made possessive. */
const possessive = (name: string): string => (name.endsWith('s') ? `${name}’` : `${name}’s`);

/**
 * The closing line: their log's average, and whose films they rated highest.
 * Null when nobody here has enough scored films to weigh.
 */
const verdictOf = (people: RepeatPerson[], logAverage: number | null): string | null => {
    const scored = people.filter(
        (p): p is RepeatPerson & { average: number } => p.average !== null
    );
    if (!scored.length) return null;
    const best = scored.reduce((a, b) => (b.average > a.average ? b : a));
    const theirs = `${possessive(best.name)} films did best with you, at ${best.average.toFixed(1)}`;
    if (logAverage === null) return `${theirs}.`;
    return `Your log averaged ${logAverage.toFixed(1)} this year. ${
        scored.length > 1 ? 'Of these, ' : ''
    }${theirs}.`;
};

const Person: React.FC<{
    kind: PeopleKind;
    person: RepeatPerson;
    lead: boolean;
    logAverage: number | null;
    steps: { at: number; things: number[] };
    settled: boolean;
    accent: string;
}> = ({ kind, person, lead, logAverage, steps, settled, accent }) => {
    const shown = person.films.slice(0, shownFilms(person, lead));
    const more = person.films.length - shown.length;
    const against =
        person.average !== null && logAverage !== null
            ? againstLog(person.average, logAverage)
            : null;
    const posterWidth = lead ? 'w-14 sm:w-20' : 'w-11 sm:w-14';
    return (
        <div className="flex items-start gap-4 sm:gap-6">
            <Reveal step={steps.at} className="shrink-0">
                <Headshot
                    src={headshotOf(person)}
                    name={person.name}
                    accent={accent}
                    size={lead ? 'h-20 w-20 sm:h-24 sm:w-24' : 'h-14 w-14 sm:h-16 sm:w-16'}
                />
            </Reveal>
            <div className="min-w-0 flex-1">
                <Reveal step={steps.at}>
                    <div className="flex items-end justify-between gap-4">
                        <h2
                            className={`min-w-0 font-serif leading-tight text-slate-50 ${
                                lead ? 'text-3xl sm:text-5xl' : 'text-2xl sm:text-3xl'
                            }`}
                        >
                            {person.name}
                        </h2>
                        {person.average !== null && (
                            <p
                                className="shrink-0 text-right leading-none"
                                title="Your average score on their films"
                            >
                                <span
                                    className={`font-figures lining-nums tabular-nums text-slate-50 ${
                                        lead ? 'text-4xl sm:text-5xl' : 'text-2xl sm:text-3xl'
                                    }`}
                                >
                                    {person.average.toFixed(1)}
                                </span>
                                <span className="ml-1 text-xs text-slate-400">avg</span>
                            </p>
                        )}
                    </div>
                    <p className="mt-1 text-sm text-slate-400">
                        {kind === 'crew' && `${formatRoles(person.roles)} · `}
                        {filmsLine(person)}
                        {against && (
                            <>
                                {' · '}
                                <span style={against.above ? { color: accent } : undefined}>
                                    {against.text}
                                </span>
                            </>
                        )}
                    </p>
                </Reveal>
                <ul className="mt-3 flex flex-wrap items-start gap-3 sm:gap-4">
                    {shown.map((f, j) => {
                        const caption = captionOf(kind, person, f);
                        return (
                            <motion.li
                                key={f.film.imdbID}
                                className={posterWidth}
                                {...revealMotion(steps.things[j], settled)}
                            >
                                <div className="relative">
                                    <Poster
                                        src={f.film.poster}
                                        title={f.film.title}
                                        to={
                                            f.film.isClubFilm
                                                ? `/films/${f.film.imdbID}`
                                                : undefined
                                        }
                                        className="w-full"
                                    />
                                    {f.score !== null && (
                                        <span
                                            className="pointer-events-none absolute -right-2 -bottom-2 rounded-full bg-slate-950/90 px-1.5 py-0.5 font-figures text-xs leading-none text-slate-50 tabular-nums lining-nums sm:text-sm"
                                            style={{ boxShadow: `0 0 0 1px ${accent}` }}
                                            title={`You gave ${f.film.title} ${formatScore(f.score)}`}
                                        >
                                            {formatScore(f.score)}
                                        </span>
                                    )}
                                </div>
                                {caption && (
                                    <span
                                        className="mt-2 line-clamp-2 text-[11px] leading-tight text-slate-400 sm:text-xs"
                                        title={`${f.film.title}: ${caption}`}
                                    >
                                        {caption}
                                    </span>
                                )}
                            </motion.li>
                        );
                    })}
                    {more > 0 && (
                        <motion.li
                            className={`flex aspect-[2/3] items-center justify-center rounded-sm font-serif text-slate-300 ring-1 ring-slate-100/15 ${posterWidth} ${
                                lead ? 'text-lg' : ''
                            }`}
                            {...revealMotion(steps.things[shown.length - 1], settled)}
                        >
                            +{more}
                        </motion.li>
                    )}
                </ul>
            </div>
        </div>
    );
};

/**
 * The people a member kept coming back to across the club's films and their
 * own, one kind to a slide: each face and how the member scored their films
 * against the rest of their log, then the posters one at a time with each
 * score on its corner, then whose films did best with them.
 */
const MemberPeople: React.FC<MemberPeopleProps> = ({ kind, people, logAverage, reel, accent }) => {
    const steps = peopleSteps(people);
    const settled = useSettled();
    const verdict = verdictOf(people, logAverage);
    return (
        <Slide reel={reel}>
            <Reveal>
                <Eyebrow color={accent}>{EYEBROWS[kind]}</Eyebrow>
            </Reveal>
            <div className="mt-5 flex flex-col" style={{ gap: give('1.75rem', '0.875rem') }}>
                {people.map((person, i) => (
                    <Person
                        key={person.name}
                        kind={kind}
                        person={person}
                        lead={i === 0}
                        logAverage={logAverage}
                        steps={steps.people[i]}
                        settled={settled}
                        accent={accent}
                    />
                ))}
            </div>
            {verdict && (
                <Reveal step={steps.verdict}>
                    <p
                        className="border-t border-slate-100/10 font-serif text-lg italic text-slate-300 sm:text-xl"
                        style={{
                            marginTop: give('1.75rem', '1rem'),
                            paddingTop: give('1rem', '0.625rem'),
                        }}
                    >
                        {verdict}
                    </p>
                </Reveal>
            )}
        </Slide>
    );
};

export default MemberPeople;
