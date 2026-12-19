import { useEffect, useRef, useState, type JSX } from 'react';
import {
    ArrowUturnLeftIcon,
    ArrowUturnRightIcon,
    TrashIcon,
    XMarkIcon,
} from '@heroicons/react/24/outline';

import EmojiPicker from './EmojiPicker';
import { CueParts, PartGlyph, Reveal, Sheet, SheetBody, partLabel } from './primitives';
import { FIELD, GHOST, SECONDARY } from './ui';
import { formatTimecode, parseTimeInput, resolveTimeInput } from '../../watch/clock';
import type { WatchSession } from '../../watch/useWatchSession';
import type { CustomReaction, WatchCue } from '../../types/watchAlong';
import { WATCH_LIMITS } from '../../types/watchAlong';

interface TimelineEditorProps {
    session: WatchSession;
    open: boolean;
    onClose: () => void;
    library: CustomReaction[];
    /** The cue to open on, if the member tapped one in the feed. */
    focusId: string | null;
}

const STEP =
    'h-8 rounded-full px-3 text-[13px] tabular-nums text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white';

/** One cue, opened for editing. */
const CueEditor = ({
    cue,
    session,
    library,
}: {
    cue: WatchCue;
    session: WatchSession;
    library: CustomReaction[];
}): JSX.Element => {
    const [text, setText] = useState(cue.text ?? '');
    const [timeText, setTimeText] = useState('');
    const [ripple, setRipple] = useState(false);
    const [picking, setPicking] = useState(false);

    useEffect(() => setText(cue.text ?? ''), [cue.text]);

    const parsed = timeText.trim() ? parseTimeInput(timeText) : null;
    const target = parsed ? resolveTimeInput(parsed, cue.t) : null;
    const later = session.draft.history.cues.filter((other) => other.t > cue.t).length;

    const saveText = () => {
        const words = text.trim() || null;
        if (words === cue.text) return;
        if (!words && cue.parts.length === 0) return;
        session.editCue(cue, { text: words });
    };

    const setParts = (parts: string[]) => {
        if (parts.length === 0 && !cue.text) return;
        session.editCue(cue, { parts, count: undefined });
    };

    return (
        <div className="mb-2 mt-1 space-y-4 rounded-2xl bg-white/[0.04] p-4">
            <div>
                <p className="mb-1.5 text-[12px] text-white/40">Reaction</p>
                <div className="flex flex-wrap items-center gap-1">
                    {cue.parts.map((part, i) => (
                        <button
                            key={`${part}-${i}`}
                            type="button"
                            onClick={() => setParts(cue.parts.filter((_, j) => j !== i))}
                            aria-label={`Remove ${partLabel(part, library)}`}
                            className="group relative rounded-lg p-0.5 hover:bg-white/[0.08]"
                        >
                            <PartGlyph part={part} className="h-8 w-8" />
                            <XMarkIcon className="absolute -right-1 -top-1 hidden h-4 w-4 rounded-full bg-neutral-800 p-0.5 text-white group-hover:block" />
                        </button>
                    ))}
                    <button
                        type="button"
                        onClick={() => setPicking((p) => !p)}
                        className={`${SECONDARY} h-8 px-3 text-[13px]`}
                    >
                        {picking ? 'Done' : 'Add emoji'}
                    </button>
                </div>
                <Reveal show={picking}>
                    <div className="mt-3 flex h-80 flex-col">
                        <EmojiPicker
                            favourites={session.prefs.favourites}
                            recents={session.prefs.recents}
                            skinTone={session.prefs.skinTone}
                            library={library}
                            onPick={(part) => {
                                if (cue.parts.length < WATCH_LIMITS.parts)
                                    setParts([...cue.parts, part]);
                            }}
                            onToggleFavourite={session.toggleFavourite}
                            onSkinTone={session.setSkinTone}
                            member={session.owner}
                            admin={session.auth.admin}
                        />
                    </div>
                </Reveal>
            </div>

            <div>
                <p className="mb-1.5 text-[12px] text-white/40">Comment</p>
                <textarea
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    onBlur={saveText}
                    maxLength={WATCH_LIMITS.text}
                    rows={2}
                    placeholder="Add a comment"
                    aria-label="Comment"
                    className={`${FIELD} w-full resize-y px-3 py-2 font-serif text-[16px]`}
                />
            </div>

            <div>
                <p className="mb-1.5 text-[12px] text-white/40">Time</p>
                <div className="flex flex-wrap items-center gap-0.5">
                    {[-5, -1, 1, 5].map((seconds) => (
                        <button
                            key={seconds}
                            type="button"
                            className={STEP}
                            onClick={() => session.retime(cue, cue.t + seconds, false)}
                        >
                            {seconds > 0 ? `+${seconds}s` : `−${-seconds}s`}
                        </button>
                    ))}
                    <button
                        type="button"
                        className={STEP}
                        onClick={() => session.retime(cue, session.now, false)}
                    >
                        Move to {formatTimecode(session.now)}
                    </button>
                </div>
                <form
                    className="mt-2 flex flex-wrap items-center gap-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (target === null) return;
                        session.retime(cue, target, ripple);
                        setTimeText('');
                    }}
                >
                    <input
                        value={timeText}
                        onChange={(event) => setTimeText(event.target.value)}
                        placeholder={formatTimecode(cue.t)}
                        aria-label="Exact time"
                        className={`${FIELD} h-9 w-28 px-3 text-sm tabular-nums`}
                    />
                    <label className="flex items-center gap-2 text-[13px] text-white/55">
                        <input
                            type="checkbox"
                            checked={ripple}
                            onChange={(event) => setRipple(event.target.checked)}
                            className="h-4 w-4 accent-white"
                        />
                        and the {later} after it
                    </label>
                    <button
                        type="submit"
                        disabled={target === null}
                        className={`${SECONDARY} h-9 px-4 text-[13px]`}
                    >
                        Retime
                    </button>
                </form>
            </div>

            <button
                type="button"
                onClick={() => session.removeCue(cue)}
                className="inline-flex items-center gap-1.5 text-[13px] text-red-300/90 hover:text-red-200"
            >
                <TrashIcon className="h-4 w-4" />
                Delete this reaction
            </button>
        </div>
    );
};

/**
 * Every reaction on the member's track, in film order, to jump to, retime,
 * reword or delete. "Retime" with the ripple box is how a stretch recorded with
 * the clock running ahead gets fixed in one go.
 */
const TimelineEditor = ({
    session,
    open,
    onClose,
    library,
    focusId,
}: TimelineEditorProps): JSX.Element => {
    const { cues, undo, redo } = session.draft.history;
    const [openId, setOpenId] = useState<string | null>(focusId);
    const listRef = useRef<HTMLOListElement>(null);

    useEffect(() => {
        if (!open) return;
        setOpenId(focusId);
        if (focusId) {
            window.setTimeout(
                () =>
                    listRef.current
                        ?.querySelector(`[data-cue="${focusId}"]`)
                        ?.scrollIntoView({ block: 'center' }),
                60
            );
        }
    }, [open, focusId]);

    return (
        <Sheet open={open} onClose={onClose} label="Your reactions">
            <div className="flex items-center justify-between px-5 pb-2">
                <p className="text-[17px] font-medium text-white">
                    Your reactions{' '}
                    <span className="ml-1 text-[14px] font-normal text-white/35">
                        {cues.length}
                    </span>
                </p>
                <div className="flex items-center">
                    <button
                        type="button"
                        onClick={session.undo}
                        disabled={undo.length === 0}
                        aria-label="Undo"
                        className={`${GHOST} h-9 w-9`}
                    >
                        <ArrowUturnLeftIcon className="h-[18px] w-[18px]" />
                    </button>
                    <button
                        type="button"
                        onClick={session.redo}
                        disabled={redo.length === 0}
                        aria-label="Redo"
                        className={`${GHOST} h-9 w-9`}
                    >
                        <ArrowUturnRightIcon className="h-[18px] w-[18px]" />
                    </button>
                </div>
            </div>
            <SheetBody>
                {cues.length === 0 ? (
                    <p className="py-12 text-center text-[14px] text-white/40">
                        Nothing yet. Tap React while the film plays, or pause at any moment and add
                        one there.
                    </p>
                ) : (
                    <ol ref={listRef}>
                        {cues.map((cue) => {
                            const isOpen = openId === cue.id;
                            const before =
                                session.draft.startMark !== null && cue.t < session.draft.startMark;
                            return (
                                <li
                                    key={cue.id}
                                    data-cue={cue.id}
                                    className="border-b border-white/[0.05] last:border-0"
                                >
                                    <div className="flex items-center gap-3 py-2.5">
                                        <button
                                            type="button"
                                            onClick={() => session.jumpTo(cue.t)}
                                            title="Go to this moment"
                                            className="w-16 flex-shrink-0 text-left text-[13px] tabular-nums text-white/40 hover:text-white"
                                        >
                                            {before ? 'pre-show' : formatTimecode(cue.t)}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setOpenId(isOpen ? null : cue.id)}
                                            aria-expanded={isOpen}
                                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                                        >
                                            <CueParts
                                                parts={cue.parts}
                                                count={cue.count}
                                                size="h-6 w-6"
                                                labelFor={(p) => partLabel(p, library)}
                                            />
                                            {cue.text && (
                                                <span className="truncate font-serif text-[15px] text-white/85">
                                                    {cue.text}
                                                </span>
                                            )}
                                            {cue.editedAt && (
                                                <span className="flex-shrink-0 text-[11px] text-white/30">
                                                    edited
                                                </span>
                                            )}
                                        </button>
                                    </div>
                                    <Reveal show={isOpen}>
                                        <CueEditor cue={cue} session={session} library={library} />
                                    </Reveal>
                                </li>
                            );
                        })}
                    </ol>
                )}
            </SheetBody>
        </Sheet>
    );
};

export default TimelineEditor;
