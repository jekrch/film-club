import {
    artCandidates,
    canvasUrl,
    characterNameScale,
    focusCrop,
    focusFor,
    fullSize,
    keyArtOrder,
    shelfPicks,
    stripFaceY,
    stripTarget,
    teamStrips,
} from './posterImage';
import { STILL_FOCUS } from '../../config/retrospective';

describe('characterNameScale', () => {
    // 50px a character at full size: the card has 880px for the name.
    const measure = (text: string) => text.length * 50;

    it('keeps a name that fits at full size', () => {
        expect(characterNameScale('Parry', measure)).toBe(1);
    });

    it('shrinks a longer name to fit on one line', () => {
        expect(characterNameScale('Mabel Longhetti, Esq.', measure)).toBeCloseTo(880 / 1050);
    });

    it('stops shrinking at a floor, past which the name wraps', () => {
        expect(
            characterNameScale('Sergeant Kevin Chan Ka-Kui of the Royal HK Police', measure)
        ).toBe(0.6);
    });
});

describe('shelfPicks', () => {
    it('shows every pick when they fit', () => {
        expect(shelfPicks([1, 2, 3])).toEqual({ shown: [1, 2, 3], more: 0 });
        expect(shelfPicks([1, 2, 3, 4, 5])).toEqual({ shown: [1, 2, 3, 4, 5], more: 0 });
    });

    it('gives the last place to a count of the rest when there are too many', () => {
        expect(shelfPicks([1, 2, 3, 4, 5, 6, 7])).toEqual({ shown: [1, 2, 3, 4], more: 3 });
    });
});

describe('keyArtOrder', () => {
    it('puts stills the canvas can draw first, keeping their order, and drops repeats', () => {
        expect(
            keyArtOrder([
                'https://s3.amazonaws.com/criterion-production/a.jpg',
                'https://image.tmdb.org/t/p/w1280/b.jpg',
                'N/A',
                'https://m.media-amazon.com/images/c.jpg',
                'https://image.tmdb.org/t/p/w1280/b.jpg',
            ])
        ).toEqual([
            'https://image.tmdb.org/t/p/w1280/b.jpg',
            'https://m.media-amazon.com/images/c.jpg',
            'https://s3.amazonaws.com/criterion-production/a.jpg',
        ]);
    });

    it("counts the site's own stills as drawable, since they're same-origin", () => {
        const local = '/images/films/tt0116650-backdrop.jpg';
        const criterion = 'https://s3.amazonaws.com/criterion-production/a.jpg';
        expect(keyArtOrder([criterion, local], '')).toEqual([local, criterion]);
    });
});

describe('fullSize', () => {
    it('asks TMDb for the original, and leaves anything else alone', () => {
        expect(fullSize('https://image.tmdb.org/t/p/w1280/b.jpg')).toBe(
            'https://image.tmdb.org/t/p/original/b.jpg'
        );
        expect(fullSize('https://m.media-amazon.com/images/c.jpg')).toBe(
            'https://m.media-amazon.com/images/c.jpg'
        );
    });
});

describe('canvasUrl', () => {
    const criterion = 'https://s3.amazonaws.com/criterion-production/films/x/poster_medium.jpg';

    it("sends Criterion's images through the worker's proxy", () => {
        expect(canvasUrl(criterion, 'https://worker.example')).toBe(
            `https://worker.example/img?url=${encodeURIComponent(criterion)}`
        );
    });

    it('sends TMDb and Amazon through the proxy too, when there is one', () => {
        const amazon = 'https://m.media-amazon.com/images/c.jpg';
        expect(canvasUrl(amazon, 'https://worker.example')).toBe(
            `https://worker.example/img?url=${encodeURIComponent(amazon)}`
        );
    });

    it('gives hosts with CORS a URL of their own without a proxy, and leaves the rest alone', () => {
        expect(canvasUrl('https://m.media-amazon.com/images/c.jpg', '')).toBe(
            'https://m.media-amazon.com/images/c.jpg?cors=1'
        );
        expect(canvasUrl('https://image.tmdb.org/t/p/w1280/b.jpg?x=1', '')).toBe(
            'https://image.tmdb.org/t/p/w1280/b.jpg?x=1&cors=1'
        );
        expect(canvasUrl(criterion, '')).toBe(criterion);
        expect(canvasUrl('/images/jacob.jpg', 'https://worker.example')).toBe('/images/jacob.jpg');
    });

    it("counts Criterion's stills as drawable once there's a proxy", () => {
        const tmdb = 'https://image.tmdb.org/t/p/w1280/b.jpg';
        expect(keyArtOrder([criterion, tmdb], 'https://worker.example')).toEqual([criterion, tmdb]);
        expect(keyArtOrder([criterion, tmdb], '')).toEqual([tmdb, criterion]);
    });
});

describe('artCandidates', () => {
    const tmdb = 'https://image.tmdb.org/t/p/w1280/b.jpg';
    const amazon = 'https://m.media-amazon.com/images/c.jpg';

    it('tries each TMDb still at full size before as given, where full size is wanted', () => {
        expect(artCandidates([tmdb, amazon], true)).toEqual([
            'https://image.tmdb.org/t/p/original/b.jpg',
            tmdb,
            amazon,
        ]);
    });

    it('skips the full size on a phone', () => {
        expect(artCandidates([tmdb, amazon], false)).toEqual([tmdb, amazon]);
    });
});

describe('focusCrop', () => {
    /** Where the focus lands in the box, as fractions of it. */
    const landed = (
        crop: { sx: number; sy: number; sw: number; sh: number },
        focus: { x: number; y: number },
        iw: number,
        ih: number
    ) => ({ x: (focus.x * iw - crop.sx) / crop.sw, y: (focus.y * ih - crop.sy) / crop.sh });

    it('crops from the middle without a focus, as cover', () => {
        expect(focusCrop(1600, 900, 1000, 1000, null)).toEqual({
            sx: 350,
            sy: 0,
            sw: 900,
            sh: 900,
        });
    });

    it('puts the focus on the target, zooming in a little where it has to', () => {
        const focus = { x: 0.6, y: 0.45 };
        const crop = focusCrop(1600, 900, 1000, 1000, focus, { x: 0.5, y: 0.3 });
        const at = landed(crop, focus, 1600, 900);
        expect(at.x).toBeCloseTo(0.5);
        expect(at.y).toBeCloseTo(0.3);
        expect(crop.sh).toBeLessThan(900);
        expect(crop.sx).toBeGreaterThanOrEqual(0);
        expect(crop.sy + crop.sh).toBeLessThanOrEqual(900 + 1e-9);
    });

    it('never zooms past its limit or off the image, getting as near as it can', () => {
        const focus = { x: 0.5, y: 0.02 };
        const crop = focusCrop(1600, 900, 1000, 1000, focus, { x: 0.5, y: 0.5 });
        expect(crop.sh).toBeGreaterThanOrEqual(900 / 1.6 - 1e-9);
        expect(crop.sy).toBe(0);
    });
});

describe('focusFor', () => {
    const focus = { still: 'https://image.tmdb.org/t/p/w1280/abc.jpg', x: 0.5, y: 0.2 };

    it('matches its still at any size', () => {
        expect(focusFor('https://image.tmdb.org/t/p/original/abc.jpg', focus)).toBe(focus);
    });

    it('is not for any other still', () => {
        expect(focusFor('https://image.tmdb.org/t/p/w1280/xyz.jpg', focus)).toBeNull();
        expect(focusFor('https://image.tmdb.org/t/p/w1280/abc.jpg')).toBeNull();
    });

    it('falls back to the face marked for the still in STILL_FOCUS', () => {
        const [file, marked] = Object.entries(STILL_FOCUS)[0];
        const url = `https://image.tmdb.org/t/p/original/${file}`;
        expect(focusFor(url)).toEqual({ still: url, ...marked });
        expect(focusFor(url, focus)).toEqual({ still: url, ...marked });
    });
});

describe('stripFaceY', () => {
    it('lifts a marked face that sits below the clear line', () => {
        expect(stripFaceY(0.7, true, 0.45)).toBe(0.45);
    });

    it('leaves a face already above it', () => {
        expect(stripFaceY(0.3, true, 0.45)).toBe(0.3);
    });

    it('leaves a strip with no face marked, or no line', () => {
        expect(stripFaceY(0.5, false, 0.45)).toBe(0.5);
        expect(stripFaceY(0.7, true)).toBe(0.7);
    });
});

describe('teamStrips', () => {
    /** Where a strip's cut reaches across the photo at height `v`, as shares of its width. */
    const edges = (box: ReturnType<typeof teamStrips>[number], v: number) => {
        const [[tl], [tr], [br], [bl]] = box.clip;
        const at = (f: number) => box.left + f * box.width;
        return [at(tl * (1 - v) + bl * v), at(tr * (1 - v) + br * v)];
    };

    it('fits the strips inside the photo, slanted ends and all', () => {
        const strips = teamStrips(5, 0.4);
        expect(edges(strips[0], 1)[0]).toBeCloseTo(0);
        expect(edges(strips[4], 0)[1]).toBeCloseTo(1);
        // Each one leaves a sliver before the next.
        expect(edges(strips[1], 0.5)[0]).toBeGreaterThan(edges(strips[0], 0.5)[1]);
    });

    it('runs them off both sides when bled, so the photo is covered edge to edge', () => {
        const strips = teamStrips(7, 1);
        const bled = teamStrips(7, 1, true);
        expect(edges(bled[0], 0)[0]).toBeCloseTo(0);
        expect(edges(bled[0], 1)[0]).toBeLessThan(0);
        expect(edges(bled[6], 1)[1]).toBeCloseTo(1);
        expect(edges(bled[6], 0)[1]).toBeGreaterThan(1);
        expect(edges(strips[0], 0)[0]).toBeGreaterThan(0);
    });
});

describe('stripTarget', () => {
    it('keeps a face at the height the still has it, across the middle of what shows', () => {
        const [first, second] = teamStrips(4, 1, true);
        const inPhoto = (box: typeof first, x: number) => box.left + x * box.width;
        // A middle strip: the middle of its cut at that height.
        const middle = stripTarget(second, 0.3);
        expect(middle.y).toBe(0.3);
        const [left, right] = [
            second.clip[0][0] * 0.7 + second.clip[3][0] * 0.3,
            1 * 0.7 + second.clip[2][0] * 0.3,
        ];
        expect(middle.x).toBeCloseTo((left + right) / 2);
        // An end strip, cut off by the photo's edge: the middle of the part on it.
        const end = stripTarget(first, 0.5);
        const right0 = inPhoto(first, first.clip[1][0] * 0.5 + first.clip[2][0] * 0.5);
        expect(inPhoto(first, end.x)).toBeCloseTo(right0 / 2);
    });
});
