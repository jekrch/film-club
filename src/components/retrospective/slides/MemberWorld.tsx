import React from 'react';
import type { MemberRetrospective } from '../../../utils/retrospectiveUtils';
import Slide, { Eyebrow, Reveal } from '../Slide';
import { formatScore } from './format';
import { Poster, ScoreLine } from './shared';

interface MemberWorldProps {
    world: NonNullable<MemberRetrospective['world']>;
    accent: string;
}

/** IMDb's rating, out of ten, on the club's line out of nine. */
const onOurScale = (imdb: number): number => Math.round(imdb * 9) / 10;

/**
 * The film they were most out of step with IMDb's voters on, liking it more
 * or less than the IMDb rabble did, with both scores on the club's line.
 */
const MemberWorld: React.FC<MemberWorldProps> = ({ world, accent }) => {
    const { film, score, imdb, warmer, source } = world;
    const theirs = onOurScale(imdb);
    return (
        <Slide>
            <Reveal>
                <Eyebrow color={accent}>You and the IMDb rabble</Eyebrow>
                <div className="mt-4 flex items-end gap-5">
                    <Poster
                        src={film.poster}
                        title={film.title}
                        to={film.isClubFilm ? `/films/${film.imdbID}` : undefined}
                        className="w-20 sm:w-28"
                    />
                    <div className="min-w-0">
                        <h2 className="font-serif text-3xl leading-tight text-slate-50 sm:text-5xl">
                            {film.title}
                        </h2>
                        <p className="mt-2 text-lg text-slate-300">
                            {warmer
                                ? 'You liked it more than the IMDb rabble did.'
                                : 'The IMDb rabble liked it more than you did.'}
                        </p>
                    </div>
                </div>
            </Reveal>
            <Reveal step={2}>
                <ScoreLine
                    marks={[
                        { label: 'You', score, color: accent, emphasis: true, step: 2.5 },
                        { label: 'IMDb', score: theirs, color: '#93a1b4', step: 4 },
                    ]}
                />
            </Reveal>
            <Reveal step={5}>
                <p className="text-sm text-slate-400">
                    You gave it {formatScore(score)}
                    {source === 'log' ? ' on your own' : ''}. IMDb’s voters give it{' '}
                    {formatScore(imdb)} out of 10, which is {formatScore(theirs)} on our superior
                    nine-point scale.
                </p>
            </Reveal>
        </Slide>
    );
};

export default MemberWorld;
