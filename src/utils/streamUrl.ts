import { fetchFilmSummary } from '../api/filmSummaries';
import type { StreamKind, StreamOffer } from '../types/list';

/**
 * Where a film streams: the rule for the link a member types, the name of the
 * service a link points at, and the list a row's Stream pill opens.
 *
 * A logged film's options come two ways. CI looks each film up on JustWatch
 * and stores every US service that has it on its summary (`streamOffers` in
 * `listFilms.json`, free first; see `enrich_list_films.py`). A member can also
 * paste their own link on their log entry, which heads the list — they know
 * where they actually watch it, and a film CI found nothing for still gets one.
 *
 * The worker validates the pasted link again on save (`validateStreamUrl` in
 * `worker/src/validate.ts`); this copy catches a typo while the member is
 * still looking at the field.
 */

/** Matches the worker's cap. */
export const STREAM_URL_LIMIT = 500;

export type StreamUrlResult = { value: string | null } | { error: string };

/**
 * Normalizes a typed link to what gets stored, or explains why it can't be.
 * `https` only: it becomes a link that opens in a new tab, and anything else is
 * either blocked or not a web page. Blank collapses to `null`, which means "use
 * the link CI found".
 */
export function parseStreamUrl(raw: string | null | undefined): StreamUrlResult {
    const trimmed = (raw ?? '').trim();
    if (trimmed === '') return { value: null };
    if (trimmed.length > STREAM_URL_LIMIT) {
        return {
            error: `That URL is ${trimmed.length} characters; the limit is ${STREAM_URL_LIMIT}.`,
        };
    }

    let parsed: URL;
    try {
        parsed = new URL(trimmed);
    } catch {
        return { error: 'That link needs to be a full URL, starting with https://.' };
    }
    if (parsed.protocol !== 'https:') {
        return { error: 'Streaming links must start with https://.' };
    }
    return { value: trimmed };
}

/** Hosts a link may point at, by the name a reader knows the service by. */
const SERVICES: readonly [string, string][] = [
    ['tubitv.com', 'Tubi'],
    ['pluto.tv', 'Pluto TV'],
    ['plex.tv', 'Plex'],
    ['youtube.com', 'YouTube'],
    ['kanopy.com', 'Kanopy'],
    ['hoopladigital.com', 'Hoopla'],
    ['netflix.com', 'Netflix'],
    ['max.com', 'Max'],
    ['hbomax.com', 'Max'],
    ['amazon.com', 'Prime Video'],
    ['primevideo.com', 'Prime Video'],
    ['hulu.com', 'Hulu'],
    ['disneyplus.com', 'Disney+'],
    ['tv.apple.com', 'Apple TV'],
    ['peacocktv.com', 'Peacock'],
    ['paramountplus.com', 'Paramount+'],
    ['criterionchannel.com', 'Criterion Channel'],
    ['mubi.com', 'MUBI'],
    ['shudder.com', 'Shudder'],
];

/**
 * The service a link points at — `Tubi`, `Criterion Channel` — or the bare
 * host for one this list doesn't know, so a member's own link to anywhere still
 * says where it goes. Null for something that isn't a URL.
 */
export function streamServiceName(url: string): string | null {
    let host: string;
    try {
        host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
        return null;
    }
    const known = SERVICES.find(([domain]) => host === domain || host.endsWith(`.${domain}`));
    return known ? known[1] : host;
}

/** One line of a film's Stream list. */
export interface StreamOption {
    url: string;
    /** `Tubi`, `Criterion Channel`, or the bare host for a service we don't know. */
    service: string;
    /** Null when nothing says what it costs: a member's own link to an unknown service. */
    kind: StreamKind | null;
    /** On a rental or a purchase, e.g. `"$3.99"`. */
    price?: string;
    /** The member's own link rather than one CI found. */
    own?: boolean;
}

/** Services that cost nothing to watch on, for a link that came with no label. */
const FREE_SERVICES = new Set(['Tubi', 'Pluto TV']);
const LIBRARY_SERVICES = new Set(['Kanopy', 'Hoopla']);
const SUBSCRIPTION_SERVICES = new Set([
    'Netflix',
    'Max',
    'Hulu',
    'Disney+',
    'Peacock',
    'Paramount+',
    'Criterion Channel',
    'MUBI',
    'Shudder',
]);

/**
 * What a service costs, guessed from its name alone, for a link that carries
 * no label: a member's own, or a club film's. Null where the service does both
 * (Prime Video, Apple TV and Plex have free, subscription and rental titles).
 */
const kindOf = (service: string): StreamKind | null =>
    FREE_SERVICES.has(service)
        ? 'free'
        : LIBRARY_SERVICES.has(service)
          ? 'library'
          : SUBSCRIPTION_SERVICES.has(service)
            ? 'subscription'
            : null;

const toOption = (url: string, kind?: StreamKind | null, extra: Partial<StreamOption> = {}) => {
    const service = streamServiceName(url);
    return service ? { url, service, kind: kind ?? kindOf(service), ...extra } : null;
};

/**
 * Every place a film can be watched, in the order the Stream list shows them:
 * the member's own link first, then what CI found, then — only when CI found
 * nothing, as for a club film, which CI doesn't look up — the film's own link.
 * One line per service: a member's own Tubi link replaces CI's Tubi line.
 */
export function resolveStreamOptions(
    own: string | null | undefined,
    offers: readonly StreamOffer[] | null | undefined,
    fallback?: string | null
): StreamOption[] {
    const options: StreamOption[] = [];
    const add = (option: StreamOption | null) => {
        if (option && !options.some((o) => o.service === option.service)) options.push(option);
    };
    if (own) add(toOption(own, null, { own: true }));
    for (const offer of offers ?? []) {
        add(toOption(offer.url, offer.kind, offer.price ? { price: offer.price } : {}));
    }
    if (fallback && !(offers && offers.length > 0)) add(toOption(fallback));
    return options;
}

/**
 * A logged film's whole Stream list, from its per-film file. The bundled index
 * carries only its best offer, which is enough for the pill; the rest load
 * when the pill is opened. Null when the file has none to add.
 */
export const loadStreamOptions = async (
    imdbID: string,
    own: string | null | undefined
): Promise<StreamOption[] | null> => {
    const full = await fetchFilmSummary(imdbID);
    return full?.streamOffers ? resolveStreamOptions(own, full.streamOffers) : null;
};

/** The filters' chip for "anything that costs nothing", beside the services. */
export const FREE_STREAM = 'Free';

/** What the filters know about where one film streams. */
export interface StreamFacts {
    /** Every service it is on, by name, in no particular order. */
    services: string[];
    /** Whether any of them costs nothing (a library card included). */
    free: boolean;
}

export const NO_STREAM_FACTS: StreamFacts = { services: [], free: false };

const isFreeKind = (kind: StreamKind | null) => kind === 'free' || kind === 'library';

/**
 * Where a film streams, for the filters: the services on its Stream list, plus
 * any the bundled index names by host alone ({@link ListFilmSummary.streamServices}).
 * Free is read off the list: offers are stored free first, so the one the index
 * keeps is free whenever any is.
 */
export function streamFacts(options: StreamOption[], hosts?: readonly string[]): StreamFacts {
    const services = new Set(options.map((option) => option.service));
    for (const host of hosts ?? []) {
        const name = streamServiceName(`https://${host}`);
        if (name) services.add(name);
    }
    return { services: [...services], free: options.some((option) => isFreeKind(option.kind)) };
}

/**
 * Whether a film is on any of the chosen services, {@link FREE_STREAM} meaning
 * any free one. An empty choice keeps everything. "Any", not "all": a reader
 * picks the services they have, and a film on one of them is one they can watch.
 */
export const matchesStream = (facts: StreamFacts, chosen: ReadonlySet<string>): boolean =>
    chosen.size === 0 ||
    (chosen.has(FREE_STREAM) && facts.free) ||
    facts.services.some((service) => chosen.has(service));

/** The order services read in the filters: the order {@link SERVICES} lists them. */
const SERVICE_ORDER = [...new Set(SERVICES.map(([, name]) => name))];

/**
 * The filter chips for a set of films: Free first if any is, then each service
 * any of them is on, in a fixed order (unknown hosts last, alphabetically),
 * each with how many films it covers.
 */
export function streamChoices(all: readonly StreamFacts[]): { value: string; count: number }[] {
    const counts = new Map<string, number>();
    let free = 0;
    for (const facts of all) {
        if (facts.free) free += 1;
        for (const service of facts.services) counts.set(service, (counts.get(service) ?? 0) + 1);
    }
    const rank = (name: string) => {
        const index = SERVICE_ORDER.indexOf(name);
        return index === -1 ? SERVICE_ORDER.length : index;
    };
    const services = [...counts.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    return [
        ...(free > 0 ? [{ value: FREE_STREAM, count: free }] : []),
        ...services.map((value) => ({ value, count: counts.get(value) ?? 0 })),
    ];
}
