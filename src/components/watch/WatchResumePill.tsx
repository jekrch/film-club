import { useEffect, useState, type JSX } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { clockTime, formatTimecode, isPlaying } from '../../watch/clock';
import { DRAFT_EVENT, activeSession, loadDraft, type WatchDraft } from '../../watch/draftStore';

const STALE_MS = 12 * 60 * 60 * 1000;

/**
 * A watch-along in progress, from anywhere else on the site. The clock keeps
 * running whatever page the member is on, since it's computed rather than
 * counted, so leaving the screen costs nothing; this is the way back.
 */
const WatchResumePill = (): JSX.Element | null => {
    const location = useLocation();
    const [draft, setDraft] = useState<WatchDraft | null>(null);
    const [, setTick] = useState(0);

    useEffect(() => {
        const read = () => {
            const active = activeSession();
            setDraft(active ? loadDraft(active.member, active.imdbID) : null);
        };
        read();
        window.addEventListener(DRAFT_EVENT, read);
        window.addEventListener('storage', read);
        return () => {
            window.removeEventListener(DRAFT_EVENT, read);
            window.removeEventListener('storage', read);
        };
    }, [location.pathname]);

    const playing = draft ? isPlaying(draft.clock) : false;
    useEffect(() => {
        if (!playing) return;
        const timer = window.setInterval(() => setTick((t) => t + 1), 1000);
        return () => window.clearInterval(timer);
    }, [playing]);

    if (!draft || !draft.started || location.pathname.startsWith('/watch/')) return null;
    // A session paused and left for half a day is over in all but name.
    if (!playing && Date.now() - Date.parse(draft.updatedAt) > STALE_MS) return null;

    return (
        <Link
            to={`/watch/${draft.imdbID}`}
            className="fixed bottom-[calc(env(safe-area-inset-bottom)+1rem)] left-4 z-50 flex max-w-[calc(100vw-2rem)] items-center gap-2.5 rounded-full border border-white/10 bg-neutral-950/85 py-2 pl-3.5 pr-4 text-[14px] text-white shadow-2xl backdrop-blur-xl transition-colors hover:bg-neutral-900"
        >
            <span
                className={`h-2 w-2 flex-shrink-0 rounded-full ${playing ? 'animate-pulse bg-red-500' : 'bg-white/30'}`}
                aria-hidden="true"
            />
            <span className="truncate font-serif italic">{draft.title || 'Watch-along'}</span>
            <span className="tabular-nums text-white/55">
                {formatTimecode(clockTime(draft.clock, Date.now()))}
            </span>
        </Link>
    );
};

export default WatchResumePill;
