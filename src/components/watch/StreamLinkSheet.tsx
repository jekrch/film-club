import { useEffect, type JSX } from 'react';
import { ArrowPathIcon, TvIcon } from '@heroicons/react/24/outline';

import { Sheet, SheetBody, SheetSection } from './primitives';
import { GHOST, LABEL, PRIMARY, SECONDARY } from './ui';
import { formatTimecode } from '../../watch/clock';
import type { StreamLink, StreamSource } from '../../watch/streamLink';

interface StreamLinkSheetProps {
    open: boolean;
    onClose: () => void;
    link: StreamLink;
    /** The clock now, for the linked film's line. */
    now: number;
    /** The site the film streams on, when the extension can open it there; else null. */
    filmHost: string | null;
    /** Opens the film at the clock's time, in a new tab. */
    onOpenFilm: () => void;
}

/** How often the list of films refreshes while the sheet is open. */
const REFRESH_MS = 1500;

/** A source's time now, from its last report. */
const sourceTime = (source: StreamSource): number =>
    source.playing ? source.t + (Date.now() - source.wall) / 1000 : source.t;

/**
 * Linking the watch-along to a film playing in another tab, through the
 * browser extension. While linked, the clock follows the film and the club's
 * reactions appear over the picture.
 */
const StreamLinkSheet = ({
    open,
    onClose,
    link,
    now,
    filmHost,
    onOpenFilm,
}: StreamLinkSheetProps): JSX.Element => {
    const { refresh } = link;
    useEffect(() => {
        if (!open) return;
        refresh();
        const timer = window.setInterval(refresh, REFRESH_MS);
        return () => window.clearInterval(timer);
    }, [open, refresh]);

    const others = (link.sources ?? []).filter((source) => source.key !== link.link?.key);

    return (
        <Sheet open={open} onClose={onClose} label="Follow a streaming tab">
            <SheetBody className="pt-2">
                <div className="flex items-center gap-3 pb-1">
                    <TvIcon className="h-6 w-6 text-white/60" />
                    <h3 className="text-[17px] font-medium text-white">Follow a streaming tab</h3>
                </div>
                <p className="pb-2 text-[13px] leading-relaxed text-white/50">
                    The clock follows the film: play, pause and skip there, and the watch-along
                    keeps up. The club’s reactions appear over the picture as you reach them.
                </p>

                {link.link && (
                    <SheetSection title="Following">
                        <div className="rounded-2xl bg-white/[0.05] p-3">
                            <p className="truncate text-[15px] text-white">{link.link.title}</p>
                            <p className="mt-0.5 text-[12px] text-white/45">
                                {link.gone ? (
                                    <span className="text-amber-300/90">
                                        Lost the film’s tab. Open the film below to link it again.
                                    </span>
                                ) : (
                                    <>
                                        {link.link.host} ·{' '}
                                        <span className="tabular-nums">{formatTimecode(now)}</span>{' '}
                                        · {link.last?.playing ? 'Playing' : 'Paused'}
                                    </>
                                )}
                            </p>
                            <div className="mt-3 flex gap-2">
                                <button
                                    type="button"
                                    onClick={link.focus}
                                    disabled={link.lost}
                                    className={`${SECONDARY} h-9 px-4 text-[13px]`}
                                >
                                    Show the film
                                </button>
                                <button
                                    type="button"
                                    onClick={link.unlink}
                                    className={`${SECONDARY} h-9 px-4 text-[13px]`}
                                >
                                    Unlink
                                </button>
                            </div>
                        </div>
                    </SheetSection>
                )}

                {(!link.link || link.gone) && filmHost && (
                    <SheetSection title="Open the film">
                        <div className="flex items-center gap-3 rounded-2xl bg-white/[0.05] p-3">
                            <p className="min-w-0 flex-1 text-[13px] leading-relaxed text-white/60">
                                {link.opening ? (
                                    <>
                                        Opening on {link.opening.host}. Press play there and it
                                        skips to{' '}
                                        <span className="tabular-nums text-white/85">
                                            {formatTimecode(link.opening.t)}
                                        </span>
                                        .
                                    </>
                                ) : (
                                    <>
                                        On {filmHost}, in a new tab. Press play there and it skips
                                        to{' '}
                                        <span className="tabular-nums text-white/85">
                                            {formatTimecode(now)}
                                        </span>{' '}
                                        and links.
                                    </>
                                )}
                            </p>
                            <button
                                type="button"
                                onClick={() => {
                                    if (link.opening) link.focus();
                                    else onOpenFilm();
                                    onClose();
                                }}
                                className={`${PRIMARY} h-9 flex-shrink-0 px-4 text-[13px]`}
                            >
                                {link.opening ? 'Show it' : 'Open'}
                            </button>
                        </div>
                    </SheetSection>
                )}

                <SheetSection title={link.link ? 'Switch to' : 'Films playing in this browser'}>
                    {others.length === 0 ? (
                        <p className={`${LABEL} py-2 leading-relaxed`}>
                            {link.sources === null
                                ? 'Looking…'
                                : 'No film found. Start it in another tab (Netflix, Max, the Criterion Channel, MUBI, YouTube and others) and it shows up here.'}
                        </p>
                    ) : (
                        <ul className="flex flex-col gap-2">
                            {others.map((source) => (
                                <li
                                    key={source.key}
                                    className="flex items-center gap-3 rounded-2xl bg-white/[0.04] p-3"
                                >
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-[14px] text-white/90">
                                            {source.title}
                                        </p>
                                        <p className="mt-0.5 text-[12px] text-white/45">
                                            {source.host} ·{' '}
                                            <span className="tabular-nums">
                                                {formatTimecode(sourceTime(source))}
                                            </span>{' '}
                                            · {source.playing ? 'Playing' : 'Paused'}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            link.connect(source);
                                            onClose();
                                        }}
                                        className={`${PRIMARY} h-9 px-4 text-[13px]`}
                                    >
                                        Follow
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    <button
                        type="button"
                        onClick={refresh}
                        className={`${GHOST} mt-2 h-8 gap-1.5 px-3 text-[12px]`}
                    >
                        <ArrowPathIcon className="h-3.5 w-3.5" />
                        Look again
                    </button>
                </SheetSection>
            </SheetBody>
        </Sheet>
    );
};

export default StreamLinkSheet;
