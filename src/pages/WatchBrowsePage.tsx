import { useCallback, useEffect, useState, type JSX } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CheckIcon, ChevronLeftIcon, LinkIcon } from '@heroicons/react/24/outline';
import { PlayIcon } from '@heroicons/react/24/solid';

import { CueParts, FaceStack, MemberFace, partLabel } from '../components/watch/primitives';
import { CHIP, CHIP_OFF, CHIP_ON, GHOST, PRIMARY } from '../components/watch/ui';
import { useCustomReactions } from '../api/watchAlongData';
import { formatTimecode } from '../watch/clock';
import { useWatchBrowse } from '../watch/useWatchBrowse';
import { useWatchFilm } from '../watch/useWatchFilm';

const names = (members: string[], me: string | null): string =>
    members.map((member) => (member === me ? 'You' : member)).join(', ');

/** A link to one moment of the watch-along, for pasting to the club. */
const momentLink = (imdbID: string, at: number): string =>
    `${window.location.origin}${window.location.pathname}#/watch/${imdbID}?at=${formatTimecode(Math.max(0, at))}`;

/**
 * Every member's reactions to a film, in film order, to read through without
 * watching: a moment someone loved, a line someone had thoughts on. Tap one
 * and the watch-along opens there (and, with the browser extension, so does
 * the film: a film already linked moves there, or its page opens in a new
 * tab). Nothing here records or saves.
 *
 * `?member=` narrows it to one member's reactions.
 */
const WatchBrowsePage = (): JSX.Element => {
    const { imdbId = '' } = useParams();
    const [search, setSearch] = useSearchParams();
    const navigate = useNavigate();
    const film = useWatchFilm(imdbId);
    const library = useCustomReactions();
    const only = search.get('member');
    const { me, loading, members, feed, viewerStart } = useWatchBrowse(imdbId, only);
    const total = members.reduce((sum, entry) => sum + entry.count, 0);

    const choose = (member: string | null) =>
        setSearch(
            (previous) => {
                const next = new URLSearchParams(previous);
                if (member) next.set('member', member);
                else next.delete('member');
                return next;
            },
            { replace: true }
        );

    const leave = useCallback(() => {
        if (window.history.length > 1) navigate(-1);
        else navigate(film.isClub ? `/films/${imdbId}` : '/log');
    }, [navigate, film.isClub, imdbId]);

    const [copied, setCopied] = useState<string | null>(null);
    useEffect(() => {
        if (!copied) return;
        const timer = window.setTimeout(() => setCopied(null), 1800);
        return () => window.clearTimeout(timer);
    }, [copied]);
    const copy = (key: string, at: number) => {
        void navigator.clipboard
            ?.writeText(momentLink(imdbId, at))
            .then(() => setCopied(key))
            .catch(() => undefined);
    };

    // The page's own scrollbar would otherwise stand beside the dark room.
    useEffect(() => {
        const root = document.documentElement;
        const previous = [document.body.style.overflow, root.style.overflow];
        document.body.style.overflow = 'hidden';
        root.style.overflow = 'hidden';
        return () => {
            [document.body.style.overflow, root.style.overflow] = previous;
        };
    }, []);

    const still = film.stills[0] ?? null;
    const labelFor = (part: string) => partLabel(part, library);

    // Portalled, like the watch-along screen: the page transition's transform
    // would otherwise be what `fixed` is relative to.
    return createPortal(
        <div className="fixed inset-0 z-[100] flex flex-col overflow-hidden bg-black pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] font-sans text-white antialiased">
            {still && (
                <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                    <img
                        src={still}
                        alt=""
                        className="h-full w-full scale-105 object-cover opacity-[0.12] blur-[1px]"
                        style={{ animation: 'watch-fade-in 1.2s ease-out both' }}
                    />
                    <div
                        className="absolute inset-0"
                        style={{
                            background:
                                'radial-gradient(ellipse at 50% 30%, rgba(0,0,0,0.1) 0%, rgba(0,0,0,0.8) 65%, #000 100%)',
                        }}
                    />
                </div>
            )}

            <div className="relative mx-auto flex h-full w-full max-w-xl flex-col">
                <header className="flex items-center gap-2 px-3 pt-2">
                    <button
                        type="button"
                        onClick={leave}
                        aria-label="Back"
                        className={`${GHOST} h-10 w-10`}
                    >
                        <ChevronLeftIcon className="h-5 w-5" />
                    </button>
                    <div className="min-w-0 flex-1 text-center">
                        <p className="truncate text-[15px] font-medium text-white/85">
                            {film.title || ' '}
                        </p>
                        <p className="mt-0.5 text-[11px] text-white/40">
                            {loading
                                ? 'Reactions'
                                : `${total} ${total === 1 ? 'reaction' : 'reactions'}`}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => navigate(`/watch/${imdbId}`)}
                        className={`${PRIMARY} h-9 gap-1.5 px-3.5 text-[13px]`}
                    >
                        <PlayIcon className="h-3.5 w-3.5" />
                        Watch along
                    </button>
                </header>

                {members.length > 1 && (
                    <nav
                        aria-label="Whose reactions"
                        className="flex gap-2 overflow-x-auto px-4 pb-1 pt-4 [scrollbar-width:none]"
                    >
                        <button
                            type="button"
                            onClick={() => choose(null)}
                            aria-pressed={only === null}
                            className={`${CHIP} flex-shrink-0 ${only === null ? CHIP_ON : CHIP_OFF}`}
                        >
                            Everyone
                        </button>
                        {members.map(({ member, count }) => (
                            <button
                                key={member}
                                type="button"
                                onClick={() => choose(only === member ? null : member)}
                                aria-pressed={only === member}
                                className={`${CHIP} flex flex-shrink-0 items-center gap-1.5 pl-1.5 ${only === member ? CHIP_ON : CHIP_OFF}`}
                            >
                                <MemberFace
                                    member={member}
                                    size="h-5 w-5"
                                    ring="ring-1 ring-offset-0"
                                />
                                {member === me ? 'You' : member}
                                <span className="tabular-nums opacity-60">{count}</span>
                            </button>
                        ))}
                    </nav>
                )}

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 [mask-image:linear-gradient(to_bottom,transparent,black_3%,black_94%,transparent)] [scrollbar-width:none]">
                    {loading ? (
                        <p className="py-16 text-center text-[13px] text-white/40">Loading…</p>
                    ) : feed.length === 0 ? (
                        <div className="py-16 text-center">
                            <p className="text-[15px] text-white/80">No reactions yet.</p>
                            <p className="mt-1 text-[13px] text-white/45">
                                Watch along to leave the first.
                            </p>
                        </div>
                    ) : (
                        <ol className="flex flex-col pb-10 pt-3">
                            {feed.map((item) => {
                                const { cue } = item;
                                const before = viewerStart !== null && item.at < viewerStart;
                                const time = before ? 'before the film' : formatTimecode(item.at);
                                return (
                                    <li
                                        key={item.key}
                                        className="group relative border-b border-white/[0.06] last:border-0"
                                    >
                                        <button
                                            type="button"
                                            onClick={() =>
                                                // Tapped here, it opens the film there
                                                // too, without the offer a pasted link gets.
                                                navigate(
                                                    `/watch/${imdbId}?at=${formatTimecode(Math.max(0, item.at))}`,
                                                    { state: { openFilm: true } }
                                                )
                                            }
                                            title={`Watch from ${formatTimecode(item.at)}`}
                                            className="flex w-full items-start gap-3 rounded-xl py-3 pl-1 pr-10 text-left transition-colors duration-150 hover:bg-white/[0.04]"
                                        >
                                            <span className="w-[4.25rem] flex-shrink-0 pt-1 text-[13px] tabular-nums text-white/45 group-hover:text-white/80">
                                                {time}
                                            </span>
                                            <span className="pt-0.5">
                                                <FaceStack members={item.members} size="h-7 w-7" />
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-[12px] font-medium leading-none text-white/70">
                                                    {names(item.members, me)}
                                                </span>
                                                <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                                                    <CueParts
                                                        parts={cue.parts}
                                                        count={cue.count}
                                                        labelFor={labelFor}
                                                        size={
                                                            cue.parts.length === 1 && !cue.text
                                                                ? 'h-8 w-8'
                                                                : 'h-6 w-6'
                                                        }
                                                    />
                                                    {cue.text && (
                                                        <span className="min-w-0 break-words font-serif text-[16px] leading-snug text-white/90">
                                                            {cue.text}
                                                        </span>
                                                    )}
                                                </span>
                                            </span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => copy(item.key, item.at)}
                                            aria-label={`Copy a link to ${formatTimecode(item.at)}`}
                                            title="Copy a link to this moment"
                                            className={`${GHOST} absolute right-0 top-2.5 h-8 w-8 text-white/35 hover:text-white`}
                                        >
                                            {copied === item.key ? (
                                                <CheckIcon className="h-4 w-4 text-emerald-300" />
                                            ) : (
                                                <LinkIcon className="h-4 w-4" />
                                            )}
                                        </button>
                                    </li>
                                );
                            })}
                        </ol>
                    )}
                </div>
                <p className="sr-only" aria-live="polite">
                    {copied ? 'Link copied' : ''}
                </p>
            </div>
        </div>,
        document.body
    );
};

export default WatchBrowsePage;
