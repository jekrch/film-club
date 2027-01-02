import { Suspense, useEffect } from 'react';
import { HashRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Navbar from './components/layout/Navbar';
import Footer from './components/layout/Footer';
import CorinthianPillar from './components/layout/CorinthianPillar';
import { Snowfall } from './components/layout/SeasonalDecor';
import HomePage from './pages/HomePage';
import FilmsPage from './pages/FilmsPage';
import FilmDetailPage from './pages/FilmDetailPage';
import NotFoundPage from './pages/NotFoundPage';
import { lazyPage, preloadOnIntent, preloadWhenIdle, type LazyPage } from './utils/lazyPage';
import { currentSeason } from './utils/season';
import { ViewSettingsProvider } from './contexts/ViewSettingsContext';
import { OverridesProvider } from './contexts/OverridesContext';
import { TrophiesProvider } from './contexts/TrophiesContext';
import { ResponsesProvider } from './contexts/ResponsesContext';
import { ClubAuthProvider } from './auth/GoogleAuth';
import './index.css';
import ScrollToTop from './components/layout/ScrollToTop';
import PageTransition from './components/layout/PageTransition';
import ErrorBoundary from './components/common/ErrorBoundary';
import WatchResumePill from './components/watch/WatchResumePill';

// Home, films and a film page are in the first download: they're where visits
// start, and a poster click morphs straight into a film page under flushSync
// (utils/viewTransitions), which has to find it ready. Every other page is its
// own chunk, preloaded once the first page is idle; see utils/lazyPage.
const WallPage = lazyPage(() => import('./pages/WallPage'));
const AlmanacPage = lazyPage(() => import('./pages/AlmanacPage'));
const ProfilePage = lazyPage(() => import('./pages/ProfilePage'));
const ScreeningsPage = lazyPage(() => import('./pages/ScreeningsPage'));
const AboutPage = lazyPage(() => import('./pages/AboutPage'));
const ListPage = lazyPage(() => import('./pages/ListPage'));
const WatchedPage = lazyPage(() => import('./pages/WatchedPage'));
const ListEditorPage = lazyPage(() => import('./pages/ListEditorPage'));
const RetrospectivePage = lazyPage(() => import('./pages/RetrospectivePage'));
const WatchAlongPage = lazyPage(() => import('./pages/WatchAlongPage'));
const WatchBrowsePage = lazyPage(() => import('./pages/WatchBrowsePage'));

/** The page a link's path leads to, if it's one that loads on demand. */
const lazyPageFor = (path: string): LazyPage | undefined => {
    if (path.startsWith('/log') || path.startsWith('/wall')) return WallPage;
    if (path.startsWith('/almanac')) return AlmanacPage;
    if (path.startsWith('/profile/')) return ProfilePage;
    if (path.startsWith('/screenings')) return ScreeningsPage;
    if (path.startsWith('/about')) return AboutPage;
    if (/^\/lists\/(new|[^/?]+\/edit)/.test(path)) return ListEditorPage;
    if (path.startsWith('/lists/')) return ListPage;
    if (path.startsWith('/watched/')) return WatchedPage;
    if (path.startsWith('/retrospective')) return RetrospectivePage;
    if (/^\/watch\/[^/?]+\/reactions/.test(path)) return WatchBrowsePage;
    if (path.startsWith('/watch/')) return WatchAlongPage;
    return undefined;
};

/** Idle preloads, most likely next first. */
const IDLE_PRELOADS = [
    WallPage.preload,
    AlmanacPage.preload,
    ProfilePage.preload,
    ScreeningsPage.preload,
    AboutPage.preload,
    ListPage.preload,
    WatchedPage.preload,
    ListEditorPage.preload,
    RetrospectivePage.preload,
];

// TEMP: throws so the ErrorBoundary's crash screen can be previewed at /#/__crash.
function CrashPreview(): never {
    throw new Error('Crash screen preview');
}

function AppContent() {
    const location = useLocation();
    // The pages that raise a colonnade of their own — the home page's pair and
    // the log's single left pillar — go without the site-wide one behind them.
    // Two sets of columns in one view read as an accident rather than as
    // architecture.
    const drawsOwnPillars = location.pathname === '/' || location.pathname === '/log';

    const season = currentSeason();

    return (
        // `isolate` gives the shell its own stacking context, so the backdrop's
        // z-index of -1 lands just above this background and below everything
        // else on the page. See `.site-backdrop` in index.css.
        //
        // The page runs edge to edge under iOS's bars (`viewport-fit=cover` in
        // index.html) so the backdrop can light them; the safe-area padding
        // keeps the nav out from under the status bar, the footer clear of the
        // home indicator, and both clear of the notch in landscape. Each inset
        // is 0 everywhere else.
        <div className="relative isolate flex flex-col min-h-screen bg-page font-se overflow-x-clip pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
            <div className="site-backdrop" aria-hidden="true" />
            {season && <Snowfall season={season} />}

            {/* Background pillar wrapper - stretches to full document height */}
            {!drawsOwnPillars && (
                <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
                    <CorinthianPillar
                        side="right"
                        flipped
                        width={250}
                        className="!opacity-[0.05]"
                    />
                </div>
            )}

            <Navbar />

            <main className="flex-grow w-full relative z-10">
                {/* Only reached by a page opened before its chunk arrived (see
                    utils/lazyPage). Outside the transition, so the page's fade
                    starts when the page does. The height keeps the footer down. */}
                <Suspense fallback={<div className="min-h-screen" />}>
                    <PageTransition>
                        <Routes>
                            <Route path="/" element={<HomePage />} />
                            <Route path="/films" element={<FilmsPage />} />
                            {/* The club's activity in one chronological column. Reads
                the same four bundled files the pages below do; see
                `utils/wallUtils.ts`. */}
                            <Route path="/log" element={<WallPage />} />
                            {/* The page's old name, kept so bookmarks and shared links
                still land. `replace`, so Back doesn't bounce off it. */}
                            <Route path="/wall" element={<Navigate to="/log" replace />} />
                            <Route path="/films/:imdbId" element={<FilmDetailPage />} />
                            <Route path="/watch/:imdbId" element={<WatchAlongPage />} />
                            {/* Every member's reactions to read through, without the clock. */}
                            <Route path="/watch/:imdbId/reactions" element={<WatchBrowsePage />} />
                            <Route path="/screenings" element={<ScreeningsPage />} />
                            <Route path="/about" element={<AboutPage />} />
                            <Route path="/almanac" element={<AlmanacPage />} />
                            <Route path="/profile/:memberName" element={<ProfilePage />} />
                            {/* The static segments outrank `/lists/:listId`, so "new" is the
                editor rather than a list whose id happens to be "new". */}
                            <Route path="/lists/new" element={<ListEditorPage />} />
                            <Route path="/lists/:listId/edit" element={<ListEditorPage />} />
                            <Route path="/lists/:listId" element={<ListPage />} />
                            {/* A member's personal watch log. Not under /films: nothing here is
                a club film, and the two must never share a surface. */}
                            <Route path="/watched/:memberName" element={<WatchedPage />} />
                            {/* The year-end report: the club's year, or one member's. Every
                figure is computed from the files above; see
                `utils/retrospectiveUtils.ts`. */}
                            <Route
                                path="/retrospective"
                                element={
                                    <Navigate
                                        to={`/retrospective/${new Date().getFullYear()}`}
                                        replace
                                    />
                                }
                            />
                            {/* One route for the club's year and each member's, so moving
                between them keeps the page mounted and animates in place. */}
                            <Route
                                path="/retrospective/:year/:memberName?"
                                element={<RetrospectivePage />}
                            />
                            {/* TEMP: preview of the crash screen. Remove before committing. */}
                            <Route path="/__crash" element={<CrashPreview />} />
                            <Route path="*" element={<NotFoundPage />} />
                        </Routes>
                    </PageTransition>
                </Suspense>
            </main>

            <Footer />
            <WatchResumePill />
        </div>
    );
}

function App() {
    useEffect(() => {
        const stopIdle = preloadWhenIdle(IDLE_PRELOADS);
        const stopIntent = preloadOnIntent(lazyPageFor);
        return () => {
            stopIdle();
            stopIntent();
        };
    }, []);

    if (import.meta.hot) {
        import.meta.hot.accept();
    }

    return (
        <ViewSettingsProvider>
            {/* Holds an editing session in memory. Mounting it costs nothing on an
          ordinary page view: no script loads and no request is made until a
          member opens an editing surface and signs in. */}
            <ClubAuthProvider>
                {/* One fetch of `overrides.json` for the whole session, rather than
              one per film page. Inert until someone signs in. */}
                <OverridesProvider>
                    {/* The club's trophies, serving the bundled file until a member
                  signs in and the live one is worth fetching. */}
                    <TrophiesProvider>
                        {/* Reactions and comments on log entries. Fetched live for
                      everyone, but only once something on the page shows one. */}
                        <ResponsesProvider>
                            {/* Synchronous route updates. Left to its default the
                              router wraps every navigation in startTransition,
                              which flushSync can't hurry, so the poster morph
                              (utils/viewTransitions) would capture the page
                              being left instead of the film page. All data is
                              bundled and nothing suspends, so a transition buys
                              nothing here. */}
                            <Router useTransitions={false}>
                                <ScrollToTop />
                                <ErrorBoundary>
                                    <AppContent />
                                </ErrorBoundary>
                            </Router>
                        </ResponsesProvider>
                    </TrophiesProvider>
                </OverridesProvider>
            </ClubAuthProvider>
        </ViewSettingsProvider>
    );
}

export default App;
