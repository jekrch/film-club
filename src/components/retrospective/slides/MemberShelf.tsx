import React from 'react';
import { Link } from 'react-router-dom';
import type { MemberRetrospective } from '../../../utils/retrospectiveUtils';
import { groupTrophies } from '../../../utils/trophyUtils';
import Slide, { Eyebrow, Reveal } from '../Slide';
import { give } from '../../../hooks/useSqueeze';
import { Poster } from './shared';
import { Emblem, PalmFrond, WreathedCount } from './festivalArt';

interface MemberShelfProps {
    trophies: MemberRetrospective['trophies'];
    lists: MemberRetrospective['lists'];
    accent: string;
}

/** "Irma Vep", "Irma Vep and Z", "Irma Vep, Z and Nadja", each title set in italics. */
const FilmTitles: React.FC<{ titles: string[] }> = ({ titles }) => (
    <>
        {titles.map((title, i) => (
            <React.Fragment key={`${title}-${i}`}>
                {i === 0 ? '' : i === titles.length - 1 ? ' and ' : ', '}
                <em>{title}</em>
            </React.Fragment>
        ))}
    </>
);

/**
 * What they took home, and the lists they started. An award won more than
 * once takes one line, under whichever spelling it was first given ("Togetherness
 * trophy" and "Togetherness Award" are the same award), with how many and
 * every film it was for.
 */
const MemberShelf: React.FC<MemberShelfProps> = ({ trophies, lists, accent }) => {
    // Only what they won: who gave a trophy isn't something the slide makes anything of.
    const won = trophies?.received.length ? trophies.received : null;
    const shelf = won ? groupTrophies(won) : [];
    return (
        <Slide>
            {won && (
                // The festival dressing of the club's trophy shelf: the palm,
                // gilded and faint, under everything (isolate keeps the -z
                // inside the slide), and the count in its wreath.
                <div className="relative isolate">
                    <PalmFrond className="absolute -top-10 -right-16 -z-10 h-72 w-72 opacity-[0.08] sm:-top-16 sm:-right-24 sm:h-[30rem] sm:w-[30rem]" />
                    <Reveal>
                        <Eyebrow color={accent}>Your shelf</Eyebrow>
                        <WreathedCount count={won.length} />
                    </Reveal>
                    {/* Each trophy on its own ruled line, two columns where there's room. */}
                    <div
                        className="grid sm:grid-cols-2 sm:gap-x-10"
                        style={{ marginTop: give('1.25rem', '0.5rem') }}
                    >
                        {shelf.slice(0, 6).map(({ award, trophies: times }, i) => (
                            <Reveal
                                key={award}
                                step={1 + i * 0.8}
                                // Four fit a phone; the rest wait for a wider screen.
                                className={i >= 4 ? 'hidden sm:block' : undefined}
                            >
                                <div
                                    className="flex items-center gap-4 border-t border-slate-100/10"
                                    style={{
                                        paddingTop: give('0.875rem', '0.5rem'),
                                        paddingBottom: give('0.875rem', '0.5rem'),
                                    }}
                                >
                                    <Emblem award={award} />
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate font-serif text-lg leading-snug text-slate-50">
                                            {award}
                                            {times.length > 1 && (
                                                <span className="ml-1.5 font-sans text-sm text-slate-400">
                                                    ×{times.length}
                                                </span>
                                            )}
                                        </p>
                                        <p className="truncate text-sm text-slate-400">
                                            for{' '}
                                            <FilmTitles
                                                titles={[
                                                    ...new Set(times.map((t) => t.film.title)),
                                                ]}
                                            />
                                            {times.length === 1 && times[0].note
                                                ? ` — ${times[0].note}`
                                                : ''}
                                        </p>
                                    </div>
                                    <Poster
                                        src={times[0].film.poster}
                                        title={times[0].film.title}
                                        className="w-9 sm:w-10"
                                    />
                                </div>
                            </Reveal>
                        ))}
                    </div>
                </div>
            )}
            {lists && (
                <Reveal step={won ? 1 + (Math.min(shelf.length, 6) - 1) * 0.8 + 2 : 0}>
                    <div
                        // A rule that also closes the last trophy's line.
                        className={won ? 'border-t border-slate-100/10' : ''}
                        style={won ? { paddingTop: give('1.25rem', '0.75rem') } : undefined}
                    >
                        <Eyebrow color={accent}>Your lists</Eyebrow>
                        <ul className="mt-3 space-y-1">
                            {lists.map((list) => (
                                <li key={list.id}>
                                    <Link
                                        to={`/lists/${list.id}`}
                                        className="font-serif text-xl text-slate-100 underline-offset-4 hover:underline sm:text-2xl"
                                    >
                                        {list.name}
                                    </Link>{' '}
                                    <span className="text-sm text-slate-500">
                                        {list.entries.length} films
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>
                </Reveal>
            )}
        </Slide>
    );
};

export default MemberShelf;
