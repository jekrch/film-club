import React, { useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import LoadingSpinner from '../components/common/LoadingSpinner';
import SectionHeader, { sectionMetaClass } from '../components/common/SectionHeader';
import PageLayout from '../components/layout/PageLayout';
import CityFilter from '../components/screenings/CityFilter';
import OffDocketCard from '../components/screenings/OffDocketCard';
import VenuePanel from '../components/screenings/VenuePanel';
import { useScreenings } from '../api/screenings';
import { ALL_MEMBERS, useWatchedLog } from '../hooks/useWatchedLog';
import { filmLists } from '../types/list';
import { CITIES, type CityId, type ScreeningVenue } from '../types/screenings';
import {
    groupByVenue,
    groupScreenings,
    rememberCity,
    rememberedCity,
    splitScreenings,
} from '../utils/screeningUtils';

/** The site's settling curve; see `useListEntrance`. */
const TRANSITION = { duration: 0.42, ease: [0.22, 1, 0.36, 1] as const };

/**
 * A change of city: what stays glides to its new place, what goes clears out
 * quickly, and what's new settles in. `position` keeps text from stretching.
 */
const ITEM = {
    layout: 'position',
    initial: { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, transition: { duration: 0.14 } },
} as const;

const creditLink = 'text-slate-300 transition-colors hover:text-blue-300';

const VenueLinks: React.FC<{ venues: ScreeningVenue[] }> = ({ venues }) => (
    <>
        {venues.map((venue, index) => (
            <React.Fragment key={venue.name}>
                {index > 0 && ', '}
                <a
                    href={venue.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={creditLink}
                >
                    {venue.name}
                </a>
            </React.Fragment>
        ))}
    </>
);

const ScreeningsPage: React.FC = () => {
    const { file, failed } = useScreenings();
    const { log: watched, failed: logsFailed } = useWatchedLog(ALL_MEMBERS);
    const [city, setCity] = useState<CityId | null>(rememberedCity);

    const chooseCity = (next: CityId | null) => {
        setCity(next);
        rememberCity(next);
    };

    const { club, offDocket } = useMemo(
        () =>
            splitScreenings(file ? groupScreenings(file, { city }) : [], {
                watched: watched ?? {},
                lists: filmLists,
            }),
        [file, city, watched]
    );

    const venues = Object.values(file?.venues ?? {}).filter(
        (venue) => !city || venue.city === city
    );
    const read = venues.filter((venue) => venue.source === 'calendar');
    const manual = venues.filter((venue) => venue.source === 'manual');
    const photos = venues.flatMap(({ name, photo }) =>
        photo?.credit ? [{ name, ...photo.credit }] : []
    );
    const place = city ? `in ${CITIES[city]}` : 'near the club';

    return (
        <PageLayout>
            <MotionConfig reducedMotion="user" transition={TRANSITION}>
                <header className="mb-8">
                    <h1 className="font-serif text-3xl tracking-tight text-slate-100">
                        Screenings
                    </h1>
                    <p className="mt-2 max-w-prose text-sm leading-relaxed text-slate-400">
                        Our films, on a big screen near one of us. Times are local to the theater.
                    </p>
                    <CityFilter city={city} onChange={chooseCity} />
                </header>

                {failed && (
                    <p role="alert" className="text-slate-400">
                        Couldn&rsquo;t load the screenings. Try again in a little while.
                    </p>
                )}
                {!file && !failed && <LoadingSpinner />}

                {file && (
                    <>
                        <section aria-label="Club selections" className="mb-14">
                            <SectionHeader
                                as="h2"
                                title="Club Selections"
                                aside={
                                    club.length > 0 && (
                                        <span className={sectionMetaClass}>
                                            {club.length} {club.length === 1 ? 'film' : 'films'}
                                        </span>
                                    )
                                }
                            />
                            <ul className="relative flex flex-col gap-5">
                                <AnimatePresence mode="popLayout" initial={false}>
                                    {groupByVenue(club).map((program) => (
                                        <motion.li key={program.id} {...ITEM}>
                                            <VenuePanel program={program} />
                                        </motion.li>
                                    ))}
                                    {club.length === 0 && (
                                        <motion.li
                                            key={`none-${city}`}
                                            {...ITEM}
                                            className="text-slate-400"
                                        >
                                            No club selections are scheduled {place} right now.
                                        </motion.li>
                                    )}
                                </AnimatePresence>
                            </ul>
                        </section>

                        {(offDocket.length > 0 || logsFailed) && (
                            <motion.section
                                layout="position"
                                aria-label="Off the docket"
                                className="mb-14"
                            >
                                <SectionHeader
                                    as="h2"
                                    title="Off the Docket"
                                    description="Not club selections, but on a member's log or list."
                                />
                                {logsFailed && (
                                    <p className="mb-5 text-sm text-slate-400">
                                        Couldn&rsquo;t load the members&rsquo; logs, so some films
                                        may be missing here.
                                    </p>
                                )}
                                <ul className="relative grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                    <AnimatePresence mode="popLayout" initial={false}>
                                        {offDocket.map((screening) => (
                                            <motion.li key={screening.imdbID} {...ITEM}>
                                                <OffDocketCard screening={screening} />
                                            </motion.li>
                                        ))}
                                    </AnimatePresence>
                                </ul>
                            </motion.section>
                        )}

                        {manual.length > 0 && (
                            <motion.p
                                layout="position"
                                className="-mt-6 mb-10 text-sm leading-relaxed text-slate-400"
                            >
                                Also check <VenueLinks venues={manual} />. We can&rsquo;t read their
                                schedules, so what&rsquo;s here is only what one of us has added.
                            </motion.p>
                        )}

                        <motion.footer
                            layout="position"
                            className="max-w-prose space-y-1 border-t border-slate-700/40 pt-4 text-xs leading-relaxed text-slate-500"
                        >
                            {read.length > 0 && (
                                <p>
                                    Checked daily: <VenueLinks venues={read} />. Confirm with the
                                    theater before you go.
                                </p>
                            )}
                            {photos.length > 0 && (
                                <p>
                                    Theater photos, cropped:{' '}
                                    {photos.map(({ name, by, license, source }, index) => (
                                        <React.Fragment key={name}>
                                            {index > 0 && '; '}
                                            <a
                                                href={source}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className={creditLink}
                                            >
                                                {name}
                                            </a>{' '}
                                            by {by} ({license})
                                        </React.Fragment>
                                    ))}
                                    .
                                </p>
                            )}
                        </motion.footer>
                    </>
                )}
            </MotionConfig>
        </PageLayout>
    );
};

export default ScreeningsPage;
