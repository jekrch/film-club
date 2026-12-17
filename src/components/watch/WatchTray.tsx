import { useEffect, useRef, useState, type JSX } from 'react';
import {
    ArrowUturnLeftIcon,
    ArrowUturnRightIcon,
    BackspaceIcon,
} from '@heroicons/react/24/outline';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

import EmojiPicker from './EmojiPicker';
import { PartGlyph, Sheet, partLabel } from './primitives';
import { FIELD, GHOST, PRIMARY } from './ui';
import { formatTimecode } from '../../watch/clock';
import type { WatchSession } from '../../watch/useWatchSession';
import type { CustomReaction } from '../../types/watchAlong';
import { WATCH_LIMITS } from '../../types/watchAlong';
import type { PreparedReaction } from '../../watch/reactionUpload';

interface WatchTrayProps {
    session: WatchSession;
    open: boolean;
    onClose: () => void;
    /** The player time when the tray opened. */
    openedAt: number;
    library: CustomReaction[];
    onUpload: (prepared: PreparedReaction, label: string) => Promise<void>;
    onRemoveCustom: (reaction: CustomReaction) => void;
    /** Shows the "added, undo" toast. */
    onAdded: (parts: string[], text: string | null, t: number) => void;
}

/**
 * Where a member builds a reaction: tap emoji (as many as they like) into the
 * bar at the top, add a line if they want, and send. Holding an emoji sends it
 * alone, at once, for the moments there's no time to compose.
 *
 * The reaction is timed when the tray opened, or when it's sent, as the member
 * prefers, and the time can be moved a second at a time before sending.
 */
const WatchTray = ({
    session,
    open,
    onClose,
    openedAt,
    library,
    onUpload,
    onRemoveCustom,
    onAdded,
}: WatchTrayProps): JSX.Element => {
    const { prefs, draft, now } = session;
    const reduceMotion = useReducedMotion();
    const [parts, setParts] = useState<string[]>([]);
    const [text, setText] = useState('');
    const [shift, setShift] = useState(0);
    const partsRow = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (open) {
            setShift(0);
            setParts([]);
            setText('');
        }
    }, [open]);

    useEffect(() => {
        partsRow.current?.scrollTo({ left: partsRow.current.scrollWidth, behavior: 'smooth' });
    }, [parts.length]);

    const baseT = prefs.stampAt === 'open' ? openedAt : now;
    const stampT = Math.max(0, baseT + shift);
    const full = parts.length >= WATCH_LIMITS.parts;

    const send = (sendParts: string[], words: string | null) => {
        if (sendParts.length === 0 && !words) return;
        session.addCue({ t: stampT, parts: sendParts, text: words });
        onAdded(sendParts, words, stampT);
        onClose();
    };

    const words = text.trim() || null;

    return (
        <Sheet open={open} onClose={onClose} label="React" className="h-[82vh] sm:h-[720px]">
            <div className="flex min-h-0 flex-1 flex-col px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
                <div className="flex items-center justify-between pb-2">
                    <div className="flex items-center gap-0.5 rounded-full bg-white/[0.05] p-0.5 text-[13px]">
                        <button
                            type="button"
                            aria-label="One second earlier"
                            onClick={() => setShift((s) => s - 1)}
                            className={`${GHOST} h-7 w-7 text-[15px]`}
                        >
                            −
                        </button>
                        <span
                            className="min-w-[4.5rem] text-center tabular-nums text-white/75"
                            aria-live="polite"
                        >
                            {formatTimecode(stampT)}
                        </span>
                        <button
                            type="button"
                            aria-label="One second later"
                            onClick={() => setShift((s) => s + 1)}
                            className={`${GHOST} h-7 w-7 text-[15px]`}
                        >
                            +
                        </button>
                    </div>
                    <div className="flex items-center">
                        <button
                            type="button"
                            onClick={session.undo}
                            disabled={draft.history.undo.length === 0}
                            aria-label="Undo"
                            title="Undo"
                            className={`${GHOST} h-9 w-9`}
                        >
                            <ArrowUturnLeftIcon className="h-[18px] w-[18px]" />
                        </button>
                        <button
                            type="button"
                            onClick={session.redo}
                            disabled={draft.history.redo.length === 0}
                            aria-label="Redo"
                            title="Redo"
                            className={`${GHOST} h-9 w-9`}
                        >
                            <ArrowUturnRightIcon className="h-[18px] w-[18px]" />
                        </button>
                    </div>
                </div>

                <form
                    className="rounded-[22px] border border-white/[0.08] bg-white/[0.04] p-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        send(parts, words);
                    }}
                >
                    <div className="flex min-h-11 items-center gap-1">
                        <div
                            ref={partsRow}
                            className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-1 [scrollbar-width:none]"
                            aria-label="Your reaction"
                        >
                            {parts.length === 0 && (
                                <span className="px-1 text-[14px] text-white/35">
                                    Tap emoji to build a reaction
                                </span>
                            )}
                            <AnimatePresence initial={false}>
                                {parts.map((part, i) => (
                                    <motion.button
                                        key={`${part}-${i}`}
                                        type="button"
                                        layout={!reduceMotion}
                                        initial={
                                            reduceMotion
                                                ? { opacity: 0 }
                                                : { opacity: 0, scale: 0.4, y: 6 }
                                        }
                                        animate={{ opacity: 1, scale: 1, y: 0 }}
                                        exit={
                                            reduceMotion
                                                ? { opacity: 0 }
                                                : { opacity: 0, scale: 0.4 }
                                        }
                                        transition={{ type: 'spring', stiffness: 520, damping: 26 }}
                                        onClick={() =>
                                            setParts((current) => current.filter((_, j) => j !== i))
                                        }
                                        aria-label={`Remove ${partLabel(part, library)}`}
                                        className="flex-shrink-0 rounded-lg p-0.5 hover:bg-white/[0.08]"
                                    >
                                        <PartGlyph part={part} className="h-8 w-8" />
                                    </motion.button>
                                ))}
                            </AnimatePresence>
                        </div>
                        {parts.length > 0 && (
                            <button
                                type="button"
                                onClick={() => setParts((current) => current.slice(0, -1))}
                                aria-label="Remove the last one"
                                className={`${GHOST} h-9 w-9 flex-shrink-0`}
                            >
                                <BackspaceIcon className="h-5 w-5" />
                            </button>
                        )}
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                        <input
                            value={text}
                            onChange={(event) => setText(event.target.value)}
                            maxLength={WATCH_LIMITS.text}
                            placeholder="Add a comment"
                            aria-label="Add a comment"
                            enterKeyHint="send"
                            className={`${FIELD} h-10 min-w-0 flex-1 rounded-full border-transparent bg-white/[0.06] px-4 font-serif text-[16px]`}
                        />
                        <button
                            type="submit"
                            disabled={parts.length === 0 && !words}
                            className={`${PRIMARY} h-10 px-5 text-[15px]`}
                        >
                            Send
                        </button>
                    </div>
                </form>
                <p className="px-1 pb-1 pt-2 text-[12px] text-white/35">
                    {full
                        ? `That's the most one reaction holds (${WATCH_LIMITS.parts}).`
                        : 'Hold an emoji to send it on its own, instantly.'}
                </p>

                <EmojiPicker
                    favourites={prefs.favourites}
                    recents={prefs.recents}
                    skinTone={prefs.skinTone}
                    library={library}
                    onPick={(part) => {
                        if (!full) setParts((current) => [...current, part]);
                    }}
                    onHold={(part) => send([part], null)}
                    onToggleFavourite={session.toggleFavourite}
                    onSkinTone={session.setSkinTone}
                    onUpload={session.canSync ? onUpload : undefined}
                    onRemove={onRemoveCustom}
                    member={session.owner}
                    admin={session.auth.admin}
                />
            </div>
        </Sheet>
    );
};

export default WatchTray;
