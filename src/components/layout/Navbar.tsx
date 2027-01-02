import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type FC,
    type RefObject,
} from 'react';
import { motion } from 'framer-motion';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import classNames from 'classnames';
import { Cross as Hamburger } from 'hamburger-react';
import NavAuthControl from '../../auth/NavAuthControl';
import { PillarMark } from './CorinthianPillar';
import { StringLights } from './SeasonalDecor';
import SearchPalette from '../search/SearchPalette';
import { currentSeason } from '../../utils/season';
import { isApplePlatform, useSearchHotkey } from '../../hooks/useSearchHotkey';

const links = [
    { to: '/', label: 'Home' },
    { to: '/films', label: 'Films' },
    // Next to Films rather than at the end: the two are the same history read
    // two ways, one by film and one by date.
    { to: '/log', label: 'Log' },
    { to: '/screenings', label: 'Screenings' },
    { to: '/about', label: 'About' },
    { to: '/almanac', label: 'Almanac' },
];

/**
 * Desktop nav item: letterspaced small caps, with the current page marked by a
 * hairline beneath it rather than a filled pill.
 *
 * The type echoes the `chip` button variant and the detail page's field labels
 * (`uppercase tracking-[0.15em]`), and the hairline echoes the h-px section
 * rules there — so the nav belongs to the same system as the cards below it
 * instead of introducing a third idiom. `space-x-7` on the row, because
 * letterspaced caps need more air between them than sentence case does.
 *
 * The hairline itself isn't drawn here: it's one shared {@link NavIndicator}
 * that glides to whichever link is current.
 */
const desktopLink = ({ isActive }: { isActive: boolean }) =>
    classNames(
        'relative px-1 py-2 text-[11px] font-medium uppercase tracking-[0.15em] transition-colors duration-300',
        isActive ? 'text-slate-100' : 'text-slate-400 hover:text-slate-100'
    );

interface IndicatorBox {
    x: number;
    width: number;
    top: number;
    visible: boolean;
    /** Move without gliding: first paint, a resize, or reappearing from hidden. */
    instant: boolean;
}

/**
 * The current-page hairline, as one element that travels between links rather
 * than one per link fading in and out, so a navigation reads as a single
 * movement across the nav.
 *
 * Positioned by measuring the link NavLink marks `aria-current="page"`, and
 * moved purely by transform (a 1px line scaled to the link's width) on a CSS
 * transition, so the compositor runs it: a heavy page mounting underneath, the
 * almanac's charts say, can't stall the glide the way a JS-driven animation
 * would be. Within the row, too, so ScrollToTop can't drag it off course. The
 * curve and duration are `page-enter`'s, so the hairline lands with the page.
 *
 * On a page no link owns (a profile, say) it fades where it stands, and coming
 * back it fades in at its destination instead of sliding in from a stale spot.
 */
const NavIndicator: FC<{ row: RefObject<HTMLDivElement | null>; pathname: string }> = ({
    row,
    pathname,
}) => {
    const [box, setBox] = useState<IndicatorBox>({
        x: 0,
        width: 0,
        top: 0,
        visible: false,
        instant: true,
    });

    const measure = useCallback(
        (instant: boolean) => {
            const active = row.current?.querySelector<HTMLElement>('a[aria-current="page"]');
            setBox((prev) =>
                active
                    ? {
                          x: active.offsetLeft,
                          width: active.offsetWidth,
                          top: active.offsetTop + active.offsetHeight,
                          visible: true,
                          instant: instant || !prev.visible,
                      }
                    : { ...prev, visible: false, instant: true }
            );
        },
        [row]
    );

    // Layout effect: measure before paint, so the glide starts on the same frame
    // the new page does.
    useLayoutEffect(() => measure(false), [measure, pathname]);

    // Webfonts swapping in and breakpoint changes shift the links; follow them
    // without a glide. (jsdom has no ResizeObserver.)
    useEffect(() => {
        const element = row.current;
        if (!element || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(() => measure(true));
        observer.observe(element);
        return () => observer.disconnect();
    }, [measure, row]);

    return (
        <span
            aria-hidden="true"
            className={classNames(
                'pointer-events-none absolute left-0 h-px w-px origin-left bg-blue-400/60',
                'transition-[transform,opacity] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
                box.instant ? 'duration-[0ms,250ms]' : 'duration-[420ms,250ms]',
                box.visible ? 'opacity-100' : 'opacity-0'
            )}
            // margin: 0 against the row's space-x, which would offset an absolute child.
            style={{
                top: box.top,
                margin: 0,
                transform: `translateX(${box.x}px) scaleX(${box.width})`,
            }}
        />
    );
};

/**
 * Mobile nav item. An underline reads as an afterthought on a full-width row,
 * so the current page is marked with a left rule instead.
 */
const mobileLink = ({ isActive }: { isActive: boolean }) =>
    classNames(
        'block border-l py-2 pl-3 text-base font-medium transition-colors duration-200',
        isActive
            ? 'border-blue-400/60 text-slate-100'
            : 'border-transparent text-slate-400 hover:border-slate-600 hover:text-slate-100'
    );

/**
 * The search trigger: the glyph and nothing else, so it sits in the nav as quietly
 * as the links do. The shortcut is in its tooltip for whoever wants it.
 *
 * No focus outline, unlike every other button: closing the palette hands focus
 * back here, and a ring left standing on the nav afterwards reads as stuck.
 */
const SearchTrigger: FC<{ onOpen: () => void; className?: string }> = ({ onOpen, className }) => {
    const [shortcut] = useState(() => (isApplePlatform() ? '⌘K' : 'Ctrl+K'));
    return (
        <button
            type="button"
            onClick={onOpen}
            aria-label="Search"
            aria-keyshortcuts="Meta+K Control+K"
            title={`Search (${shortcut})`}
            className={classNames(
                'flex items-center justify-center rounded-full text-slate-400 outline-none transition-colors duration-200 hover:text-slate-100 focus-visible:outline-none',
                className
            )}
        >
            <MagnifyingGlassIcon className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
    );
};

const Navbar = () => {
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [isSearchOpen, setIsSearchOpen] = useState(false);

    const openSearch = useCallback(() => {
        setIsMenuOpen(false);
        setIsSearchOpen(true);
    }, []);
    const toggleSearch = useCallback(() => {
        setIsMenuOpen(false);
        setIsSearchOpen((open) => !open);
    }, []);
    useSearchHotkey(toggleSearch);

    // Back and Forward move the page out from under the palette; it goes too.
    const { pathname } = useLocation();
    useEffect(() => setIsSearchOpen(false), [pathname]);

    const season = currentSeason();

    const desktopRow = useRef<HTMLDivElement>(null);

    return (
        // Transparent, separated from the page by a hairline rather than by a bar
        // of colour — the same way cards are defined by their edge.
        <nav className="relative border-b border-slate-800/70">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex items-center justify-between h-16">
                    {/* Logo */}
                    <div className="flex items-center">
                        <Link
                            to="/"
                            className="group flex items-center text-slate-300 hover:text-slate-100 transition-colors duration-200"
                        >
                            <span className="whitespace-nowrap text-xl font-bold tracking-tight">
                                Criterion Club
                            </span>
                            <PillarMark
                                snowy={season !== null}
                                confetti={season === 'newyear'}
                                className="ml-3 h-[1.22em] w-auto opacity-60 transition-opacity duration-200 group-hover:opacity-100"
                            />
                        </Link>
                    </div>
                    {/* Desktop menu. The sign-in control sits past the links with more
              air than the links give each other, so it reads as a separate
              thing rather than a fifth destination. */}
                    <div className="hidden lg:flex ml-10 items-center gap-8">
                        <div ref={desktopRow} className="relative flex items-baseline space-x-7">
                            {links.map((link) => (
                                <NavLink
                                    key={link.to}
                                    to={link.to}
                                    end={link.to === '/'}
                                    className={desktopLink}
                                >
                                    {link.label}
                                </NavLink>
                            ))}
                            <NavIndicator row={desktopRow} pathname={pathname} />
                        </div>
                        <div className="flex items-center gap-5">
                            <SearchTrigger onOpen={openSearch} className="-m-1.5 p-1.5" />
                            <NavAuthControl />
                        </div>
                    </div>

                    {/* Mobile menu button. hamburger-react supplies aria-expanded itself;
              `label` gives it its accessible name. */}
                    <div className="lg:hidden text-slate-300">
                        <Hamburger
                            size={20}
                            toggled={isMenuOpen}
                            toggle={setIsMenuOpen}
                            label="Menu"
                        />
                    </div>
                </div>
            </div>

            {/* Mobile menu. A collapsed height doesn't take its links out of the tab
          order, so `inert` does that explicitly while closed. */}
            <motion.div
                className="lg:hidden overflow-hidden"
                inert={!isMenuOpen}
                initial={false}
                animate={{
                    height: isMenuOpen ? 'auto' : 0,
                    opacity: isMenuOpen ? 1 : 0,
                }}
                transition={{ duration: 0.3, ease: 'easeInOut' }}
            >
                <div className="relative px-2 pt-2 pb-3 pr-14 space-y-1 sm:px-3 sm:pr-14">
                    {/* Search, in the menu's top corner: a 48px box under the
                        hamburger's own, at the same inset from the edge, so the
                        glyph hangs directly beneath the toggle that revealed it. */}
                    <motion.div
                        className="absolute right-4 top-1 sm:right-6"
                        initial={false}
                        animate={{ opacity: isMenuOpen ? 1 : 0 }}
                        transition={{ duration: 0.2, delay: isMenuOpen ? 0.08 : 0 }}
                    >
                        <SearchTrigger onOpen={openSearch} className="h-12 w-12" />
                    </motion.div>
                    {links.map((link, index) => (
                        <motion.div
                            key={link.to}
                            initial={{ opacity: 0, x: -20 }}
                            animate={{
                                opacity: isMenuOpen ? 1 : 0,
                                x: isMenuOpen ? 0 : -20,
                            }}
                            // 0.04 rather than 0.1: at 0.1 the fourth link lands 300ms after
                            // the tap, which reads as lag rather than as a stagger.
                            transition={{ duration: 0.2, delay: index * 0.04 }}
                        >
                            <NavLink
                                to={link.to}
                                end={link.to === '/'}
                                className={mobileLink}
                                onClick={() => setIsMenuOpen(false)}
                            >
                                {link.label}
                            </NavLink>
                        </motion.div>
                    ))}
                    {/* Below the links and behind a rule: signing in isn't navigation,
              and for most visitors it's not for them at all. */}
                    <div className="mt-2 border-t border-slate-800/70 pt-2">
                        <NavAuthControl variant="inline" />
                    </div>
                </div>
            </motion.div>

            {season && <StringLights season={season} />}

            <SearchPalette isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
        </nav>
    );
};

export default Navbar;
