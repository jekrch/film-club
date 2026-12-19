import {
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type JSX,
} from 'react';
import { createPortal } from 'react-dom';
import { PauseIcon, PlayIcon } from '@heroicons/react/24/solid';

import { CueParts, FaceStack, PartGlyph, memberTint, partLabel } from './primitives';
import { FIELD, GHOST, PRIMARY, SECONDARY } from './ui';
import { clockTime, formatTimecode, parseTimeInput, resolveTimeInput } from '../../watch/clock';
import { arrivedCount, type FeedItem } from '../../watch/cues';
import type { WatchSession } from '../../watch/useWatchSession';
import type { CustomReaction } from '../../types/watchAlong';
import { WATCH_LIMITS } from '../../types/watchAlong';

interface WatchFloatingProps {
    /** The Document Picture-in-Picture window to draw into. */
    win: Window;
    session: WatchSession;
    title: string;
    library: CustomReaction[];
    /** The favourites and recents the 1–8 keys send. */
    quick: string[];
    /** False while another tab holds the draft. */
    owned: boolean;
    /** True while a linked film drives the clock: play and pause are the player's then. */
    filmDrivesClock: boolean;
}

/** How many of the latest lines the window keeps. */
const KEEP = 40;

/** More arrivals than this at once is a jump in time: no entrance. */
const FANFARE_LIMIT = 5;

/**
 * Elements here belong to the floating window's realm, so the opener's
 * `HTMLElement` doesn't recognise them: go by tag name.
 */
const isTyping = (target: EventTarget | null): boolean => {
    const tag = (target as { tagName?: string } | null)?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA';
};

const names = (members: string[], me: string | null): string =>
    members.map((member) => (member === me ? 'You' : member)).join(', ');

/**
 * The watch-along, small, in a window that floats over the film: the clock and
 * its controls, the club's reactions as they arrive, and a row of quick
 * reactions with a line to type into.
 *
 * It keeps its own time from the window's own timers. The tab that opened it is
 * usually hidden behind the film, and a hidden tab's timers and animation
 * frames are throttled or stopped, so nothing here leans on them: no
 * framer-motion, only CSS animation, which runs in this window.
 */
const WatchFloating = ({
    win,
    session,
    title,
    library,
    quick,
    owned,
    filmDrivesClock,
}: WatchFloatingProps): JSX.Element => {
    const { draft, feed, prefs, canRecord, playing } = session;
    const canMoveClock = owned && !filmDrivesClock;

    const [wall, setWall] = useState(() => Date.now());
    useEffect(() => {
        setWall(Date.now());
        if (!playing) return;
        const timer = win.setInterval(() => setWall(Date.now()), 250);
        return () => win.clearInterval(timer);
    }, [win, playing, draft.clock]);
    const now = clockTime(draft.clock, wall);
    const nowExact = () => clockTime(session.draft.clock, Date.now());

    const arrived = useMemo(() => feed.slice(0, arrivedCount(feed, now)), [feed, now]);
    const shown = arrived.slice(-KEEP);
    const lastKey = shown[shown.length - 1]?.key;

    // Lines that arrived since the last render get the entrance; the ones
    // already there when the window opened don't.
    const seen = useRef<Set<string> | null>(null);
    const fresh = useRef<Set<string>>(new Set());
    if (seen.current === null) {
        seen.current = new Set(arrived.map((item) => item.key));
    } else {
        const known = seen.current;
        const incoming = arrived.filter((item) => !known.has(item.key));
        if (incoming.length > 0) {
            fresh.current =
                incoming.length <= FANFARE_LIMIT
                    ? new Set(incoming.map((item) => item.key))
                    : new Set();
            incoming.forEach((item) => known.add(item.key));
        }
    }
    useEffect(() => {
        // A seek backwards takes lines away; replayed, they arrive again.
        const present = new Set(arrived.map((item) => item.key));
        seen.current?.forEach((key) => {
            if (!present.has(key)) seen.current?.delete(key);
        });
    }, [arrived]);

    const scroller = useRef<HTMLDivElement>(null);
    const [following, setFollowing] = useState(true);
    useLayoutEffect(() => {
        const el = scroller.current;
        if (el && following) el.scrollTop = el.scrollHeight;
    }, [lastKey, following, shown.length]);

    // --- Setting the time ------------------------------------------------------

    const [timeOpen, setTimeOpen] = useState(false);
    const [timeText, setTimeText] = useState('');
    const parsedTime = parseTimeInput(timeText);
    const timeInput = useRef<HTMLInputElement>(null);
    useEffect(() => {
        if (timeOpen) timeInput.current?.focus();
    }, [timeOpen]);
    const closeTime = () => {
        setTimeOpen(false);
        setTimeText('');
    };

    // --- Reacting --------------------------------------------------------------

    const [text, setText] = useState('');
    /** When the member started typing, for "time it when I start". */
    const typingSince = useRef<number | null>(null);
    const [sent, setSent] = useState<{ id: number; label: string } | null>(null);
    useEffect(() => {
        if (!sent) return;
        const timer = win.setTimeout(() => setSent(null), 5000);
        return () => win.clearTimeout(timer);
    }, [win, sent]);

    const react = (parts: string[], words: string | null, t = nowExact()) => {
        if (!canRecord || !owned || (parts.length === 0 && !words)) return;
        session.addCue({ t, parts, text: words });
        setSent({ id: Date.now(), label: formatTimecode(t) });
    };

    const sendText = () => {
        const words = text.trim().slice(0, WATCH_LIMITS.text);
        if (!words) return;
        const at =
            prefs.stampAt === 'open' && typingSince.current !== null
                ? typingSince.current
                : nowExact();
        react([], words, at);
        setText('');
        typingSince.current = null;
    };

    // --- Keys --------------------------------------------------------------------

    const keyHandler = useRef<(event: KeyboardEvent) => void>(() => undefined);
    keyHandler.current = (event: KeyboardEvent) => {
        if (!owned || isTyping(event.target)) return;
        const mod = event.metaKey || event.ctrlKey;
        if (mod && event.key.toLowerCase() === 'z') {
            event.preventDefault();
            if (event.shiftKey) session.redo();
            else session.undo();
            return;
        }
        if (mod || event.altKey) return;
        if (event.key === ' ') {
            event.preventDefault();
            session.togglePlay();
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            const step = event.shiftKey ? 1 : 5;
            session.nudge(event.key === 'ArrowLeft' ? -step : step);
        } else if (/^[1-8]$/.test(event.key)) {
            const part = quick[Number(event.key) - 1];
            if (part) react([part], null);
        } else if (event.key.toLowerCase() === 'g') {
            event.preventDefault();
            setTimeOpen(true);
        }
    };
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => keyHandler.current(event);
        win.addEventListener('keydown', onKey);
        return () => win.removeEventListener('keydown', onKey);
    }, [win]);

    const labelFor = (part: string) => partLabel(part, library);
    const reduceMotion = win.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const row = (item: FeedItem): JSX.Element => {
        const isFresh = fresh.current.has(item.key);
        const before = draft.startMark !== null && item.at < draft.startMark;
        return (
            <li
                key={item.key}
                className="flex items-start gap-2.5 rounded-xl px-2 py-1.5"
                style={
                    isFresh
                        ? ({
                              '--tint': memberTint(item.members[0]),
                              animation: `${
                                  reduceMotion
                                      ? 'watch-fade-in 300ms ease-out both'
                                      : 'watch-cue-in 420ms cubic-bezier(0.22, 1, 0.36, 1) both'
                              }, watch-float-glow 2.6s ease-out both`,
                          } as CSSProperties)
                        : undefined
                }
            >
                <FaceStack
                    members={item.members}
                    max={2}
                    size="h-6 w-6"
                    ring="ring-1 ring-offset-1 ring-offset-black"
                    overlap="-ml-2"
                />
                <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5 text-[11px] text-white/40">
                        <span className="truncate text-white/60">
                            {names(item.members, session.owner)}
                        </span>
                        <button
                            type="button"
                            onClick={() => owned && session.jumpTo(item.at)}
                            className="tabular-nums hover:text-white/70"
                            title="Go to this moment"
                        >
                            {before ? 'before the film' : formatTimecode(item.at)}
                        </button>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <CueParts
                            parts={item.cue.parts}
                            count={item.cue.count}
                            size="h-6 w-6"
                            labelFor={labelFor}
                        />
                        {item.cue.text && (
                            <span className="font-serif text-[14px] leading-snug text-white/90">
                                {item.cue.text}
                            </span>
                        )}
                    </div>
                </div>
            </li>
        );
    };

    return createPortal(
        <div className="flex h-[100dvh] flex-col overflow-hidden bg-black font-sans text-white antialiased">
            <header className="flex items-center gap-2 border-b border-white/[0.06] px-3 pb-2 pt-2.5">
                <button
                    type="button"
                    onClick={() => setTimeOpen((open) => !open)}
                    disabled={!owned}
                    aria-label={`Time ${formatTimecode(now)}. Set the time`}
                    title="Set the time (G)"
                    className={`min-w-0 rounded-lg text-left disabled:opacity-60 ${
                        playing ? 'text-white' : 'text-white/45'
                    }`}
                >
                    <span className="block text-[28px] font-extralight leading-none tabular-nums tracking-[-0.03em]">
                        {formatTimecode(now)}
                    </span>
                    <span className="mt-1 flex items-center gap-1.5 text-[11px] text-white/45">
                        <span
                            className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${
                                playing
                                    ? canRecord
                                        ? 'animate-pulse bg-red-500'
                                        : 'bg-white/70'
                                    : 'bg-white/25'
                            }`}
                        />
                        <span className="truncate">{title}</span>
                    </span>
                </button>
                <div className="ml-auto flex flex-shrink-0 items-center rounded-full bg-white/[0.05] p-0.5">
                    <button
                        type="button"
                        onClick={() => session.nudge(-5)}
                        disabled={!owned}
                        aria-label="Back 5 seconds"
                        className={`${GHOST} h-8 w-8 text-[12px] tabular-nums`}
                    >
                        −5
                    </button>
                    <button
                        type="button"
                        onClick={session.togglePlay}
                        disabled={!canMoveClock}
                        aria-label={playing ? 'Pause the clock' : 'Start the clock'}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/15 disabled:opacity-30"
                    >
                        {playing ? (
                            <PauseIcon className="h-4 w-4" />
                        ) : (
                            <PlayIcon className="ml-0.5 h-4 w-4" />
                        )}
                    </button>
                    <button
                        type="button"
                        onClick={() => session.nudge(5)}
                        disabled={!owned}
                        aria-label="Forward 5 seconds"
                        className={`${GHOST} h-8 w-8 text-[12px] tabular-nums`}
                    >
                        +5
                    </button>
                </div>
            </header>

            {timeOpen && (
                <form
                    className="flex items-center gap-1.5 border-b border-white/[0.06] px-3 py-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (!parsedTime) return;
                        session.seekTo(resolveTimeInput(parsedTime, nowExact()));
                        closeTime();
                    }}
                >
                    <input
                        ref={timeInput}
                        value={timeText}
                        onChange={(event) => setTimeText(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === 'Escape') closeTime();
                        }}
                        placeholder="1:02:13"
                        aria-label="What the player shows"
                        inputMode="numeric"
                        className={`${FIELD} h-8 min-w-0 flex-1 px-2.5 text-[14px] tabular-nums`}
                    />
                    <button
                        type="submit"
                        disabled={!parsedTime}
                        className={`${SECONDARY} h-8 px-3 text-[13px]`}
                    >
                        Go
                    </button>
                    <button
                        type="button"
                        disabled={!parsedTime}
                        onClick={() => {
                            if (!parsedTime) return;
                            session.syncTo(resolveTimeInput(parsedTime, nowExact()));
                            closeTime();
                        }}
                        title="Press the moment the player shows this time"
                        className={`${PRIMARY} h-8 px-3 text-[13px]`}
                    >
                        Now
                    </button>
                </form>
            )}

            {!owned && (
                <p className="border-b border-white/[0.06] px-3 py-2 text-[12px] text-white/55">
                    This watch-along is open in another tab.
                </p>
            )}

            <div className="relative min-h-0 flex-1">
                <div
                    ref={scroller}
                    onScroll={() => {
                        const el = scroller.current;
                        if (el) setFollowing(el.scrollHeight - el.scrollTop - el.clientHeight < 48);
                    }}
                    className="h-full overflow-y-auto overscroll-contain px-1.5 [mask-image:linear-gradient(to_bottom,transparent,black_12%)] [scrollbar-width:none]"
                >
                    <ol
                        className="flex min-h-full flex-col justify-end gap-1 pb-2 pt-8"
                        aria-live={prefs.announce ? 'polite' : undefined}
                    >
                        {shown.map(row)}
                    </ol>
                </div>
                {shown.length === 0 && (
                    <p className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center text-[13px] text-white/30">
                        {feed.length === 0
                            ? canRecord
                                ? 'Your reactions, and the club’s, appear here.'
                                : 'Nobody has watched along with this one yet.'
                            : 'The club’s reactions arrive here as the film plays.'}
                    </p>
                )}
                {!following && (
                    <button
                        type="button"
                        onClick={() => setFollowing(true)}
                        className={`${SECONDARY} absolute bottom-2 left-1/2 h-7 -translate-x-1/2 px-3 text-[12px]`}
                    >
                        Latest
                    </button>
                )}
            </div>

            {canRecord && (
                <footer className="border-t border-white/[0.06] px-2 pb-2 pt-1.5">
                    {sent && (
                        <div
                            key={sent.id}
                            role="status"
                            className="flex items-center justify-between px-1.5 pb-1 text-[12px] text-white/50"
                            style={{ animation: 'watch-fade-in 200ms ease-out both' }}
                        >
                            <span className="tabular-nums">Sent at {sent.label}</span>
                            <button
                                type="button"
                                onClick={() => {
                                    session.undo();
                                    setSent(null);
                                }}
                                className="rounded-full px-2 py-0.5 font-medium text-white/80 hover:bg-white/10"
                            >
                                Undo
                            </button>
                        </div>
                    )}
                    {quick.length > 0 && (
                        <div className="flex items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
                            {quick.map((part, i) => (
                                <button
                                    key={part}
                                    type="button"
                                    disabled={!owned}
                                    onClick={() => react([part], null)}
                                    aria-label={`Send ${labelFor(part)}`}
                                    title={`${labelFor(part)} (${i + 1})`}
                                    className="flex-shrink-0 rounded-lg p-1 transition-transform hover:bg-white/[0.08] active:scale-90 disabled:opacity-30"
                                >
                                    <PartGlyph part={part} className="h-7 w-7" />
                                </button>
                            ))}
                        </div>
                    )}
                    <form
                        className="mt-1 flex items-center gap-1.5"
                        onSubmit={(event) => {
                            event.preventDefault();
                            sendText();
                        }}
                    >
                        <input
                            value={text}
                            onChange={(event) => {
                                if (!text && event.target.value) typingSince.current = nowExact();
                                if (!event.target.value) typingSince.current = null;
                                setText(event.target.value);
                            }}
                            onKeyDown={(event) => {
                                if (event.key === 'Escape') {
                                    setText('');
                                    typingSince.current = null;
                                    event.currentTarget.blur();
                                }
                            }}
                            disabled={!owned}
                            maxLength={WATCH_LIMITS.text}
                            placeholder="Add a comment"
                            aria-label="Add a comment"
                            className={`${FIELD} h-9 min-w-0 flex-1 rounded-full border-transparent bg-white/[0.06] px-3.5 font-serif text-[14px]`}
                        />
                        <button
                            type="submit"
                            disabled={!owned || !text.trim()}
                            className={`${PRIMARY} h-9 px-4 text-[13px]`}
                        >
                            Send
                        </button>
                    </form>
                </footer>
            )}
        </div>,
        win.document.body
    );
};

export default WatchFloating;
