import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';

import CircularImage from '../common/CircularImage';
import {
    MonthJumpList,
    MonthJumpSelect,
    RailCard,
    RailFigure,
    type RailMonth,
} from '../common/SideRail';
import { filmData } from '../../types/film';
import { teamMembers } from '../../types/team';
import { findUpNextFilm } from '../../utils/filmUtils';
import { identifyCurrentSelector } from '../../utils/teamUtils';
import { ALL_MEMBERS } from '../../hooks/useWatchedLog';
import {
    eventMembers,
    formatMonth,
    type ClubWatchEvent,
    type WallEvent,
} from '../../utils/wallUtils';

interface WallRailProps {
    /** The whole wall, unfiltered: the rail summarizes the club, not the current view. */
    events: WallEvent[];
    /** The months of the view the feed is showing, for the jump list. Empty hides it. */
    months: RailMonth[];
    activeMonth: string | null;
    onJump: (key: string) => void;
    /**
     * `rail`: the column beside the log from `xl`, its month list sticking as
     * the page scrolls. `panel`: the same cards folded open under the header on
     * a narrower screen, two to a row, with the months as one dropdown.
     */
    variant?: 'rail' | 'panel';
}

/** `YYYY-MM-DD` as a local date: `new Date('2026-12-03')` is UTC, a day early out west. */
const localDay = (date: string): Date => {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(year, month - 1, day);
};

/** "today", "yesterday", "12 days ago". */
const daysAgo = (date: string, now: Date = new Date()): string => {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const days = Math.round((today.getTime() - localDay(date).getTime()) / 86_400_000);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    return `${days} days ago`;
};

/**
 * Who picks next, as the home page's committee works it out: the undated film's
 * selector if one is chosen, otherwise the member after the last one to pick.
 */
const useUpNext = () =>
    useMemo(() => {
        const rotation = teamMembers
            .filter((member) => typeof member.queue === 'number' && member.queue > 0)
            .sort((a, b) => (a.queue ?? Infinity) - (b.queue ?? Infinity));
        const film = findUpNextFilm(filmData);
        const selector = identifyCurrentSelector(film, rotation, null, filmData);
        return { film, selector };
    }, []);

/**
 * The club log's rail: whose pick is next, what the newest month held, and every
 * month to jump to. See `SideRail` for why a log has a rail at all.
 */
const WallRail: React.FC<WallRailProps> = ({
    events,
    months,
    activeMonth,
    onJump,
    variant = 'rail',
}) => {
    const { film: upNext, selector } = useUpNext();

    const lastScreening = useMemo(
        () => events.find((event): event is ClubWatchEvent => event.kind === 'club-watch'),
        [events]
    );

    // The newest month on the wall, which is the current one on any week the
    // club is active. Named rather than called "this month", so a quiet spell
    // doesn't label November's numbers as December's.
    const latest = useMemo(() => {
        const key = events[0]?.date.slice(0, 7);
        if (!key) return null;
        const inMonth = events.filter((event) => event.date.startsWith(key));
        const names = new Set(inMonth.flatMap(eventMembers));
        return {
            key,
            entries: inMonth.length,
            screenings: inMonth.filter((event) => event.kind === 'club-watch').length,
            // Roster order, never by how much each did: a summary, not a ranking.
            members: ALL_MEMBERS.filter((name) => names.has(name.toLowerCase())),
        };
    }, [events]);

    const upNextCard = selector && (
        <RailCard label="Up next">
            <div className="flex items-center gap-3">
                <Link
                    to={`/profile/${encodeURIComponent(selector)}`}
                    className="group shrink-0 rounded-full"
                    title={`${selector}'s profile`}
                >
                    <CircularImage alt={selector} size="h-10 w-10" />
                </Link>
                <div className="min-w-0">
                    <div className="truncate font-medium text-slate-100">{selector}'s pick</div>
                    {upNext ? (
                        <Link
                            to={`/films/${upNext.imdbID}`}
                            className="block truncate text-sm text-slate-400 transition-colors hover:text-slate-200"
                        >
                            {upNext.title}
                        </Link>
                    ) : (
                        <div className="text-sm text-slate-500">Not chosen yet</div>
                    )}
                </div>
            </div>
            {lastScreening && (
                <p className="mt-3 border-t border-slate-700/50 pt-3 text-sm text-slate-400">
                    Last screening{' '}
                    <Link
                        to={`/films/${lastScreening.film.imdbID}`}
                        className="text-slate-200 transition-colors hover:text-white"
                    >
                        {lastScreening.film.title}
                    </Link>
                    , {daysAgo(lastScreening.date)}
                </p>
            )}
        </RailCard>
    );

    const monthCard = latest && (
        <RailCard label={formatMonth(latest.key)}>
            <div className="grid grid-cols-3 gap-3">
                <RailFigure
                    value={latest.entries}
                    caption={latest.entries === 1 ? 'entry' : 'entries'}
                />
                <RailFigure
                    value={latest.screenings}
                    caption={latest.screenings === 1 ? 'screening' : 'screenings'}
                />
                <RailFigure
                    value={latest.members.length}
                    caption={latest.members.length === 1 ? 'member' : 'members'}
                />
            </div>
            {latest.members.length > 0 && (
                <div className="mt-4 flex -space-x-1.5">
                    {latest.members.map((name) => (
                        <Link
                            key={name}
                            to={`/profile/${encodeURIComponent(name)}`}
                            title={name}
                            className="group rounded-full ring-2 ring-page"
                        >
                            <CircularImage alt={name} size="h-7 w-7" className="!border-0" />
                        </Link>
                    ))}
                </div>
            )}
        </RailCard>
    );

    if (variant === 'panel') {
        return (
            <div className="grid gap-3 sm:grid-cols-2">
                {upNextCard}
                {monthCard}
                {months.length > 1 && (
                    <RailCard label="Jump to" className="sm:col-span-2">
                        <MonthJumpSelect months={months} onJump={onJump} />
                    </RailCard>
                )}
            </div>
        );
    }

    return (
        // Full height, so the jump list has the whole feed to stick within.
        <div className="flex h-full flex-col gap-4">
            {upNextCard}
            {monthCard}
            {months.length > 1 && (
                <MonthJumpList months={months} active={activeMonth} onJump={onJump} />
            )}
        </div>
    );
};

export default WallRail;
