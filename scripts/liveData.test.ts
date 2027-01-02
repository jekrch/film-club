import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { liveDataFiles, slimPersons, slimSummary } from './liveData';

const full = {
    imdbID: 'tt0000001',
    title: 'A Film',
    year: '1970',
    poster: 'https://example.com/p.jpg',
    director: 'Someone',
    trailerKey: null,
    plot: 'A long synopsis.',
    cast: [{ name: 'An Actor' }],
    crew: [{ name: 'Someone', job: 'Director' }],
    ratings: [{ source: 'Internet Movie Database', value: '7.0/10' }],
    backdropImages: ['a', 'b', 'c', 'd', 'e'],
    tmdbVersion: 4,
};

describe('slimSummary', () => {
    it('keeps what a closed row draws and drops what only the panel shows', () => {
        expect(slimSummary(full)).toEqual({
            imdbID: 'tt0000001',
            title: 'A Film',
            year: '1970',
            poster: 'https://example.com/p.jpg',
            director: 'Someone',
            trailerKey: null,
            backdropImages: ['a', 'b', 'c'],
        });
    });

    it('keeps only the best streaming offer, and an empty list as empty', () => {
        const offers = [
            { url: 'https://tubitv.com/movies/1', kind: 'free' },
            { url: 'https://www.netflix.com/title/1', kind: 'subscription' },
        ];
        expect(slimSummary({ title: 'X', streamOffers: offers }).streamOffers).toEqual([offers[0]]);
        // The rest by host alone, for the filters.
        expect(slimSummary({ title: 'X', streamOffers: offers }).streamServices).toEqual([
            'netflix.com',
        ]);
        expect(slimSummary({ title: 'X', streamOffers: [offers[0]] })).not.toHaveProperty(
            'streamServices'
        );
        expect(slimSummary({ title: 'X', streamOffers: [] }).streamOffers).toEqual([]);
        expect(slimSummary({ title: 'X' })).not.toHaveProperty('streamOffers');
    });

    // `trailerKey: null` means "looked, there is none", which a row reads
    // differently from absent; the slim copy must not erase the difference.
    it('keeps a null field as null rather than dropping it', () => {
        expect(slimSummary({ title: 'X', trailerKey: null })).toHaveProperty('trailerKey', null);
        expect(slimSummary({ title: 'X' })).not.toHaveProperty('trailerKey');
    });
});

const person = {
    tmdbId: 5251,
    name: 'A Director',
    biography: 'A long biography.',
    birthday: '1903-12-12',
    deathday: '1963-12-12',
    placeOfBirth: 'Somewhere',
    knownForDepartment: 'Directing',
    profileUrl: 'https://example.com/face.jpg',
};

describe('slimPersons', () => {
    it('keeps the name, face and dates, and drops the biography', () => {
        expect(slimPersons({ '5251': person })).toEqual({
            '5251': {
                name: 'A Director',
                profileUrl: 'https://example.com/face.jpg',
                birthday: '1903-12-12',
                deathday: '1963-12-12',
            },
        });
    });

    // The age match skips anyone without a birthday, so the bundle need not carry them.
    it('leaves out anyone without a birthday, and fields that are null', () => {
        expect(
            slimPersons({
                '1': { name: 'No Birthday', birthday: null },
                '2': { name: 'Living', birthday: '1980-01-01', deathday: null },
            })
        ).toEqual({ '2': { name: 'Living', birthday: '1980-01-01' } });
    });
});

describe('liveDataFiles', () => {
    const assets = () => {
        const dir = mkdtempSync(join(tmpdir(), 'live-data-'));
        writeFileSync(join(dir, 'listFilms.json'), JSON.stringify({ tt0000001: full }));
        writeFileSync(
            join(dir, 'club.json'),
            JSON.stringify([{ name: 'Jacob' }, { name: 'Mary Ann' }])
        );
        writeFileSync(join(dir, 'persons.json'), JSON.stringify({ '5251': person }));
        mkdirSync(join(dir, 'watched'));
        writeFileSync(
            join(dir, 'watched', 'jacob.json'),
            JSON.stringify([{ imdbID: 'tt0000001', watchDate: '2026-01-01' }])
        );
        return dir;
    };

    it('publishes the slim index, each full summary, and every log', () => {
        const files = liveDataFiles(assets());

        expect(JSON.parse(files.get('films/index.json')!)).toEqual({
            tt0000001: slimSummary(full),
        });
        expect(JSON.parse(files.get('films/tt0000001.json')!)).toEqual(full);
        expect(JSON.parse(files.get('watched/jacob.json')!)).toHaveLength(1);
        expect(JSON.parse(files.get('persons/5251.json')!)).toEqual(person);
    });

    it('writes no file for a key that is not a TMDb id', () => {
        const dir = assets();
        writeFileSync(join(dir, 'persons.json'), JSON.stringify({ '../x': person }));
        expect([...liveDataFiles(dir).keys()].some((path) => path.startsWith('persons/'))).toBe(
            false
        );
    });

    // So the site can fetch any member's log without a 404.
    it('writes an empty log for a member who has never logged anything', () => {
        expect(liveDataFiles(assets()).get('watched/mary-ann.json')).toBe('[]');
    });

    it('publishes the screenings, or an empty file before the first sync', () => {
        const dir = assets();
        const empty = { venues: {}, screenings: [] };
        expect(JSON.parse(liveDataFiles(dir).get('screenings.json')!)).toEqual(empty);
        const file = { venues: {}, screenings: [{ imdbID: 'tt0000001' }] };
        writeFileSync(join(dir, 'screenings.json'), JSON.stringify(file));
        expect(JSON.parse(liveDataFiles(dir).get('screenings.json')!)).toEqual(file);
    });

    it('publishes each watch-along track, and an index without the cues', () => {
        const dir = assets();
        mkdirSync(join(dir, 'watchalongs', 'jacob'), { recursive: true });
        const track = {
            imdbID: 'tt0000001',
            member: 'Jacob',
            startMark: 24,
            source: { kind: 'disc', label: null, edition: null },
            note: null,
            cues: [{ id: 'abc123', t: 30, reaction: 'laugh' }],
            publishedAt: '2026-12-16T20:00:00Z',
            updatedAt: '2026-12-16T20:00:00Z',
        };
        writeFileSync(join(dir, 'watchalongs', 'jacob', 'tt0000001.json'), JSON.stringify(track));

        const files = liveDataFiles(dir);
        expect(JSON.parse(files.get('watchalongs/tt0000001/jacob.json')!)).toEqual(track);
        expect(JSON.parse(files.get('watchalongs/index.json')!)).toEqual({
            tt0000001: [
                {
                    member: 'Jacob',
                    cues: 1,
                    startMark: 24,
                    source: track.source,
                    updatedAt: track.updatedAt,
                },
            ],
        });
    });

    it('publishes an empty index and library when there are none', () => {
        const files = liveDataFiles(assets());
        expect(files.get('watchalongs/index.json')).toBe('{}');
        expect(JSON.parse(files.get('reactions/custom.json')!)).toEqual({ reactions: [] });
    });

    it('fails rather than publish a log it could not read', () => {
        const dir = assets();
        writeFileSync(join(dir, 'watched', 'jacob.json'), '{"Jacob": []}');
        expect(() => liveDataFiles(dir)).toThrow('watched/jacob.json');
    });
});
