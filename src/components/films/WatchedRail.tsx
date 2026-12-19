import React, { useMemo } from 'react';
import { RectangleStackIcon } from '@heroicons/react/24/outline';

import {
    MonthJumpList,
    MonthJumpSelect,
    RailCard,
    RailFigure,
    type RailMonth,
} from '../common/SideRail';
import { MAX_SCORE } from '../../utils/ratingEditUtils';
import { streamChoices } from '../../utils/streamUrl';
import StreamingFilter from '../common/StreamingFilter';
import {
    entryDecade,
    scoreBucket,
    type ResolvedWatchedEntry,
    type WatchedFilter,
} from '../../utils/watchedUtils';

interface WatchedRailProps {
    /** The whole log, unfiltered: the bars show what there is to filter by. */
    entries: ResolvedWatchedEntry[];
    /** The months of the log as filtered, for the jump list. */
    months: RailMonth[];
    activeMonth: string | null;
    onJump: (key: string) => void;
    filter: WatchedFilter;
    onFilterChange: (filter: WatchedFilter) => void;
    /**
     * How many films in the whole log a Criterion Closet guest took, or null
     * until the closet file has loaded. The toggle waits for a count above zero.
     */
    closetCount: number | null;
    /**
     * `rail`: the column beside the log from `xl`, its month list sticking as
     * the page scrolls. `panel`: the same cards folded open under the header on
     * a narrower screen, two to a row, with the months as one dropdown.
     */
    variant?: 'rail' | 'panel';
}

/** Fewer scores than this make a histogram of noise, so the card waits. */
const MIN_SCORES_FOR_SPREAD = 3;

/** A bar's fill: lit when it is the filter, dimmed when another one is. */
const barTone = (selected: boolean, anySelected: boolean): string =>
    selected
        ? 'bg-blue-400/80'
        : anySelected
          ? 'bg-slate-600/40 group-hover/bar:bg-slate-400/60'
          : 'bg-slate-500/45 group-hover/bar:bg-slate-300/70';

/**
 * A member's own log, summed up: how much they've watched, how they score, and
 * from which decades. Their numbers alone, compared with nobody's — this is a
 * personal log, and the club's statistics never draw on it (see the note atop
 * `types/watched.ts`).
 *
 * The score and decade bars double as filters: click one to narrow the log to
 * it, click it again to let go. The bars always count the whole log, so the
 * reader can see what else there is to switch to.
 */
const WatchedRail: React.FC<WatchedRailProps> = ({
    entries,
    months,
    activeMonth,
    onJump,
    filter,
    onFilterChange,
    closetCount,
    variant = 'rail',
}) => {
    const stats = useMemo(() => {
        const year = String(new Date().getFullYear());
        const scores = entries
            .map((entry) => entry.score)
            .filter((score): score is number => score !== null);
        const average =
            scores.length > 0
                ? scores.reduce((sum, score) => sum + score, 0) / scores.length
                : null;

        const spread = Array.from({ length: MAX_SCORE }, () => 0);
        for (const score of scores) spread[scoreBucket(score) - 1] += 1;

        const decadeCounts = new Map<number, number>();
        for (const entry of entries) {
            const decade = entryDecade(entry);
            if (decade !== null) decadeCounts.set(decade, (decadeCounts.get(decade) ?? 0) + 1);
        }
        // Chronological, not by count: it shows where their watching sits in
        // film history, which a sorted list would turn into a leaderboard.
        const decades = [...decadeCounts.entries()].sort(([a], [b]) => a - b);

        return {
            year,
            thisYear: entries.filter((entry) => entry.watchDate.startsWith(year)).length,
            scored: scores.length,
            average,
            spread,
            decades,
            streaming: streamChoices(entries.map((entry) => entry.streamFacts)),
        };
    }, [entries]);

    const spreadMax = Math.max(1, ...stats.spread);
    const decadeMax = Math.max(1, ...stats.decades.map(([, count]) => count));
    const panel = variant === 'panel';

    const glance = (
        <RailCard label="At a glance">
            <div className="grid grid-cols-3 gap-3">
                <RailFigure
                    value={entries.length}
                    caption={entries.length === 1 ? 'film' : 'films'}
                />
                <RailFigure value={stats.thisYear} caption={`in ${stats.year}`} />
                <RailFigure
                    value={stats.average === null ? '–' : stats.average.toFixed(1)}
                    caption="avg score"
                />
            </div>
            {/* One line under the figures rather than a card of its own: it is
                a single on/off, and counts the whole log as the bars do. */}
            {closetCount !== null && closetCount > 0 && (
                <button
                    type="button"
                    aria-pressed={filter.closet}
                    title="Only films a guest took from the Criterion Closet"
                    onClick={() => onFilterChange({ ...filter, closet: !filter.closet })}
                    className={`mt-4 flex w-full items-center gap-2 border-t border-slate-700/60 pt-3 text-left text-xs transition-colors duration-200 ${
                        filter.closet ? 'text-blue-300' : 'text-slate-400 hover:text-slate-200'
                    }`}
                >
                    <RectangleStackIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="flex-1">Criterion Closet picks</span>
                    <span
                        className={`tabular-nums ${filter.closet ? 'text-blue-300' : 'text-slate-500'}`}
                    >
                        {closetCount}
                    </span>
                </button>
            )}
            {/* Folded to one line, as the closet toggle is a line: most visits
                never filter by service, and a dozen chips stood open would be
                the tallest thing in the rail. */}
            {stats.streaming.length > 0 && (
                <StreamingFilter
                    variant="rail"
                    choices={stats.streaming}
                    selected={new Set(filter.streaming)}
                    onToggle={(value) =>
                        onFilterChange({
                            ...filter,
                            streaming: filter.streaming.includes(value)
                                ? filter.streaming.filter((chosen) => chosen !== value)
                                : [...filter.streaming, value],
                        })
                    }
                />
            )}
        </RailCard>
    );

    const scores = stats.scored >= MIN_SCORES_FOR_SPREAD && (
        <RailCard label="Scores">
            <div className="flex h-16 items-end gap-1.5">
                {stats.spread.map((count, index) => {
                    const bucket = index + 1;
                    const selected = filter.score === bucket;
                    const range = bucket < MAX_SCORE ? `${bucket}–${bucket}.5` : `${bucket}`;
                    return (
                        // The whole column is the target, not just the bar, so a
                        // short bar is as easy to hit as a tall one.
                        <button
                            key={bucket}
                            type="button"
                            disabled={count === 0}
                            aria-pressed={selected}
                            aria-label={`${count} scored ${range}${selected ? ', filtering' : ''}`}
                            title={`${count} scored ${range}`}
                            onClick={() =>
                                onFilterChange({ ...filter, score: selected ? null : bucket })
                            }
                            className="group/bar flex h-full flex-1 cursor-pointer items-end disabled:cursor-default"
                        >
                            <span
                                className={`block w-full rounded-sm transition-colors duration-200 ${barTone(
                                    selected,
                                    filter.score !== null
                                )}`}
                                style={{
                                    height: count > 0 ? `${(count / spreadMax) * 100}%` : '2px',
                                }}
                            />
                        </button>
                    );
                })}
            </div>
            <div className="mt-1.5 flex gap-1.5" aria-hidden="true">
                {stats.spread.map((_, index) => (
                    <span
                        key={index}
                        className={`flex-1 text-center text-xs tabular-nums ${
                            filter.score === index + 1 ? 'text-blue-300' : 'text-slate-500'
                        }`}
                    >
                        {index + 1}
                    </span>
                ))}
            </div>
        </RailCard>
    );

    // In the panel, chips rather than bars: the same filter in a few lines
    // instead of one per decade, so opening it on a phone costs little height.
    const decadeChips = stats.decades.length > 1 && (
        <RailCard label="Decades">
            <div className="flex flex-wrap gap-1.5">
                {stats.decades.map(([decade, count]) => {
                    const selected = filter.decade === decade;
                    return (
                        <button
                            key={decade}
                            type="button"
                            aria-pressed={selected}
                            title={`${count} from the ${decade}s`}
                            onClick={() =>
                                onFilterChange({ ...filter, decade: selected ? null : decade })
                            }
                            className={`rounded-md border px-2 py-1 text-xs tabular-nums transition-colors duration-200 ${
                                selected
                                    ? 'border-blue-400/60 bg-blue-500/15 text-blue-200'
                                    : 'border-slate-700/70 text-slate-300 hover:border-slate-500 hover:text-slate-100'
                            }`}
                        >
                            {decade}s<span className="ml-1.5 text-slate-500">{count}</span>
                        </button>
                    );
                })}
            </div>
        </RailCard>
    );

    const decades = stats.decades.length > 1 && (
        <RailCard label="Decades">
            <ul className="space-y-0.5">
                {stats.decades.map(([decade, count]) => {
                    const selected = filter.decade === decade;
                    return (
                        <li key={decade}>
                            <button
                                type="button"
                                aria-pressed={selected}
                                title={`${count} from the ${decade}s`}
                                onClick={() =>
                                    onFilterChange({ ...filter, decade: selected ? null : decade })
                                }
                                className="group/bar flex w-full items-center gap-3 rounded py-0.5 text-sm"
                            >
                                <span
                                    className={`w-12 shrink-0 text-left tabular-nums transition-colors ${
                                        selected
                                            ? 'text-blue-300'
                                            : 'text-slate-400 group-hover/bar:text-slate-200'
                                    }`}
                                >
                                    {decade}s
                                </span>
                                <span className="h-1.5 flex-1">
                                    <span
                                        className={`block h-full rounded-full transition-colors duration-200 ${barTone(
                                            selected,
                                            filter.decade !== null
                                        )}`}
                                        style={{ width: `${(count / decadeMax) * 100}%` }}
                                    />
                                </span>
                                <span className="w-5 shrink-0 text-right text-xs tabular-nums text-slate-500">
                                    {count}
                                </span>
                            </button>
                        </li>
                    );
                })}
            </ul>
        </RailCard>
    );

    if (panel) {
        return (
            <div className="grid gap-3 sm:grid-cols-2">
                {glance}
                {months.length > 1 && (
                    <RailCard label="Jump to">
                        <MonthJumpSelect months={months} onJump={onJump} />
                    </RailCard>
                )}
                {scores}
                {decadeChips}
            </div>
        );
    }

    return (
        // Full height, so the jump list has the whole feed to stick within.
        <div className="flex h-full flex-col gap-4">
            {glance}
            {scores}
            {decades}
            {months.length > 1 && (
                <MonthJumpList months={months} active={activeMonth} onJump={onJump} />
            )}
        </div>
    );
};

export default WatchedRail;
