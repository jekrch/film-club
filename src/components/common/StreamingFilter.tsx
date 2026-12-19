import React, { useId, useState } from 'react';
import classNames from 'classnames';
import { ChevronDownIcon, TvIcon } from '@heroicons/react/20/solid';

import Collapse from './Collapse';
import { FREE_STREAM } from '../../utils/streamUrl';

interface StreamingFilterProps {
    /** Free first if anything is, then each service, with how many films each covers. */
    choices: { value: string; count: number }[];
    /** The chosen ones; a film on any of them stays. */
    selected: ReadonlySet<string>;
    onToggle: (value: string) => void;
    /**
     * `rail`: a line at the foot of a rail card, as the closet toggle is.
     * `panel`: a row of its own across the wall's search panel.
     */
    variant: 'rail' | 'panel';
}

/**
 * The streaming filter, folded to one line until it's wanted.
 *
 * A club's films sit on a dozen services, and a chip for each stood open would
 * be the tallest thing in the panel for a filter most visits never touch. So
 * the line says what is chosen — or how many services there are — and the
 * chips open under it. Free is green in both states: it's the one worth
 * spotting.
 */
const StreamingFilter: React.FC<StreamingFilterProps> = ({
    choices,
    selected,
    onToggle,
    variant,
}) => {
    const [open, setOpen] = useState(false);
    const id = useId();
    const rail = variant === 'rail';
    const services = choices.filter((choice) => choice.value !== FREE_STREAM).length;
    const chosen = choices.filter((choice) => selected.has(choice.value)).map((c) => c.value);
    const summary =
        chosen.length > 0 ? chosen.join(', ') : `${services} service${services === 1 ? '' : 's'}`;

    return (
        <div
            className={classNames(
                rail
                    ? 'mt-3 border-t border-slate-700/60 pt-3'
                    : 'mt-3 border-t border-slate-700/50 pt-3'
            )}
        >
            <button
                type="button"
                aria-expanded={open}
                aria-controls={id}
                onClick={() => setOpen((current) => !current)}
                className={classNames(
                    'flex w-full items-center gap-2 text-left text-xs transition-colors duration-200',
                    chosen.length > 0 ? 'text-blue-300' : 'text-slate-400 hover:text-slate-200'
                )}
            >
                <TvIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span
                    className={
                        rail
                            ? 'shrink-0'
                            : 'shrink-0 text-[10px] font-medium uppercase tracking-[0.12em]'
                    }
                >
                    Streaming on
                </span>
                <span
                    className={classNames(
                        'min-w-0 flex-1 truncate text-right',
                        chosen.length > 0 ? 'text-blue-300' : 'text-slate-500'
                    )}
                >
                    {summary}
                </span>
                <ChevronDownIcon
                    className={classNames(
                        'h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200',
                        open && 'rotate-180'
                    )}
                    aria-hidden="true"
                />
            </button>

            <Collapse open={open} id={id}>
                <div
                    className="flex flex-wrap gap-1.5 pt-2.5"
                    role="group"
                    aria-label="Filter by streaming service"
                >
                    {choices.map(({ value, count }) => {
                        const active = selected.has(value);
                        const free = value === FREE_STREAM;
                        return (
                            <button
                                key={value}
                                type="button"
                                aria-pressed={active}
                                onClick={() => onToggle(value)}
                                title={free ? `${count} free to stream` : `${count} on ${value}`}
                                className={classNames(
                                    'inline-flex items-center gap-1.5 border px-2 py-0.5 text-xs transition-colors duration-200',
                                    rail ? 'rounded-md' : 'rounded-full',
                                    active
                                        ? free
                                            ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                                            : 'border-blue-400/60 bg-blue-500/15 text-blue-200'
                                        : free
                                          ? 'border-emerald-400/30 text-emerald-300/90 hover:border-emerald-400/60'
                                          : 'border-slate-700/70 text-slate-300 hover:border-slate-500 hover:text-slate-100'
                                )}
                            >
                                {value}
                                <span className="tabular-nums text-slate-500">{count}</span>
                            </button>
                        );
                    })}
                </div>
            </Collapse>
        </div>
    );
};

export default StreamingFilter;
