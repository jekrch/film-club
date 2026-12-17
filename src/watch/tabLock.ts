import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Keeps two tabs from writing the same draft.
 *
 * Each tab announces the draft it opened on a `BroadcastChannel`. A tab that
 * already holds it answers, and the newcomer starts read-only with an offer to
 * take over. Taking over tells the other tab to stand down. Without
 * `BroadcastChannel` (old browsers) every tab simply owns its draft.
 */
type Message =
    | { type: 'hello'; key: string; tab: string }
    | { type: 'held'; key: string; tab: string }
    | { type: 'take'; key: string; tab: string };

const CHANNEL = 'cc-watch-lock';

export function useTabLock(key: string | null): { owned: boolean; takeOver: () => void } {
    const [owned, setOwned] = useState(true);
    const tab = useRef(Math.random().toString(36).slice(2));
    const channel = useRef<BroadcastChannel | null>(null);
    const ownedRef = useRef(true);
    ownedRef.current = owned;

    useEffect(() => {
        if (!key || typeof BroadcastChannel === 'undefined') return;
        const bc = new BroadcastChannel(CHANNEL);
        channel.current = bc;
        setOwned(true);

        bc.onmessage = (event: MessageEvent<Message>) => {
            const message = event.data;
            if (message.key !== key || message.tab === tab.current) return;
            if (message.type === 'hello' && ownedRef.current) {
                bc.postMessage({ type: 'held', key, tab: tab.current } satisfies Message);
            } else if (message.type === 'held' || message.type === 'take') {
                setOwned(false);
            }
        };
        bc.postMessage({ type: 'hello', key, tab: tab.current } satisfies Message);

        return () => {
            bc.close();
            channel.current = null;
        };
    }, [key]);

    const takeOver = useCallback(() => {
        if (key)
            channel.current?.postMessage({ type: 'take', key, tab: tab.current } satisfies Message);
        setOwned(true);
    }, [key]);

    return { owned, takeOver };
}
