import { useEffect, useMemo, useRef, useState, type JSX, type ReactNode } from 'react';
import {
    ClockIcon,
    MagnifyingGlassIcon,
    PhotoIcon,
    PlusIcon,
    StarIcon,
    XMarkIcon,
} from '@heroicons/react/24/outline';
import { StarIcon as StarSolid } from '@heroicons/react/24/solid';
import { AnimatePresence, motion } from 'framer-motion';

import { PartGlyph, Reveal } from './primitives';
import { FIELD, GHOST } from './ui';
import type { EmojiData, EmojiEntry } from '../../types/emoji';
import type { CustomReaction } from '../../types/watchAlong';
import { WATCH_LIMITS } from '../../types/watchAlong';
import {
    REACTION_ACCEPT,
    prepareReactionUpload,
    type PreparedReaction,
} from '../../watch/reactionUpload';

/** How long a press has to last to send at once. */
const HOLD_MS = 420;

/** The tab icon for each category. */
const GROUP_ICONS: Record<string, string> = {
    smileys: '😀',
    people: '👋',
    nature: '🐻',
    food: '🍔',
    travel: '✈️',
    activities: '⚽',
    objects: '💡',
    symbols: '🔣',
    flags: '🏳️',
};

const SKIN_SWATCHES = ['✋', '✋🏻', '✋🏼', '✋🏽', '✋🏾', '✋🏿'];

let dataRequest: Promise<EmojiData> | null = null;

/** The emoji list is its own chunk, fetched the first time a picker opens. */
const loadEmojiData = (): Promise<EmojiData> => {
    dataRequest ??= import('virtual:emoji-data').then((module) => module.default);
    return dataRequest;
};

const withTone = (entry: EmojiEntry, tone: number): string =>
    tone > 0 && entry[3] ? entry[3][tone - 1] : entry[0];

interface CellProps {
    part: string;
    label: string;
    starred: boolean;
    starMode: boolean;
    onTap: (part: string) => void;
    onHold?: (part: string) => void;
}

/** One emoji. A tap picks it, or stars it in star mode; a hold sends it at once. */
const Cell = ({ part, label, starred, starMode, onTap, onHold }: CellProps): JSX.Element => {
    const timer = useRef<number | null>(null);
    const held = useRef(false);
    const clear = () => {
        if (timer.current !== null) window.clearTimeout(timer.current);
        timer.current = null;
    };
    return (
        <button
            type="button"
            aria-label={starMode ? `${starred ? 'Unstar' : 'Star'} ${label}` : label}
            title={label}
            onPointerDown={() => {
                held.current = false;
                clear();
                if (!onHold || starMode) return;
                timer.current = window.setTimeout(() => {
                    held.current = true;
                    onHold(part);
                }, HOLD_MS);
            }}
            onPointerUp={clear}
            onPointerLeave={clear}
            onPointerCancel={clear}
            onContextMenu={(event) => event.preventDefault()}
            onClick={() => {
                clear();
                if (!held.current) onTap(part);
            }}
            className="group relative flex aspect-square select-none items-center justify-center rounded-xl transition-[background-color,transform] duration-150 [-webkit-touch-callout:none] hover:bg-white/[0.07] active:scale-90"
        >
            <PartGlyph
                part={part}
                className="h-[30px] w-[30px] transition-transform duration-150 group-hover:scale-110"
            />
            {starMode && (
                <span
                    className={`absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full ${
                        starred
                            ? 'bg-white text-black'
                            : 'bg-black/60 text-white/40 ring-1 ring-white/20'
                    }`}
                    aria-hidden="true"
                >
                    <StarSolid className="h-2.5 w-2.5" />
                </span>
            )}
        </button>
    );
};

const Grid = ({ children }: { children: ReactNode }): JSX.Element => (
    <div className="grid grid-cols-8 gap-0.5 sm:grid-cols-9">{children}</div>
);

interface Section {
    key: string;
    label: string;
    icon: ReactNode;
}

export interface EmojiPickerProps {
    favourites: string[];
    recents: string[];
    skinTone: number;
    library: CustomReaction[];
    onPick: (part: string) => void;
    /** A long press: send this alone, now. */
    onHold?: (part: string) => void;
    onToggleFavourite: (part: string) => void;
    onSkinTone: (tone: number) => void;
    /** Uploads a picture to the library. Absent when signed out. */
    onUpload?: (prepared: PreparedReaction, label: string) => Promise<void>;
    onRemove?: (reaction: CustomReaction) => void;
    member: string | null;
    admin: boolean;
}

/**
 * Every emoji Twemoji draws, the club's uploads, and the member's starred and
 * recent ones, searchable by name and tag.
 */
const EmojiPicker = ({
    favourites,
    recents,
    skinTone,
    library,
    onPick,
    onHold,
    onToggleFavourite,
    onSkinTone,
    onUpload,
    onRemove,
    member,
    admin,
}: EmojiPickerProps): JSX.Element => {
    const [data, setData] = useState<EmojiData | null>(null);
    const [query, setQuery] = useState('');
    const [starMode, setStarMode] = useState(false);
    const [managing, setManaging] = useState(false);
    const [toneOpen, setToneOpen] = useState(false);
    const [active, setActive] = useState('favourites');
    const scroller = useRef<HTMLDivElement>(null);

    useEffect(() => {
        let live = true;
        void loadEmojiData().then((loaded) => live && setData(loaded));
        return () => {
            live = false;
        };
    }, []);

    /** Names for every emoji, for labels on favourites and recents too. */
    const names = useMemo(() => {
        const map = new Map<string, string>();
        for (const group of data?.groups ?? []) {
            for (const entry of group.emojis) {
                map.set(entry[0], entry[1]);
                entry[3]?.forEach((skin) => map.set(skin, entry[1]));
            }
        }
        for (const custom of library) map.set(custom.image, custom.label);
        return map;
    }, [data, library]);
    const nameOf = (part: string) => names.get(part) ?? 'emoji';
    const starred = useMemo(() => new Set(favourites), [favourites]);

    const tap = (part: string) => (starMode ? onToggleFavourite(part) : onPick(part));
    const cell = (part: string, key?: string) => (
        <Cell
            key={key ?? part}
            part={part}
            label={nameOf(part)}
            starred={starred.has(part)}
            starMode={starMode}
            onTap={tap}
            onHold={onHold}
        />
    );

    const results = useMemo(() => {
        const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
        if (words.length === 0) return null;
        const matches = (text: string) => words.every((word) => text.includes(word));
        const found: string[] = library
            .filter((custom) => matches(custom.label.toLowerCase()))
            .map((custom) => custom.image);
        for (const group of data?.groups ?? []) {
            for (const entry of group.emojis) {
                if (matches(`${entry[1]} ${entry[2]}`)) found.push(withTone(entry, skinTone));
            }
        }
        return found.slice(0, 400);
    }, [query, data, library, skinTone]);

    const sections: Section[] = [
        {
            key: 'favourites',
            label: 'Favourites',
            icon: <StarIcon className="h-[18px] w-[18px]" />,
        },
        { key: 'recent', label: 'Recent', icon: <ClockIcon className="h-[18px] w-[18px]" /> },
        { key: 'club', label: "The club's", icon: <PhotoIcon className="h-[18px] w-[18px]" /> },
        ...(data?.groups ?? []).map((group) => ({
            key: group.key,
            label: group.label,
            icon: (
                <PartGlyph
                    part={GROUP_ICONS[group.key]}
                    className="h-[18px] w-[18px] opacity-80 grayscale"
                />
            ),
        })),
    ];

    const jump = (key: string) => {
        const el = scroller.current?.querySelector<HTMLElement>(`[data-section="${key}"]`);
        if (el && scroller.current)
            scroller.current.scrollTo({ top: el.offsetTop - 4, behavior: 'smooth' });
        setActive(key);
    };

    const onScroll = () => {
        const container = scroller.current;
        if (!container) return;
        const top = container.scrollTop + 24;
        let current = 'favourites';
        container.querySelectorAll<HTMLElement>('[data-section]').forEach((el) => {
            if (el.offsetTop <= top) current = el.dataset.section ?? current;
        });
        setActive(current);
    };

    // --- Uploads -------------------------------------------------------------

    const fileInput = useRef<HTMLInputElement>(null);
    const [pending, setPending] = useState<PreparedReaction | null>(null);
    const [label, setLabel] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // Kept while their panels close, so the contents don't vanish mid-exit.
    const lastPending = useRef(pending);
    if (pending) lastPending.current = pending;
    const shownPending = pending ?? lastPending.current;
    const lastError = useRef(error);
    if (error) lastError.current = error;
    const shownError = error ?? lastError.current;

    const pickFile = async (file: File | undefined) => {
        setError(null);
        if (!file) return;
        try {
            setPending(await prepareReactionUpload(file));
            setLabel(
                file.name
                    .replace(/\.[a-z0-9]+$/i, '')
                    .replace(/[-_]+/g, ' ')
                    .slice(0, WATCH_LIMITS.customLabel)
            );
        } catch (err) {
            setError(err instanceof Error ? err.message : "That file couldn't be used.");
        }
    };

    const upload = async () => {
        if (!pending || !onUpload) return;
        setBusy(true);
        setError(null);
        try {
            await onUpload(pending, label.trim() || 'Custom reaction');
            setPending(null);
            setLabel('');
        } catch (err) {
            setError(err instanceof Error ? err.message : "That didn't upload. Try again.");
        } finally {
            setBusy(false);
        }
    };

    const heading = (text: string, action?: ReactNode) => (
        <div className="sticky top-0 z-10 flex items-center justify-between bg-neutral-950/95 px-1 pb-1.5 pt-3 backdrop-blur">
            <h4 className="text-[12px] font-medium text-white/40">{text}</h4>
            {action}
        </div>
    );

    const textButton = (text: string, onClick: () => void, on = false) => (
        <button
            type="button"
            onClick={onClick}
            className={`rounded-full px-2.5 py-0.5 text-[12px] transition-colors ${
                on ? 'bg-white text-black' : 'text-white/55 hover:bg-white/[0.06] hover:text-white'
            }`}
        >
            {text}
        </button>
    );

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center gap-2">
                <div className="relative flex-1">
                    <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
                    <input
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Search all emoji"
                        aria-label="Search emoji"
                        className={`${FIELD} h-10 w-full pl-9 pr-8 text-[15px]`}
                    />
                    {query && (
                        <button
                            type="button"
                            onClick={() => setQuery('')}
                            aria-label="Clear search"
                            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-white/40 hover:text-white"
                        >
                            <XMarkIcon className="h-4 w-4" />
                        </button>
                    )}
                </div>
                <div className="relative">
                    <button
                        type="button"
                        onClick={() => setToneOpen((open) => !open)}
                        aria-label="Skin tone"
                        aria-expanded={toneOpen}
                        className={`${GHOST} h-10 w-10`}
                    >
                        <PartGlyph part={SKIN_SWATCHES[skinTone]} className="h-6 w-6" />
                    </button>
                    <AnimatePresence>
                        {toneOpen && (
                            <motion.div
                                initial={{ opacity: 0, scale: 0.9, y: -6 }}
                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.92, y: -4 }}
                                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                                className="absolute right-0 top-12 z-20 flex origin-top-right gap-0.5 rounded-2xl border border-white/10 bg-neutral-900/95 p-1 shadow-xl backdrop-blur"
                            >
                                {SKIN_SWATCHES.map((swatch, tone) => (
                                    <button
                                        key={swatch}
                                        type="button"
                                        aria-label={
                                            tone === 0 ? 'Default skin tone' : `Skin tone ${tone}`
                                        }
                                        aria-pressed={tone === skinTone}
                                        onClick={() => {
                                            onSkinTone(tone);
                                            setToneOpen(false);
                                        }}
                                        className={`rounded-xl p-1.5 transition-colors ${
                                            tone === skinTone
                                                ? 'bg-white/15'
                                                : 'hover:bg-white/[0.07]'
                                        }`}
                                    >
                                        <PartGlyph part={swatch} className="h-6 w-6" />
                                    </button>
                                ))}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>

            {!results && (
                <nav
                    className="-mx-1 mt-2 flex gap-0.5 overflow-x-auto [scrollbar-width:none]"
                    aria-label="Emoji categories"
                >
                    {sections.map((section) => (
                        <button
                            key={section.key}
                            type="button"
                            onClick={() => jump(section.key)}
                            aria-label={section.label}
                            title={section.label}
                            className={`flex h-9 min-w-9 flex-shrink-0 items-center justify-center rounded-lg transition-colors ${
                                active === section.key
                                    ? 'bg-white/[0.1] text-white [&_img]:opacity-100 [&_img]:grayscale-0'
                                    : 'text-white/45 hover:text-white/80'
                            }`}
                        >
                            {section.icon}
                        </button>
                    ))}
                </nav>
            )}

            <div
                ref={scroller}
                onScroll={onScroll}
                className="relative -mx-1 mt-1 min-h-0 flex-1 watch-scroll overflow-y-auto overscroll-contain px-1"
            >
                {results ? (
                    <section>
                        {heading(
                            results.length === 0 ? 'Nothing matches' : `${results.length} found`
                        )}
                        <Grid>{results.map((part, i) => cell(part, `${part}-${i}`))}</Grid>
                    </section>
                ) : (
                    <>
                        <section data-section="favourites">
                            {heading(
                                'Favourites',
                                textButton(
                                    starMode ? 'Done' : 'Edit',
                                    () => setStarMode((m) => !m),
                                    starMode
                                )
                            )}
                            <Reveal show={starMode}>
                                <p className="px-1 pb-2 text-[12px] text-white/45">
                                    Tap any emoji below to star or unstar it.
                                </p>
                            </Reveal>
                            {favourites.length > 0 ? (
                                <Grid>{favourites.map((part) => cell(part))}</Grid>
                            ) : (
                                <p className="px-1 pb-2 text-[13px] text-white/35">
                                    Nothing starred. Tap Edit, then star the ones you reach for.
                                </p>
                            )}
                        </section>

                        {recents.length > 0 && (
                            <section data-section="recent">
                                {heading('Recent')}
                                <Grid>{recents.map((part) => cell(part))}</Grid>
                            </section>
                        )}

                        <section data-section="club">
                            {heading(
                                "The club's",
                                library.some((custom) => custom.owner === member || admin)
                                    ? textButton(
                                          managing ? 'Done' : 'Manage',
                                          () => setManaging((m) => !m),
                                          managing
                                      )
                                    : undefined
                            )}
                            <Grid>
                                {library.map((custom) =>
                                    managing && (custom.owner === member || admin) ? (
                                        <button
                                            key={custom.id}
                                            type="button"
                                            onClick={() => onRemove?.(custom)}
                                            aria-label={`Remove ${custom.label}`}
                                            className="relative flex aspect-square items-center justify-center rounded-xl ring-1 ring-inset ring-red-400/40"
                                        >
                                            <PartGlyph
                                                part={custom.image}
                                                className="h-[30px] w-[30px] opacity-40"
                                            />
                                            <XMarkIcon className="absolute h-4 w-4 text-red-300" />
                                        </button>
                                    ) : (
                                        cell(custom.image, custom.id)
                                    )
                                )}
                                {onUpload && !managing && (
                                    <button
                                        type="button"
                                        onClick={() => fileInput.current?.click()}
                                        aria-label="Upload a picture or GIF"
                                        title="Upload a picture or GIF"
                                        className="flex aspect-square items-center justify-center rounded-xl border border-dashed border-white/15 text-white/40 transition-colors hover:border-white/35 hover:text-white"
                                    >
                                        <PlusIcon className="h-5 w-5" />
                                    </button>
                                )}
                            </Grid>
                            {library.length === 0 && !onUpload && (
                                <p className="px-1 pb-2 text-[13px] text-white/35">
                                    No uploads yet.
                                </p>
                            )}
                            <input
                                ref={fileInput}
                                type="file"
                                accept={REACTION_ACCEPT}
                                className="hidden"
                                onChange={(event) => {
                                    void pickFile(event.target.files?.[0]);
                                    event.target.value = '';
                                }}
                            />
                            <Reveal show={pending !== null}>
                                <div className="mt-2 flex items-center gap-2 rounded-2xl bg-white/[0.05] p-2">
                                    <img
                                        src={shownPending?.previewUrl}
                                        alt=""
                                        className="h-10 w-10 rounded-lg object-contain"
                                    />
                                    <input
                                        value={label}
                                        onChange={(event) => setLabel(event.target.value)}
                                        maxLength={WATCH_LIMITS.customLabel}
                                        placeholder="Name it"
                                        aria-label="Reaction name"
                                        className={`${FIELD} h-9 min-w-0 flex-1 px-3 text-sm`}
                                    />
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void upload()}
                                        className="h-9 rounded-full bg-white px-4 text-sm font-medium text-black disabled:opacity-40"
                                    >
                                        {busy ? 'Adding…' : 'Add'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPending(null)}
                                        aria-label="Cancel"
                                        className={`${GHOST} h-9 w-9`}
                                    >
                                        <XMarkIcon className="h-4 w-4" />
                                    </button>
                                </div>
                                <p className="mt-1 px-1 text-[12px] text-white/40">
                                    Anyone in the club can use what you add.
                                </p>
                            </Reveal>
                            <Reveal show={error !== null}>
                                <p role="alert" className="mt-1 px-1 text-[12px] text-red-300">
                                    {shownError}
                                </p>
                            </Reveal>
                        </section>

                        {data ? (
                            data.groups.map((group) => (
                                <section
                                    key={group.key}
                                    data-section={group.key}
                                    style={{
                                        contentVisibility: 'auto',
                                        containIntrinsicSize: `auto ${Math.ceil(group.emojis.length / 8) * 46 + 36}px`,
                                    }}
                                >
                                    {heading(group.label)}
                                    <Grid>
                                        {group.emojis.map((entry) =>
                                            cell(withTone(entry, skinTone), entry[0])
                                        )}
                                    </Grid>
                                </section>
                            ))
                        ) : (
                            <div className="grid grid-cols-8 gap-0.5 pt-3" aria-hidden="true">
                                {Array.from({ length: 32 }, (_, i) => (
                                    <span
                                        key={i}
                                        className="aspect-square animate-pulse rounded-xl bg-white/[0.04]"
                                    />
                                ))}
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
};

export default EmojiPicker;
