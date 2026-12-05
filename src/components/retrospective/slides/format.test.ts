import {
    calendarLandings,
    columnBuild,
    countWords,
    excerpt,
    filmFrom,
    filmOfKind,
    ordinal,
    placeLine,
    posterFigures,
    posterFilename,
    ageBasis,
    ageShelfLabel,
    readingHold,
    YEAR_SWEEP_S,
    yearOnYear,
} from './format';

const years = (...counts: number[]) =>
    counts.map((withClub, i) => ({ year: 2026 - counts.length + 1 + i, withClub }));

describe('yearOnYear', () => {
    it('says nothing without a history, and greets a first year', () => {
        expect(yearOnYear([], false)).toBeNull();
        expect(yearOnYear(years(5), false)).toBe('Your first year with the club.');
    });

    it('names the last year that matched a rise, when it was a while back', () => {
        // 2020–2026: 16, 16, 10, 8, 7, 7, 11
        expect(yearOnYear(years(16, 16, 10, 8, 7, 7, 11), false)).toBe('Your most since 2021.');
    });

    it('calls a rise past every earlier year the most, given a few years behind it', () => {
        expect(yearOnYear(years(3, 5, 9), false)).toBe('Your most in any year with the club.');
        expect(yearOnYear(years(5, 9), false)).toBe('Up from 5 in 2025.');
    });

    it('keeps to last year for a rise that only passes recent years', () => {
        expect(yearOnYear(years(9, 4, 6), false)).toBe('Up from 4 in 2025.');
    });

    it('reads level and lower years, and never calls a running year down', () => {
        expect(yearOnYear(years(7, 7), false)).toBe('The same as in 2025.');
        expect(yearOnYear(years(9, 7), false)).toBe('Down from 9 in 2025.');
        expect(yearOnYear(years(9, 7), true)).toBe('Two more to match 2025.');
    });

    it('compares with their last year with films when they missed the one before', () => {
        const gap = [
            { year: 2023, withClub: 8 },
            { year: 2026, withClub: 5 },
        ];
        expect(yearOnYear(gap, false)).toBe('Down from 8 in 2023.');
        expect(yearOnYear([gap[0], { year: 2026, withClub: 8 }], false)).toBe(
            'The same as in 2023.'
        );
    });
});

describe('posterFigures', () => {
    it('prints the films, the average and the trophies', () => {
        expect(posterFigures({ films: 48, averageGiven: 6.43, trophies: 3 })).toEqual([
            { value: '48', label: 'films' },
            { value: '6.4', label: 'average' },
            { value: '3', label: 'trophies' },
        ]);
    });

    it('leaves out a missing average and an empty trophy shelf, and counts one in the singular', () => {
        expect(posterFigures({ films: 1, averageGiven: null, trophies: 0 })).toEqual([
            { value: '1', label: 'film' },
        ]);
        expect(posterFigures({ films: 7, averageGiven: 5, trophies: 1 })).toEqual([
            { value: '7', label: 'films' },
            { value: '5.0', label: 'average' },
            { value: '1', label: 'trophy' },
        ]);
    });
});

describe('posterFilename', () => {
    it('names the file for the year and the member', () => {
        expect(posterFilename(2026, 'Jacob')).toMatch(/^criterion-club-2026-[a-z]+\.jpg$/);
    });

    it('says which face it is, past the one-sheet', () => {
        expect(posterFilename(2026, 'Jacob', 'sheet')).toBe(posterFilename(2026, 'Jacob'));
        expect(posterFilename(2026, 'Jacob', 'age')).toMatch(/-film-age\.jpg$/);
        expect(posterFilename(2026, 'Jacob', 'character')).toMatch(/-character\.jpg$/);
    });
});

describe('ageBasis', () => {
    it('says it came from every year up to the report’s', () => {
        expect(ageBasis({ films: 45, through: 2026 })).toBe(
            'From all 45 films you’ve scored 8 or more, in 2026 and every year before'
        );
        expect(ageShelfLabel(2025)).toBe('Your highest scores through 2025');
    });
});

describe('filmFrom', () => {
    it('names a film by where it was made, with the article it takes', () => {
        expect(filmFrom('United States')).toBe('an American film');
        expect(filmFrom('France')).toBe('a French film');
        expect(filmFrom('Italy')).toBe('an Italian film');
        expect(filmFrom('Bhutan')).toBe('a film from Bhutan');
    });
});

describe('filmOfKind', () => {
    it('names a kind of film by its decade, genre or language', () => {
        expect(filmOfKind('decade', '1960s')).toBe('a film from the 1960s');
        expect(filmOfKind('genre', 'Film-Noir')).toBe('a film noir');
        expect(filmOfKind('genre', 'Action')).toBe('an action film');
        expect(filmOfKind('language', 'Arabic')).toBe('a film in Arabic');
    });
});

describe('placeLine', () => {
    it('counts ordinals through the teens', () => {
        expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 111].map(ordinal)).toEqual([
            '1st',
            '2nd',
            '3rd',
            '4th',
            '11th',
            '12th',
            '13th',
            '21st',
            '22nd',
            '111th',
        ]);
    });

    it('names the place, and says when other scores share it', () => {
        expect(placeLine({ place: 1, tied: 0, of: 9 })).toBe(
            'Your highest of the 9 scores you’ve given the club.'
        );
        expect(placeLine({ place: 1, tied: 2, of: 9 })).toBe(
            'Your joint highest of the 9 scores you’ve given the club.'
        );
        expect(placeLine({ place: 2, tied: 5, of: 38 })).toBe(
            'Your joint 2nd-highest of the 38 scores you’ve given the club.'
        );
    });
});

describe('excerpt', () => {
    it('leaves a review that fits alone, whitespace tidied', () => {
        expect(excerpt('Short and\n\nsweet.', 40)).toBe('Short and sweet.');
    });

    it('ends a long review at the last whole sentence that fits', () => {
        const review =
            'I saw the 35mm print at the Heights Theater with Jenny and Joey. Lovely time. ' +
            'But I had forgotten how much this film is incredibly enjoyable and also impossibly hard to watch.';
        expect(excerpt(review, 120)).toBe(
            'I saw the 35mm print at the Heights Theater with Jenny and Joey. Lovely time.'
        );
    });

    it('counts a closing quote or bracket as part of its sentence', () => {
        const review =
            'It got me very jazzed to see the new print of The Devils. (And I looked up some tap.) ' +
            'The rest of this review runs on far past the limit set for it here.';
        expect(excerpt(review, 100)).toBe(
            'It got me very jazzed to see the new print of The Devils. (And I looked up some tap.)'
        );
    });

    it('doesn’t take a point in a number for the end of a sentence', () => {
        const review =
            'I gave it a 7.5 and stand by every point of that, however much the others laughed at me for it.';
        expect(excerpt(review, 30)).toBe('I gave it a 7.5 and stand by…');
    });

    it('cuts at a word when the sentences that fit are too little to quote', () => {
        const review =
            'Wow. Some of these shots are amazing and devastating, and the contrast of Frankfurt and Berlin is jarring.';
        expect(excerpt(review, 60)).toBe(
            'Wow. Some of these shots are amazing and devastating, and…'
        );
    });
});

describe('countWords', () => {
    it('counts what takes reading and skips what’s taken in at a glance', () => {
        expect(countWords('Our collective fav The Fisher King 7.4')).toBe(6);
        expect(countWords('J F M A M J ’20 ’21 6.5 · 12')).toBe(0);
        expect(countWords('Léaud’s films, on two of ours.')).toBe(6);
    });
});

describe('readingHold', () => {
    it('holds a slide with little on it for the least time', () => {
        expect(readingHold(1.4, 3)).toBe(6000);
    });

    it('holds until the words have been read, and a moment more', () => {
        // Read from the headline (1.4 s in), 4 words a second, then 2 s.
        expect(readingHold(3, 40)).toBe(13400);
    });

    it('waits for a late arrival when there’s less to read than to watch', () => {
        expect(readingHold(9, 4)).toBe(11000);
    });

    it('never holds longer than the most', () => {
        expect(readingHold(7, 400)).toBe(30000);
    });

    it('starts reading at once under reduced motion, and ignores the arrivals', () => {
        expect(readingHold(9, 40)).toBe(13400);
        expect(readingHold(9, 40, true)).toBe(12000);
    });
});

describe('calendarLandings', () => {
    const film = (imdbID: string, date: string) => ({ imdbID, parsedWatchDate: new Date(date) });

    it('lands posters in the order they were watched, across the year', () => {
        const landings = calendarLandings(
            [film('dec', '2026-12-20'), film('jan', '2026-01-01'), film('jun', '2026-06-15')],
            2
        );
        expect(landings.get('jan')).toBe(2);
        expect(landings.get('jun')!).toBeGreaterThan(2.5);
        expect(landings.get('dec')!).toBeGreaterThan(landings.get('jun')!);
        expect(landings.get('dec')!).toBeLessThan(2 + YEAR_SWEEP_S);
    });

    it('keeps nights close together a beat apart', () => {
        const landings = calendarLandings(
            [film('a', '2026-03-01'), film('b', '2026-03-01'), film('c', '2026-03-02')],
            0
        );
        expect(landings.get('b')! - landings.get('a')!).toBeCloseTo(0.08);
        expect(landings.get('c')! - landings.get('b')!).toBeCloseTo(0.08);
    });
});

describe('columnBuild', () => {
    it('raises the others in order, then the lead on its own after a pause', () => {
        const { columns, end } = columnBuild(4, 3, 1);
        expect(columns.map((c) => c.lead)).toEqual([false, false, false, true]);
        expect(columns[1].at).toBeGreaterThan(columns[0].at);
        expect(columns[2].at).toBeGreaterThan(columns[1].at);
        // The lead waits for the last of the others to land, and then some.
        expect(columns[3].at).toBeGreaterThan(columns[2].at + columns[2].duration);
        expect(columns[3].duration).toBeGreaterThan(columns[0].duration);
        expect(end).toBeCloseTo(columns[3].at + columns[3].duration);
    });

    it('raises a lead in the middle last', () => {
        const { columns } = columnBuild(3, 1, 0);
        expect(columns[1].at).toBeGreaterThan(columns[2].at);
    });

    it('raises a lone lead at once', () => {
        expect(columnBuild(1, 0, 2).columns[0].at).toBe(2);
    });

    it('raises everything in order without a lead', () => {
        const { columns, end } = columnBuild(3, null, 0);
        expect(columns.every((c) => !c.lead)).toBe(true);
        expect(end).toBeCloseTo(columns[2].at + columns[2].duration);
    });
});
