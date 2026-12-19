import { useState, type JSX, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRightIcon } from '@heroicons/react/24/outline';
import { PlayIcon } from '@heroicons/react/24/solid';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

import { FaceStack, Toggle } from './primitives';
import { SourceFields } from './WatchMenu';
import { FIELD, PRIMARY, SECONDARY } from './ui';
import { formatTimecode, parseTimeInput, resolveTimeInput } from '../../watch/clock';
import type { WatchSession } from '../../watch/useWatchSession';
import type { WatchFilm } from '../../watch/useWatchFilm';
import { SOURCE_LABELS } from '../../types/watchAlong';

/** Watching on this computer, with the browser extension: the film keeps the time itself. */
export interface ComputerStart {
    /** The site the film streams on, e.g. `criterionchannel.com`. */
    host: string;
    /** Opens the film's page in a new tab, to be linked once it plays. */
    open: () => void;
    /** Picks a film already playing in another tab. */
    follow: () => void;
}

interface StartScreenProps {
    film: WatchFilm;
    session: WatchSession;
    /** Given when the film can be opened, and followed, in this browser. */
    computer?: ComputerStart;
}

/** A small text action, with a hit area big enough for a thumb. */
const QUIET =
    'inline-flex min-h-11 items-center rounded-lg px-2.5 font-normal text-white/70 transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/60';

const joinNames = (names: string[]): string =>
    names.length <= 2
        ? names.join(' and ')
        : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** `1h 39m`. */
const formatRuntime = (seconds: number): string => {
    const minutes = Math.round(seconds / 60);
    const h = Math.floor(minutes / 60);
    return h > 0 ? `${h}h ${minutes % 60}m` : `${minutes}m`;
};

/** One line of the settings list: label left, control right, a hairline between. */
const Row = ({
    children,
    onClick,
    expanded,
}: {
    children: ReactNode;
    onClick?: () => void;
    /** For a row that opens something under it. */
    expanded?: boolean;
}): JSX.Element =>
    onClick ? (
        <button
            type="button"
            onClick={onClick}
            aria-expanded={expanded}
            className="flex min-h-14 w-full items-center gap-3 py-3 text-left transition-colors hover:text-white"
        >
            {children}
        </button>
    ) : (
        <div className="flex min-h-14 items-center gap-3 py-3">{children}</div>
    );

/**
 * The title screen before the clock starts. The film's still fills the room
 * behind it (the page raises it for this screen and lets it fall back to a
 * glimmer when the session starts). The title sits low, like a title card;
 * under it, one line on what this is, two settings, and the way to start.
 *
 * Watching on this computer with the extension, the way to start is to open
 * the film: it keeps the time itself, with nothing to sync. Otherwise (a TV,
 * a disc), Start is pressed with play on the film.
 */
const StartScreen = ({ film, session, computer }: StartScreenProps): JSX.Element => {
    const { prefs, setPrefs, entries, canRecord, owner, auth, draft } = session;
    const reduceMotion = useReducedMotion();
    const [sourceOpen, setSourceOpen] = useState(false);
    const [joining, setJoining] = useState(false);
    const [joinText, setJoinText] = useState('');
    const parsed = joinText.trim() ? parseTimeInput(joinText) : null;
    const joinAt = parsed ? resolveTimeInput(parsed, 0) : null;
    const others = entries.map((entry) => entry.member);
    const meta = [
        film.year,
        film.director,
        film.runtime ? formatRuntime(film.runtime) : null,
    ].filter(Boolean);
    const source = draft.source;
    const sourceText = [source.label ?? SOURCE_LABELS[source.kind], source.edition]
        .filter(Boolean)
        .join(' · ');

    const rise = (delay: number) =>
        reduceMotion
            ? {}
            : {
                  initial: { opacity: 0, y: 14 },
                  animate: { opacity: 1, y: 0 },
                  transition: { duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] as const },
              };

    return (
        <div className="mx-auto flex min-h-full w-full max-w-md flex-col px-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
            <div className="min-h-[12vh] flex-1" />

            <motion.div {...rise(0)} className="flex items-end gap-5">
                {film.poster && (
                    <img
                        src={film.poster}
                        alt=""
                        className="w-[5.5rem] flex-shrink-0 rounded-md shadow-[0_24px_60px_rgba(0,0,0,0.8)] ring-1 ring-white/10 sm:w-24"
                    />
                )}
                <div className="min-w-0 pb-1">
                    <p className="text-[13px] text-white/65">Watch along</p>
                    <h1 className="mt-1 font-serif text-[34px] italic leading-[1.05] text-white [text-wrap:balance] sm:text-[40px]">
                        {film.title || ' '}
                    </h1>
                    {meta.length > 0 && (
                        <p className="mt-2 truncate text-[14px] text-white/65">
                            {meta.join('  ·  ')}
                        </p>
                    )}
                </div>
            </motion.div>

            <motion.p
                {...rise(0.04)}
                className="mt-6 text-[15px] leading-relaxed text-white/80 [text-wrap:pretty]"
            >
                Watch the film and this together.
                {others.length > 0 && " The club's reactions turn up as you reach each moment."}
                {canRecord && ' Add your own as you go.'}
            </motion.p>

            <motion.div
                {...rise(0.08)}
                className="mt-9 divide-y divide-white/[0.08] border-y border-white/[0.08]"
            >
                {others.length > 0 && (
                    <Row>
                        <FaceStack members={others} max={4} size="h-7 w-7" />
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-[15px] text-white/90">
                                {joinNames(others)}
                            </p>
                            <p className="text-[13px] text-white/60">
                                {prefs.showClub ? 'Reactions appear as you go' : 'Hidden this time'}
                            </p>
                        </div>
                        <Toggle
                            checked={prefs.showClub}
                            onChange={(showClub) => setPrefs((p) => ({ ...p, showClub }))}
                            label="Show the club's reactions"
                        />
                    </Row>
                )}
                {canRecord && (
                    <div>
                        <Row onClick={() => setSourceOpen((open) => !open)} expanded={sourceOpen}>
                            <span className="flex-1 text-[15px] text-white/90">Watching on</span>
                            <span className="truncate text-[15px] text-white/65">{sourceText}</span>
                            <ChevronRightIcon
                                className={`h-4 w-4 flex-shrink-0 text-white/35 transition-transform duration-200 ${
                                    sourceOpen ? 'rotate-90' : ''
                                }`}
                            />
                        </Row>
                        <AnimatePresence initial={false}>
                            {sourceOpen && (
                                <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                                    className="overflow-hidden"
                                >
                                    <div className="pb-4">
                                        <SourceFields session={session} />
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                )}
            </motion.div>

            <motion.div {...rise(0.16)} className="mt-8">
                {computer ? (
                    <>
                        <button
                            type="button"
                            onClick={computer.open}
                            aria-describedby="watch-open-help"
                            className={`${PRIMARY} h-14 w-full text-[17px] shadow-[0_10px_40px_rgba(255,255,255,0.12)]`}
                        >
                            <PlayIcon className="h-5 w-5" />
                            Open the film
                        </button>
                        <p
                            id="watch-open-help"
                            className="mt-3 text-center text-[13px] leading-relaxed text-white/65"
                        >
                            Opens {computer.host} in a new tab. Press play there, and the time keeps
                            itself.
                        </p>
                        <button
                            type="button"
                            onClick={() => session.start(0)}
                            aria-describedby="watch-start-help"
                            className={`${SECONDARY} mt-6 h-12 w-full text-[15px]`}
                        >
                            Start the clock
                        </button>
                        <p
                            id="watch-start-help"
                            className="mt-2 text-center text-[13px] leading-relaxed text-white/65"
                        >
                            Watching on a TV or another screen? Press play there and here at the
                            same moment.
                        </p>
                    </>
                ) : (
                    <>
                        <p
                            id="watch-start-help"
                            className="mb-3 text-center text-[13px] leading-relaxed text-white/65"
                        >
                            Have your film ready. Press play on it and here at the same moment.
                        </p>
                        <button
                            type="button"
                            onClick={() => session.start(0)}
                            aria-describedby="watch-start-help"
                            className={`${PRIMARY} h-14 w-full text-[17px] shadow-[0_10px_40px_rgba(255,255,255,0.12)]`}
                        >
                            <PlayIcon className="h-5 w-5" />
                            Start
                        </button>
                    </>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-center gap-x-1 text-[13px]">
                    <button
                        type="button"
                        onClick={() => setJoining((j) => !j)}
                        aria-expanded={joining}
                        className={QUIET}
                    >
                        Start partway in
                    </button>
                    {computer && (
                        <button type="button" onClick={computer.follow} className={QUIET}>
                            Follow a playing tab
                        </button>
                    )}
                    {others.length > 0 ? (
                        // The club's reactions to read through, in film order.
                        <Link
                            to={`/watch/${film.imdbID}/reactions`}
                            title="Read everyone's reactions, without watching"
                            className={QUIET}
                        >
                            Just browse
                        </Link>
                    ) : (
                        <button
                            type="button"
                            onClick={() => session.start(0, false)}
                            title="Open the timeline with the clock stopped, to add reactions at any moment"
                            className={QUIET}
                        >
                            Just browse
                        </button>
                    )}
                </div>

                <AnimatePresence initial={false}>
                    {joining && (
                        <motion.form
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                            className="overflow-hidden"
                            onSubmit={(event) => {
                                event.preventDefault();
                                if (joinAt !== null) session.start(joinAt);
                            }}
                        >
                            <div className="flex items-center justify-center gap-2 pt-4">
                                <input
                                    value={joinText}
                                    onChange={(event) => setJoinText(event.target.value)}
                                    placeholder="Your player shows… 0:42:10"
                                    aria-label="Your player shows"
                                    autoFocus
                                    className={`${FIELD} h-11 w-56 px-4 text-center text-[14px] tabular-nums`}
                                />
                                <button
                                    type="submit"
                                    disabled={joinAt === null}
                                    className={`${PRIMARY} h-11 px-4 text-[14px]`}
                                >
                                    {joinAt === null
                                        ? 'Start'
                                        : `Start at ${formatTimecode(joinAt)}`}
                                </button>
                            </div>
                        </motion.form>
                    )}
                </AnimatePresence>
            </motion.div>

            <motion.p
                {...rise(0.24)}
                className="mt-8 text-center text-[12px] leading-relaxed text-white/55"
            >
                {!canRecord &&
                    auth.configured &&
                    "You're watching with the club. Members sign in to add reactions. "}
                {canRecord &&
                    auth.status !== 'signed-in' &&
                    `Recording as ${owner} on this device. Sign in to publish. `}
                The club doesn’t host or link to films; bring your own copy.
            </motion.p>
        </div>
    );
};

export default StartScreen;
