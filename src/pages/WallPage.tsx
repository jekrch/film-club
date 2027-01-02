import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { EyeIcon, FilmIcon, PlusIcon, QueueListIcon } from '@heroicons/react/24/outline';

import PageLayout from '../components/layout/PageLayout';
import CorinthianPillar from '../components/layout/CorinthianPillar';
import HeroBanner from '../components/common/HeroBanner';
import AccentCard from '../components/common/AccentCard';
import { sectionTitleClass } from '../components/common/SectionHeader';
import Button from '../components/common/Button';
import WallEventRow from '../components/wall/WallEventRow';
import LogFilmDialog from '../components/wall/LogFilmDialog';
import EditLogDialog from '../components/wall/EditLogDialog';
import WallSearchPanel, { WallSearchToggle } from '../components/wall/WallSearch';
import WallRail from '../components/wall/WallRail';
import { RAIL_LAYOUT_CLASS, RailToggle } from '../components/common/SideRail';
import Collapse from '../components/common/Collapse';
import {
    monthSectionId,
    useActiveMonth,
    useMonthJump,
    type RailMonth,
} from '../hooks/useMonthRail';
import { KIND_ACCENT } from '../components/wall/wallAccents';
import type { IconComponent } from '../components/common/trophyIcons';
import { entryFrameSource, filmFrameSource, type FrameSource } from '../utils/frameSources';
import { useListEntrance } from '../hooks/useListEntrance';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useClubAuth } from '../auth/GoogleAuth';
import { ALL_MEMBERS, entriesFor, useWatchedLog } from '../hooks/useWatchedLog';
import { useClosetPicksFile } from '../hooks/useClosetPicks';
import { hasClosetPicks } from '../utils/closetPicks';
import { streamChoices } from '../utils/streamUrl';
import { watchedPathFor, watchedRowId } from '../utils/watchedUtils';
import {
    buildWall,
    eventMembers,
    eventStreamFacts,
    groupByMonth,
    mergeTrophyRows,
    narrowWall,
    rankWallRows,
    refineWall,
    wallKinds,
    type LogEvent,
    type WallEvent,
    type WallEventKind,
    type WallOrder,
    type WallRow,
} from '../utils/wallUtils';

/**
 * The club's wall: everything the club and its members have done, newest first.
 *
 * The rest of the site is organized by *thing* — a film's page, a member's log,
 * a list, a trophy shelf. This is the one page organized by *when*, and it is
 * the only place the four show up side by side. It reads and writes nothing:
 * every row is a view onto a record that already exists somewhere else, and
 * every row links back to where that record lives.
 *
 * Public and identical for everyone. It is built from bundled data plus every
 * member's watch log, which is fetched (see the note atop `utils/wallUtils.ts`),
 * so the wall waits for those before it draws: a wall that drew the screenings
 * and then pushed them down under a month of logs would jump under the reader.
 * A signed-in member also sees whatever they logged in this tab that hasn't
 * deployed yet, so a film logged from the button in the header lands at the top
 * of the wall at once.
 */

/**
 * The pillar down the wall's left side: full strength behind the banner, dimmer
 * over the events, and gone by the bottom of the card — the home page's trail,
 * shortened to a page whose content starts right under its banner.
 */
const PILLAR_TRAIL_MASK =
    'linear-gradient(to bottom, rgba(0,0,0,1) 0px, rgba(0,0,0,1) 200px, rgba(0,0,0,0.55) 380px, rgba(0,0,0,0.45) 92%, rgba(0,0,0,0) 100%)';

/**
 * Lower than the home page's colonnade, which stands in empty margins. This one
 * runs under the timeline — its nodes, its rail, its dates — and anything
 * stronger competes with them instead of standing behind them.
 */
const PILLAR_OPACITY = 0.1;

/**
 * Where the pillar stands, in pixels from the left edge of the page container.
 *
 * The shaft is centered in the SVG's box, so seating it under the timeline nodes
 * is a matter of centering that box on them: a node sits at the container's left
 * edge, the wall's section having no padding of its own, and reaches half its own
 * width (`h-8 sm:h-9`) past it. The widths are picked so the shaft — 22 of the
 * drawing's 50 units — comes out about as wide as a node, which is what makes the
 * icons read as hanging on the column rather than beside it. They also have to
 * round to a shaft centered on the pixel: the pillar rounds its shaft's edges, and
 * at 80 that lands it half a pixel left of the node. All pixel facts the SVG needs
 * as numbers, which is why this is a media query rather than responsive classes.
 *
 * Below `sm` there is no gutter for a node to stand in — the boxes start at that
 * same edge — so the nodes stand on the caption line above each box instead (see
 * `TimelineNode`). Still one column, which is all the shaft has to line up with.
 */
const usePillarPlacement = (): { width: number; left: number } => {
    const isSm = useMediaQuery('(min-width: 640px)');
    const width = isSm ? 82 : 64;
    const nodeCenter = isSm ? 18 : 16;
    return { width, left: nodeCenter - width / 2 };
};

/** How many rows a page of the wall shows, and how many more "Show more" adds. */
const PAGE_SIZE = 40;

/** The rail's panel below `xl`, which the header's toggle opens. */
const RAIL_PANEL_ID = 'wall-rail-panel';

/** Art for the banner collage, taken from the most recent events that have any. */
const COLLAGE_SIZE = 12;

/**
 * The filter chips, in the order they read.
 *
 * Trophies get no chip of their own: they are handed out at a screening and
 * fold into its row, so narrowing to them would ask for a slice of the wall
 * that mostly isn't drawn on its own. Late reviews have none either: they are
 * about a screening, so the Selections chip brings them along (see `narrowWall`).
 */
const FILTERS: { kind: WallEventKind; label: string; Icon: IconComponent }[] = [
    { kind: 'club-watch', label: 'Selections', Icon: FilmIcon as IconComponent },
    { kind: 'log', label: 'Logs', Icon: EyeIcon as IconComponent },
    { kind: 'list', label: 'Lists', Icon: QueueListIcon as IconComponent },
];

/**
 * The frame source behind one event, for the banner collage.
 *
 * A list has no single film to stand for it, so it contributes nothing here —
 * the collage wants art that means something, and the poster of whatever
 * happens to sit at rank 1 of somebody's list doesn't.
 */
const eventFrameSource = (event: WallEvent): FrameSource | null => {
    switch (event.kind) {
        case 'club-watch':
        case 'late-review':
        case 'trophy':
            return filmFrameSource(event.film);
        case 'log':
            return entryFrameSource(event.entry);
        case 'list':
            return null;
    }
};

/**
 * The header's one action, in the filter chips' shape so the row stays one
 * height, and lit in the accent so it doesn't read as a fourth filter.
 */
const LOG_BUTTON_CLASS =
    'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-blue-500/50 bg-blue-500/10 px-3 py-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-blue-200 transition-colors duration-200 hover:border-blue-400 hover:bg-blue-500/20 hover:text-blue-100';

/** One run of the timeline under a heading: a month, or the whole ranking. */
interface WallSection {
    key: string;
    label: string;
    /** What the heading counts: the month's events, or every ranked row. */
    count: number;
    rows: WallRow[];
}

/** Whether a keystroke landed somewhere that takes text, where `/` is just a slash. */
const isTyping = (target: EventTarget | null): boolean =>
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

const WallPage: React.FC = () => {
    const { configured, status, member, canEditAs } = useClubAuth();
    const canLog = configured && status === 'signed-in' && member !== null;

    // Everyone's logs, keyed by the roster's spelling of each name, which is
    // what the rows print. Re-overlaid after a save from this page — the only
    // write the wall makes. Everything else in it is bundled.
    const { log: watched, failed: logsFailed, reapply } = useWatchedLog(ALL_MEMBERS);
    const loadingLogs = watched === null && !logsFailed;
    const events = useMemo(
        () => (loadingLogs ? [] : buildWall({ watched: watched ?? {} })),
        [loadingLogs, watched]
    );

    const [logOpen, setLogOpen] = useState(false);
    /** The rail folded under the header below `xl`. Starts closed. */
    const [panelOpen, setPanelOpen] = useState(false);

    // The row under edit outlives the dialog's `isOpen`, so the form is still
    // there to fade out with the panel rather than vanishing ahead of it.
    const [editing, setEditing] = useState<LogEvent | null>(null);
    const [editOpen, setEditOpen] = useState(false);
    /** A row's pencil: the reader's own log rows, or every one for an admin. */
    const editHandler = (event: WallEvent): (() => void) | undefined => {
        if (!canLog || event.kind !== 'log' || !canEditAs(event.member)) return undefined;
        return () => {
            setEditing(event);
            setEditOpen(true);
        };
    };
    const [justLogged, setJustLogged] = useState<{ imdbID: string; title: string } | null>(null);

    /** The reader's own logged ids, which the search offers as already taken. */
    const logged = useMemo(() => {
        return new Set(entriesFor(watched, member ?? undefined).map((entry) => entry.imdbID));
    }, [watched, member]);

    const { width: pillarWidth, left: pillarLeft } = usePillarPlacement();

    const [kinds, setKinds] = useState<Set<WallEventKind>>(new Set());
    const [paged, setVisible] = useState(PAGE_SIZE);

    /** The kinds this club has actually recorded — no chip for an empty filter. */
    const present = useMemo(() => wallKinds(events), [events]);

    // The search panel. Typing is deferred so the field never waits on the wall
    // redrawing under it.
    const [searchOpen, setSearchOpen] = useState(false);
    const [focusSignal, setFocusSignal] = useState(0);
    const [query, setQuery] = useState('');
    const deferredQuery = useDeferredValue(query);
    const [members, setMembers] = useState<Set<string>>(new Set());
    const [order, setOrder] = useState<WallOrder>('newest');
    /** Only films a Criterion Closet guest took. */
    const [closetOnly, setClosetOnly] = useState(false);
    /** Only films on one of these services; see `matchesStream`. */
    const [streaming, setStreaming] = useState<Set<string>>(new Set());
    const refined =
        query.trim() !== '' ||
        members.size > 0 ||
        order !== 'newest' ||
        closetOnly ||
        streaming.size > 0;

    // Fetched once the panel with the toggle first opens, not for every visit.
    const closetFile = useClosetPicksFile(searchOpen || closetOnly);
    const closetFilter = useMemo(
        () =>
            closetOnly && closetFile
                ? (imdbId: string) => hasClosetPicks(closetFile, imdbId)
                : null,
        [closetOnly, closetFile]
    );

    /** The members with anything on the wall, in roster order — no chip for nobody. */
    const presentMembers = useMemo(() => {
        const names = new Set(events.flatMap(eventMembers));
        return ALL_MEMBERS.filter((name) => names.has(name.toLowerCase()));
    }, [events]);

    /** The services anything on the wall streams on, with Free first — no chip for none. */
    const streamingChoices = useMemo(() => streamChoices(events.map(eventStreamFacts)), [events]);

    const filtered = useMemo(
        () =>
            refineWall(narrowWall(events, kinds), {
                query: deferredQuery,
                members,
                films: closetFilter,
                streaming,
            }),
        [events, kinds, deferredQuery, members, closetFilter, streaming]
    );

    // By date, paged in events rather than in boxes, so "40 of 112" counts the
    // same things the heading does. The fold happens inside each month, after
    // the cut: a month never splits a same-day run, so folding per month gives
    // the same boxes as folding the whole page would.
    //
    // By score there are no months to fold within, and a ranking has to be
    // folded before it is cut (see `rankWallRows`), so it pages in rows.
    const ranked = useMemo(
        () => (order === 'newest' ? null : rankWallRows(filtered, order)),
        [filtered, order]
    );
    const total = ranked ? ranked.length : filtered.length;

    /**
     * The row a link asked for by id (`/log#log-Joey-tt0110912`), as the
     * screenings page links. Paged in if it's past the cut, by date only: a
     * ranking is a different view from the one the link meant.
     */
    const requestedRow = useLocation().hash.slice(1);
    const requestedIndex =
        requestedRow && !ranked ? filtered.findIndex((event) => event.id === requestedRow) : -1;
    const visible = Math.max(paged, Math.ceil((requestedIndex + 1) / PAGE_SIZE) * PAGE_SIZE);
    const sections = useMemo<WallSection[]>(() => {
        if (ranked) {
            if (ranked.length === 0) return [];
            return [
                {
                    key: `ranked-${order}`,
                    label: order === 'highest' ? 'Highest scored' : 'Lowest scored',
                    count: ranked.length,
                    rows: ranked.slice(0, visible),
                },
            ];
        }
        return groupByMonth(filtered.slice(0, visible)).map((month) => ({
            key: month.key,
            label: month.label,
            count: month.events.length,
            rows: mergeTrophyRows(month.events),
        }));
    }, [ranked, filtered, order, visible]);
    const shown = Math.min(visible, total);
    const { containerRef: timelineRef, prepareReplay } = useListEntrance(sections);

    // Every month of the current view, paged or not, for the rail's jump list.
    // A ranking has no months, so it has no list either.
    const railMonths = useMemo<(RailMonth & { end: number })[]>(() => {
        if (ranked) return [];
        let end = 0;
        return groupByMonth(filtered).map((month) => {
            end += month.events.length;
            return { key: month.key, count: month.events.length, end };
        });
    }, [ranked, filtered]);
    const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
    // The rail only exists where there's room for it: below `xl` it would be
    // hidden anyway, and mounting it there costs a scroll listener for nothing.
    const wide = useMediaQuery('(min-width: 1280px)');
    const activeMonth = useActiveMonth(
        wide && !ranked ? sections.map((section) => section.key) : []
    );
    // A month past the "Show more" cut is paged in whole before the scroll, with
    // a page more after it: with nothing below, the month couldn't reach the top.
    const jumpToMonth = useMonthJump(
        reduceMotion,
        (key) => {
            const month = railMonths.find((candidate) => candidate.key === key);
            if (!month) return;
            setVisible((count) =>
                Math.max(count, Math.ceil(month.end / PAGE_SIZE) * PAGE_SIZE + PAGE_SIZE)
            );
        },
        sections
    );

    // A passive effect, so it runs after ScrollToTop's layout effect rather than
    // being undone by it. Once per link: later loads and saves don't re-scroll.
    const scrolledTo = useRef<string | null>(null);
    useEffect(() => {
        if (requestedIndex < 0 || scrolledTo.current === requestedRow) return;
        const row = document.getElementById(requestedRow);
        if (!row) return;
        scrolledTo.current = requestedRow;
        row.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    }, [requestedRow, requestedIndex, reduceMotion]);

    // `/` opens the search from anywhere on the page, as it does on most sites
    // that have one, and pulls focus back into it if it's already open.
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
            if (isTyping(event.target) || document.querySelector('[role="dialog"]')) return;
            event.preventDefault();
            setSearchOpen(true);
            setFocusSignal((count) => count + 1);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    const resetRefinement = () => {
        prepareReplay();
        setQuery('');
        setMembers(new Set());
        setOrder('newest');
        setClosetOnly(false);
        setStreaming(new Set());
        setVisible(PAGE_SIZE);
    };

    // Drawn from the newest events rather than the whole history, so the banner
    // shows what the club has been watching lately instead of a decade's
    // average. Deduped by film: a screening and the trophies given at it are
    // three events about one piece of artwork.
    const collage = useMemo(() => {
        const sources = new Map<string, FrameSource>();
        for (const event of events) {
            if (sources.size >= COLLAGE_SIZE) break;
            const source = eventFrameSource(event);
            if (source && source.images.length > 0 && !sources.has(source.imdbID)) {
                sources.set(source.imdbID, source);
            }
        }
        return [...sources.values()];
    }, [events]);

    const onLogged = (imdbID: string, title: string) => {
        reapply();
        setJustLogged({ imdbID, title });
        // A wall narrowed to screenings or lists would swallow the new row,
        // which reads exactly like a save that didn't take. So would a search,
        // another member's name, or a ranking that puts it forty rows down.
        setKinds((current) => (current.size === 0 || current.has('log') ? current : new Set()));
        if (refined) resetRefinement();
    };

    const toggle = (kind: WallEventKind) => {
        prepareReplay();
        setKinds((current) => {
            const next = new Set(current);
            if (!next.delete(kind)) next.add(kind);
            return next;
        });
        // A narrower wall starts at the top of its own first page rather than
        // forty rows deep into a set the reader has just replaced.
        setVisible(PAGE_SIZE);
    };

    return (
        <PageLayout>
            {/* One pillar, dropping out of the banner's left edge and running the
                length of the wall behind the timeline — which is why the page
                takes itself out of the site-wide backdrop in `App.tsx`. It is
                seated on the column of nodes rather than in the margin: the
                icons, the rail between them and the dates beside them all sit
                over the shaft, so the timeline reads as hung on the column. */}
            <div className="relative">
                <div
                    className="pointer-events-none absolute inset-y-0 -z-10"
                    style={{
                        left: `${pillarLeft}px`,
                        width: `${pillarWidth}px`,
                        maskImage: PILLAR_TRAIL_MASK,
                        WebkitMaskImage: PILLAR_TRAIL_MASK,
                    }}
                    aria-hidden="true"
                >
                    {/* `!left-0`: the pillar's own inset steps in at `sm` and
                        `lg`, and the placement above has already put the box
                        exactly where it belongs. */}
                    <CorinthianPillar
                        side="left"
                        flipped
                        width={pillarWidth}
                        opacity={PILLAR_OPACITY}
                        className="!left-0"
                    />
                </div>

                <HeroBanner sources={collage} bleed={false} className="mb-8">
                    <h1 className="text-2xl font-thin text-slate-100 sm:text-3xl">
                        What we've been up to
                    </h1>
                </HeroBanner>

                <AccentCard className="mb-12">
                    {/* From `xl`, the feed keeps to its measure and the rail takes
                        the rest; see `SideRail`. */}
                    <div className={RAIL_LAYOUT_CLASS}>
                        <div className="min-w-0">
                            <div className="mb-6 flex flex-wrap items-center gap-3">
                                <h2 className={sectionTitleClass}>
                                    {loadingLogs
                                        ? 'Events'
                                        : `${total} Event${total !== 1 ? 's' : ''}`}
                                </h2>
                                <span className="h-px flex-grow bg-slate-700/60" />
                                {/* At the end of the count's rule rather than among the
                                    filters: on a phone the filters take a line of their
                                    own, and one more button there wraps them onto two,
                                    while the count's line has room to spare. */}
                                {!loadingLogs && events.length > 0 && (
                                    <RailToggle
                                        open={panelOpen}
                                        onToggle={() => setPanelOpen((open) => !open)}
                                        controls={RAIL_PANEL_ID}
                                        label="the log's overview"
                                    />
                                )}
                                {/* A step tighter on a phone, chips and gaps both, so
                                    the search and the three filters still fit one
                                    line on a 360px screen. */}
                                <div className="flex flex-wrap gap-1 sm:gap-1.5">
                                    {!loadingLogs && (
                                        <WallSearchToggle
                                            open={searchOpen}
                                            refined={refined}
                                            onToggle={() => {
                                                setSearchOpen((open) => !open);
                                                setFocusSignal((count) => count + 1);
                                            }}
                                        />
                                    )}
                                    {FILTERS.filter((filter) => present.has(filter.kind)).map(
                                        ({ kind, label, Icon }) => (
                                            <Button
                                                key={kind}
                                                variant="chip"
                                                size="xs"
                                                accent={KIND_ACCENT[kind]}
                                                active={kinds.has(kind)}
                                                aria-pressed={kinds.has(kind)}
                                                onClick={() => toggle(kind)}
                                                className="max-sm:!gap-1 max-sm:!px-2.5"
                                            >
                                                <Icon className="h-3.5 w-3.5" />
                                                {label}
                                            </Button>
                                        )
                                    )}
                                    {canLog && (
                                        <button
                                            type="button"
                                            onClick={() => setLogOpen(true)}
                                            className={LOG_BUTTON_CLASS}
                                        >
                                            <PlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                            Log a film
                                        </button>
                                    )}
                                </div>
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
                                <WallRail
                                    variant="panel"
                                    events={events}
                                    months={railMonths}
                                    activeMonth={null}
                                    onJump={jumpToMonth}
                                />
                            </Collapse>

                            <WallSearchPanel
                                open={searchOpen}
                                focusSignal={focusSignal}
                                query={query}
                                onQueryChange={(next) => {
                                    setQuery(next);
                                    setVisible(PAGE_SIZE);
                                }}
                                members={presentMembers}
                                selected={members}
                                onToggleMember={(name) => {
                                    prepareReplay();
                                    setMembers((current) => {
                                        const next = new Set(current);
                                        const key = name.toLowerCase();
                                        if (!next.delete(key)) next.add(key);
                                        return next;
                                    });
                                    setVisible(PAGE_SIZE);
                                }}
                                closet={closetFile ? closetOnly : null}
                                onToggleCloset={() => {
                                    prepareReplay();
                                    setClosetOnly((on) => !on);
                                    setVisible(PAGE_SIZE);
                                }}
                                streamingChoices={streamingChoices}
                                streaming={streaming}
                                onToggleStreaming={(value) => {
                                    prepareReplay();
                                    setStreaming((current) => {
                                        const next = new Set(current);
                                        if (!next.delete(value)) next.add(value);
                                        return next;
                                    });
                                    setVisible(PAGE_SIZE);
                                }}
                                order={order}
                                onOrderChange={(next) => {
                                    if (next === order) return;
                                    prepareReplay();
                                    setOrder(next);
                                    setVisible(PAGE_SIZE);
                                }}
                                refined={refined}
                                onReset={resetRefinement}
                                onClose={() => setSearchOpen(false)}
                            />

                            {canLog && justLogged && (
                                <p className="mb-6 text-sm text-jade-300" role="status">
                                    Logged {justLogged.title}.{' '}
                                    <Link
                                        to={`${watchedPathFor(member)}#${watchedRowId(justLogged.imdbID)}`}
                                        className="text-jade-200 underline decoration-jade-400/40 underline-offset-4 transition-colors hover:text-white"
                                    >
                                        Add a score or review
                                    </Link>
                                </p>
                            )}

                            {logsFailed && (
                                <p className="mb-6 text-sm text-rose-300">
                                    Couldn't load members' film logs, so only the club's own record
                                    is shown. Try reloading the page.
                                </p>
                            )}

                            <div ref={timelineRef}>
                                {loadingLogs ? (
                                    <p className="py-6 text-center text-sm text-slate-500">
                                        Loading…
                                    </p>
                                ) : sections.length === 0 ? (
                                    refined ? (
                                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                                            <p className="italic text-slate-400">
                                                {order !== 'newest' && filtered.length > 0
                                                    ? 'Nothing scored matches that.'
                                                    : 'Nothing matches that.'}
                                            </p>
                                            <Button
                                                variant="link"
                                                size="xs"
                                                onClick={resetRefinement}
                                            >
                                                Show everything
                                            </Button>
                                        </div>
                                    ) : (
                                        <p className="py-6 text-center italic text-slate-400">
                                            Nothing here yet. Watch something.
                                        </p>
                                    )
                                ) : (
                                    <div className="space-y-8">
                                        {sections.map((month, monthIndex) => (
                                            <section
                                                key={month.key}
                                                id={ranked ? undefined : monthSectionId(month.key)}
                                                className="scroll-mt-6"
                                            >
                                                <div
                                                    data-entrance={`month-${month.key}`}
                                                    className="mb-4 flex items-center gap-3"
                                                >
                                                    <h5 className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                                                        {month.label}
                                                    </h5>
                                                    <span className="h-px flex-grow bg-slate-700/60" />
                                                    <span className="text-xs tabular-nums text-slate-600">
                                                        {month.count}
                                                    </span>
                                                </div>

                                                {/* Wider than the gap between a row's own
                                            caption and its box, so a date reads as
                                            belonging to the box under it rather
                                            than to the one above. */}
                                                <ol className="space-y-4">
                                                    {month.rows.map((row, index) => (
                                                        <WallEventRow
                                                            key={row.id}
                                                            row={row}
                                                            // The rail stops at the wall's last
                                                            // visible row, but crosses a month
                                                            // boundary — the months are headings
                                                            // over one timeline, not four.
                                                            connected={
                                                                monthIndex < sections.length - 1 ||
                                                                index < month.rows.length - 1
                                                            }
                                                            onEdit={editHandler(row.lead)}
                                                            highlighted={row.id === requestedRow}
                                                        />
                                                    ))}
                                                </ol>
                                            </section>
                                        ))}
                                    </div>
                                )}

                                {shown < total && (
                                    <div
                                        data-entrance="show-more"
                                        className="mt-8 flex flex-col items-center gap-2"
                                    >
                                        <Button
                                            variant="solid"
                                            size="sm"
                                            onClick={() => setVisible(visible + PAGE_SIZE)}
                                        >
                                            Show more
                                        </Button>
                                        <span className="text-xs uppercase tracking-widest text-slate-600">
                                            {shown} of {total}
                                        </span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {wide && (
                            <aside className="hidden xl:block" aria-label="About the log">
                                <WallRail
                                    events={events}
                                    months={railMonths}
                                    activeMonth={activeMonth}
                                    onJump={jumpToMonth}
                                />
                            </aside>
                        )}
                    </div>
                </AccentCard>
            </div>

            {canLog && editing && (
                <EditLogDialog
                    event={editing}
                    isOpen={editOpen}
                    onClose={() => setEditOpen(false)}
                    onChanged={reapply}
                />
            )}

            {canLog && (
                <LogFilmDialog
                    isOpen={logOpen}
                    onClose={() => setLogOpen(false)}
                    member={member}
                    logged={logged}
                    onLogged={(entry, title) => onLogged(entry.imdbID, title)}
                />
            )}
        </PageLayout>
    );
};

export default WallPage;
