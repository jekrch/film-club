import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Standout, StandoutFilm } from '../../../utils/retrospectiveUtils';
import Slide, { Eyebrow, Masked, Reveal } from '../Slide';
import { Poster, YearColumns } from './shared';
import { beat, listNames } from './format';
import AnimatedHeight from '../../common/AnimatedHeight';
import { prefersReducedMotion } from '../../../utils/motion';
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

/** Where an opened year's films come in from: the side of the year they're
 * replacing (-1 earlier, 1 later), or from below (0) when the drawer opens. */
type Heading = -1 | 0 | 1;

/** Coming in: quick off the mark, a long soft landing. */
const ARRIVE = { duration: 0.5, ease: [0.22, 1, 0.36, 1] } as const;
/** Going: brisk, so the next year is never waiting on the last. */
const DEPART = { duration: 0.18, ease: [0.4, 0, 1, 1] } as const;

/**
 * The drawer's panels — the hint, or a year's films. Written as whole
 * `transform`s so they glide on the compositor (see `riseInto`). A year swapped
 * for another slides out the way it came and the new one in from the side it
 * sits on in the chart; opening and closing rise and lift.
 */
const panel = (still: boolean) =>
    still
        ? {
              enter: { opacity: 0 },
              center: { opacity: 1, transition: { duration: 0 } },
              exit: { opacity: 0, transition: { duration: 0 } },
          }
        : {
              enter: (d: Heading) => ({
                  opacity: 0,
                  transform: `translate3d(${d * 32}px, ${d ? 0 : 10}px, 0)`,
              }),
              center: {
                  opacity: 1,
                  transform: 'translate3d(0px, 0px, 0)',
                  transition: ARRIVE,
              },
              exit: (d: Heading) => ({
                  opacity: 0,
                  transform: `translate3d(${d * -24}px, ${d ? 0 : -6}px, 0)`,
                  transition: DEPART,
              }),
          };

/**
 * Each cover in an opened year, dealt up into the row one after another: a
 * rise, a touch of scale and a fade, cascading left to right. Capped, so a
 * long year doesn't keep the reader waiting at its far end.
 */
const cover = (i: number, still: boolean) =>
    still
        ? {}
        : {
              initial: { opacity: 0, transform: 'translate3d(0px, 14px, 0) scale(0.92)' },
              animate: {
                  opacity: 1,
                  transform: 'translate3d(0px, 0px, 0) scale(1)',
                  transitionEnd: { transform: 'none' },
              },
              transition: { ...ARRIVE, duration: 0.55, delay: 0.06 + Math.min(i, 8) * 0.04 },
          };

/** One year's films, opened from the chart: a row of posters, each with its line. */
const YearFilms: React.FC<{
    year: number;
    films: StandoutFilm[];
    describe: (film: StandoutFilm) => string;
    still: boolean;
}> = ({ year, films, describe, still }) => (
    <>
        <p className="text-xs font-medium text-slate-400 sm:text-sm">
            {year} · {films.length === 1 ? 'one film' : `${films.length} films`}
        </p>
        {films.length ? (
            <ul className="retro-scrollbar mt-2 flex gap-3 overflow-x-auto pb-2">
                {films.map((f, i) => (
                    <motion.li
                        key={f.film.imdbID}
                        className="flex w-36 shrink-0 gap-2 sm:w-40"
                        {...cover(i, still)}
                    >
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
                    </motion.li>
                ))}
            </ul>
        ) : (
            <p className="mt-2 text-sm text-slate-500">None that year.</p>
        )}
    </>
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
    const [{ open, heading }, setOpen] = useState<{ open: number | null; heading: Heading }>({
        open: null,
        heading: 0,
    });
    const still = prefersReducedMotion();
    const toggle = (y: number) =>
        setOpen(({ open: was }) =>
            was === y
                ? { open: null, heading: 0 }
                : { open: y, heading: was === null ? 0 : y > was ? 1 : -1 }
        );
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
            </Reveal>
            <h2 className="mt-3 font-serif text-3xl leading-tight text-balance text-slate-50 sm:text-5xl">
                <Masked>{`${copy.headline}${inProgress ? ', so far' : ''}`}</Masked>
            </h2>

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
                            onSelect={explore ? toggle : undefined}
                        />
                        {footnote && (
                            <p className="mt-4 text-xs text-slate-500 sm:text-sm">* {footnote}</p>
                        )}
                        {explore && (
                            // Swipes along the row scroll it rather than turn the slide.
                            <div data-deck-explore="" className="mt-4">
                                {/* The drawer eases to whatever it holds, so the
                                slide below never jumps; the panel leaving is
                                popped out of flow so the new one sets the height. */}
                                <AnimatedHeight className="[transition-duration:480ms]">
                                    <div className="relative">
                                        <AnimatePresence
                                            initial={false}
                                            mode="popLayout"
                                            custom={heading}
                                        >
                                            <motion.div
                                                key={opened?.year ?? 'hint'}
                                                custom={heading}
                                                variants={panel(still)}
                                                initial="enter"
                                                animate="center"
                                                exit="exit"
                                                className="w-full"
                                            >
                                                {opened ? (
                                                    <YearFilms
                                                        year={opened.year}
                                                        films={opened.films}
                                                        describe={explore}
                                                        still={still}
                                                    />
                                                ) : (
                                                    <p className="text-xs text-slate-500 sm:text-sm">
                                                        Tap a year to see its films.
                                                    </p>
                                                )}
                                            </motion.div>
                                        </AnimatePresence>
                                    </div>
                                </AnimatedHeight>
                            </div>
                        )}
                    </div>
                </Reveal>
            )}
        </Slide>
    );
};

export default StandoutSlide;
