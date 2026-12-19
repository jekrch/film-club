import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
    ChevronLeftIcon,
    EllipsisHorizontalIcon,
    FlagIcon,
    QueueListIcon,
    TvIcon,
    WindowIcon,
} from '@heroicons/react/24/outline';
import { PauseIcon, PlayIcon } from '@heroicons/react/24/solid';
import { AnimatePresence, motion } from 'framer-motion';

import DensityScrubber from '../components/watch/DensityScrubber';
import PublishSheet from '../components/watch/PublishSheet';
import StartScreen from '../components/watch/StartScreen';
import StreamLinkSheet from '../components/watch/StreamLinkSheet';
import TimeEntry from '../components/watch/TimeEntry';
import TimelineEditor from '../components/watch/TimelineEditor';
import WatchFeed from '../components/watch/WatchFeed';
import WatchFloating from '../components/watch/WatchFloating';
import WatchSpotlight from '../components/watch/WatchSpotlight';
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
import { useFloatingWindow } from '../watch/useFloatingWindow';
import { minFilmDuration, overlayCuesFrom, overlayPart, useStreamLink } from '../watch/streamLink';
import { draftKey } from '../watch/draftStore';
import type { PreparedReaction } from '../watch/reactionUpload';
import type { CustomReaction } from '../types/watchAlong';
import { WATCH_LIMITS, isImagePart } from '../types/watchAlong';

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
    const location = useLocation();
    const navigate = useNavigate();
    const film = useWatchFilm(imdbId);
    const session = useWatchSession(imdbId, film.title);
    const { draft, now, playing, feed, prefs, canRecord, auth } = session;
    const library = useCustomReactions();
    const lock = useTabLock(draftKey(session.owner, imdbId));

    // A window floating over the film, for a member watching on the same computer.
    const floatingWindow = useFloatingWindow(
        film.title ? `Watch along: ${film.title}` : 'Watch along'
    );
    const { setFloating } = session;
    const isFloating = floatingWindow.floating !== null;
    useEffect(() => setFloating(isFloating), [setFloating, isFloating]);

    /** The 1–8 keys, and the react bar over a linked film: favourites first, then recents to fill. */
    const quick = useMemo(
        () => [...new Set([...prefs.favourites, ...prefs.recents])].slice(0, 8),
        [prefs.favourites, prefs.recents]
    );

    // A film playing in another tab, through the browser extension: its time
    // drives the clock, and the club's reactions go over its picture.
    const overlay = useMemo(
        () => ({
            cues: overlayCuesFrom(feed, library),
            quick: quick.map((part) => overlayPart(part, library)),
            favourites: prefs.favourites.map((part) => overlayPart(part, library)),
            recents: prefs.recents.map((part) => overlayPart(part, library)),
            library: library.map((reaction) => overlayPart(reaction.image, library)),
            skinTone: prefs.skinTone,
            canReact: canRecord && lock.owned,
            stampAt: prefs.stampAt,
        }),
        [
            feed,
            library,
            quick,
            prefs.favourites,
            prefs.recents,
            prefs.skinTone,
            canRecord,
            lock.owned,
            prefs.stampAt,
        ]
    );
    const { addCue } = session;
    const streamLink = useStreamLink(imdbId, overlay, session.followVideo, (reaction) => {
        // Only what the tray itself could send: emoji, or the club's own uploads.
        const parts = reaction.parts
            .filter((part) =>
                isImagePart(part)
                    ? library.some((custom) => custom.image === part)
                    : part.length > 0 && part.length <= 32
            )
            .slice(0, WATCH_LIMITS.parts);
        const text = reaction.text?.trim().slice(0, WATCH_LIMITS.text) || null;
        if (parts.length === 0 && !text) return;
        addCue({ t: reaction.t, parts, text });
    });
    const { setFollowing, setFilmSeek } = session;
    useEffect(() => setFollowing(streamLink.following), [setFollowing, streamLink.following]);
    // While linked, a jump anywhere on this page (a reaction's timecode, the
    // scrubber, Go to, a nudge) moves the film, and the clock follows it.
    useEffect(
        () => setFilmSeek(streamLink.following ? streamLink.seek : null),
        [setFilmSeek, streamLink.following, streamLink.seek]
    );
    // With no film linked, a tapped timecode (or a shared link to a moment)
    // can open the film there: its page in a new tab, through the extension,
    // moved to the time and linked once the film plays. Not for a member who
    // said they're watching a disc or in a cinema.
    const { setFilmOpener } = session;
    const { open: openStream } = streamLink;
    const watchUrl = film.watchUrl;
    const watchHost = useMemo(() => {
        try {
            return watchUrl ? new URL(watchUrl).hostname.replace(/^www\./, '') : null;
        } catch {
            return null;
        }
    }, [watchUrl]);
    const offPlayer = draft.source?.kind === 'disc' || draft.source?.kind === 'cinema';
    const canOpenFilm =
        streamLink.installed &&
        !streamLink.following &&
        watchUrl !== null &&
        lock.owned &&
        !offPlayer;
    /** The linked film's tab is lost: it can be opened again, in a new tab. */
    const canReopenFilm =
        streamLink.installed && streamLink.gone && watchUrl !== null && lock.owned && !offPlayer;
    const openFilmAt = useCallback(
        (t: number) => {
            if (watchUrl) openStream(watchUrl, t, minFilmDuration(film.runtime));
        },
        [watchUrl, openStream, film.runtime]
    );
    useEffect(
        () => setFilmOpener(canOpenFilm ? openFilmAt : null),
        [setFilmOpener, canOpenFilm, openFilmAt]
    );

    /** Play and pause: not while another tab holds the draft, or while the film's player has them. */
    const canMoveClock = lock.owned && !session.following;

    // --- Sheets --------------------------------------------------------------

    const [trayOpen, setTrayOpen] = useState(false);
    const [trayOpenedAt, setTrayOpenedAt] = useState(0);
    const [menuOpen, setMenuOpen] = useState(false);
    const [timeOpen, setTimeOpen] = useState(false);
    const [timelineOpen, setTimelineOpen] = useState(false);
    const [timelineFocus, setTimelineFocus] = useState<string | null>(null);
    const [publishOpen, setPublishOpen] = useState(false);
    const [streamOpen, setStreamOpen] = useState(false);
    const anySheet = trayOpen || menuOpen || timeOpen || timelineOpen || publishOpen || streamOpen;
    useSheetHistory(anySheet, () => {
        setStreamOpen(false);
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
    // A film still linked from before moves there too. With the extension and
    // no film linked, it offers to open the film there; tapped from the
    // reactions list (`state.openFilm`), it opens the film without asking.
    const atParam = search.get('at');
    const handledAt = useRef(false);
    const [atOffer, setAtOffer] = useState<number | null>(null);
    // Done with once the film is on its way or linked.
    if (atOffer !== null && (streamLink.opening || streamLink.following)) setAtOffer(null);
    /** The moment arrived at, until it's known whether a film is linked, or can be opened. */
    const [arrival, setArrival] = useState<{ t: number; open: boolean } | null>(null);
    useEffect(() => {
        if (handledAt.current || !atParam) return;
        handledAt.current = true;
        const parsed = parseTimeInput(atParam);
        if (!parsed) return;
        const t = resolveTimeInput(parsed, 0);
        const open = (location.state as { openFilm?: unknown } | null)?.openFilm === true;
        // Not again on a reload, or coming back to this entry: the hash
        // router's state outlives both.
        if (open) navigate(`${location.pathname}${location.search}`, { replace: true });
        setArrival({ t, open });
        // Only the clock, for now: the extension hasn't said yet whether the
        // film linked before is still there.
        if (draft.started) session.seekTo(t);
        else session.start(t, false);
        // Once, on arrival.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [atParam]);
    const { seekTo } = session;
    useEffect(() => {
        if (!arrival || !draft.started || !lock.owned) return;
        if (streamLink.following) {
            // Linked from before: wait for the film's first report, which
            // would otherwise put the clock back where the film is.
            if (!streamLink.last) return;
            seekTo(arrival.t);
        } else if (canOpenFilm) {
            if (arrival.open) openFilmAt(arrival.t);
            else setAtOffer(arrival.t);
        } else {
            // No extension (yet), or its film tab lost for less than a reload
            // takes: wait for it to settle.
            return;
        }
        setArrival(null);
    }, [
        arrival,
        draft.started,
        lock.owned,
        streamLink.following,
        streamLink.last,
        canOpenFilm,
        seekTo,
        openFilmAt,
    ]);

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

    // The clock doesn't need the screen on, so it stays on only if asked, or
    // while the club's reactions are playing to a phone set to one side: a
    // locked screen would spotlight nothing.
    const clubPlaying = prefs.spotlight && playing && feed.some((item) => !item.own);
    const keepAwake = prefs.keepAwake || clubPlaying;
    useEffect(() => {
        if (!keepAwake || !('wakeLock' in navigator)) return;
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
    }, [keepAwake]);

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
                    {streamLink.installed && draft.started && (
                        <button
                            type="button"
                            onClick={() => setStreamOpen(true)}
                            disabled={!lock.owned}
                            aria-label={
                                streamLink.following
                                    ? 'Following a streaming tab'
                                    : 'Follow a streaming tab'
                            }
                            aria-pressed={streamLink.following}
                            title="Follow a film playing in another tab"
                            className={`${GHOST} h-10 w-10 ${streamLink.following ? 'bg-white/[0.08] text-white' : ''}`}
                        >
                            <TvIcon className="h-5 w-5" />
                        </button>
                    )}
                    {floatingWindow.supported && draft.started && (
                        <button
                            type="button"
                            onClick={() =>
                                isFloating ? floatingWindow.close() : void floatingWindow.open()
                            }
                            disabled={!lock.owned}
                            aria-label={
                                isFloating
                                    ? 'Close the floating window'
                                    : 'Open in a floating window over the film'
                            }
                            aria-pressed={isFloating}
                            title={
                                isFloating
                                    ? 'Close the floating window'
                                    : 'Float over the film: a small window that stays on top of your streaming tab'
                            }
                            className={`${GHOST} h-10 w-10 ${isFloating ? 'bg-white/[0.08] text-white' : ''}`}
                        >
                            <WindowIcon className="h-5 w-5" />
                        </button>
                    )}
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
                {streamLink.installed &&
                    streamLink.link &&
                    !(streamLink.gone && streamLink.opening) &&
                    draft.started && (
                        <div className={BANNER} role="status">
                            <span>
                                {streamLink.gone
                                    ? 'Lost the film’s tab.'
                                    : `Following the film on ${streamLink.link.host || 'another tab'}.`}
                            </span>
                            <span className="flex gap-2">
                                {!streamLink.gone && (
                                    <button
                                        type="button"
                                        className={BANNER_BUTTON}
                                        onClick={streamLink.focus}
                                    >
                                        Show the film
                                    </button>
                                )}
                                {canReopenFilm && (
                                    <button
                                        type="button"
                                        className={BANNER_BUTTON}
                                        onClick={() => openFilmAt(now)}
                                    >
                                        Open the film
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className={BANNER_BUTTON}
                                    onClick={streamLink.unlink}
                                >
                                    Unlink
                                </button>
                            </span>
                        </div>
                    )}
                {atOffer !== null && canOpenFilm && !streamLink.opening && draft.started && (
                    <div className={BANNER} role="status">
                        <span>
                            Open the film at{' '}
                            <span className="tabular-nums text-white">
                                {formatTimecode(atOffer)}
                            </span>{' '}
                            on {watchHost}?
                        </span>
                        <span className="flex gap-2">
                            <button
                                type="button"
                                className={BANNER_BUTTON}
                                onClick={() => {
                                    openFilmAt(atOffer);
                                    setAtOffer(null);
                                }}
                            >
                                Open the film
                            </button>
                            <button
                                type="button"
                                className={BANNER_BUTTON}
                                onClick={() => setAtOffer(null)}
                            >
                                Not now
                            </button>
                        </span>
                    </div>
                )}
                {streamLink.opening && !streamLink.following && draft.started && (
                    <div className={BANNER} role="status">
                        <span>
                            Opening the film on {streamLink.opening.host}. Press play there and it
                            skips to{' '}
                            <span className="tabular-nums text-white">
                                {formatTimecode(streamLink.opening.t)}
                            </span>
                            .
                        </span>
                        <span className="flex gap-2">
                            <button
                                type="button"
                                className={BANNER_BUTTON}
                                onClick={streamLink.focus}
                            >
                                Show the film
                            </button>
                            <button
                                type="button"
                                className={BANNER_BUTTON}
                                onClick={streamLink.cancelOpen}
                            >
                                Cancel
                            </button>
                        </span>
                    </div>
                )}
                {streamLink.openProblem && (
                    <div className={BANNER} role="status">
                        <span>
                            {streamLink.openProblem === 'unsupported'
                                ? `The extension doesn’t work on ${watchHost ?? 'this film’s site'}, so it can’t open the film there.`
                                : 'The film’s tab couldn’t be opened.'}
                        </span>
                    </div>
                )}
                {streamLink.missedSeek && (
                    <div className={BANNER} role="status">
                        <span>
                            This site didn’t let the watch-along move the film. Skip to{' '}
                            <span className="tabular-nums text-white">
                                {formatTimecode(streamLink.missedSeek.t)}
                            </span>{' '}
                            in its player.
                        </span>
                        <button type="button" className={BANNER_BUTTON} onClick={streamLink.focus}>
                            Show the film
                        </button>
                    </div>
                )}
                {isFloating && (
                    <div className={BANNER} role="status">
                        <span>The watch-along is floating over your film.</span>
                        <button
                            type="button"
                            className={BANNER_BUTTON}
                            onClick={floatingWindow.close}
                        >
                            Bring it back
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
                        <StartScreen
                            film={film}
                            session={session}
                            computer={
                                canOpenFilm && watchHost
                                    ? {
                                          host: watchHost,
                                          // Paused at the start: the film's own
                                          // time takes over once it's linked.
                                          open: () => {
                                              session.start(0, false);
                                              openFilmAt(0);
                                          },
                                          follow: () => {
                                              session.start(0, false);
                                              setStreamOpen(true);
                                          },
                                      }
                                    : undefined
                            }
                        />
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
                            onSeek={session.jumpTo}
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
                                        disabled={!canMoveClock}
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

            {draft.started && (
                <WatchSpotlight
                    items={arrived}
                    library={library}
                    me={session.owner}
                    enabled={prefs.spotlight}
                    playing={playing}
                    now={now}
                    suppressed={anySheet}
                />
            )}

            {floatingWindow.floating && draft.started && (
                <WatchFloating
                    win={floatingWindow.floating}
                    session={session}
                    title={film.title}
                    library={library}
                    quick={quick}
                    owned={lock.owned}
                    filmDrivesClock={session.following}
                />
            )}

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
                stream={streamLink}
                onOpenStream={() => {
                    setMenuOpen(false);
                    setStreamOpen(true);
                }}
                onLeave={() => {
                    // Let the sheet's history entry come off first, or going
                    // back would only close the sheet.
                    setMenuOpen(false);
                    window.setTimeout(leave, 120);
                }}
            />
            <StreamLinkSheet
                open={streamOpen}
                onClose={() => setStreamOpen(false)}
                link={streamLink}
                now={now}
                filmHost={canOpenFilm || canReopenFilm ? watchHost : null}
                onOpenFilm={() => openFilmAt(now)}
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
