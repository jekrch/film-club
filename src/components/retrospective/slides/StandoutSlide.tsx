import React, { useState } from 'react';
import { motion } from 'framer-motion';
import type { Standout, StandoutFilm } from '../../../utils/retrospectiveUtils';
import Slide, { Eyebrow, Reveal } from '../Slide';
import { Poster, YearColumns } from './shared';
import { beat, listNames } from './format';
import type { StandoutCopy } from './standoutScales';

interface StandoutSlideProps {
    eyebrow: string;
    year: number;
    inProgress: boolean;
    standout: Standout<string>;
    copy: StandoutCopy;
    accent: string;
    /** A word on what the chart leaves out, starred on its label and set below it. */
    footnote?: string;
    /**
     * What to say under each film when a year is opened. Given this, the
     * chart's columns open their year's films below it.
     */
    explore?: (film: StandoutFilm) => string;
}

/** One year's films, opened from the chart: a row of posters, each with its line. */
const YearFilms: React.FC<{
    year: number;
    films: StandoutFilm[];
    describe: (film: StandoutFilm) => string;
}> = ({ year, films, describe }) => (
    <motion.div
        key={year}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
    >
        <p className="text-xs font-medium text-slate-400 sm:text-sm">
            {year} · {films.length === 1 ? 'one film' : `${films.length} films`}
        </p>
        {films.length ? (
            <ul className="retro-scrollbar mt-2 flex gap-3 overflow-x-auto pb-2">
                {films.map((f) => (
                    <li key={f.film.imdbID} className="flex w-36 shrink-0 gap-2 sm:w-40">
                        <Poster
                            src={f.film.poster}
                            title={f.film.title}
                            to={`/films/${f.film.imdbID}`}
                            className="w-10"
                        />
                        <div className="min-w-0">
                            <p className="line-clamp-2 font-serif text-sm leading-snug text-slate-100">
                                {f.film.title}
                            </p>
                            <p className="mt-0.5 line-clamp-2 text-xs text-slate-400">
                                {describe(f)}
                            </p>
                        </div>
                    </li>
                ))}
            </ul>
        ) : (
            <p className="mt-2 text-sm text-slate-500">None that year.</p>
        )}
    </motion.div>
);

/**
 * The one way a year stood out from all the others: said in a line, its
 * figure set large, the closest any other year came, and every year's figure
 * in a row of columns with this one in the accent. The club's deck and each
 * member's tell it in their own words ({@link ClubStandout}, {@link MemberStandout}).
 * Given `explore`, a column opens its year's films under the chart, so the
 * reader can see what this year was up against.
 */
const StandoutSlide: React.FC<StandoutSlideProps> = ({
    eyebrow,
    year,
    inProgress,
    standout,
    copy,
    accent,
    footnote,
    explore,
}) => {
    const [open, setOpen] = useState<number | null>(null);
    const { format, scale } = copy.scale;
    const value = standout.years.find((y) => y.year === year)!.value;
    const { next } = standout;
    // A member's last resorts can match their best rather than beat it, or be
    // a first, with no other year to set beside it.
    const tied = next?.value === value;
    const figure = standout.share
        ? `${standout.share.count} of ${standout.share.of}`
        : format(value);
    const opened = standout.years.find((y) => y.year === open);

    return (
        <Slide>
            <Reveal>
                <Eyebrow color={accent}>{eyebrow}</Eyebrow>
                <h2 className="mt-3 font-serif text-3xl leading-tight text-balance text-slate-50 sm:text-5xl">
                    {copy.headline}
                    {inProgress ? ', so far' : ''}
                </h2>
            </Reveal>

            <Reveal step={1}>
                <p
                    className="mt-6 font-figures figures-trim text-[5.5rem] leading-none lining-nums tabular-nums sm:mt-8 sm:text-[8rem]"
                    style={{ color: accent }}
                >
                    {figure}
                </p>
                <p className="mt-2 text-lg text-slate-300 sm:text-xl">{copy.unit}</p>
            </Reveal>

            {next && (
                <Reveal step={3}>
                    <p className="mt-4 text-lg text-slate-400 sm:text-xl">
                        {tied
                            ? 'Matched in '
                            : `The next ${copy.next} was ${format(next.value)}, in `}
                        {listNames(next.years.map(String))}.
                    </p>
                </Reveal>
            )}

            {next && (
                <Reveal step={5}>
                    <div className="mt-8 sm:mt-10">
                        <YearColumns
                            label={footnote ? `${copy.chart}*` : copy.chart}
                            columns={standout.years}
                            year={year}
                            format={format}
                            scale={scale(standout.years.map((y) => y.value))}
                            accent={accent}
                            delay={beat(5) + 0.4}
                            tall
                            selected={open}
                            onSelect={
                                explore
                                    ? (y) => setOpen((was) => (was === y ? null : y))
                                    : undefined
                            }
                        />
                        {footnote && (
                            <p className="mt-4 text-xs text-slate-500 sm:text-sm">* {footnote}</p>
                        )}
                        {explore && (
                            // Swipes along the row scroll it rather than turn the slide.
                            <div data-deck-explore="" className="mt-4">
                                {opened ? (
                                    <YearFilms
                                        year={opened.year}
                                        films={opened.films}
                                        describe={explore}
                                    />
                                ) : (
                                    <p className="text-xs text-slate-500 sm:text-sm">
                                        Tap a year to see its films.
                                    </p>
                                )}
                            </div>
                        )}
                    </div>
                </Reveal>
            )}
        </Slide>
    );
};

export default StandoutSlide;
