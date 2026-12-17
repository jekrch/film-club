/**
 * The watch-along clock.
 *
 * **Time is computed, never counted.** The clock stores where it was anchored,
 * a player time and the wall-clock moment it was true, and works out the
 * current time from `Date.now()` whenever it's read. Nothing ticks, so nothing
 * can drift: a locked phone, a backgrounded tab the browser throttles, or a tab
 * the OS kills and the member reopens all read the right time the moment they
 * look again. `Date.now()` rather than `performance.now()`, because it survives
 * a reload and keeps counting while the device sleeps.
 *
 * Every function is pure and takes the wall time as an argument, so the clock
 * is tested without timers.
 */

import { WATCH_LIMITS } from '../types/watchAlong';

export interface ClockState {
    /** Player time, in seconds, at the anchor. */
    anchorT: number;
    /** `Date.now()` at the anchor, or null while paused. */
    anchorWall: number | null;
}

export const STOPPED: ClockState = { anchorT: 0, anchorWall: null };

const clamp = (t: number): number => Math.min(Math.max(t, 0), WATCH_LIMITS.maxTime);

export const isPlaying = (clock: ClockState): boolean => clock.anchorWall !== null;

/**
 * The player time now. A wall clock that has gone backwards (someone changed
 * the device's time) counts as no time passing rather than a negative one.
 */
export function clockTime(clock: ClockState, wall: number): number {
    if (clock.anchorWall === null) return clock.anchorT;
    return clamp(clock.anchorT + Math.max(0, wall - clock.anchorWall) / 1000);
}

export const play = (clock: ClockState, wall: number): ClockState =>
    isPlaying(clock) ? clock : { anchorT: clock.anchorT, anchorWall: wall };

export const pause = (clock: ClockState, wall: number): ClockState =>
    isPlaying(clock) ? { anchorT: clockTime(clock, wall), anchorWall: null } : clock;

/** Moves to a player time, playing or paused as it was. */
export const seek = (clock: ClockState, t: number, wall: number): ClockState => ({
    anchorT: clamp(t),
    anchorWall: isPlaying(clock) ? wall : null,
});

export const nudge = (clock: ClockState, seconds: number, wall: number): ClockState =>
    seek(clock, clockTime(clock, wall) + seconds, wall);

/** `1:02:13`, always with hours, so the width never changes as a film goes on. */
export function formatTimecode(seconds: number): string {
    const whole = Math.max(0, Math.floor(seconds));
    const h = Math.floor(whole / 3600);
    const m = Math.floor((whole % 3600) / 60);
    const s = whole % 60;
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** `+0:24` / `−1:05`, for offsets. */
export function formatOffset(seconds: number): string {
    const sign = seconds < 0 ? '−' : '+';
    const whole = Math.round(Math.abs(seconds));
    const m = Math.floor(whole / 60);
    const s = whole % 60;
    return `${sign}${m}:${String(s).padStart(2, '0')}`;
}

export type TimeInput =
    { kind: 'absolute'; seconds: number } | { kind: 'relative'; seconds: number };

/**
 * What a member typed into Go to or Set time.
 *
 * - `1:02:13` and `62:13` are times on the player.
 * - A bare number is minutes (`62` is 1:02:00), since that is how people say it.
 * - A leading `+` or `-` is a jump from where the clock is. A bare number there
 *   is seconds (`+30`, `-90`), since jumps are small; `+1:00` works too.
 *
 * Null when it isn't any of those.
 */
export function parseTimeInput(text: string): TimeInput | null {
    const trimmed = text.trim().replace(/−/g, '-');
    const match = /^([+-])?\s*(\d+(?:\.\d+)?)(?::(\d{1,2}))?(?::(\d{1,2}))?$/.exec(trimmed);
    if (!match) return null;

    const [, sign, first, second, third] = match;
    const parts = [first, second, third].filter((part) => part !== undefined).map(Number);
    if (parts.slice(1).some((part) => part >= 60)) return null;
    if (parts.length > 1 && first.includes('.')) return null;

    let seconds: number;
    if (parts.length === 3) seconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
    else if (parts.length === 2) seconds = parts[0] * 60 + parts[1];
    else seconds = sign ? parts[0] : parts[0] * 60;

    if (sign) return { kind: 'relative', seconds: sign === '-' ? -seconds : seconds };
    if (seconds > WATCH_LIMITS.maxTime) return null;
    return { kind: 'absolute', seconds };
}

/** Where a typed time lands, from the clock's current time. */
export const resolveTimeInput = (input: TimeInput, current: number): number =>
    clamp(input.kind === 'absolute' ? input.seconds : current + input.seconds);

/** OMDb's `"112 min"` as seconds, or null. */
export function parseRuntime(runtime: string | null | undefined): number | null {
    const match = /(\d+)\s*min/i.exec(runtime ?? '');
    return match ? Number(match[1]) * 60 : null;
}
