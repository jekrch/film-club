import { useEffect, useRef, useState, type JSX } from 'react';

import { Sheet, SheetBody } from './primitives';
import { PRIMARY, SECONDARY } from './ui';
import { formatTimecode, parseTimeInput, resolveTimeInput } from '../../watch/clock';

interface TimeEntryProps {
    open: boolean;
    onClose: () => void;
    now: number;
    playing: boolean;
    onSeek: (t: number) => void;
    /** Seeks and starts the clock in the same instant: "sync on tap". */
    onSyncNow: (t: number) => void;
    onNudge: (seconds: number) => void;
}

const NUDGES = [-10, -5, -1, 1, 5, 10];

/**
 * Setting the clock to what the player shows. Typing a time and pressing **Go**
 * jumps there. Typing it and pressing **Now** the moment the player reaches it
 * syncs the clock without pausing the film, to within the beat of a tap.
 */
const TimeEntry = ({
    open,
    onClose,
    now,
    playing,
    onSeek,
    onSyncNow,
    onNudge,
}: TimeEntryProps): JSX.Element => {
    const [text, setText] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (open) {
            setText('');
            window.setTimeout(() => inputRef.current?.focus(), 60);
        }
    }, [open]);

    const parsed = text.trim() ? parseTimeInput(text) : null;
    const target = parsed ? resolveTimeInput(parsed, now) : null;

    return (
        <Sheet open={open} onClose={onClose} label="Set the time">
            <SheetBody>
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (target === null) return;
                        onSeek(target);
                        onClose();
                    }}
                >
                    <label
                        className="block pt-2 text-center text-[13px] text-white/45"
                        htmlFor="watch-time-entry"
                    >
                        What does your player show?
                    </label>
                    <input
                        id="watch-time-entry"
                        ref={inputRef}
                        value={text}
                        onChange={(event) => setText(event.target.value)}
                        autoComplete="off"
                        placeholder={formatTimecode(now)}
                        className="mt-1 w-full bg-transparent text-center font-sans text-[56px] font-extralight tabular-nums tracking-tight text-white placeholder:text-white/20 focus:outline-none"
                    />
                    <p className="h-5 text-center text-[13px] text-white/40" aria-live="polite">
                        {text.trim() === ''
                            ? '1:02:13 · 62:13 · 62 for minutes · +30 or −90 to jump'
                            : target === null
                              ? "That isn't a time"
                              : `→ ${formatTimecode(target)}`}
                    </p>
                    <div className="mt-5 grid grid-cols-2 gap-2">
                        <button
                            type="submit"
                            disabled={target === null}
                            className={`${SECONDARY} h-12 text-[15px]`}
                        >
                            Go there
                        </button>
                        <button
                            type="button"
                            disabled={target === null}
                            onClick={() => {
                                if (target === null) return;
                                onSyncNow(target);
                                onClose();
                            }}
                            className={`${PRIMARY} h-12 text-[15px]`}
                        >
                            Now{playing ? '' : ' and start'}
                        </button>
                    </div>
                    <p className="mt-3 text-center text-[12px] text-white/35">
                        For an exact sync, type a time just ahead and tap Now when your player gets
                        there.
                    </p>
                </form>
                <div className="mt-5 flex justify-between border-t border-white/[0.06] pt-4">
                    {NUDGES.map((seconds) => (
                        <button
                            key={seconds}
                            type="button"
                            onClick={() => onNudge(seconds)}
                            className="h-10 rounded-full px-3 text-[14px] tabular-nums text-white/60 transition-colors hover:bg-white/[0.07] hover:text-white"
                        >
                            {seconds > 0 ? `+${seconds}` : `−${-seconds}`}
                        </button>
                    ))}
                </div>
            </SheetBody>
        </Sheet>
    );
};

export default TimeEntry;
