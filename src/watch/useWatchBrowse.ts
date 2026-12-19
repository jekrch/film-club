/**
 * Every member's reactions to a film at once, for reading rather than
 * watching: no clock, nothing recorded, nothing saved. The tracks are lined up
 * on the viewer's own player exactly as the watch-along screen lines them up
 * (`buildFeed`, with the viewer's start mark and offsets), so a moment tapped
 * here lands on the same reaction there.
 */

import { useEffect, useMemo, useState } from 'react';

import { useClubAuth } from '../auth/GoogleAuth';
import { fetchTrack, useWatchAlongIndex } from '../api/watchAlongData';
import type { WatchTrack } from '../types/watchAlong';
import { buildFeed, type FeedItem } from './cues';
import { lastMember, loadDraft } from './draftStore';

export interface BrowseMember {
    member: string;
    /** How many reactions they left. */
    count: number;
}

export interface WatchBrowse {
    /** The viewer, whose own reactions read as "You"; null when nobody's known here. */
    me: string | null;
    /** True until the index and every track have loaded. */
    loading: boolean;
    /** Everyone with reactions to this film, most reactions first. */
    members: BrowseMember[];
    /** Every reaction by `only` (everyone when null), in film order. */
    feed: FeedItem[];
    /** The viewer's start mark: reactions before it came before the film. */
    viewerStart: number | null;
}

/** Reads every published track for `imdbID`, and the viewer's own reactions, for `only` or everyone. */
export function useWatchBrowse(imdbID: string, only: string | null): WatchBrowse {
    const auth = useClubAuth();
    const signedIn = auth.status === 'signed-in' ? auth.member : null;
    const [fallback] = useState(lastMember);
    const me = signedIn ?? (auth.configured ? fallback : null);

    const index = useWatchAlongIndex();
    const entries = useMemo(() => index?.[imdbID] ?? [], [index, imdbID]);
    const entriesKey = entries.map((entry) => `${entry.member}@${entry.updatedAt}`).join('|');

    const indexLoaded = index !== null;
    const [tracks, setTracks] = useState<WatchTrack[] | null>(null);
    useEffect(() => {
        if (!indexLoaded) return;
        let live = true;
        void Promise.all(entries.map((entry) => fetchTrack(imdbID, entry.member))).then((found) => {
            if (live) setTracks(found.filter((track): track is WatchTrack => track !== null));
        });
        return () => {
            live = false;
        };
        // `entriesKey` stands for `entries`.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [imdbID, entriesKey, indexLoaded]);

    // Read, never written: the viewer's draft only says where their player
    // starts, how they've nudged each track, and what they've added unpublished.
    const draft = useMemo(() => (me ? loadDraft(me, imdbID) : null), [me, imdbID]);

    const { feed, members, viewerStart } = useMemo(() => {
        const all = tracks ?? [];
        const mine = all.find((track) => track.member === me) ?? null;
        const ownCues =
            draft && draft.history.cues.length > 0 ? draft.history.cues : (mine?.cues ?? []);
        const start = draft ? draft.startMark : (mine?.startMark ?? null);
        const others = all.filter((track) => track.member !== me && track.cues.length > 0);

        const counted: BrowseMember[] = [
            ...(me && ownCues.length > 0 ? [{ member: me, count: ownCues.length }] : []),
            ...others.map((track) => ({ member: track.member, count: track.cues.length })),
        ].sort((a, b) => b.count - a.count || a.member.localeCompare(b.member));

        const own = me !== null && ownCues.length > 0 && (only === null || only === me) ? me : null;
        const shown = only === null ? others : others.filter((track) => track.member === only);
        return {
            members: counted,
            viewerStart: start,
            feed: buildFeed(
                own ? { member: own, cues: ownCues } : null,
                shown.map((track) => ({
                    track,
                    alignment: {
                        trackStart: track.startMark,
                        viewerStart: start,
                        offset: draft?.offsets[track.member] ?? 0,
                    },
                }))
            ),
        };
    }, [tracks, me, draft, only]);

    return { me, loading: index === null || tracks === null, members, feed, viewerStart };
}
