import React from 'react';
import { Link } from 'react-router-dom';
import type { MemberRetrospective } from '../../../utils/retrospectiveUtils';
import { groupTrophies } from '../../../utils/trophyUtils';
import Slide, { Eyebrow, Reveal } from '../Slide';
import { give } from '../../../hooks/useSqueeze';
import { Poster } from './shared';
import { Emblem, PalmFrond, WreathedCount } from './festivalArt';
import PosterHand from './PosterHand';

interface MemberShelfProps {
    trophies: MemberRetrospective['trophies'];
    lists: MemberRetrospective['lists'];
    accent: string;
}

/**
 * What they took home, and the lists they started. An award won more than
 * once takes one line, under whichever spelling it was first given ("Togetherness
 * trophy" and "Togetherness Award" are the same award), with how many, every
 * film it was for named under it, and their posters fanned out beside it.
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
                        className="grid grid-cols-1 sm:grid-cols-2 sm:gap-x-10"
                        style={{ marginTop: give('1.25rem', '0.5rem') }}
                    >
                        {shelf.slice(0, 6).map(({ award, trophies: times }, i) => {
                            // Once each, should one film have won it twice over.
                            const films = [
                                ...new Map(times.map((t) => [t.film.imdbID, t.film])).values(),
                            ];
                            return (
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
                                            <p className="font-serif text-lg leading-snug text-slate-50">
                                                {award}
                                                {times.length > 1 && (
                                                    <span className="ml-1.5 font-sans text-sm text-slate-400">
                                                        ×{times.length}
                                                    </span>
                                                )}
                                            </p>
                                            {films.length > 1 ? (
                                                <ul className="text-sm text-slate-400">
                                                    {films.map((film) => (
                                                        <li key={film.imdbID}>
                                                            <em>{film.title}</em>
                                                        </li>
                                                    ))}
                                                </ul>
                                            ) : (
                                                <p className="truncate text-sm text-slate-400">
                                                    for <em>{films[0].title}</em>
                                                    {times.length === 1 && times[0].note
                                                        ? ` — ${times[0].note}`
                                                        : ''}
                                                </p>
                                            )}
                                        </div>
                                        {films.length > 1 ? (
                                            // Dealt once its line is in, and spread wide.
                                            <PosterHand
                                                films={films}
                                                sizeClass="[--card:2.25rem] sm:[--card:2.5rem]"
                                                step={1 + i * 0.8 + 1}
                                                dealEvery={0.2}
                                                open
                                                className="shrink-0"
                                            />
                                        ) : (
                                            <Poster
                                                src={films[0].poster}
                                                title={films[0].title}
                                                className="w-9 sm:w-10"
                                            />
                                        )}
                                    </div>
                                </Reveal>
                            );
                        })}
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
                                        className="font-serif text-xl text-slate-100 transition-colors hover:text-slate-300 sm:text-2xl"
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
