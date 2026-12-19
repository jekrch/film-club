import {
    FREE_STREAM,
    NO_STREAM_FACTS,
    matchesStream,
    parseStreamUrl,
    resolveStreamOptions,
    streamChoices,
    streamFacts,
    streamServiceName,
} from './streamUrl';

describe('parseStreamUrl', () => {
    it('keeps an https link and collapses blank to null', () => {
        expect(parseStreamUrl(' https://tubitv.com/movies/1 ')).toEqual({
            value: 'https://tubitv.com/movies/1',
        });
        expect(parseStreamUrl('')).toEqual({ value: null });
        expect(parseStreamUrl(undefined)).toEqual({ value: null });
    });

    it('refuses anything that is not an https URL', () => {
        expect(parseStreamUrl('http://tubitv.com/movies/1')).toHaveProperty('error');
        expect(parseStreamUrl('javascript:alert(1)')).toHaveProperty('error');
        expect(parseStreamUrl('tubitv.com/movies/1')).toHaveProperty('error');
        expect(parseStreamUrl(`https://x.example/${'a'.repeat(500)}`)).toHaveProperty('error');
    });
});

describe('streamServiceName', () => {
    it('names the services it knows, subdomains included', () => {
        expect(streamServiceName('https://tubitv.com/movies/1')).toBe('Tubi');
        expect(streamServiceName('https://www.amazon.com/gp/video/detail/x')).toBe('Prime Video');
        expect(streamServiceName('https://play.hbomax.com/show/x')).toBe('Max');
        expect(streamServiceName('https://watch.plex.tv/movie/x')).toBe('Plex');
        expect(streamServiceName('https://www.criterionchannel.com/films/x')).toBe(
            'Criterion Channel'
        );
    });

    it('falls back to the bare host, and null for a non-URL', () => {
        expect(streamServiceName('https://www.filmstruck.example/x')).toBe('filmstruck.example');
        expect(streamServiceName('not a url')).toBeNull();
    });
});

describe('resolveStreamOptions', () => {
    const offers = [
        { url: 'https://tubitv.com/movies/1', kind: 'free' as const },
        { url: 'https://www.netflix.com/title/1', kind: 'subscription' as const },
        { url: 'https://tv.apple.com/x', kind: 'rent' as const, price: '$3.99' },
    ];

    it('lists what CI found, in its order, named and priced', () => {
        expect(resolveStreamOptions(null, offers)).toEqual([
            { url: 'https://tubitv.com/movies/1', service: 'Tubi', kind: 'free' },
            { url: 'https://www.netflix.com/title/1', service: 'Netflix', kind: 'subscription' },
            { url: 'https://tv.apple.com/x', service: 'Apple TV', kind: 'rent', price: '$3.99' },
        ]);
    });

    it('puts the member’s own link first, in place of CI’s line for that service', () => {
        const options = resolveStreamOptions('https://www.netflix.com/title/2', offers);
        expect(options.map((o) => o.url)).toEqual([
            'https://www.netflix.com/title/2',
            'https://tubitv.com/movies/1',
            'https://tv.apple.com/x',
        ]);
        expect(options[0]).toMatchObject({ own: true, kind: 'subscription' });
    });

    it('guesses what a label-less link costs only where the service says', () => {
        expect(resolveStreamOptions('https://tubitv.com/x', null)[0].kind).toBe('free');
        expect(resolveStreamOptions('https://www.amazon.com/x', null)[0].kind).toBeNull();
        expect(resolveStreamOptions('https://odd.example/x', null)[0]).toMatchObject({
            service: 'odd.example',
            kind: null,
        });
    });

    it('uses the fallback only when CI found nothing', () => {
        const criterion = 'https://www.criterionchannel.com/videos/naked';
        expect(resolveStreamOptions(null, null, criterion)).toEqual([
            { url: criterion, service: 'Criterion Channel', kind: 'subscription' },
        ]);
        expect(resolveStreamOptions(null, offers, criterion)).toHaveLength(3);
        expect(resolveStreamOptions(null, [], null)).toEqual([]);
    });
});

describe('stream filter helpers', () => {
    const facts = (services: string[], free = false) => ({ services, free });

    it('reads services from the list and the index’s hosts, and free from the list', () => {
        const options = resolveStreamOptions(null, [
            { url: 'https://tubitv.com/movies/1', kind: 'free' },
        ]);
        expect(streamFacts(options, ['www.netflix.com', 'tubitv.com'])).toEqual({
            services: ['Tubi', 'Netflix'],
            free: true,
        });
        expect(streamFacts([], undefined)).toEqual(NO_STREAM_FACTS);
    });

    it('matches any chosen service, or any free one for Free', () => {
        expect(matchesStream(facts(['Max']), new Set())).toBe(true);
        expect(matchesStream(facts(['Max']), new Set(['Max', 'Netflix']))).toBe(true);
        expect(matchesStream(facts(['Max']), new Set(['Netflix']))).toBe(false);
        expect(matchesStream(facts(['Tubi'], true), new Set([FREE_STREAM]))).toBe(true);
        expect(matchesStream(facts(['Netflix']), new Set([FREE_STREAM]))).toBe(false);
    });

    it('offers Free first, then services in a fixed order, with counts', () => {
        expect(
            streamChoices([
                facts(['Criterion Channel', 'Tubi'], true),
                facts(['Netflix', 'Criterion Channel']),
                facts(['odd.example']),
                facts([]),
            ])
        ).toEqual([
            { value: FREE_STREAM, count: 1 },
            { value: 'Tubi', count: 1 },
            { value: 'Netflix', count: 1 },
            { value: 'Criterion Channel', count: 2 },
            { value: 'odd.example', count: 1 },
        ]);
        expect(streamChoices([facts([])])).toEqual([]);
    });
});
