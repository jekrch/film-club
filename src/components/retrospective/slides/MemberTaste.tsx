import React from 'react';
import type { MemberRetrospective } from '../../../utils/retrospectiveUtils';
import Slide, { Eyebrow, Reveal } from '../Slide';
import { give } from '../../../hooks/useSqueeze';
import { inTurn } from './format';

interface MemberTasteProps {
    taste: NonNullable<MemberRetrospective['taste']>;
    accent: string;
}

/** A tally set as type, the biggest first and largest. */
const Words: React.FC<{ items: { name: string; count: number }[]; limit?: number }> = ({
    items,
    limit = 4,
}) => {
    const shown = items.slice(0, limit);
    const most = Math.max(1, ...shown.map((i) => i.count));
    return (
        <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1 font-serif leading-none">
            {shown.map((item) => (
                <span
                    key={item.name}
                    className="text-slate-100"
                    style={{ fontSize: `${1.05 + (item.count / most) * 1.25}rem` }}
                >
                    {item.name}
                    <sup className="ml-0.5 text-xs text-slate-500">{item.count}</sup>
                </span>
            ))}
        </p>
    );
};

/**
 * Their taste across both the club's films and their own: genres and decades
 * from everything, countries from club films alone (a log film's record has
 * none). Who made and starred in them is the next slide's.
 */
const MemberTaste: React.FC<MemberTasteProps> = ({ taste, accent }) => {
    const [genresStep, decadesStep, countriesStep] = inTurn([
        { shown: taste.genres.length > 0, after: 2 },
        { shown: taste.decades.length > 0, after: 2 },
        { shown: taste.countries.length > 0, after: 0 },
    ]);
    return (
        <Slide>
            <Reveal>
                <Eyebrow color={accent}>What you watched</Eyebrow>
            </Reveal>
            {taste.genres.length > 0 && (
                <Reveal step={genresStep}>
                    <p
                        className="mb-2 text-sm text-slate-400"
                        style={{ marginTop: give('1.25rem', '0.75rem') }}
                    >
                        Genres
                    </p>
                    <Words items={taste.genres} />
                </Reveal>
            )}
            {taste.decades.length > 0 && (
                <Reveal step={decadesStep}>
                    <p
                        className="mb-2 text-sm text-slate-400"
                        style={{ marginTop: give('1.5rem', '0.75rem') }}
                    >
                        Decades
                    </p>
                    <Words items={taste.decades} limit={5} />
                </Reveal>
            )}
            {taste.countries.length > 0 && (
                <Reveal step={countriesStep}>
                    <p
                        className="mb-2 text-sm text-slate-400"
                        style={{ marginTop: give('1.5rem', '0.75rem') }}
                    >
                        Countries, among club films
                    </p>
                    <Words items={taste.countries} />
                </Reveal>
            )}
        </Slide>
    );
};

export default MemberTaste;
