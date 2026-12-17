import { useEffect, useState, type JSX } from 'react';
import { CheckIcon } from '@heroicons/react/24/outline';

import { SourceFields } from './WatchMenu';
import { Sheet, SheetBody } from './primitives';
import { FIELD, PRIMARY, SECONDARY } from './ui';
import GoogleSignInButton from '../../auth/GoogleSignInButton';
import { formatTimecode } from '../../watch/clock';
import type { WatchSession } from '../../watch/useWatchSession';
import { WATCH_LIMITS } from '../../types/watchAlong';

interface PublishSheetProps {
    session: WatchSession;
    open: boolean;
    onClose: () => void;
    onMarkStart: () => void;
}

/**
 * Publishing: where they watched, a note, and a gentle word about the start
 * mark if there isn't one. Nothing here blocks on it.
 */
const PublishSheet = ({ session, open, onClose, onMarkStart }: PublishSheetProps): JSX.Element => {
    const { draft, published, canSync } = session;
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState(false);
    const count = draft.history.cues.length;

    const close = onClose;

    // Reset when it opens rather than as it closes, which would swap the
    // "Published" panel back to the form while it slides away.
    useEffect(() => {
        if (open) {
            setDone(false);
            setError(null);
        }
    }, [open]);

    const publish = async () => {
        setBusy(true);
        setError(null);
        try {
            await session.publish();
            setDone(true);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'That didn’t publish. Try again.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <Sheet
            open={open}
            onClose={close}
            label={published ? 'Update your watch-along' : 'Publish your watch-along'}
        >
            <SheetBody>
                {done ? (
                    <div className="flex flex-col items-center py-10 text-center">
                        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-black">
                            <CheckIcon className="h-6 w-6" />
                        </span>
                        <p className="mt-4 text-[20px] font-medium text-white">Published</p>
                        <p className="mt-1 max-w-xs text-[14px] text-white/50">
                            The club will see your {count} reactions in a minute or so. Keep adding
                            and update any time.
                        </p>
                        <button
                            type="button"
                            onClick={close}
                            className={`${SECONDARY} mt-6 h-10 px-5 text-[14px]`}
                        >
                            Back to the film
                        </button>
                    </div>
                ) : (
                    <div className="space-y-5 pt-1">
                        <div>
                            <p className="text-[20px] font-medium text-white">
                                {published ? 'Update your track' : 'Publish your track'}
                            </p>
                            <p className="mt-1 text-[14px] text-white/45">
                                {count} {count === 1 ? 'reaction' : 'reactions'} · Public, like
                                reviews
                            </p>
                        </div>

                        <div>
                            <p className="mb-2 text-[13px] text-white/45">Where you watched</p>
                            <SourceFields session={session} />
                        </div>

                        <div>
                            <p className="mb-2 text-[13px] text-white/45">A note for the club</p>
                            <textarea
                                value={draft.note ?? ''}
                                onChange={(event) => session.setNote(event.target.value || null)}
                                maxLength={WATCH_LIMITS.note}
                                rows={2}
                                placeholder="Optional, e.g. the 2023 restoration, starts after a Janus logo"
                                aria-label="Note"
                                className={`${FIELD} w-full resize-y px-3 py-2.5 text-[14px]`}
                            />
                        </div>

                        {draft.startMark === null ? (
                            <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.04] px-4 py-3">
                                <p className="text-[13px] text-white/55">
                                    No start mark. Fine if your copy began right on the film; if it
                                    opened with logos, it helps others line up.
                                </p>
                                <button
                                    type="button"
                                    onClick={onMarkStart}
                                    className={`${SECONDARY} h-8 flex-shrink-0 px-3 text-[13px]`}
                                >
                                    Set it
                                </button>
                            </div>
                        ) : (
                            <p className="text-[13px] text-white/45">
                                Film starts at {formatTimecode(draft.startMark)} on your copy.
                            </p>
                        )}

                        {canSync ? (
                            <button
                                type="button"
                                disabled={busy || count === 0}
                                onClick={() => void publish()}
                                className={`${PRIMARY} h-12 w-full text-[15px]`}
                            >
                                {busy ? 'Publishing…' : published ? 'Update' : 'Publish'}
                            </button>
                        ) : (
                            <div className="rounded-2xl bg-white/[0.04] p-4 text-center">
                                <p className="text-[14px] text-white/70">
                                    Sign in to publish. Your draft is safe on this device.
                                </p>
                                <GoogleSignInButton className="mt-3" />
                            </div>
                        )}
                        {error && (
                            <p role="alert" className="text-[13px] text-red-300">
                                {error}
                            </p>
                        )}
                    </div>
                )}
            </SheetBody>
        </Sheet>
    );
};

export default PublishSheet;
