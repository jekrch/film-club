import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeftIcon } from '@heroicons/react/24/outline';

import PageLayout from '../components/layout/PageLayout';
import HeroBanner from '../components/common/HeroBanner';
import AccentCard from '../components/common/AccentCard';
import { sectionTitleClass } from '../components/common/SectionHeader';
import Button from '../components/common/Button';
import CircularImage from '../components/common/CircularImage';
import ErrorDisplay from '../components/common/ErrorDisplay';
import FilmSearchPicker from '../components/films/FilmSearchPicker';
import WatchedFilmItem from '../components/films/WatchedFilmItem';
import WatchedRail from '../components/films/WatchedRail';
import { RAIL_LAYOUT_CLASS, RailToggle } from '../components/common/SideRail';
import Collapse from '../components/common/Collapse';
import {
    monthSectionId,
    useActiveMonth,
    useMonthJump,
    type RailMonth,
} from '../hooks/useMonthRail';
import { formatMonth } from '../utils/wallUtils';
import { useClubAuth } from '../auth/GoogleAuth';
import {
    deleteWatched,
    putWatched,
    type FilmSearchResult,
    type WatchedPatch,
} from '../api/clubApi';
import { recordWrite, writeKeys } from '../api/writeCache';
import { getTeamMemberByName } from '../types/team';
import type { WatchedEntry } from '../types/watched';
import {
    NO_WATCHED_FILTER,
    compareWatched,
    filterWatched,
    isWatchedFiltered,
    resolveWatchedEntries,
    watchedRowId,
    type WatchedFilter,
} from '../utils/watchedUtils';
import { entriesFor, useWatchedLog } from '../hooks/useWatchedLog';
import { useClosetPicksFile } from '../hooks/useClosetPicks';
import { hasClosetPicks } from '../utils/closetPicks';
import { useListEntrance } from '../hooks/useListEntrance';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { todayLocal } from '../utils/watchedEditUtils';
import { watchLogFrameSources } from '../utils/frameSources';

/** How many rows a page of the log shows, and how many more "Show more" adds. */
const PAGE_SIZE = 40;

/** The rail's panel below `xl`, which the header's toggle opens. */
const RAIL_PANEL_ID = 'watched-rail-panel';

/**
 * One member's watch log: everything they watched on their own, most recent
 * first — the personal counterpart to the club's own history.
 *
 * These are **not** club films and never become them. The log lives in its own
 * file that no CI step folds into `films.json`, so nothing here reaches the
 * almanac, a club average, or any statistic; see the note at the top of
 * `types/watched.ts`. A film the club also watched may appear, marked as such,
 * and its two records stay separate: the club's on its film page, the member's
 * here.
 *
 * The page is public and read-only for everyone but the log's owner, who gets
 * the search box and the per-row editor once signed in.
 */
const WatchedPage: React.FC = () => {
    const { memberName } = useParams<{ memberName: string }>();
    const { hash } = useLocation();
    const navigate = useNavigate();
    const { configured, member: signedInAs, canEditAs, withToken } = useClubAuth();

    const teamMember = getTeamMemberByName(memberName ?? '');
    /** The display name the roster spells, not the URL's casing. */
    const owner = teamMember?.name;

    // Fetched, not bundled. A save from this page goes through `recordWrite`
    // and `reapply`, so the write cache is this page's local state as well as
    // what carries the save across a reload until the deploy catches up.
    const { log, failed, reapply } = useWatchedLog(owner ? [owner] : []);
    const entries = useMemo(() => [...entriesFor(log, owner)].sort(compareWatched), [log, owner]);
    const loading = log === null && !failed;

    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [visible, setVisible] = useState(PAGE_SIZE);

    const canEdit = configured && canEditAs(owner);
    /** Set only when an admin is editing someone else's log; the worker defaults to the caller. */
    const actingFor = owner && signedInAs && owner !== signedInAs ? owner : undefined;

    const resolved = useMemo(() => resolveWatchedEntries(entries), [entries]);

    // The rail's score and decade bars narrow the log; the bars themselves keep
    // counting all of it. The panel that carries them below `xl` starts closed.
    const [filter, setFilter] = useState<WatchedFilter>(NO_WATCHED_FILTER);
    const filtered = isWatchedFiltered(filter);
    const [panelOpen, setPanelOpen] = useState(false);
    // The rail only exists where there's room for it: below `xl` it would be
    // hidden anyway, and mounting it there costs a scroll listener for nothing.
    const wide = useMediaQuery('(min-width: 1280px)');

    // The closet toggle lives in the rail, so the file is fetched once the rail
    // is on screen rather than on every visit to a phone.
    const closetFile = useClosetPicksFile(wide || panelOpen || filter.closet);
    const isClosetPick = useMemo(
        () => (closetFile ? (imdbID: string) => hasClosetPicks(closetFile, imdbID) : undefined),
        [closetFile]
    );
    const closetCount = useMemo(
        () => (isClosetPick ? resolved.filter((entry) => isClosetPick(entry.imdbID)).length : null),
        [resolved, isClosetPick]
    );
    const listed = useMemo(
        () => filterWatched(resolved, filter, isClosetPick),
        [resolved, filter, isClosetPick]
    );
    const logged = useMemo(() => new Set(entries.map((entry) => entry.imdbID)), [entries]);

    /**
     * The row a link asked for by name (`…/watched/Andy#log-tt0110912`), which
     * is how a profile's watch preview says "the film they clicked is this
     * one". Empty for a plain visit to the page.
     */
    const requestedRow = hash.replace(/^#/, '');
    const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
    /** The row already scrolled to, so a later live refresh doesn't re-scroll. */
    const scrolledTo = useRef<string | null>(null);

    // A link can name a row past the first page, as every log row on the wall
    // does, so the page reaches that row in whole pages. Derived rather than set
    // on arrival because the row may not exist until the live log lands, and the
    // scroll below needs it rendered by then. No match adds nothing: the -1 comes
    // out to zero pages.
    const requestedIndex = listed.findIndex((entry) => watchedRowId(entry.imdbID) === requestedRow);
    const shown = Math.min(
        Math.max(visible, Math.ceil((requestedIndex + 1) / PAGE_SIZE) * PAGE_SIZE),
        listed.length
    );
    const page = useMemo(() => listed.slice(0, shown), [listed, shown]);
    const { containerRef: logRef, prepareReplay } = useListEntrance(page);

    /** A new filter starts the log again from its first page. */
    const changeFilter = (next: WatchedFilter) => {
        prepareReplay();
        setFilter(next);
        setVisible(PAGE_SIZE);
    };

    // Every month in the log, with where it ends in the log's order: the rail
    // lists them all, and a jump pages in up to the end of the one picked.
    const railMonths = useMemo<(RailMonth & { end: number })[]>(() => {
        const months: (RailMonth & { end: number })[] = [];
        listed.forEach((entry, index) => {
            const key = entry.watchDate.slice(0, 7);
            const last = months[months.length - 1];
            if (last && last.key === key) {
                last.count += 1;
                last.end = index + 1;
            } else months.push({ key, count: 1, end: index + 1 });
        });
        return months;
    }, [listed]);

    // The page cut into months, as the club's log is. Each heading counts its
    // whole month, not just the part of it this page reaches.
    const sections = useMemo(() => {
        const out: { key: string; count: number; entries: typeof page }[] = [];
        for (const entry of page) {
            const key = entry.watchDate.slice(0, 7);
            const last = out[out.length - 1];
            if (last && last.key === key) last.entries.push(entry);
            else
                out.push({
                    key,
                    count: railMonths.find((month) => month.key === key)?.count ?? 0,
                    entries: [entry],
                });
        }
        return out;
    }, [page, railMonths]);
    const activeMonth = useActiveMonth(wide ? sections.map((section) => section.key) : []);
    const jumpToMonth = useMonthJump(
        reduceMotion,
        (key) => {
            const month = railMonths.find((candidate) => candidate.key === key);
            if (month)
                setVisible(() =>
                    Math.max(shown, Math.ceil(month.end / PAGE_SIZE) * PAGE_SIZE + PAGE_SIZE)
                );
        },
        sections
    );

    // A passive effect on purpose: ScrollToTop resets the window in a *layout*
    // effect on the same navigation, so scrolling here before paint would only
    // be undone. Depends on `resolved` as well as the hash because a row named
    // by a link may not exist until the live log lands.
    useEffect(() => {
        if (!requestedRow || scrolledTo.current === requestedRow) return;

        const row = document.getElementById(requestedRow);
        if (!row) return;

        scrolledTo.current = requestedRow;
        row.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    }, [requestedRow, resolved, reduceMotion]);

    // Art for the banner, drawn from the whole log rather than just the films
    // the club happens to have watched: the member's own image link first, then
    // the club's stills, then the poster — whichever poster the row resolved to,
    // the member's own included. A log of two or
    // more films therefore always has a collage, which is the point — most of
    // what's logged here the club never watched. The draw leans toward recent,
    // well-scored rows; see `watchLogFrameSources`.
    const collage = useMemo(() => watchLogFrameSources(resolved), [resolved]);

    /**
     * Folds a written entry into local state, keeping the log in watch order,
     * and persists it so a reload during GitHub's five-minute CDN window still
     * shows the save rather than the row it replaced.
     */
    const applyLocal = useCallback(
        (entry: WatchedEntry) => {
            if (owner) recordWrite('watched', writeKeys.watched(owner, entry.imdbID), entry);
            reapply();
        },
        [owner, reapply]
    );

    const save = useCallback(
        async (imdbID: string, patch: WatchedPatch) => {
            const { entry } = await withToken((token) =>
                putWatched(token, imdbID, actingFor ? { ...patch, owner: actingFor } : patch)
            );
            applyLocal(entry);
            setNotice('Saved — live on the site in about a minute.');
            setError(null);
        },
        [withToken, actingFor, applyLocal]
    );

    const remove = useCallback(
        async (imdbID: string) => {
            // The worker echoes the owner it resolved, which is the name the
            // tombstone has to be keyed by when an admin removes someone
            // else's row.
            const { owner: removedFrom } = await withToken((token) =>
                deleteWatched(token, imdbID, actingFor)
            );
            recordWrite('watched', writeKeys.watched(removedFrom, imdbID), null);
            reapply();
            setNotice('Removed — live on the site in about a minute.');
            setError(null);
        },
        [withToken, actingFor, reapply]
    );

    /**
     * Logging from search is a one-click action: today's date, no score, no
     * review. Rating it is the row editor's job, and making that a second step
     * is what keeps "I watched this" cheap enough to actually record.
     */
    const logFilm = async (hit: FilmSearchResult) => {
        setNotice(null);
        setError(null);
        try {
            await save(hit.imdbID, { watchDate: todayLocal() });
            setNotice(`Logged ${hit.title}. Add a score or review with the pencil.`);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Save failed.');
        }
    };

    if (!teamMember || !owner) {
        return (
            <ErrorDisplay
                message={`No club member named "${memberName}".`}
                backPath="/about"
                backButtonLabel="Back to About Page"
            />
        );
    }

    const profilePath = `/profile/${encodeURIComponent(owner)}`;

    return (
        <PageLayout>
            <Button onClick={() => navigate(-1)} variant="link" size="md" className="mb-8 group">
                <ChevronLeftIcon
                    className="h-5 w-5 transition-transform group-hover:-translate-x-1"
                    aria-hidden="true"
                />
                Back
            </Button>

            <HeroBanner sources={collage} bleed={false} className="mb-8">
                {/* `group` of its own: CircularImage's hover zoom keys off it. */}
                <Link
                    to={profilePath}
                    title={`View ${owner}'s profile`}
                    className="group mx-auto mb-4 block w-fit rounded-full"
                >
                    <CircularImage
                        src={teamMember.image}
                        alt={owner}
                        size="w-20 h-20 sm:w-24 sm:h-24"
                        className="shadow-lg"
                    />
                </Link>
                <h1 className="break-words text-xl font-thin text-slate-100 sm:text-2xl">
                    {owner}'s film log
                </h1>
                <Link
                    to={profilePath}
                    className="mt-4 inline-block text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400 transition-colors hover:text-blue-300"
                >
                    View profile
                </Link>
            </HeroBanner>

            <AccentCard className="mb-12">
                {/* From `xl`, the feed keeps to its measure and the rail takes
                    the rest; see `SideRail`. */}
                <div className={RAIL_LAYOUT_CLASS}>
                    <div className="min-w-0">
                        <div className="mb-6 flex items-center gap-3">
                            <h2 className={sectionTitleClass}>
                                {loading
                                    ? 'Films'
                                    : filtered
                                      ? `${listed.length} of ${entries.length} Films`
                                      : `${entries.length} Film${entries.length !== 1 ? 's' : ''}`}
                            </h2>
                            {filtered && (
                                <Button
                                    variant="link"
                                    size="xs"
                                    onClick={() => changeFilter(NO_WATCHED_FILTER)}
                                >
                                    Clear filter
                                </Button>
                            )}
                            <span className="h-px flex-grow bg-slate-700/60" />
                            {!loading && !failed && resolved.length > 0 && (
                                <RailToggle
                                    open={panelOpen}
                                    onToggle={() => setPanelOpen((open) => !open)}
                                    controls={RAIL_PANEL_ID}
                                    label="stats and filters"
                                    marked={filtered}
                                />
                            )}
                        </div>

                        {/* The rail, folded under the header where there's no
                            column for it. Never open from `xl`, where the rail
                            itself is showing. */}
                        <Collapse
                            open={panelOpen && !wide}
                            id={RAIL_PANEL_ID}
                            unclipWhenOpen
                            innerClassName="mb-6"
                        >
                            <WatchedRail
                                variant="panel"
                                entries={resolved}
                                months={railMonths}
                                activeMonth={null}
                                onJump={jumpToMonth}
                                filter={filter}
                                onFilterChange={changeFilter}
                                closetCount={closetCount}
                            />
                        </Collapse>

                        {canEdit && (
                            <div className="mb-6 border-b border-slate-700/60 pb-6">
                                <FilmSearchPicker
                                    onPick={(hit) => void logFilm(hit)}
                                    chosen={logged}
                                    accent="blue"
                                    label={
                                        actingFor
                                            ? `Log a film for ${owner}`
                                            : 'Log a film you watched'
                                    }
                                    chosenLabel="logged"
                                />
                            </div>
                        )}

                        {notice && <p className="mb-4 text-sm text-jade-300">{notice}</p>}
                        {error && <p className="mb-4 text-sm text-rose-300">{error}</p>}

                        <div ref={logRef}>
                            {loading ? (
                                <p className="py-6 text-center text-sm text-slate-500">Loading…</p>
                            ) : failed ? (
                                <p className="py-6 text-center text-sm text-rose-300">
                                    Couldn't load {owner}'s log. Try reloading the page.
                                </p>
                            ) : resolved.length > 0 && listed.length === 0 ? (
                                <div className="flex flex-col items-center gap-2 py-6 text-center">
                                    <p className="italic text-slate-400">No films match that.</p>
                                    <Button
                                        variant="link"
                                        size="xs"
                                        onClick={() => changeFilter(NO_WATCHED_FILTER)}
                                    >
                                        Show everything
                                    </Button>
                                </div>
                            ) : resolved.length > 0 ? (
                                <div className="space-y-8">
                                    {sections.map((month) => (
                                        <section
                                            key={month.key}
                                            id={monthSectionId(month.key)}
                                            className="scroll-mt-6"
                                        >
                                            {/* The club log's month heading, so
                                                the two logs read as one design. */}
                                            <div
                                                data-entrance={`month-${month.key}`}
                                                className="flex items-center gap-3"
                                            >
                                                <h5 className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                                                    {formatMonth(month.key)}
                                                </h5>
                                                <span className="h-px flex-grow bg-slate-700/60" />
                                                <span className="text-xs tabular-nums text-slate-600">
                                                    {month.count}
                                                </span>
                                            </div>
                                            <ol>
                                                {month.entries.map((entry) => (
                                                    <li
                                                        key={entry.imdbID}
                                                        id={watchedRowId(entry.imdbID)}
                                                        data-entrance={entry.imdbID}
                                                    >
                                                        <WatchedFilmItem
                                                            entry={entry}
                                                            owner={owner}
                                                            canEdit={canEdit}
                                                            onSave={save}
                                                            onRemove={remove}
                                                            highlighted={
                                                                watchedRowId(entry.imdbID) ===
                                                                requestedRow
                                                            }
                                                        />
                                                    </li>
                                                ))}
                                            </ol>
                                        </section>
                                    ))}
                                </div>
                            ) : (
                                <p className="py-6 text-center italic text-slate-400">
                                    {canEdit
                                        ? "Nothing logged yet. Search above to add the first film you've watched."
                                        : `${owner} hasn't logged anything watched outside the club.`}
                                </p>
                            )}

                            {shown < listed.length && (
                                <div
                                    data-entrance="show-more"
                                    className="mt-8 flex flex-col items-center gap-2"
                                >
                                    {/* From `shown`, not `visible`: a link may
                                        already have taken the page past
                                        `visible`, and a click that only caught
                                        up to it would add nothing. */}
                                    <Button
                                        variant="solid"
                                        size="sm"
                                        onClick={() => setVisible(shown + PAGE_SIZE)}
                                    >
                                        Show more
                                    </Button>
                                    <span className="text-xs uppercase tracking-widest text-slate-600">
                                        {shown} of {listed.length}
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>

                    {wide && (
                        <aside className="hidden xl:block" aria-label={`About ${owner}'s log`}>
                            <WatchedRail
                                entries={resolved}
                                months={railMonths}
                                activeMonth={activeMonth}
                                onJump={jumpToMonth}
                                filter={filter}
                                onFilterChange={changeFilter}
                                closetCount={closetCount}
                            />
                        </aside>
                    )}
                </div>
            </AccentCard>
        </PageLayout>
    );
};

export default WatchedPage;
