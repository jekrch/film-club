// The club is in US Central, and several things it records are dated by the day
// they fell on *there* — a trophy stamped at 9pm Central is past midnight UTC,
// and filing it under the next day would put it above the film it was given for
// (see `instantDayKey` in `src/utils/wallUtils.ts`). Pinning the suite to that
// zone rather than the machine's is what lets those dates be asserted at all,
// and it exercises a real offset instead of UTC's zero, where the bug hides.
process.env.TZ = 'America/Chicago';

/** @type {import('jest').Config} */
export default {
    testEnvironment: 'jsdom',
    setupFilesAfterEnv: ['./jest.setup.ts'],
    moduleNameMapper: {
        '\\.(css|less|scss|sass)$': 'identity-obj-proxy',
        '^@/(.*)$': '<rootDir>/src/$1',
        // react-markdown is ESM-only and node_modules isn't transformed, so any
        // test rendering a Markdown body would fail to parse it. The stub renders
        // the source text, which is what those tests assert on.
        '^react-markdown$': '<rootDir>/src/test-utils/ReactMarkdownStub.tsx',
        // Same story for the one remark plugin the Markdown component passes it.
        '^remark-breaks$': '<rootDir>/src/test-utils/remarkBreaksStub.ts',
        // `import.meta.env` is Vite syntax and a parse error in the CommonJS output
        // below. The stub reports "editing not configured", which is the state the
        // read-only surfaces are asserted in.
        '^.*config/editorEnv$': '<rootDir>/src/test-utils/editorEnvStub.ts',
        // jose is ESM-only too, and the worker's auth.ts calls it at module scope.
        // The stub exists so the pure helpers in that file can be tested; it
        // deliberately cannot verify a token. See the stub for why.
        '^jose$': '<rootDir>/src/test-utils/joseStub.ts',
    },
    transform: {
        '^.+\\.(t|j)sx?$': [
            'babel-jest',
            {
                // Inline so no project-wide Babel config exists for anything else
                // to pick up; Vite builds the site without Babel.
                babelrc: false,
                configFile: false,
                // CommonJS (preset-env's default under Jest) so JSON default imports
                // and CJS builds of ESM deps (react-router-dom, @testing-library)
                // resolve. Babel's CommonJS exports are plain assignments, which
                // `jest.spyOn(module, 'fn')` relies on; SWC's and esbuild's are
                // read-only getters it cannot replace.
                // Type-checking is owned by `bun run typecheck`: Babel only strips
                // types, which keeps the suite fast. (ts-jest needed TypeScript's
                // JavaScript API, which TypeScript 7 no longer ships.)
                presets: [
                    ['@babel/preset-env', { targets: { node: 'current' } }],
                    ['@babel/preset-react', { runtime: 'automatic' }],
                    '@babel/preset-typescript',
                ],
            },
        ],
    },
    collectCoverageFrom: [
        'src/**/*.{ts,tsx}',
        '!src/**/*.test.{ts,tsx}',
        '!src/test-utils/**',
        '!src/main.tsx',
        '!src/vite-env.d.ts',
    ],
};
