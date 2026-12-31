import { currentSeason } from './season';

describe('currentSeason', () => {
    it.each([
        ['the last moment of December 17', new Date(2026, 11, 17, 23, 59, 59), null],
        ['the start of December 18', new Date(2026, 11, 18), 'christmas'],
        ['the same day another year', new Date(2031, 11, 18), 'christmas'],
        ['Christmas Day', new Date(2026, 11, 25), 'christmas'],
        ['the last moment of December 29', new Date(2026, 11, 29, 23, 59, 59), 'christmas'],
        ['the start of December 30', new Date(2026, 11, 30), 'newyear'],
        ["New Year's Eve", new Date(2026, 11, 31), 'newyear'],
        ["New Year's Day", new Date(2027, 0, 1), 'newyear'],
        ['the last moment of January 2', new Date(2027, 0, 2, 23, 59, 59), 'newyear'],
        ['the start of January 3', new Date(2027, 0, 3), null],
        ['midsummer', new Date(2027, 6, 2), null],
    ])('%s: %s is %s', (_label, date, expected) => {
        expect(currentSeason(date)).toBe(expected);
    });
});
