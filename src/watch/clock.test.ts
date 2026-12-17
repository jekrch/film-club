import {
    STOPPED,
    clockTime,
    formatOffset,
    formatTimecode,
    nudge,
    parseRuntime,
    parseTimeInput,
    pause,
    play,
    resolveTimeInput,
    seek,
} from './clock';

describe('the clock', () => {
    it('keeps time from its anchor, however long nobody looked', () => {
        const running = play(STOPPED, 1_000);
        expect(clockTime(running, 1_000)).toBe(0);
        // Twenty minutes with the phone locked is just a later read.
        expect(clockTime(running, 1_000 + 20 * 60_000)).toBe(1200);
    });

    it('holds still while paused and resumes from there', () => {
        const paused = pause(play(STOPPED, 0), 10_000);
        expect(clockTime(paused, 99_000)).toBe(10);
        const resumed = play(paused, 50_000);
        expect(clockTime(resumed, 55_000)).toBe(15);
    });

    it('treats a wall clock that went backwards as no time passing', () => {
        const running = play(seek(STOPPED, 60, 0), 100_000);
        expect(clockTime(running, 90_000)).toBe(60);
    });

    it('seeks and nudges without changing whether it plays', () => {
        const running = play(STOPPED, 0);
        const moved = seek(running, 300, 5_000);
        expect(clockTime(moved, 6_000)).toBe(301);
        expect(clockTime(nudge(moved, -5, 6_000), 6_000)).toBe(296);
        expect(clockTime(nudge(STOPPED, -5, 0), 0)).toBe(0);
    });
});

describe('formatTimecode', () => {
    it('always shows hours', () => {
        expect(formatTimecode(0)).toBe('0:00:00');
        expect(formatTimecode(3733.9)).toBe('1:02:13');
    });

    it('formats offsets with a sign', () => {
        expect(formatOffset(24)).toBe('+0:24');
        expect(formatOffset(-65)).toBe('−1:05');
    });
});

describe('parseTimeInput', () => {
    it.each([
        ['1:02:13', { kind: 'absolute', seconds: 3733 }],
        ['62:13', { kind: 'absolute', seconds: 3733 }],
        ['62', { kind: 'absolute', seconds: 3720 }],
        ['+30', { kind: 'relative', seconds: 30 }],
        ['-90', { kind: 'relative', seconds: -90 }],
        ['−1:00', { kind: 'relative', seconds: -60 }],
        ['+1:00', { kind: 'relative', seconds: 60 }],
    ])('reads %s', (text, expected) => {
        expect(parseTimeInput(text)).toEqual(expected);
    });

    it.each(['', 'soon', '1:99', '1:2:3:4', '99:00:00'])('refuses %p', (text) => {
        expect(parseTimeInput(text)).toBeNull();
    });

    it('resolves a jump from the current time, never below zero', () => {
        expect(resolveTimeInput({ kind: 'relative', seconds: -90 }, 60)).toBe(0);
        expect(resolveTimeInput({ kind: 'relative', seconds: 30 }, 60)).toBe(90);
        expect(resolveTimeInput({ kind: 'absolute', seconds: 10 }, 60)).toBe(10);
    });
});

describe('parseRuntime', () => {
    it("reads OMDb's minutes", () => {
        expect(parseRuntime('112 min')).toBe(6720);
        expect(parseRuntime('N/A')).toBeNull();
        expect(parseRuntime(undefined)).toBeNull();
    });
});
