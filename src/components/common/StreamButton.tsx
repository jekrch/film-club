import React, { useState } from 'react';
import { ArrowTopRightOnSquareIcon, TvIcon } from '@heroicons/react/20/solid';

import Modal from './Modal';
import type { StreamKind } from '../../types/list';
import type { FrameImage } from '../../utils/frameSources';
import type { StreamOption } from '../../utils/streamUrl';

interface StreamButtonProps {
    /** Where the film streams, best first. Callers render nothing when it's empty. */
    options: StreamOption[];
    /** The film's title, for the dialog's heading and the button's label. */
    title: string;
    /** Names a member's own link in the list, e.g. "Gabe's link". */
    ownLabel?: string;
    /**
     * The full list, for a row that holds only part of it (the bundled index
     * carries a logged film's best offer alone). Called when the list is first
     * opened; until it lands, and if it fails, {@link options} is what shows.
     */
    loadOptions?: () => Promise<StreamOption[] | null>;
    /** The film's art, washed faded behind the dialog's header as the other dialogs do. */
    image?: FrameImage | null;
    className?: string;
}

/**
 * The still runs the panel's width and fades out down it, so the heading sits
 * on the artwork and the list below on plain panel — the Credits dialog's
 * treatment.
 */
const FRAME_FADE =
    'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.85) 30%, rgba(0,0,0,0) 72%)';

/** A poster is portrait, so it is zoomed harder than a still to fill a wide panel. */
const FRAMING: Record<FrameImage['kind'], { scale: number; position: string }> = {
    still: { scale: 1.05, position: 'center 35%' },
    poster: { scale: 1.35, position: 'center 28%' },
};

/** The faded still behind the header, with the scrim that keeps the title legible. */
const StillWash: React.FC<{ image: FrameImage }> = ({ image }) => {
    const [failed, setFailed] = useState(false);
    if (failed) return null;
    const { scale, position } = FRAMING[image.kind];
    return (
        <>
            <div
                className="absolute inset-0 overflow-hidden opacity-[0.34]"
                style={{ WebkitMaskImage: FRAME_FADE, maskImage: FRAME_FADE }}
            >
                <img
                    src={image.url}
                    alt=""
                    aria-hidden="true"
                    decoding="async"
                    className="h-full w-full object-cover"
                    style={{ objectPosition: position, transform: `scale(${scale})` }}
                    onError={() => setFailed(true)}
                />
            </div>
            <div className="absolute inset-0 bg-gradient-to-r from-slate-900 from-25% via-slate-900/70 to-slate-900/25" />
        </>
    );
};

/** What a line's badge says, and how loudly. Free is the one worth spotting. */
const BADGES: Record<StreamKind, { text: (price?: string) => string; className: string }> = {
    free: {
        text: () => 'Free',
        className: 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30',
    },
    library: {
        text: () => 'Free with a library card',
        className: 'bg-emerald-400/[0.06] text-emerald-300/80 ring-emerald-400/20',
    },
    subscription: {
        text: () => 'Subscription',
        className: 'bg-white/[0.04] text-slate-400 ring-white/10',
    },
    rent: {
        text: (price) => (price ? `Rent ${price}` : 'Rent'),
        className: 'bg-white/[0.04] text-slate-400 ring-white/10',
    },
    buy: {
        text: (price) => (price ? `Buy ${price}` : 'Buy'),
        className: 'bg-white/[0.04] text-slate-400 ring-white/10',
    },
};

const isFree = (option: StreamOption) => option.kind === 'free' || option.kind === 'library';

/**
 * A row's Stream pill and the list it opens: every service the film is on,
 * best first, each saying what it costs.
 *
 * The pill says "Free" when anything on the list is, so a reader can tell from
 * the row whether opening it is worth it. A sibling of the trailer button,
 * styled as one of the row's small chips.
 */
const StreamButton: React.FC<StreamButtonProps> = ({
    options,
    title,
    ownLabel,
    loadOptions,
    image,
    className = '',
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [loaded, setLoaded] = useState<StreamOption[] | null>(null);
    const [loading, setLoading] = useState(false);
    const free = options.some(isFree);
    const listed = loaded ?? options;

    const open = () => {
        setIsOpen(true);
        if (!loadOptions || loaded || loading) return;
        setLoading(true);
        loadOptions()
            .then((full) => full && full.length > 0 && setLoaded(full))
            .catch(() => undefined)
            .finally(() => setLoading(false));
    };

    return (
        <>
            <button
                type="button"
                onClick={open}
                aria-haspopup="dialog"
                aria-label={`Where to stream ${title}${free ? ', free options included' : ''}`}
                className={`flex flex-shrink-0 items-center gap-1 rounded-md bg-white/[0.04] px-2 py-0.5 text-xs text-slate-400 ring-1 ring-inset ring-white/[0.06] transition-colors hover:bg-white/[0.08] hover:text-slate-100 ${className}`}
            >
                <TvIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Stream
                {free && <span className="text-emerald-300/90">· Free</span>}
            </button>

            <Modal
                isOpen={isOpen}
                onClose={() => setIsOpen(false)}
                eyebrow="Where to stream"
                title={title}
                truncateTitle
                className="max-w-md"
                decoration={image ? <StillWash image={image} /> : undefined}
            >
                <div className="p-4 md:p-5">
                    <ul className="divide-y divide-slate-700/50">
                        {listed.map((option) => {
                            const badge = option.kind ? BADGES[option.kind] : null;
                            return (
                                <li key={option.url}>
                                    <a
                                        href={option.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="group flex items-center gap-3 py-3 text-sm"
                                    >
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate font-medium text-slate-200 transition-colors group-hover:text-white">
                                                {option.service}
                                            </span>
                                            {option.own && ownLabel && (
                                                <span className="block text-xs text-slate-500">
                                                    {ownLabel}
                                                </span>
                                            )}
                                        </span>
                                        {badge && (
                                            <span
                                                className={`flex-shrink-0 rounded-md px-2 py-0.5 text-xs ring-1 ring-inset ${badge.className}`}
                                            >
                                                {badge.text(option.price)}
                                            </span>
                                        )}
                                        <ArrowTopRightOnSquareIcon
                                            className="h-4 w-4 flex-shrink-0 text-slate-500 transition-colors group-hover:text-slate-200"
                                            aria-hidden="true"
                                        />
                                    </a>
                                </li>
                            );
                        })}
                    </ul>
                    {loading && (
                        <p className="py-2 text-xs text-slate-500" role="status">
                            Finding the rest…
                        </p>
                    )}
                    <p className="mt-3 text-xs text-slate-500">
                        US listings from JustWatch, rechecked monthly. Free services play ads.
                    </p>
                </div>
            </Modal>
        </>
    );
};

export default StreamButton;
