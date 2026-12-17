/**
 * Everything the watch-along screen keeps track of: the member's draft (clock,
 * cues, start mark), the club's published tracks, and the backup and publish
 * round trips. The page draws; this decides.
 *
 * Recording never depends on being signed in. A sign-in can lapse partway
 * through a long film, so the draft belongs to whoever last recorded on this
 * device (`lastMember`) until someone else signs in, and only backup and
 * publish wait for a session.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useClubAuth } from '../auth/GoogleAuth';
import {
    ClubApiError,
    beaconWatchDraft,
    deleteWatchAlong,
    deleteWatchDraft,
    getWatchDraft,
    getWatchPrefs,
    putWatchAlong,
    putWatchDraft,
    putWatchPrefs,
} from '../api/clubApi';
import {
    fetchTrack,
    rememberPublished,
    rememberUnpublished,
    resetWatchAlongData,
    useWatchAlongIndex,
} from '../api/watchAlongData';
import type { TrackSource, WatchCue, WatchTrack } from '../types/watchAlong';
import { STOPPED, clockTime, isPlaying, nudge as nudgeClock, pause, play, seek } from './clock';
import {
    addCueOp,
    buildFeed,
    editCueOp,
    perform,
    redo as redoHistory,
    retimeOp,
    undo as undoHistory,
    type CueDraft,
    type CueOp,
} from './cues';
import {
    deleteDraft,
    draftFromTrack,
    draftKey,
    lastMember,
    loadDraft,
    loadPrefs,
    newDraft,
    parseDraft,
    rememberMember,
    saveDraft,
    savePrefs,
    setActiveSession,
    storageAvailable,
    toggleFavourite as toggleFavouriteIn,
    withRecents,
    type WatchDraft,
    type WatchPrefs,
} from './draftStore';

/** How often a changed draft is backed up, and how often when this browser keeps no draft. */
const BACKUP_EVERY_MS = 2 * 60 * 1000;
const BACKUP_EVERY_UNSTORED_MS = 30 * 1000;

/** Away longer than this while the clock ran, and the screen asks whether the film did too. */
const AWAY_PROMPT_MS = 3 * 60 * 1000;

/** A jump bigger than this offers a way back. */
const JUMP_BACK_THRESHOLD = 5;

export type BackupStatus = 'idle' | 'saving' | 'saved' | 'signed-out' | 'unavailable' | 'error';

export interface AwayPrompt {
    minutes: number;
    /** The player time when they left. */
    t: number;
}

const isFresh = (draft: WatchDraft): boolean =>
    !draft.started && draft.history.cues.length === 0 && draft.basePublishedAt === null;

const sameCues = (a: WatchCue[], b: WatchCue[]): boolean => JSON.stringify(a) === JSON.stringify(b);

export function useWatchSession(imdbID: string, title: string) {
    const auth = useClubAuth();
    const signedInMember = auth.status === 'signed-in' ? auth.member : null;
    const [fallbackMember] = useState(lastMember);
    /** Whose draft this is: the signed-in member, or whoever last recorded here. */
    const owner = signedInMember ?? (auth.configured ? fallbackMember : null);

    useEffect(() => {
        if (signedInMember) rememberMember(signedInMember);
    }, [signedInMember]);

    // --- The draft ---------------------------------------------------------

    const key = draftKey(owner, imdbID);
    const [state, setState] = useState(() => ({
        key,
        draft: loadDraft(owner, imdbID) ?? newDraft(owner, imdbID, title),
    }));
    // A different member signing in, or a different film: their own draft.
    if (state.key !== key) {
        setState({ key, draft: loadDraft(owner, imdbID) ?? newDraft(owner, imdbID, title) });
    }
    const draft = state.draft;
    const draftRef = useRef(draft);
    draftRef.current = draft;

    const [stored, setStored] = useState(storageAvailable);
    const loadedRef = useRef<WatchDraft | null>(draft);

    /** Saves after every change; the first render's draft is what was loaded, so it isn't. */
    useEffect(() => {
        if (loadedRef.current === draft) return;
        loadedRef.current = null;
        setStored(saveDraft(draft));
    }, [draft]);

    /** Re-reads the stored draft, for a tab taking over from another. */
    const reload = useCallback(() => {
        setState((previous) => {
            const fresh = loadDraft(owner, imdbID);
            loadedRef.current = fresh;
            return fresh ? { ...previous, draft: fresh } : previous;
        });
        setWall(Date.now());
    }, [owner, imdbID]);

    const update = useCallback((change: (current: WatchDraft) => WatchDraft) => {
        setState((previous) => ({
            ...previous,
            draft: { ...change(previous.draft), updatedAt: new Date().toISOString() },
        }));
    }, []);

    useEffect(() => {
        if (title && draft.title !== title) update((d) => ({ ...d, title }));
    }, [title, draft.title, update]);

    // --- Preferences -------------------------------------------------------

    const [prefs, setPrefs] = useState<WatchPrefs>(loadPrefs);
    useEffect(() => savePrefs(prefs), [prefs]);

    // --- The clock ---------------------------------------------------------

    const [wall, setWall] = useState(() => Date.now());
    const playing = isPlaying(draft.clock);
    const now = clockTime(draft.clock, wall);

    useEffect(() => {
        if (!playing) return;
        const timer = window.setInterval(() => {
            if (document.visibilityState === 'visible') setWall(Date.now());
        }, 250);
        return () => window.clearInterval(timer);
    }, [playing]);

    const [jumpBack, setJumpBack] = useState<number | null>(null);

    const setClock = useCallback(
        (change: (clock: WatchDraft['clock'], wall: number) => WatchDraft['clock']) => {
            const at = Date.now();
            setWall(at);
            update((d) => ({ ...d, clock: change(d.clock, at) }));
        },
        [update]
    );

    const seekTo = useCallback(
        (t: number) => {
            const current = clockTime(draftRef.current.clock, Date.now());
            if (Math.abs(t - current) > JUMP_BACK_THRESHOLD) setJumpBack(current);
            setClock((clock, at) => seek(clock, t, at));
        },
        [setClock]
    );

    /** Jumps to a time and starts the clock in the same instant: "sync on tap". */
    const syncTo = useCallback(
        (t: number) => setClock((clock, at) => play(seek(clock, t, at), at)),
        [setClock]
    );

    const nudge = useCallback(
        (seconds: number) => setClock((clock, at) => nudgeClock(clock, seconds, at)),
        [setClock]
    );

    const togglePlay = useCallback(
        () => setClock((clock, at) => (isPlaying(clock) ? pause(clock, at) : play(clock, at))),
        [setClock]
    );

    const start = useCallback(
        (at = 0, running = true) => {
            const moment = Date.now();
            setWall(moment);
            update((d) => {
                const placed = seek(STOPPED, at, moment);
                return { ...d, started: true, clock: running ? play(placed, moment) : placed };
            });
            setActiveSession({ imdbID, member: owner });
        },
        [update, imdbID, owner]
    );

    const endSession = useCallback(() => {
        setClock((clock, at) => pause(clock, at));
        setActiveSession(null);
    }, [setClock]);

    // --- Coming back after being away -------------------------------------

    const [away, setAway] = useState<AwayPrompt | null>(null);
    const hiddenRef = useRef<{ wall: number; t: number } | null>(null);
    const beaconRef = useRef<() => void>(() => undefined);

    useEffect(() => {
        const onVisibility = () => {
            const at = Date.now();
            if (document.visibilityState === 'hidden') {
                hiddenRef.current = { wall: at, t: clockTime(draftRef.current.clock, at) };
                beaconRef.current();
                return;
            }
            setWall(at);
            const hidden = hiddenRef.current;
            hiddenRef.current = null;
            if (hidden && isPlaying(draftRef.current.clock) && at - hidden.wall > AWAY_PROMPT_MS) {
                setAway({ minutes: Math.round((at - hidden.wall) / 60_000), t: hidden.t });
            }
        };
        document.addEventListener('visibilitychange', onVisibility);
        return () => document.removeEventListener('visibilitychange', onVisibility);
    }, []);

    const answerAway = useCallback(
        (pausedThen: boolean) => {
            if (pausedThen && away) {
                const t = away.t;
                setClock((clock, at) => pause(seek(clock, t, at), at));
            }
            setAway(null);
        },
        [away, setClock]
    );

    // --- Cues --------------------------------------------------------------

    const canRecord = owner !== null;

    const performOp = useCallback(
        (op: CueOp) => update((d) => ({ ...d, history: perform(d.history, op) })),
        [update]
    );

    const addCue = useCallback(
        (cue: CueDraft) => {
            if (!canRecord) return;
            update((d) => ({
                ...d,
                history: perform(
                    d.history,
                    addCueOp(d.history.cues, cue, new Date().toISOString())
                ),
            }));
            if (cue.parts.length > 0) {
                setPrefs((p) => ({ ...p, recents: withRecents(p.recents, cue.parts) }));
            }
        },
        [canRecord, update]
    );

    const editCue = useCallback(
        (cue: WatchCue, changes: Partial<WatchCue>) =>
            performOp(editCueOp(cue, changes, new Date().toISOString())),
        [performOp]
    );

    const removeCue = useCallback(
        (cue: WatchCue) => performOp({ type: 'remove', cue }),
        [performOp]
    );

    const retime = useCallback(
        (cue: WatchCue, t: number, ripple: boolean) =>
            update((d) => ({
                ...d,
                history: perform(d.history, retimeOp(d.history.cues, cue, t, ripple)),
            })),
        [update]
    );

    const undo = useCallback(
        () => update((d) => ({ ...d, history: undoHistory(d.history) })),
        [update]
    );
    const redo = useCallback(
        () => update((d) => ({ ...d, history: redoHistory(d.history) })),
        [update]
    );

    // --- Track settings ----------------------------------------------------

    const setStartMark = useCallback(
        (t: number | null) => update((d) => ({ ...d, startMark: t })),
        [update]
    );
    const setSource = useCallback(
        (source: TrackSource) => {
            update((d) => ({ ...d, source }));
            setPrefs((p) => ({ ...p, source }));
        },
        [update]
    );
    const setNote = useCallback((note: string | null) => update((d) => ({ ...d, note })), [update]);
    const setOffset = useCallback(
        (member: string, seconds: number) =>
            update((d) => ({ ...d, offsets: { ...d.offsets, [member]: seconds } })),
        [update]
    );
    const toggleHidden = useCallback(
        (member: string) =>
            update((d) => ({
                ...d,
                hidden: d.hidden.includes(member)
                    ? d.hidden.filter((name) => name !== member)
                    : [...d.hidden, member],
            })),
        [update]
    );

    useEffect(() => {
        if (isFresh(draft) && draft.source !== prefs.source)
            update((d) => ({ ...d, source: prefs.source }));
        // Only for a brand-new draft, once.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    /** Stars a reaction, or takes the star off. */
    const toggleFavourite = useCallback((part: string) => {
        setPrefs((p) => ({
            ...p,
            favourites: toggleFavouriteIn(p.favourites, part),
            pickerChangedAt: Date.now(),
        }));
    }, []);

    const setSkinTone = useCallback((skinTone: number) => {
        setPrefs((p) => ({ ...p, skinTone, pickerChangedAt: Date.now() }));
    }, []);

    // --- The member's published track ------------------------------------

    const [published, setPublished] = useState<WatchTrack | null>(null);
    useEffect(() => {
        if (!owner) {
            setPublished(null);
            return;
        }
        let live = true;
        void fetchTrack(imdbID, owner).then((track) => {
            if (!live) return;
            setPublished(track);
            // Opening a film they've published, with nothing local: pick it up.
            if (track && isFresh(draftRef.current)) {
                setState((previous) => ({ ...previous, draft: draftFromTrack(track, title) }));
            }
        });
        return () => {
            live = false;
        };
        // `title` only names a draft made from it.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [imdbID, owner]);

    const unpublishedChanges = useMemo(() => {
        if (draft.history.cues.length === 0) return false;
        if (!published) return true;
        return (
            !sameCues(published.cues, draft.history.cues) ||
            published.startMark !== draft.startMark ||
            published.note !== draft.note ||
            JSON.stringify(published.source) !== JSON.stringify(draft.source)
        );
    }, [published, draft.history.cues, draft.startMark, draft.note, draft.source]);

    // --- The club's tracks -------------------------------------------------

    const index = useWatchAlongIndex();
    const entries = useMemo(
        () => (index?.[imdbID] ?? []).filter((entry) => entry.member !== owner),
        [index, imdbID, owner]
    );
    const entriesKey = entries.map((entry) => `${entry.member}@${entry.updatedAt}`).join('|');
    const [tracks, setTracks] = useState<WatchTrack[]>([]);
    useEffect(() => {
        let live = true;
        void Promise.all(entries.map((entry) => fetchTrack(imdbID, entry.member))).then((found) => {
            if (live) setTracks(found.filter((track): track is WatchTrack => track !== null));
        });
        return () => {
            live = false;
        };
        // `entriesKey` stands for `entries`.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [imdbID, entriesKey]);

    const refreshClub = useCallback(() => resetWatchAlongData(), []);

    const feed = useMemo(
        () =>
            buildFeed(
                owner ? { member: owner, cues: draft.history.cues } : null,
                prefs.showClub
                    ? tracks
                          .filter((track) => !draft.hidden.includes(track.member))
                          .map((track) => ({
                              track,
                              alignment: {
                                  trackStart: track.startMark,
                                  viewerStart: draft.startMark,
                                  offset: draft.offsets[track.member] ?? 0,
                              },
                          }))
                    : []
            ),
        [
            owner,
            draft.history.cues,
            prefs.showClub,
            tracks,
            draft.hidden,
            draft.startMark,
            draft.offsets,
        ]
    );

    // --- Backup ------------------------------------------------------------

    const canSync = auth.configured && signedInMember !== null && signedInMember === owner;
    const [backup, setBackup] = useState<{ status: BackupStatus; at: number | null }>({
        status: 'idle',
        at: null,
    });
    const backedUpRef = useRef<string | null>(null);
    const lastTryRef = useRef(0);
    const unavailableRef = useRef(false);
    const { withToken } = auth;

    useEffect(() => {
        if (!canSync) {
            setBackup((b) => ({ ...b, status: auth.configured && owner ? 'signed-out' : 'idle' }));
            return;
        }
        if (unavailableRef.current) return;
        setBackup((b) => (b.status === 'signed-out' ? { ...b, status: 'idle' } : b));

        const tick = () => {
            const current = draftRef.current;
            if (current.history.cues.length === 0 || backedUpRef.current === current.updatedAt)
                return;
            const every = stored ? BACKUP_EVERY_MS : BACKUP_EVERY_UNSTORED_MS;
            if (Date.now() - lastTryRef.current < every) return;
            lastTryRef.current = Date.now();
            setBackup((b) => ({ ...b, status: 'saving' }));
            withToken((token) => putWatchDraft(token, imdbID, current))
                .then(() => {
                    backedUpRef.current = current.updatedAt;
                    setBackup({ status: 'saved', at: Date.now() });
                })
                .catch((error: unknown) => {
                    if (error instanceof ClubApiError && error.status === 503) {
                        unavailableRef.current = true;
                        setBackup({ status: 'unavailable', at: null });
                    } else {
                        setBackup((b) => ({ ...b, status: 'error' }));
                    }
                });
        };

        // The first change backs up soon rather than after a full interval.
        lastTryRef.current = Math.min(lastTryRef.current, Date.now() - BACKUP_EVERY_MS + 15_000);
        const timer = window.setInterval(tick, 5_000);
        return () => window.clearInterval(timer);
    }, [canSync, stored, imdbID, withToken, auth.configured, owner]);

    beaconRef.current = () => {
        const current = draftRef.current;
        if (!canSync || unavailableRef.current) return;
        if (current.history.cues.length === 0 || backedUpRef.current === current.updatedAt) return;
        void withToken(async (token) => {
            if (beaconWatchDraft(token, imdbID, current)) backedUpRef.current = current.updatedAt;
        }).catch(() => undefined);
    };

    // Favourites follow the member between devices. On sign-in the server's
    // copy wins, unless this device has changes it hasn't sent yet.
    const prefsUnavailableRef = useRef(false);
    useEffect(() => {
        if (!canSync) return;
        let live = true;
        withToken((token) => getWatchPrefs(token))
            .then(({ prefs: remote }) => {
                if (!live || !remote) return;
                setPrefs((p) =>
                    p.pickerChangedAt > p.pickerSyncedAt
                        ? p
                        : {
                              ...p,
                              favourites: remote.favourites,
                              skinTone: remote.skinTone,
                              pickerChangedAt: p.pickerChangedAt,
                              pickerSyncedAt: Math.max(p.pickerChangedAt, Date.now()),
                          }
                );
            })
            .catch((error: unknown) => {
                if (error instanceof ClubApiError && error.status === 503) {
                    prefsUnavailableRef.current = true;
                }
            });
        return () => {
            live = false;
        };
    }, [canSync, withToken]);

    useEffect(() => {
        if (!canSync || prefsUnavailableRef.current) return;
        if (prefs.pickerChangedAt <= prefs.pickerSyncedAt) return;
        const changedAt = prefs.pickerChangedAt;
        const body = { favourites: prefs.favourites, skinTone: prefs.skinTone };
        const timer = window.setTimeout(() => {
            withToken((token) => putWatchPrefs(token, body))
                .then(() =>
                    setPrefs((p) => ({ ...p, pickerSyncedAt: Math.max(changedAt, Date.now()) }))
                )
                .catch((error: unknown) => {
                    if (error instanceof ClubApiError && error.status === 503) {
                        prefsUnavailableRef.current = true;
                    }
                });
        }, 2000);
        return () => window.clearTimeout(timer);
    }, [
        canSync,
        withToken,
        prefs.pickerChangedAt,
        prefs.pickerSyncedAt,
        prefs.favourites,
        prefs.skinTone,
    ]);

    // A newer copy on the server (started on another device): offer it, never take it.
    const [remoteOffer, setRemoteOffer] = useState<WatchDraft | null>(null);
    useEffect(() => {
        if (!canSync) return;
        let live = true;
        withToken((token) => getWatchDraft(token, imdbID))
            .then(({ draft: stored }) => {
                const remote = parseDraft(stored);
                const local = draftRef.current;
                if (
                    live &&
                    remote &&
                    remote.updatedAt > local.updatedAt &&
                    !sameCues(remote.history.cues, local.history.cues)
                ) {
                    setRemoteOffer(remote);
                }
            })
            .catch((error: unknown) => {
                if (error instanceof ClubApiError && error.status === 503) {
                    unavailableRef.current = true;
                    setBackup({ status: 'unavailable', at: null });
                }
            });
        return () => {
            live = false;
        };
    }, [canSync, imdbID, withToken]);

    const acceptRemote = useCallback(() => {
        if (remoteOffer) {
            setState((previous) => ({
                ...previous,
                draft: { ...remoteOffer, member: owner, updatedAt: new Date().toISOString() },
            }));
            setWall(Date.now());
        }
        setRemoteOffer(null);
    }, [remoteOffer, owner]);

    // --- Publishing --------------------------------------------------------

    const publish = useCallback(async (): Promise<WatchTrack> => {
        const current = draftRef.current;
        const { track } = await withToken((token) =>
            putWatchAlong(token, imdbID, {
                startMark: current.startMark,
                source: current.source,
                note: current.note,
                cues: current.history.cues,
            })
        );
        rememberPublished(track);
        setPublished(track);
        backedUpRef.current = null;
        update((d) => ({
            ...d,
            basePublishedAt: track.updatedAt,
            history: { ...d.history, cues: track.cues },
        }));
        return track;
    }, [withToken, imdbID, update]);

    const unpublish = useCallback(async () => {
        if (!owner) return;
        await withToken((token) => deleteWatchAlong(token, imdbID));
        rememberUnpublished(imdbID, owner);
        setPublished(null);
        update((d) => ({ ...d, basePublishedAt: null }));
    }, [withToken, imdbID, owner, update]);

    /** Throws the draft away: back to the published track if there is one, else to nothing. */
    const discard = useCallback(() => {
        deleteDraft(owner, imdbID);
        if (canSync)
            void withToken((token) => deleteWatchDraft(token, imdbID)).catch(() => undefined);
        const fresh = published ? draftFromTrack(published, title) : newDraft(owner, imdbID, title);
        loadedRef.current = fresh;
        setState((previous) => ({ ...previous, draft: fresh }));
    }, [owner, imdbID, canSync, withToken, published, title]);

    /**
     * Throws the whole session away: the clock, every reaction, the start mark
     * and the backup, back to a fresh start screen. A published track stays
     * published; unpublishing is its own decision.
     */
    const discardSession = useCallback(() => {
        deleteDraft(owner, imdbID);
        setActiveSession(null);
        if (canSync)
            void withToken((token) => deleteWatchDraft(token, imdbID)).catch(() => undefined);
        const fresh = newDraft(owner, imdbID, title);
        loadedRef.current = fresh;
        backedUpRef.current = null;
        setState((previous) => ({ ...previous, draft: fresh }));
        setJumpBack(null);
        setAway(null);
        setRemoteOffer(null);
        setWall(Date.now());
    }, [owner, imdbID, canSync, withToken, title]);

    /** Clears every cue, as one undoable step; publishing then replaces the track. */
    const clearCues = useCallback(
        () =>
            update((d) => ({
                ...d,
                history: perform(d.history, {
                    type: 'batch',
                    ops: d.history.cues.map((cue) => ({ type: 'remove' as const, cue })),
                }),
            })),
        [update]
    );

    return {
        auth,
        owner,
        signedInMember,
        canRecord,
        canSync,
        stored,
        draft,
        now,
        playing,
        feed,
        tracks,
        entries,
        published,
        unpublishedChanges,
        prefs,
        setPrefs,
        backup,
        away,
        answerAway,
        remoteOffer,
        acceptRemote,
        dismissRemote: () => setRemoteOffer(null),
        jumpBack,
        clearJumpBack: () => setJumpBack(null),
        start,
        endSession,
        togglePlay,
        nudge,
        seekTo,
        syncTo,
        addCue,
        editCue,
        removeCue,
        retime,
        undo,
        redo,
        setStartMark,
        setSource,
        setNote,
        setOffset,
        toggleHidden,
        refreshClub,
        publish,
        unpublish,
        discard,
        clearCues,
        discardSession,
        reload,
        toggleFavourite,
        setSkinTone,
    };
}

export type WatchSession = ReturnType<typeof useWatchSession>;
