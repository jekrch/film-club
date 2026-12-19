import { useEffect, useId, useRef, useState, type JSX, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

import { CHIP, CHIP_OFF, CHIP_ON } from './ui';
import { useModalPresence } from '../../hooks/useModalPresence';
import { twemojiFile } from '../responses/reactions';
import { previewFor } from '../../api/watchAlongData';
import { getMemberImage, getTeamMemberColorByName } from '../../types/team';
import { isImagePart } from '../../types/watchAlong';

/**
 * One part of a reaction: an emoji, drawn from the site's Twemoji copy so
 * every member sees the same face, or an uploaded picture. An emoji Twemoji has
 * no art for falls back to the system's own glyph; an upload the deploy isn't
 * serving yet falls back to the copy this browser sent.
 */
export const PartGlyph = ({
    part,
    className = 'h-7 w-7',
    label,
}: {
    part: string;
    className?: string;
    label?: string;
}): JSX.Element => {
    const [failed, setFailed] = useState(false);
    useEffect(() => setFailed(false), [part]);

    if (isImagePart(part)) {
        return (
            <img
                src={failed ? (previewFor(part) ?? part) : part}
                alt={label ?? ''}
                aria-hidden={label ? undefined : true}
                draggable={false}
                loading="lazy"
                onError={() => setFailed(true)}
                className={`${className} rounded-md object-contain`}
            />
        );
    }
    if (failed) {
        return (
            <span
                aria-hidden={label ? undefined : true}
                aria-label={label}
                className={`${className} inline-flex items-center justify-center leading-none`}
                style={{ fontSize: '1.4em' }}
            >
                {part}
            </span>
        );
    }
    return (
        <img
            src={`/emoji/${twemojiFile(part)}`}
            alt={label ?? ''}
            aria-hidden={label ? undefined : true}
            draggable={false}
            loading="lazy"
            decoding="async"
            onError={() => setFailed(true)}
            className={className}
        />
    );
};

/** A reaction's parts in a row, with its burst count. */
export const CueParts = ({
    parts,
    count,
    size = 'h-7 w-7',
    labelFor,
}: {
    parts: string[];
    count?: number;
    size?: string;
    labelFor?: (part: string) => string;
}): JSX.Element | null => {
    if (parts.length === 0) return null;
    return (
        <span className="relative inline-flex flex-shrink-0 flex-wrap items-center gap-0.5">
            {parts.map((part, i) => (
                <PartGlyph
                    key={`${part}-${i}`}
                    part={part}
                    className={size}
                    label={labelFor?.(part)}
                />
            ))}
            {(count ?? 1) > 1 && (
                <span className="ml-1 rounded-full bg-white/10 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-white/80">
                    ×{count}
                </span>
            )}
        </span>
    );
};

/** What a part is called, for alt text and the screen-reader feed. */
export const partLabel = (part: string, library: { image: string; label: string }[]): string =>
    isImagePart(part)
        ? (library.find((entry) => entry.image === part)?.label ?? 'Custom reaction')
        : part;

/**
 * Tailwind can't see built class names, so each member colour `club.json` uses
 * is spelled out here for the hairline ring around their face.
 */
const RING: Record<string, string> = {
    blue: 'ring-blue-300/60',
    red: 'ring-red-300/60',
    green: 'ring-green-300/60',
    yellow: 'ring-yellow-300/60',
    purple: 'ring-purple-300/60',
    pink: 'ring-pink-300/60',
    orange: 'ring-orange-300/60',
    teal: 'ring-teal-300/60',
    indigo: 'ring-indigo-300/60',
    cyan: 'ring-cyan-300/60',
    amber: 'ring-amber-300/60',
    emerald: 'ring-emerald-300/60',
    rose: 'ring-rose-300/60',
    lime: 'ring-lime-300/60',
    sky: 'ring-sky-300/60',
    violet: 'ring-violet-300/60',
    fuchsia: 'ring-fuchsia-300/60',
};

const ringFor = (member: string): string => {
    const color = getTeamMemberColorByName(member) ?? '';
    const family = Object.keys(RING).find((name) => color.includes(name));
    return family ? RING[family] : 'ring-white/20';
};

/** Each member colour family as RGB, for glows that need a real colour rather than a class. */
const TINT: Record<string, string> = {
    blue: '147, 197, 253',
    red: '252, 165, 165',
    green: '134, 239, 172',
    yellow: '253, 224, 71',
    purple: '216, 180, 254',
    pink: '249, 168, 212',
    orange: '253, 186, 116',
    teal: '94, 234, 212',
    indigo: '165, 180, 252',
    cyan: '103, 232, 249',
    amber: '252, 211, 77',
    emerald: '110, 231, 183',
    rose: '253, 164, 175',
    lime: '190, 242, 100',
    sky: '125, 211, 252',
    violet: '196, 181, 253',
    fuchsia: '240, 171, 252',
};

/** A member's chart colour as `r, g, b`, for `rgba(...)`. White for anyone without one. */
export const memberTint = (member: string): string => {
    const color = getTeamMemberColorByName(member) ?? '';
    const family = Object.keys(TINT).find((name) => color.includes(name));
    return family ? TINT[family] : '255, 255, 255';
};

/** A member's face, with a hairline of their chart colour. */
export const MemberFace = ({
    member,
    size = 'h-7 w-7',
    ring = 'ring-[1.5px] ring-offset-2 ring-offset-black',
    className = '',
}: {
    member: string;
    size?: string;
    /** The hairline's width and offset; the offset assumes the watch screen's black. */
    ring?: string;
    className?: string;
}): JSX.Element => (
    <img
        src={getMemberImage(member)}
        alt={member}
        title={member}
        draggable={false}
        className={`${size} flex-shrink-0 rounded-full object-cover ${ring} ${ringFor(member)} ${className}`}
    />
);

/** Up to `max` faces, overlapped, and a count of the rest. */
export const FaceStack = ({
    members,
    max = 3,
    size = 'h-6 w-6',
    ring,
    overlap = '-ml-1.5',
}: {
    members: string[];
    max?: number;
    size?: string;
    ring?: string;
    overlap?: string;
}): JSX.Element => (
    <span className="flex items-center">
        {members.slice(0, max).map((member, i) => (
            <MemberFace
                key={member}
                member={member}
                size={size}
                ring={ring}
                className={i > 0 ? overlap : ''}
            />
        ))}
        {members.length > max && (
            <span className="ml-1.5 text-[11px] tabular-nums text-white/50">
                +{members.length - max}
            </span>
        )}
    </span>
);

/** How long a sheet stays mounted after closing: its exit animation, and a little over. */
const SHEET_EXIT_MS = 230;

/**
 * Something that opens inline, under whatever revealed it: it grows to its
 * height and fades in, and closes the same way in reverse.
 */
export const Reveal = ({
    show,
    children,
    className = '',
}: {
    show: boolean;
    children: ReactNode;
    className?: string;
}): JSX.Element => {
    const reduceMotion = useReducedMotion();
    return (
        <AnimatePresence initial={false}>
            {show && (
                <motion.div
                    key="reveal"
                    initial={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                    animate={reduceMotion ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
                    exit={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                    transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                    className={`overflow-hidden ${className}`}
                >
                    {children}
                </motion.div>
            )}
        </AnimatePresence>
    );
};

/**
 * A bottom sheet. Escape closes it; browser back is handled by the page, which
 * holds one history entry while any sheet is open (see {@link useSheetHistory}).
 */
export const Sheet = ({
    open,
    onClose,
    label,
    children,
    className = '',
}: {
    open: boolean;
    onClose: () => void;
    label: string;
    children: ReactNode;
    className?: string;
}): JSX.Element | null => {
    const titleId = useId();
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onCloseRef.current();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);

    // Stays mounted through its exit, so closing slides it away as opening
    // slid it in. Nothing inside can be pressed while it goes.
    const { isRendered, isClosing } = useModalPresence(open, SHEET_EXIT_MS);
    if (!isRendered) return null;
    return (
        <div
            className={`fixed inset-0 z-[120] flex items-end justify-center ${isClosing ? 'pointer-events-none' : ''}`}
            role="presentation"
        >
            <button
                type="button"
                aria-label="Close"
                tabIndex={-1}
                className={`${isClosing ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop-in'} absolute inset-0 bg-black/60 backdrop-blur-[2px]`}
                onClick={onClose}
            />
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-hidden={isClosing || undefined}
                className={`${isClosing ? 'animate-watch-sheet-out' : 'animate-watch-sheet-in'} relative flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] border-t border-white/[0.08] bg-neutral-950/95 shadow-[0_-20px_60px_rgba(0,0,0,0.6)] backdrop-blur-2xl sm:mb-4 sm:rounded-[28px] sm:border ${className}`}
            >
                <div className="flex-shrink-0 pb-1 pt-2.5">
                    <div className="mx-auto h-1 w-9 rounded-full bg-white/15" aria-hidden="true" />
                </div>
                <h2 id={titleId} className="sr-only">
                    {label}
                </h2>
                {children}
            </div>
        </div>
    );
};

/** A sheet's scrolling body, padded clear of the home indicator. */
export const SheetBody = ({
    children,
    className = '',
}: {
    children: ReactNode;
    className?: string;
}): JSX.Element => (
    <div
        className={`watch-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] ${className}`}
    >
        {children}
    </div>
);

/** A bare on/off switch. */
export const Toggle = ({
    checked,
    onChange,
    label,
}: {
    checked: boolean;
    onChange: (next: boolean) => void;
    label: string;
}): JSX.Element => (
    <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-[26px] w-[44px] flex-shrink-0 rounded-full transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 ${
            checked ? 'bg-white' : 'bg-white/[0.14]'
        }`}
    >
        <span
            className={`absolute left-0 top-[3px] h-5 w-5 rounded-full shadow-sm transition-transform duration-200 ${
                checked ? 'translate-x-[21px] bg-black' : 'translate-x-[3px] bg-white'
            }`}
        />
    </button>
);

/** An on/off row: label and hint left, switch right. */
export const SwitchRow = ({
    label,
    hint,
    checked,
    onChange,
}: {
    label: string;
    hint?: string;
    checked: boolean;
    onChange: (next: boolean) => void;
}): JSX.Element => (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
        <span>
            <span className="block text-[15px] text-white/90">{label}</span>
            {hint && <span className="mt-0.5 block text-[13px] text-white/40">{hint}</span>}
        </span>
        <input
            type="checkbox"
            role="switch"
            checked={checked}
            onChange={(event) => onChange(event.target.checked)}
            className="peer sr-only"
        />
        <span
            aria-hidden="true"
            className={`relative h-[26px] w-[44px] flex-shrink-0 rounded-full transition-colors duration-200 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-white/60 ${
                checked ? 'bg-white' : 'bg-white/[0.14]'
            }`}
        >
            <span
                className={`absolute top-[3px] h-5 w-5 rounded-full shadow-sm transition-transform duration-200 ${
                    checked ? 'translate-x-[21px] bg-black' : 'translate-x-[3px] bg-white'
                }`}
            />
        </span>
    </label>
);

/** A group in a sheet: a small heading and a hairline above. */
export const SheetSection = ({
    title,
    children,
}: {
    title: string;
    children: ReactNode;
}): JSX.Element => (
    <section className="border-t border-white/[0.06] py-4 first:border-t-0 first:pt-1">
        <h3 className="mb-1 text-[13px] font-medium text-white/40">{title}</h3>
        {children}
    </section>
);

/** A row of mutually exclusive choices. */
export function Segmented<T extends string>({
    options,
    value,
    onChange,
}: {
    options: readonly (readonly [T, string])[];
    value: T;
    onChange: (next: T) => void;
}): JSX.Element {
    return (
        <div className="flex flex-wrap gap-1.5">
            {options.map(([key, label]) => (
                <button
                    key={key}
                    type="button"
                    aria-pressed={value === key}
                    onClick={() => onChange(key)}
                    className={`${CHIP} ${value === key ? CHIP_ON : CHIP_OFF}`}
                >
                    {label}
                </button>
            ))}
        </div>
    );
}

/**
 * Browser back closes whatever sheet is open rather than leaving the page,
 * since on a phone that's the gesture people reach for. One history entry is
 * pushed (at the same address) while any sheet is open, so going from one
 * sheet straight to another doesn't race two entries; closing from a sheet
 * takes the entry back off.
 */
export function useSheetHistory(anyOpen: boolean, closeAll: () => void): void {
    const closeRef = useRef(closeAll);
    closeRef.current = closeAll;
    const pushed = useRef(false);

    useEffect(() => {
        const onPop = () => {
            if (!pushed.current) return;
            pushed.current = false;
            closeRef.current();
        };
        window.addEventListener('popstate', onPop);
        return () => window.removeEventListener('popstate', onPop);
    }, []);

    useEffect(() => {
        if (anyOpen && !pushed.current) {
            window.history.pushState({ ccWatchSheet: true }, '', window.location.href);
            pushed.current = true;
        } else if (!anyOpen && pushed.current) {
            pushed.current = false;
            window.history.back();
        }
    }, [anyOpen]);
}
