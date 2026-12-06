import React, { useEffect, useRef } from 'react';
import { ChartBarIcon } from '@heroicons/react/24/outline';

import Button from './Button';
import Select from './Select';
import { formatMonth } from '../../utils/wallUtils';
import type { RailMonth } from '../../hooks/useMonthRail';

export type { RailMonth };

/**
 * The right-hand column a log page grows on a wide screen.
 *
 * Below `xl` a log is one column and the reviews keep to a reading measure, so
 * the row's right side is the score and some art. From `xl` the page has more
 * width than a review can use: stretched to fill it, a row leaves its score a
 * hand's width from the text it belongs to. The feed narrows to the measure
 * instead, and what's left becomes this rail, which carries context about the
 * log as a whole and a way to move around in it.
 *
 * Counts only, never comparisons between members: the rail summarizes, it does
 * not rank (the same rule the retrospective keeps).
 */

/** The grid both log pages lay their feed and rail on. One column below `xl`. */
export const RAIL_LAYOUT_CLASS = 'xl:grid xl:grid-cols-[minmax(0,1fr)_19rem] xl:gap-12';

/** One box in the rail: a small caps label over its content, edged rather than filled. */
export const RailCard: React.FC<{
    label: React.ReactNode;
    children: React.ReactNode;
    className?: string;
}> = ({ label, children, className = '' }) => (
    <section className={`rounded-xl border border-slate-700/60 px-5 py-4 ${className}`}>
        <h2 className="mb-3 text-[11px] font-medium uppercase tracking-[0.18em] text-slate-400">
            {label}
        </h2>
        {children}
    </section>
);

/** A count set as a figure, in the same numerals the rows' scores use. */
export const RailFigure: React.FC<{ value: React.ReactNode; caption: string }> = ({
    value,
    caption,
}) => (
    <div className="min-w-0">
        <div className="font-figures lining-nums tabular-nums text-[1.75rem] leading-none text-slate-100">
            {value}
        </div>
        <div className="mt-1.5 text-xs text-slate-400">{caption}</div>
    </div>
);

/**
 * Every month in the log, a year to a heading, with the one being read marked.
 *
 * Sticky within the rail and scrollable on its own, so a log that goes back
 * years doesn't push the list past the bottom of the window. The marked month
 * is kept in view inside the list as the page scrolls under it.
 */
export const MonthJumpList: React.FC<{
    months: RailMonth[];
    active: string | null;
    onJump: (key: string) => void;
}> = ({ months, active, onJump }) => {
    const listRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const list = listRef.current;
        if (!list || !active) return;
        const item = list.querySelector<HTMLElement>(`[data-month="${active}"]`);
        if (!item) return;
        // The list is `relative`, so it is the item's offset parent.
        const top = item.offsetTop;
        const bottom = top + item.offsetHeight;
        if (top < list.scrollTop) list.scrollTop = top - 8;
        else if (bottom > list.scrollTop + list.clientHeight)
            list.scrollTop = bottom - list.clientHeight + 8;
    }, [active]);

    const years: { year: string; months: RailMonth[] }[] = [];
    for (const month of months) {
        const year = month.key.slice(0, 4);
        const last = years[years.length - 1];
        if (last && last.year === year) last.months.push(month);
        else years.push({ year, months: [month] });
    }

    return (
        <RailCard label="Jump to" className="sticky top-6">
            <div
                ref={listRef}
                className="relative -mr-3 max-h-[calc(100vh-9rem)] overflow-y-auto pr-3 themed-scrollbar"
            >
                {years.map(({ year, months: inYear }, index) => (
                    <div key={year} className={index > 0 ? 'mt-3' : ''}>
                        <div className="mb-1 text-xs font-medium tabular-nums text-slate-500">
                            {year}
                        </div>
                        <ul>
                            {inYear.map(({ key, count }) => {
                                const current = key === active;
                                return (
                                    <li key={key} data-month={key}>
                                        <button
                                            type="button"
                                            onClick={() => onJump(key)}
                                            aria-current={current ? 'true' : undefined}
                                            className={`flex w-full items-center justify-between border-l-2 py-1 pl-3 pr-1 text-left text-sm transition-colors duration-200 ${
                                                current
                                                    ? 'border-blue-400/80 text-slate-100'
                                                    : 'border-transparent text-slate-400 hover:text-slate-200'
                                            }`}
                                        >
                                            {formatMonth(key).split(' ')[0]}
                                            <span className="text-xs tabular-nums text-slate-500">
                                                {count}
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                ))}
            </div>
        </RailCard>
    );
};

/**
 * The month list as one dropdown, for the rail's panel on a narrower screen:
 * the same jumps without a column of months pushing the log down. It holds no
 * selection of its own; picking a month is an action, not a setting.
 */
export const MonthJumpSelect: React.FC<{
    months: RailMonth[];
    onJump: (key: string) => void;
    className?: string;
}> = ({ months, onJump, className }) => (
    <Select
        value=""
        onChange={(key) => key && onJump(key)}
        options={months.map(({ key, count }) => ({
            value: key,
            label: `${formatMonth(key)} · ${count}`,
        }))}
        placeholder="Jump to month"
        className={className}
    />
);

/**
 * The header's way into the rail below `xl`, where there is no column for it:
 * one icon in the filter chips' shape, opening the rail as a panel under the
 * header. Marked with a dot while something in the panel is narrowing the log,
 * so a closed panel never hides why rows are missing.
 */
export const RailToggle: React.FC<{
    open: boolean;
    onToggle: () => void;
    /** The panel's id. */
    controls: string;
    /** What the panel is, for the button's name: "the log's overview". */
    label: string;
    marked?: boolean;
}> = ({ open, onToggle, controls, label, marked = false }) => (
    <Button
        variant="chip"
        size="xs"
        active={open}
        aria-expanded={open}
        aria-controls={controls}
        aria-label={open ? `Hide ${label}` : `Show ${label}`}
        title={label.charAt(0).toUpperCase() + label.slice(1)}
        onClick={onToggle}
        className="relative !px-2 xl:hidden"
    >
        <ChartBarIcon className="h-3.5 w-3.5" aria-hidden="true" />
        {marked && !open && (
            <span
                className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-blue-400 ring-2 ring-slate-900"
                aria-hidden="true"
            />
        )}
    </Button>
);
