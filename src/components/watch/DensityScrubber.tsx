import { useMemo, useRef, useState, type JSX, type PointerEvent as ReactPointerEvent } from 'react';

import { formatTimecode } from '../../watch/clock';
import { densityBuckets, type FeedItem } from '../../watch/cues';

interface DensityScrubberProps {
    feed: FeedItem[];
    /** The length the strip stands for, in seconds. */
    duration: number;
    now: number;
    startMark: number | null;
    onSeek: (t: number) => void;
}

const BUCKETS = 90;

/**
 * Pixels of upward drag, away from the strip, that slow the scrub to a
 * quarter. The iOS trick: a coarse grab, then a finer one without letting go.
 */
const FINE_DISTANCE = 48;

/**
 * Where the reactions are, without what they are: a bar per slice of the film,
 * the member's own bright and the club's faint. It doubles as the
 * scrubber. Drag to move the clock; drag upward while holding to move finely.
 * Arrow keys step 5 seconds, shift 1.
 */
const DensityScrubber = ({
    feed,
    duration,
    now,
    startMark,
    onSeek,
}: DensityScrubberProps): JSX.Element => {
    const track = useRef<HTMLDivElement>(null);
    const drag = useRef<{ x: number; t: number; scale: number } | null>(null);
    const [preview, setPreview] = useState<number | null>(null);

    const buckets = useMemo(() => densityBuckets(feed, duration, BUCKETS), [feed, duration]);
    const peak = Math.max(1, ...buckets.map((b) => b.own + b.club));

    const timeAt = (clientX: number): number => {
        const rect = track.current?.getBoundingClientRect();
        if (!rect || rect.width === 0) return now;
        return Math.min(duration, Math.max(0, ((clientX - rect.left) / rect.width) * duration));
    };

    const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        const t = timeAt(event.clientX);
        drag.current = { x: event.clientX, t, scale: 1 };
        setPreview(t);
    };

    const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
        const state = drag.current;
        const rect = track.current?.getBoundingClientRect();
        if (!state || !rect) return;
        const above = rect.top - event.clientY;
        const scale = above > FINE_DISTANCE ? 0.25 : 1;
        // A change of scale re-bases, so the playhead doesn't jump.
        const base = scale !== state.scale ? (preview ?? state.t) : state.t;
        const x = scale !== state.scale ? event.clientX : state.x;
        const t = Math.min(
            duration,
            Math.max(0, base + ((event.clientX - x) / rect.width) * duration * scale)
        );
        drag.current = scale !== state.scale ? { x, t: base, scale } : state;
        setPreview(t);
    };

    const finish = () => {
        if (drag.current && preview !== null) onSeek(preview);
        drag.current = null;
        setPreview(null);
    };

    const shown = preview ?? now;
    const fraction = duration > 0 ? Math.min(1, shown / duration) : 0;
    const markFraction = startMark !== null && duration > 0 ? startMark / duration : null;

    return (
        <div className="relative px-5 pt-6">
            {preview !== null && (
                <span
                    className="pointer-events-none absolute top-0 -translate-x-1/2 rounded border border-white/10 bg-neutral-900/80 px-2 py-0.5 text-xs tabular-nums text-white backdrop-blur"
                    style={{ left: `calc(1.25rem + ${fraction} * (100% - 2.5rem))` }}
                >
                    {formatTimecode(preview)}
                    {drag.current?.scale === 0.25 && <span className="text-white/45"> · fine</span>}
                </span>
            )}
            <div
                ref={track}
                role="slider"
                tabIndex={0}
                aria-label="Film timeline"
                aria-valuemin={0}
                aria-valuemax={Math.round(duration)}
                aria-valuenow={Math.round(now)}
                aria-valuetext={formatTimecode(now)}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={finish}
                onPointerCancel={() => {
                    drag.current = null;
                    setPreview(null);
                }}
                onKeyDown={(event) => {
                    const step = event.shiftKey ? 1 : 5;
                    if (event.key === 'ArrowLeft') onSeek(Math.max(0, now - step));
                    else if (event.key === 'ArrowRight') onSeek(Math.min(duration, now + step));
                    else return;
                    event.preventDefault();
                    event.stopPropagation();
                }}
                className="group relative flex h-8 cursor-pointer touch-none items-end gap-[2px]"
            >
                {buckets.map((bucket, i) => {
                    const total = bucket.own + bucket.club;
                    const height = total === 0 ? 2 : 4 + (total / peak) * 24;
                    const ownShare = total === 0 ? 0 : bucket.own / total;
                    return (
                        <span
                            key={i}
                            className="flex flex-1 flex-col justify-end overflow-hidden rounded-full"
                            style={{ height }}
                        >
                            <span
                                className="w-full bg-white/[0.22]"
                                style={{ flexGrow: 1 - ownShare }}
                            />
                            <span className="w-full bg-white/75" style={{ flexGrow: ownShare }} />
                        </span>
                    );
                })}
                {markFraction !== null && (
                    <span
                        className="absolute bottom-0 h-10 w-px bg-white/30"
                        style={{ left: `${markFraction * 100}%` }}
                        title="Film starts"
                        aria-hidden="true"
                    />
                )}
                <span
                    className="pointer-events-none absolute -bottom-1 h-10 w-[2px] rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.7)]"
                    style={{ left: `calc(${fraction * 100}% - 1px)` }}
                    aria-hidden="true"
                />
            </div>
            <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-white/30">
                <span>0:00:00</span>
                <span>{formatTimecode(duration)}</span>
            </div>
        </div>
    );
};

export default DensityScrubber;
