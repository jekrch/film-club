import { isChristmasSeason } from './season';

describe('isChristmasSeason', () => {
    it.each([
        ['the last moment of December 17', new Date(2026, 11, 17, 23, 59, 59), false],
        ['the start of December 18', new Date(2026, 11, 18), true],
        ['the same day another year', new Date(2031, 11, 18), true],
        ['Christmas Day', new Date(2026, 11, 25), true],
        ["New Year's Day", new Date(2027, 0, 1), true],
        ['the last moment of January 2', new Date(2027, 0, 2, 23, 59, 59), true],
        ['the start of January 3', new Date(2027, 0, 3), false],
        ['midsummer', new Date(2027, 6, 2), false],
    ])('%s: %s is %s', (_label, date, expected) => {
        expect(isChristmasSeason(date)).toBe(expected);
    });
});
