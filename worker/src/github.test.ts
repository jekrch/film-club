import { HttpError } from './errors';
import { readJson, WATCHED_DIR, watchedPath } from './github';
import type { Env } from './types';

describe('watchedPath', () => {
    it("puts each member's log in its own file", () => {
        expect(watchedPath('Jacob')).toBe(`${WATCHED_DIR}/jacob.json`);
        expect(watchedPath('Mary Ann')).toBe(`${WATCHED_DIR}/mary-ann.json`);
    });

    // Callers pass a resolved member name, never raw input. This is what makes
    // one that didn't fail closed instead of writing somewhere else.
    it.each(['', '../', '!!!'])('refuses a name with nothing to slug: %p', (name) => {
        expect(() => watchedPath(name)).toThrow(HttpError);
    });

    it('never leaves the watch-log directory', () => {
        expect(watchedPath('../../src/assets/films')).toBe(`${WATCHED_DIR}/src-assets-films.json`);
    });
});

describe('readJson', () => {
    const realFetch = globalThis.fetch;
    afterEach(() => {
        globalThis.fetch = realFetch;
    });

    it('reads a file too large for GitHub to include in its answer', async () => {
        const answer = (body: unknown) => ({
            ok: true,
            status: 200,
            json: async () => body,
            text: async () => JSON.stringify(body),
        });
        globalThis.fetch = (async (url: string) =>
            url.endsWith('/git/blobs/abc')
                ? answer({ films: ['Amélie'] })
                : answer({ content: '', encoding: 'none', sha: 'abc' })) as unknown as typeof fetch;

        const env = { GITHUB_REPO: 'o/r', GITHUB_TOKEN: 't' } as Env;
        expect(await readJson(env, 'big.json')).toEqual({
            data: { films: ['Amélie'] },
            sha: 'abc',
        });
    });
});
