import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { liveDataFiles, slimIndex, slimPersons } from './scripts/liveData.ts';
import { emojiDataFromPackages, readTwemoji, twemojiFiles } from './scripts/emojiData.ts';

/**
 * The Content Security Policy, injected into the built `index.html` only.
 *
 * What it protects is the editor's Google ID token, which `sessionStore.ts`
 * keeps in `sessionStorage` where any script running on this origin can read
 * it. Pinning `script-src` to this origin and the two third-party scripts the
 * site actually loads is what stops an injection from becoming such a script.
 * Nothing on the site is known to be injectable — `Markdown` escapes raw HTML
 * and the worker validates every stored URL — so this is the second line of
 * defense rather than a patch over a hole.
 *
 * It is a meta tag because GitHub Pages can't set response headers, which also
 * means `frame-ancestors` (header-only) can't be expressed. A meta policy only
 * governs what comes after it, so it goes straight after the charset.
 *
 * Build-only because the dev server injects an inline React Refresh preamble
 * that `script-src` would block. `vite preview` serves the build, and is where
 * a violation shows up in the console.
 *
 * Every origin added below widens what an injected script could reach.
 */
/**
 * The script that takes a returning redirect sign-in's token out of the address
 * bar (`src/auth/signinReturn.inline.js`; why it exists is explained there).
 *
 * It is inlined rather than loaded because it has to run before the analytics
 * tag sees the URL. An inline classic script runs during parsing, ahead of every
 * deferred script, and with no request that could fail and leave the token in
 * place. The CSP below allows exactly this text by its hash, so it is read once
 * and both plugins use the same copy.
 */
const SIGNIN_RETURN_SCRIPT = readFileSync(
    new URL('./src/auth/signinReturn.inline.js', import.meta.url),
    'utf8'
).trim();
const SIGNIN_RETURN_HASH = `'sha256-${createHash('sha256').update(SIGNIN_RETURN_SCRIPT).digest('base64')}'`;

function signinReturnScript(): Plugin {
    return {
        name: 'signin-return-script',
        // `pre`, so it runs before the CSP plugin, which puts its policy
        // directly after the charset and so above this script, as it must be.
        transformIndexHtml: {
            order: 'pre',
            handler(html) {
                // First script in <head>. Being inline is already enough to
                // beat a deferred one; being first also beats a tag that someone
                // later makes synchronous.
                const charset = '<meta charset="UTF-8" />';
                if (!html.includes(charset)) {
                    throw new Error(
                        'signin-return-script: no charset meta in index.html to follow'
                    );
                }
                return html.replace(
                    charset,
                    `${charset}\n        <script>${SIGNIN_RETURN_SCRIPT}</script>`
                );
            },
        },
    };
}

function contentSecurityPolicy(): Plugin {
    let editorOrigin = '';
    return {
        name: 'content-security-policy',
        apply: 'build',
        configResolved(config) {
            // The worker is the one origin that varies by deployment. Unset,
            // editing is off and nothing needs to reach it.
            const url: string | undefined = config.env.VITE_EDITOR_API_URL;
            editorOrigin = url ? new URL(url).origin : '';
        },
        transformIndexHtml(html) {
            const connect = [
                "'self'",
                'https://accounts.google.com',
                'https://analytics.jacobkrch.com',
                editorOrigin,
            ].filter(Boolean);
            const policy = [
                "default-src 'self'",
                // GIS and analytics, plus the sign-in return script by hash (the
                // only inline script). The JSON-LD block is data, not script, and
                // a policy doesn't apply to it.
                `script-src 'self' ${SIGNIN_RETURN_HASH} https://accounts.google.com/gsi/client https://analytics.jacobkrch.com`,
                // 'unsafe-inline' because React and framer-motion set style
                // attributes; injected style is a far smaller problem than script.
                "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/style",
                "font-src 'self' https://fonts.gstatic.com",
                // Posters and stills come from OMDb, TMDb, and any https URL a
                // member pastes; blob: is the avatar upload's preview.
                "img-src 'self' data: blob: https:",
                `connect-src ${connect.join(' ')}`,
                'frame-src https://accounts.google.com https://www.youtube-nocookie.com',
                "worker-src 'self'",
                "base-uri 'self'",
                "form-action 'self'",
                "object-src 'none'",
            ].join('; ');

            // Fail the build rather than ship a page without its policy.
            const charset = '<meta charset="UTF-8" />';
            if (!html.includes(charset)) {
                throw new Error('content-security-policy: no charset meta in index.html to follow');
            }
            return html.replace(
                charset,
                `${charset}\n        <meta http-equiv="Content-Security-Policy" content="${policy}" />`
            );
        },
    };
}

/**
 * The worker-owned data files, which `src/api/repoData.ts` re-reads at runtime.
 * Every one of them is also imported into the bundle.
 */
const LIVE_DATA_FILES = [
    'overrides.json',
    'lists.json',
    'trophies.json',
    'club.json',
    'responses.json',
];

/**
 * Publishes the files above at `/data/`, next to the app, along with the
 * generated ones that are *not* in the bundle (`scripts/liveData.ts`): every
 * member's watch log, each list film's full summary, and the slim film index.
 *
 * The bundled files are here because a visitor's bundle may be one deploy old.
 * The service worker serves the precached one until its update reloads the page.
 * A fetch from `/data/` reads whatever the latest deploy published. That is
 * the freshness the editors and the reaction threads need, from the site's own
 * origin rather than the repo's.
 *
 * The generated ones are here because this is the only place they are. A
 * watch-log commit doesn't rebuild the site at all: `data-deploy.yml` rewrites
 * just these files on `gh-pages`, using the same generator.
 *
 * In dev the same paths serve the working copies in `src/assets`, regenerated
 * per request so an edit to a log shows up on reload.
 */
function liveData(): Plugin {
    let assets = '';
    const read = (file: string) => readFileSync(resolve(assets, file));
    return {
        name: 'live-data',
        configResolved(config) {
            assets = resolve(config.root, 'src/assets');
        },
        configureServer(server) {
            server.middlewares.use('/data', (req, res, next) => {
                const file = (req.url ?? '').split('?')[0].replace(/^\//, '');
                const body = LIVE_DATA_FILES.includes(file)
                    ? read(file)
                    : liveDataFiles(assets).get(file);
                if (body === undefined) return next();
                res.setHeader('Content-Type', 'application/json');
                res.end(body);
            });
        },
        generateBundle() {
            for (const file of LIVE_DATA_FILES) {
                this.emitFile({ type: 'asset', fileName: `data/${file}`, source: read(file) });
            }
            for (const [file, source] of liveDataFiles(assets)) {
                this.emitFile({ type: 'asset', fileName: `data/${file}`, source });
            }
        },
    };
}

/**
 * Bundles `listFilms.json` as its slim index rather than the whole cache.
 *
 * `src/types/list.ts` imports the file as usual, and this cuts it down on the
 * way in to the fields a collapsed row draws (`slimSummary` in
 * `scripts/liveData.ts`). The rest of each summary is fetched from
 * `data/films/<id>.json` when a row's panel opens (`src/api/filmSummaries.ts`).
 * Tests import the full file, which is a superset, so they are unaffected.
 *
 * `enforce: 'pre'` so this sees the raw JSON before Vite's own JSON plugin
 * turns it into a module.
 */
function slimListFilms(): Plugin {
    return {
        name: 'slim-list-films',
        enforce: 'pre',
        transform(code, id) {
            if (!id.split('?')[0].endsWith('/src/assets/listFilms.json')) return null;
            return { code: JSON.stringify(slimIndex(JSON.parse(code))), map: null };
        },
    };
}

/**
 * Bundles `persons.json` as its slim form, the same way: name, headshot and
 * dates for everyone with a birthday, which is what the retrospective's age
 * match reads (`slimPersons` in `scripts/liveData.ts`, imported by
 * `src/utils/personDates.ts`). One person's whole record, biography and all,
 * is fetched from `data/persons/<id>.json` when the credits dialog opens
 * (`src/utils/personUtils.ts`). Tests import the full file, a superset.
 */
function slimPersonsData(): Plugin {
    return {
        name: 'slim-persons',
        enforce: 'pre',
        transform(code, id) {
            if (!id.split('?')[0].endsWith('/src/assets/persons.json')) return null;
            return { code: JSON.stringify(slimPersons(JSON.parse(code))), map: null };
        },
    };
}

/**
 * Every emoji, for the watch-along picker (`scripts/emojiData.ts`).
 *
 * The Twemoji art is copied to `/emoji/` on build and served from
 * `node_modules` in dev, so the 3,700-odd files never enter the repo. The
 * service worker doesn't precache them (`globIgnores` below); the image cache
 * keeps the ones a member actually sees.
 *
 * The names and categories are a virtual module, `virtual:emoji-data`, which
 * the picker imports on demand, so it is its own chunk.
 */
function emojiAssets(): Plugin {
    const id = 'virtual:emoji-data';
    return {
        name: 'emoji-assets',
        resolveId(source) {
            return source === id ? `\0${id}` : undefined;
        },
        load(resolved) {
            if (resolved !== `\0${id}`) return undefined;
            return `export default ${JSON.stringify(emojiDataFromPackages())};`;
        },
        configureServer(server) {
            server.middlewares.use('/emoji', (req, res, next) => {
                const body = readTwemoji((req.url ?? '').split('?')[0].replace(/^\//, ''));
                if (!body) return next();
                res.setHeader('Content-Type', 'image/svg+xml');
                res.setHeader('Cache-Control', 'max-age=86400');
                res.end(body);
            });
        },
        generateBundle() {
            for (const name of twemojiFiles()) {
                this.emitFile({
                    type: 'asset',
                    fileName: `emoji/${name}`,
                    source: readTwemoji(name)!,
                });
            }
        },
    };
}

export default defineConfig({
    plugins: [
        react({
            jsxRuntime: 'automatic',
        }),
        tailwindcss(),
        contentSecurityPolicy(),
        signinReturnScript(),
        slimListFilms(),
        slimPersonsData(),
        liveData(),
        emojiAssets(),
        VitePWA({
            registerType: 'autoUpdate', // Automatically update the SW when new content is available
            // `null`, not 'auto': src/main.tsx registers via `virtual:pwa-register`,
            // which is the only path that reloads the page on update. Leaving this on
            // 'auto' risks falling back to the inject-a-script behavior, which registers
            // the SW but leaves the stale page rendered.
            injectRegister: null,
            workbox: {
                globPatterns: ['**/*.{js,css,html,ico,png,svg,json,woff,woff2,ttf,eot,otf}'], // Files to precache
                // Not the live data files (see `liveData`). A precached copy is
                // exactly the stale one they are fetched to get past.
                globIgnores: ['**/node_modules/**/*', 'data/**', 'emoji/**'],
                // The bundled data (films.json + persons.json) makes individual chunks
                // exceed Workbox's 2 MiB default. Raise the ceiling so they still precache
                // for offline use; headroom left for the dataset growing over time.
                maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
                runtimeCaching: [
                    {
                        // Cache JSON data files (films.json, club.json)
                        // Strategy: StaleWhileRevalidate - serve from cache if available, then update in background.
                        // This ensures users get data fast, and it gets updated when they are online.
                        //
                        // Not `/data/`. `src/api/repoData.ts` reads the live data files
                        // from there precisely to get something newer than the bundle,
                        // and stale-while-revalidate would hand it the copy from the
                        // previous visit instead.
                        urlPattern: ({ url }) =>
                            !url.pathname.startsWith('/data/') && url.pathname.endsWith('.json'),
                        handler: 'StaleWhileRevalidate',
                        options: {
                            cacheName: 'json-data-cache',
                            expiration: {
                                maxEntries: 20, // Max number of JSON files to cache
                                maxAgeSeconds: 60 * 60 * 24 * 7, // 7 Days
                            },
                            cacheableResponse: {
                                statuses: [0, 200], // Cache opaque responses and successful responses
                            },
                        },
                    },
                    {
                        // The credits dialog's per-person records. The one part of
                        // `/data/` that isn't live: they change only with a full
                        // deploy, so a cached copy is as good as a fresh one, and
                        // keeping it lets a dialog opened before work offline.
                        urlPattern: ({ url }) => url.pathname.startsWith('/data/persons/'),
                        handler: 'StaleWhileRevalidate',
                        options: {
                            cacheName: 'person-data-cache',
                            expiration: {
                                maxEntries: 300,
                                maxAgeSeconds: 60 * 60 * 24 * 30, // 30 Days
                            },
                            cacheableResponse: {
                                statuses: [0, 200],
                            },
                        },
                    },
                    {
                        // Cache images (posters, profile pictures)
                        // Strategy: CacheFirst - if image is in cache, serve it. Otherwise, fetch from network and then cache.
                        urlPattern: ({ request }) => request.destination === 'image',
                        handler: 'CacheFirst',
                        options: {
                            cacheName: 'image-cache',
                            expiration: {
                                maxEntries: 200, // Adjust based on expected number of images
                                maxAgeSeconds: 60 * 60 * 24 * 30, // 30 Days
                            },
                            cacheableResponse: {
                                statuses: [0, 200],
                            },
                        },
                    },
                    {
                        // Cache the Google Fonts stylesheet and files that index.html loads.
                        urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
                        handler: 'CacheFirst',
                        options: {
                            cacheName: 'google-fonts-cache',
                            expiration: {
                                maxEntries: 10,
                                maxAgeSeconds: 60 * 60 * 24 * 365, // 1 year
                            },
                            cacheableResponse: {
                                statuses: [0, 200],
                            },
                        },
                    },
                    {
                        urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
                        handler: 'CacheFirst',
                        options: {
                            cacheName: 'google-fonts-cache', // Can use the same cache name
                            expiration: {
                                maxEntries: 10,
                                maxAgeSeconds: 60 * 60 * 24 * 365, // 1 year
                            },
                            cacheableResponse: {
                                statuses: [0, 200],
                            },
                        },
                    },
                ],
            },
            manifest: {
                name: 'Criterion Club',
                short_name: 'FilmClub',
                description:
                    '4-5 friends who watch Criterion Channel films and rate them on a 9-point scale. Is this a podcast?',
                // The page colour, matching index.html's theme-color and the
                // field the icons are drawn on.
                theme_color: '#0f172b',
                background_color: '#0f172b',
                icons: [
                    {
                        src: '/pillar-192x192.png',
                        sizes: '192x192',
                        type: 'image/png',
                    },
                    {
                        src: '/pillar-512x512.png',
                        sizes: '512x512',
                        type: 'image/png',
                    },
                    {
                        src: '/pillar-maskable-512x512.png', // A maskable icon
                        sizes: '512x512',
                        type: 'image/png',
                        purpose: 'maskable',
                    },
                ],
            },
            devOptions: {
                // Keep the service worker OFF during `vite dev` so local edits show up
                // without a hard refresh. The real SW still runs in `vite build` +
                // `vite preview`, which is where you should test PWA/caching behavior.
                enabled: false,
                type: 'module',
            },
        }),
    ],
    publicDir: 'public',
    base: '/',
    server: {
        port: 5173,
        strictPort: true,
        fs: {
            allow: ['..'],
        },
        hmr: {
            overlay: true,
            protocol: 'ws',
            host: 'localhost',
            port: 5173,
            clientPort: 5173,
        },
        watch: {
            usePolling: true,
            interval: 300,
            ignored: ['**/node_modules/**', '**/.git/**', '**/dist/**'],
        },
    },
    optimizeDeps: {
        include: ['react', 'react-dom', 'react-router-dom', 'framer-motion'],
        exclude: [],
    },
    build: {
        sourcemap: true,
        rollupOptions: {
            output: {
                // Keep the large bundled data in their own chunks so they cache-bust
                // independently of the app/vendor code (films.json + persons.json change
                // on every daily sync), and so no single chunk balloons the app shell.
                //
                // Only React and the router go in `vendor`: every page needs them, and
                // they change far less often than the app. Every other library is left
                // to follow the pages that import it, so Highcharts and React Flow load
                // with the almanac rather than on every first visit (see the lazy
                // pages in src/App.tsx). Putting all of node_modules here, as this used
                // to, would pull them all back into the first download.
                manualChunks(id) {
                    if (id.includes('src/assets/persons.json')) return 'persons-data';
                    if (id.includes('src/assets/films.json')) return 'films-data';
                    if (
                        /node_modules\/(react|react-dom|scheduler|react-router|react-router-dom|cookie|set-cookie-parser)\//.test(
                            id
                        )
                    ) {
                        return 'vendor';
                    }
                },
            },
        },
    },
});
