import { imagesOf } from './preload';
import { beat, stepAt, turnTimes } from './slides/format';

describe('imagesOf', () => {
    it('takes a slide’s first stills, its images and its reel at the reel’s size, once each', () => {
        const poster = 'https://example.com/poster.jpg';
        expect(
            imagesOf({
                id: 'a',
                node: null,
                stills: ['https://example.com/1.jpg', poster, 'https://example.com/3.jpg'],
                images: [poster, 'N/A', { url: 'https://example.com/art.jpg', cors: true }],
                reel: ['https://image.tmdb.org/t/p/w1280/r.jpg'],
            })
        ).toEqual([
            'https://example.com/1.jpg',
            poster,
            { url: 'https://example.com/art.jpg', cors: true },
            'https://image.tmdb.org/t/p/w300/r.jpg',
        ]);
    });
});

describe('turnTimes', () => {
    it('turns the cards left to right, saving the best for last after a pause', () => {
        const [first, best, last] = turnTimes([false, true, false], 3, 0.5);
        expect([first, last]).toEqual([3, 3.5]);
        expect(best).toBeCloseTo(4.4);
    });

    it('keeps the hand’s order when none is singled out', () => {
        expect(turnTimes([false, false], 2, 0.25)).toEqual([2, 2.25]);
    });
});

describe('stepAt', () => {
    it('is the step whose beat falls at a moment', () => {
        expect(beat(stepAt(4.7))).toBeCloseTo(4.7);
    });
});
