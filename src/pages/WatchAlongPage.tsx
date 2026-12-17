import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
    ChevronLeftIcon,
    EllipsisHorizontalIcon,
    FlagIcon,
    QueueListIcon,
} from '@heroicons/react/24/outline';
import { PauseIcon, PlayIcon } from '@heroicons/react/24/solid';
import { AnimatePresence, motion } from 'framer-motion';

import DensityScrubber from '../components/watch/DensityScrubber';
import PublishSheet from '../components/watch/PublishSheet';
import StartScreen from '../components/watch/StartScreen';
import TimeEntry from '../components/watch/TimeEntry';
import TimelineEditor from '../components/watch/TimelineEditor';
import WatchFeed from '../components/watch/WatchFeed';
import WatchMenu from '../components/watch/WatchMenu';
import WatchTray from '../components/watch/WatchTray';
import { CueParts, partLabel, useSheetHistory } from '../components/watch/primitives';
import { GHOST, GLASS, PRIMARY, SECONDARY } from '../components/watch/ui';
import { AddReactionGlyph } from '../components/responses/reactionGlyphs';
import { deleteCustomReaction, putCustomReaction } from '../api/clubApi';
import {
    forgetCustomReaction,
    rememberCustomReaction,
    rememberPreview,
    useCustomReactions,
} from '../api/watchAlongData';
import { formatTimecode, parseTimeInput, resolveTimeInput } from '../watch/clock';
import { arrivedCount } from '../watch/cues';
import { useTabLock } from '../watch/tabLock';
import { useWatchFilm } from '../watch/useWatchFilm';
import { useWatchSession } from '../watch/useWatchSession';
import { draftKey } from '../watch/draftStore';
import type { PreparedReaction } from '../watch/reactionUpload';
import type { CustomReaction } from '../types/watchAlong';

/** How long without a touch before the chrome dims, while the clock runs. */
const IDLE_MS = 5000;

/** How long a still stays behind the clock before the next fades in, in film seconds. */
const STILL_EVERY = 10 * 60;

/** The ⚑ chip under the clock shows this long into the film, while there's no mark. */
const START_PROMPT_SECONDS = 15 * 60;

const BANNER = `${GLASS} mx-4 mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-2xl px-4 py-2.5 text-[13px] text-white/80`;
const BANNER_BUTTON = `${SECONDARY} h-8 px-3 text-[13px]`;

const isTyping = (target: EventTarget | null): boolean =>
    target instanceof HTMLElement &&
    (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

/**
 * The watch-along screen: a black room with the time in the middle, the club's
 * reactions arriving under it, and everything else a tap away.
 */
const WatchAlongPage = (): JSX.Element => {
    const { imdbId = '' } = useParams();
    const [search] = useSearchParams();
    const navigate = useNavigate();
    const film = useWatchFilm(imdbId);
    const session = useWatchSession(imdbId, film.title);
    const { draft, now, playing, feed, prefs, canRecord, auth } = session;
    const library = useCustomReactions();
    const lock = useTabLock(draftKey(session.owner, imdbId));

    // --- Sheets --------------------------------------------------------------

    const [trayOpen, setTrayOpen] = useState(false);
    const [trayOpenedAt, setTrayOpenedAt] = useState(0);
    const [menuOpen, setMenuOpen] = useState(false);
    const [timeOpen, setTimeOpen] = useState(false);
    const [timelineOpen, setTimelineOpen] = useState(false);
    const [timelineFocus, setTimelineFocus] = useState<string | null>(null);
    const [publishOpen, setPublishOpen] = useState(false);
    const anySheet = trayOpen || menuOpen || timeOpen || timelineOpen || publishOpen;
    useSheetHistory(anySheet, () => {
        setTrayOpen(false);
        setMenuOpen(false);
        setTimeOpen(false);
        setTimelineOpen(false);
        setPublishOpen(false);
    });

    const openTray = useCallback(() => {
        setTrayOpenedAt(now);
        setTrayOpen(true);
    }, [now]);

    // A shared link to a moment: `/watch/tt…?at=1:02:13` opens there, stopped.
    const atParam = search.get('at');
    const handledAt = useRef(false);
    useEffect(() => {
        if (handledAt.current || !atParam) return;
        handledAt.current = true;
        const parsed = parseTimeInput(atParam);
        if (!parsed) return;
        const t = resolveTimeInput(parsed, 0);
        if (draft.started) session.seekTo(t);
        else session.start(t, false);
        // Once, on arrival.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [atParam]);

    // --- The room ------------------------------------------------------------

    useEffect(() => {
        // The page's own scrollbar (and its reserved gutter) would otherwise
        // stand beside the black screen on a desktop.
        const root = document.documentElement;
        const previous = [
            document.body.style.overflow,
            root.style.overflow,
            root.style.scrollbarGutter,
        ];
        document.body.style.overflow = 'hidden';
        root.style.overflow = 'hidden';
        root.style.scrollbarGutter = 'auto';
        return () => {
            [document.body.style.overflow, root.style.overflow, root.style.scrollbarGutter] =
                previous;
        };
    }, []);

    useEffect(() => {
        if (film.title) document.title = `Watch along: ${film.title} · Criterion Club`;
    }, [film.title]);

    const [lastInput, setLastInput] = useState(() => Date.now());
    const [idle, setIdle] = useState(false);
    useEffect(() => {
        const touch = () => {
            setLastInput(Date.now());
            setIdle(false);
        };
        window.addEventListener('pointerdown', touch);
        window.addEventListener('keydown', touch);
        window.addEventListener('mousemove', touch);
        return () => {
            window.removeEventListener('pointerdown', touch);
            window.removeEventListener('keydown', touch);
            window.removeEventListener('mousemove', touch);
        };
    }, []);
    useEffect(() => {
        if (!playing || anySheet) {
            setIdle(false);
            return;
        }
        const timer = window.setTimeout(
            () => setIdle(true),
            Math.max(0, IDLE_MS - (Date.now() - lastInput))
        );
        return () => window.clearTimeout(timer);
    }, [playing, anySheet, lastInput]);

    // The screen stays on only if asked; the clock doesn't need it.
    useEffect(() => {
        if (!prefs.keepAwake || !('wakeLock' in navigator)) return;
        let sentinel: { release: () => Promise<void> } | null = null;
        let cancelled = false;
        const acquire = () => {
            if (document.visibilityState !== 'visible') return;
            (
                navigator as Navigator & {
                    wakeLock: {
                        request: (type: 'screen') => Promise<{ release: () => Promise<void> }>;
                    };
                }
            ).wakeLock
                .request('screen')
                .then((lockSentinel) => {
                    if (cancelled) void lockSentinel.release();
                    else sentinel = lockSentinel;
                })
                .catch(() => undefined);
        };
        acquire();
        document.addEventListener('visibilitychange', acquire);
        return () => {
            cancelled = true;
            document.removeEventListener('visibilitychange', acquire);
            void sentinel?.release();
        };
    }, [prefs.keepAwake]);

    // --- Feed and timeline ---------------------------------------------------

    const arrived = useMemo(() => feed.slice(0, arrivedCount(feed, now)), [feed, now]);
    const lastAt = feed.length > 0 ? feed[feed.length - 1].at : 0;
    const duration = Math.max(
        film.runtime ? film.runtime + (draft.startMark ?? 0) + 5 * 60 : 0,
        lastAt + 60,
        now + 60,
        30 * 60
    );
    const still =
        film.stills.length > 0
            ? film.stills[Math.floor(now / STILL_EVERY) % film.stills.length]
            : null;

    // --- Undo toast ----------------------------------------------------------

    const [toast, setToast] = useState<{
        parts: string[];
        text: string | null;
        t: number;
        id: number;
    } | null>(null);
    useEffect(() => {
        if (!toast) return;
        const timer = window.setTimeout(() => setToast(null), 5000);
        return () => window.clearTimeout(timer);
    }, [toast]);
    const onAdded = useCallback(
        (parts: string[], text: string | null, t: number) =>
            setToast({ parts, text, t, id: Date.now() }),
        []
    );

    // --- Jump back chip -------------------------------------------------------

    const { jumpBack, clearJumpBack } = session;
    useEffect(() => {
        if (jumpBack === null) return;
        const timer = window.setTimeout(clearJumpBack, 8000);
        return () => window.clearTimeout(timer);
    }, [jumpBack, clearJumpBack]);

    // --- Custom reactions ----------------------------------------------------

    const { withToken } = auth;
    const onUpload = useCallback(
        async (prepared: PreparedReaction, label: string) => {
            const { reaction } = await withToken((token) =>
                putCustomReaction(token, {
                    contentType: prepared.contentType,
                    data: prepared.data,
                    label,
                })
            );
            rememberPreview(reaction.image, prepared.previewUrl);
            rememberCustomReaction(reaction);
        },
        [withToken]
    );
    const onRemoveCustom = useCallback(
        (reaction: CustomReaction) => {
            void withToken((token) => deleteCustomReaction(token, reaction.id))
                .then(() => forgetCustomReaction(reaction.id))
                .catch(() => undefined);
        },
        [withToken]
    );

    // --- Keyboard ------------------------------------------------------------

    /** The 1–8 keys: favourites first, then recents to fill. */
    const quick = useMemo(
        () => [...new Set([...prefs.favourites, ...prefs.recents])].slice(0, 8),
        [prefs.favourites, prefs.recents]
    );
    // Registered once, reading the latest handler from a ref. Re-registering on
    // every render would lose key presses: the idle listener's state update
    // re-renders between two listeners of the same event, and a listener
    // swapped out mid-dispatch never runs.
    const keyHandler = useRef<(event: KeyboardEvent) => void>(() => undefined);
    keyHandler.current = (event: KeyboardEvent) => {
        if (!draft.started || !lock.owned) return;
        if (anySheet || isTyping(event.target)) return;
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
        } else if (/^[1-8]$/.test(event.key) && canRecord) {
            const part = quick[Number(event.key) - 1];
            if (!part) return;
            session.addCue({ t: now, parts: [part], text: null });
            onAdded([part], null, now);
        } else if (event.key.toLowerCase() === 't' && canRecord) {
            event.preventDefault();
            openTray();
        } else if (event.key.toLowerCase() === 'g') {
            event.preventDefault();
            setTimeOpen(true);
        } else if (event.key.toLowerCase() === 'm') {
            session.setStartMark(now);
        }
    };
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => keyHandler.current(event);
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    // --- Leaving -------------------------------------------------------------

    const leave = useCallback(() => {
        if (window.history.length > 1) navigate(-1);
        else navigate(film.isClub ? `/films/${imdbId}` : '/log');
    }, [navigate, film.isClub, imdbId]);

    const backupLabel = (() => {
        if (!draft.started || !canRecord || draft.history.cues.length === 0) return null;
        switch (session.backup.status) {
            case 'saving':
                return 'Backing up…';
            case 'saved':
                return 'Backed up';
            case 'signed-out':
                return 'Backup paused · sign in';
            case 'error':
                return 'Backup will retry';
            default:
                return 'Saved here';
        }
    })();

    const chrome = `transition-opacity duration-700 ${idle ? 'opacity-20' : 'opacity-100'}`;
    const showStartChip =
        draft.started &&
        draft.startMark === null &&
        now < START_PROMPT_SECONDS &&
        !prefs.startHintDismissed &&
        lock.owned;

    // Portalled to the body: the page transition animates its wrapper with a
    // transform, which would otherwise make that wrapper, not the viewport,
    // what `fixed` is relative to.
    return createPortal(
        <div className="fixed inset-0 z-[100] flex flex-col overflow-hidden bg-black pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] font-sans text-white antialiased">
            {/* The film's still. Strong behind the title screen, like a poster
                in a dark foyer; once the clock starts it falls back to a glimmer
                so the room is dark for the film. Pure black turns it off then. */}
            {still && (draft.started ? !prefs.pureBlack : true) && (
                <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                    {/* The strength is on a wrapper: the fade-in ends at full
                        opacity, and on the image itself it would win. */}
                    <div
                        className={`h-full w-full transition-opacity duration-[1400ms] ease-out ${
                            draft.started ? 'opacity-[0.12]' : 'opacity-60'
                        }`}
                    >
                        <img
                            key={still}
                            src={still}
                            alt=""
                            className={`h-full w-full object-cover transition-[transform,filter] duration-[1400ms] ease-out ${
                                draft.started ? 'scale-105 blur-[1px]' : 'scale-100'
                            }`}
                            style={{ animation: 'watch-fade-in 1.2s ease-out both' }}
                        />
                    </div>
                    <div
                        className={`absolute inset-0 transition-opacity duration-[1400ms] ${draft.started ? 'opacity-0' : 'opacity-100'}`}
                        style={{
                            background:
                                'linear-gradient(to bottom, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.15) 22%, rgba(0,0,0,0.35) 45%, rgba(0,0,0,0.88) 68%, #000 86%)',
                        }}
                    />
                    <div
                        className={`absolute inset-0 transition-opacity duration-[1400ms] ${draft.started ? 'opacity-100' : 'opacity-0'}`}
                        style={{
                            background:
                                'radial-gradient(ellipse at 50% 35%, rgba(0,0,0,0.1) 0%, rgba(0,0,0,0.8) 65%, #000 100%)',
                        }}
                    />
                </div>
            )}

            <div className="relative mx-auto flex h-full w-full max-w-xl flex-col">
                <header className={`flex items-center gap-2 px-3 pt-2 ${chrome}`}>
                    <button
                        type="button"
                        onClick={leave}
                        aria-label="Leave the watch-along"
                        className={`${GHOST} h-10 w-10`}
                    >
                        <ChevronLeftIcon className="h-5 w-5" />
                    </button>
                    <div className="min-w-0 flex-1 text-center">
                        {draft.started && (
                            <p className="truncate text-[15px] font-medium text-white/85">
                                {film.title}
                            </p>
                        )}
                        {backupLabel && (
                            <p className="mt-0.5 text-[11px] text-white/35">{backupLabel}</p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => setMenuOpen(true)}
                        aria-label="Settings and your track"
                        className={`${GHOST} h-10 w-10`}
                    >
                        <EllipsisHorizontalIcon className="h-6 w-6" />
                    </button>
                </header>

                {!lock.owned && (
                    <div className={BANNER} role="status">
                        <span>This watch-along is open in another tab.</span>
                        <button
                            type="button"
                            className={BANNER_BUTTON}
                            onClick={() => {
                                session.reload();
                                lock.takeOver();
                            }}
                        >
                            Use it here
                        </button>
                    </div>
                )}
                {session.away && (
                    <div className={BANNER} role="status">
                        <span>You were away {session.away.minutes} min.</span>
                        <span className="flex gap-2">
                            <button
                                type="button"
                                className={BANNER_BUTTON}
                                onClick={() => session.answerAway(false)}
                            >
                                Still playing
                            </button>
                            <button
                                type="button"
                                className={BANNER_BUTTON}
                                onClick={() => session.answerAway(true)}
                            >
                                I paused at {formatTimecode(session.away.t)}
                            </button>
                        </span>
                    </div>
                )}
                {session.remoteOffer && (
                    <div className={BANNER} role="status">
                        <span>
                            A newer copy from another device has{' '}
                            {session.remoteOffer.history.cues.length} reactions.
                        </span>
                        <span className="flex gap-2">
                            <button
                                type="button"
                                className={BANNER_BUTTON}
                                onClick={session.acceptRemote}
                            >
                                Use it
                            </button>
                            <button
                                type="button"
                                className={BANNER_BUTTON}
                                onClick={session.dismissRemote}
                            >
                                Keep this
                            </button>
                        </span>
                    </div>
                )}
                {!session.stored && canRecord && (
                    <div className={BANNER} role="status">
                        <span>
                            This browser isn’t keeping a draft.{' '}
                            {session.canSync
                                ? 'It’s backed up every 30 seconds instead.'
                                : 'Sign in to back it up.'}
                        </span>
                    </div>
                )}

                {!draft.started ? (
                    <div className="watch-scroll flex min-h-0 flex-1 flex-col overflow-y-auto">
                        <StartScreen film={film} session={session} />
                    </div>
                ) : (
                    <>
                        <div className="flex flex-col items-center pt-8">
                            <button
                                type="button"
                                onClick={() => setTimeOpen(true)}
                                disabled={!lock.owned}
                                aria-label={`Time ${formatTimecode(now)}. Set the time`}
                                className={`rounded-3xl px-4 text-[64px] font-extralight leading-none tabular-nums tracking-[-0.04em] transition-[opacity,color] duration-700 sm:text-[84px] ${
                                    idle ? 'opacity-60' : 'opacity-100'
                                } ${playing ? 'text-white' : 'text-white/45'}`}
                            >
                                {formatTimecode(now)}
                            </button>
                            <div className={`mt-3 flex items-center gap-2 text-[12px] ${chrome}`}>
                                <span className="inline-flex items-center gap-1.5 text-white/50">
                                    <span
                                        className={`h-1.5 w-1.5 rounded-full ${
                                            playing
                                                ? canRecord
                                                    ? 'animate-pulse bg-red-500'
                                                    : 'bg-white/70'
                                                : 'bg-white/25'
                                        }`}
                                    />
                                    {playing ? (canRecord ? 'Recording' : 'Watching') : 'Paused'}
                                </span>
                                {draft.startMark !== null && (
                                    <span className="text-white/30">
                                        · film {formatTimecode(Math.max(0, now - draft.startMark))}
                                    </span>
                                )}
                            </div>
                            <AnimatePresence>
                                {showStartChip && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -4 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -4 }}
                                        className={`mt-3 flex items-center gap-1 ${chrome}`}
                                    >
                                        <button
                                            type="button"
                                            onClick={() => session.setStartMark(now)}
                                            className={`${SECONDARY} h-8 px-3 text-[12px]`}
                                            title="Mark where the film's first image appears, so copies with intros line up"
                                        >
                                            <FlagIcon className="h-3.5 w-3.5" />
                                            Film starts now
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                session.setPrefs((p) => ({
                                                    ...p,
                                                    startHintDismissed: true,
                                                }))
                                            }
                                            aria-label="Don't suggest this again"
                                            className={`${GHOST} h-8 w-8 text-[15px]`}
                                        >
                                            ×
                                        </button>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>

                        <WatchFeed
                            items={arrived}
                            viewerStart={draft.startMark}
                            library={library}
                            me={session.owner}
                            onSeek={session.seekTo}
                            onEditOwn={
                                canRecord
                                    ? (cue) => {
                                          setTimelineFocus(cue.id);
                                          setTimelineOpen(true);
                                      }
                                    : undefined
                            }
                            announce={prefs.announce}
                            dimmed={idle}
                        />

                        {feed.length === 0 && (
                            <p className="pointer-events-none absolute inset-x-0 top-[55%] px-10 text-center text-[14px] text-white/30">
                                {canRecord
                                    ? 'Your reactions, and the club’s, appear here.'
                                    : 'Nobody has watched along with this one yet.'}
                            </p>
                        )}

                        <div className={`relative ${chrome}`}>
                            {/* Transient things float just above the dock, over the
                                feed's faded foot, rather than pushing it up. */}
                            <div className="pointer-events-none absolute inset-x-0 bottom-full flex flex-col items-center gap-2 pb-1">
                                <AnimatePresence>
                                    {toast && (
                                        <motion.div
                                            key={toast.id}
                                            role="status"
                                            initial={{ opacity: 0, y: 10, scale: 0.96 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            exit={{ opacity: 0, y: 6, scale: 0.98 }}
                                            transition={{
                                                type: 'spring',
                                                stiffness: 420,
                                                damping: 30,
                                            }}
                                            className={`${GLASS} pointer-events-auto flex max-w-[calc(100vw-2rem)] items-center gap-3 rounded-full py-1.5 pl-3 pr-1.5 text-[14px] text-white shadow-2xl`}
                                        >
                                            <CueParts
                                                parts={toast.parts}
                                                size="h-5 w-5"
                                                labelFor={(p) => partLabel(p, library)}
                                            />
                                            {toast.text && (
                                                <span className="max-w-[10rem] truncate font-serif text-white/85">
                                                    “{toast.text}”
                                                </span>
                                            )}
                                            <span className="tabular-nums text-white/45">
                                                {formatTimecode(toast.t)}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    session.undo();
                                                    setToast(null);
                                                }}
                                                className="h-8 rounded-full bg-white/10 px-3 text-[13px] font-medium text-white hover:bg-white/15"
                                            >
                                                Undo
                                            </button>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                                <AnimatePresence>
                                    {jumpBack !== null && (
                                        <motion.div
                                            initial={{ opacity: 0, y: 6 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, y: 6 }}
                                            className="pointer-events-auto flex justify-center"
                                        >
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    session.seekTo(jumpBack);
                                                    clearJumpBack();
                                                }}
                                                className={`${GLASS} rounded-full px-3.5 py-1.5 text-[13px] text-white/85`}
                                            >
                                                ↩ Back to {formatTimecode(jumpBack)}
                                            </button>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                            <DensityScrubber
                                feed={feed}
                                duration={duration}
                                now={now}
                                startMark={draft.startMark}
                                onSeek={lock.owned ? session.seekTo : () => undefined}
                            />
                            <div className="flex items-center justify-between gap-3 px-4 pb-4 pt-3">
                                <div className={`${GLASS} flex items-center rounded-full p-1`}>
                                    <button
                                        type="button"
                                        onClick={() => session.nudge(-5)}
                                        disabled={!lock.owned}
                                        aria-label="Back 5 seconds"
                                        className={`${GHOST} h-10 w-10 text-[13px] tabular-nums`}
                                    >
                                        −5
                                    </button>
                                    <button
                                        type="button"
                                        onClick={session.togglePlay}
                                        disabled={!lock.owned}
                                        aria-label={playing ? 'Pause the clock' : 'Start the clock'}
                                        className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/15 disabled:opacity-30"
                                    >
                                        {playing ? (
                                            <PauseIcon className="h-[18px] w-[18px]" />
                                        ) : (
                                            <PlayIcon className="ml-0.5 h-[18px] w-[18px]" />
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => session.nudge(5)}
                                        disabled={!lock.owned}
                                        aria-label="Forward 5 seconds"
                                        className={`${GHOST} h-10 w-10 text-[13px] tabular-nums`}
                                    >
                                        +5
                                    </button>
                                </div>
                                {canRecord && (
                                    <button
                                        type="button"
                                        onClick={openTray}
                                        disabled={!lock.owned}
                                        className={`${PRIMARY} h-12 flex-1 text-[15px] shadow-[0_8px_30px_rgba(255,255,255,0.12)] sm:flex-none sm:px-8`}
                                    >
                                        <AddReactionGlyph className="h-5 w-5" />
                                        React
                                    </button>
                                )}
                                {canRecord ? (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setTimelineFocus(null);
                                            setTimelineOpen(true);
                                        }}
                                        aria-label="Your reactions"
                                        className={`${GLASS} relative flex h-12 w-12 items-center justify-center rounded-full text-white/80 transition-colors hover:text-white`}
                                    >
                                        <QueueListIcon className="h-5 w-5" />
                                        {draft.history.cues.length > 0 && (
                                            <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-white px-1.5 text-center text-[11px] font-medium leading-5 tabular-nums text-black">
                                                {draft.history.cues.length}
                                            </span>
                                        )}
                                    </button>
                                ) : (
                                    <span className="text-[12px] text-white/35">
                                        Watching with the club
                                    </span>
                                )}
                            </div>
                        </div>
                    </>
                )}
            </div>

            <WatchTray
                session={session}
                open={trayOpen}
                onClose={() => setTrayOpen(false)}
                openedAt={trayOpenedAt}
                library={library}
                onUpload={onUpload}
                onRemoveCustom={onRemoveCustom}
                onAdded={onAdded}
            />
            <TimeEntry
                open={timeOpen}
                onClose={() => setTimeOpen(false)}
                now={now}
                playing={playing}
                onSeek={session.seekTo}
                onSyncNow={session.syncTo}
                onNudge={session.nudge}
            />
            <TimelineEditor
                session={session}
                open={timelineOpen}
                onClose={() => setTimelineOpen(false)}
                library={library}
                focusId={timelineFocus}
            />
            <WatchMenu
                session={session}
                open={menuOpen}
                onClose={() => setMenuOpen(false)}
                onOpenTimeline={() => {
                    setMenuOpen(false);
                    setTimelineFocus(null);
                    setTimelineOpen(true);
                }}
                onOpenPublish={() => {
                    setMenuOpen(false);
                    setPublishOpen(true);
                }}
                onLeave={() => {
                    // Let the sheet's history entry come off first, or going
                    // back would only close the sheet.
                    setMenuOpen(false);
                    window.setTimeout(leave, 120);
                }}
            />
            <PublishSheet
                session={session}
                open={publishOpen}
                onClose={() => setPublishOpen(false)}
                onMarkStart={() => {
                    setPublishOpen(false);
                    setMenuOpen(true);
                }}
            />
        </div>,
        document.body
    );
};

export default WatchAlongPage;
