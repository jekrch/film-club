import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion, type Transition } from 'framer-motion';
import { PlayIcon } from '@heroicons/react/24/solid';
import { NO_MUSIC, openingMusic, playOrder, soundtrackChoices } from '../config/retrospective';
import { useResponses } from '../contexts/ResponsesContext';
import { useTrophies } from '../contexts/TrophiesContext';
import { useFullFilmSummaries } from '../hooks/useFullFilmSummaries';
import { useSoundtrack } from '../hooks/useSoundtrack';
import { ALL_MEMBERS, useWatchedLog } from '../hooks/useWatchedLog';
import { filmData } from '../types/film';
import { filmLists, listFilmSummaries } from '../types/list';
import { teamMembers, type TeamMember } from '../types/team';
import { COPPER } from '../utils/chartTheme';
import { FADE_OUT_MS } from '../utils/youtubePlayer';
import { yearArt } from '../utils/retrospectiveArt';
import {
    buildClubRetrospective,
    buildMemberRetrospective,
    logFilmsForPeople,
    memberYears,
    yearsWithData,
    type RetrospectiveSources,
} from '../utils/retrospectiveUtils';
import CircularImage from '../components/common/CircularImage';
import LoadingSpinner from '../components/common/LoadingSpinner';
import CoverWall from '../components/retrospective/CoverWall';
import ScorePicker from '../components/retrospective/ScorePicker';
import { Eyebrow } from '../components/retrospective/Slide';
import SoundtrackDock from '../components/retrospective/SoundtrackDock';
import Story, { type IrisOrigin } from '../components/retrospective/Story';
import { clubDeck, memberDeck } from '../components/retrospective/decks';
import { FACE_RING, retrospectivePath } from '../components/retrospective/slides/format';
import { MemberFace } from '../components/retrospective/slides/shared';

const ACTIVE = teamMembers.filter((m) => typeof m.queue === 'number' && m.queue > 0);

/**
 * How the cover moves when the reader switches year or member: the site's
 * page-enter curve, so it reads as the same product as a route arriving.
 */
const COVER_EASE = [0.22, 1, 0.36, 1] as const;
const GLIDE: Transition = { duration: 0.5, ease: COVER_EASE };
/**
 * The cover stepping back while the deck's iris opens over it, and forward
 * again as the iris closes: timed with the iris, see `Story`.
 */
const STEP_BACK: Transition = { duration: 0.8, ease: [0.76, 0, 0.24, 1] };

/** Where the reader's choice of music is remembered, in this browser only. */
const CHOICE_KEY = 'retrospective-soundtrack';
const SILENCE = NO_MUSIC;
/** The address's name for the chosen music. */
const MUSIC_PARAM = 'music';

/** The music under a show's last slide, as a share of its volume; and once the reader has stayed there a while. */
const FINALE_LEVEL = 0.4;
const LINGER_LEVEL = 0.15;
const LINGER_AFTER_MS = 30_000;
const LINGER_FADE_MS = 6000;

const rememberedChoice = (): string | null => {
    try {
        return window.localStorage.getItem(CHOICE_KEY);
    } catch {
        return null;
    }
};

const rememberChoice = (id: string): void => {
    try {
        window.localStorage.setItem(CHOICE_KEY, id);
    } catch {
        // Private windows and blocked storage: the choice just isn't kept.
    }
};

/** A face in the report picker arriving, leaving, or moving along the row. */
const FACE_MOTION = {
    layout: 'position',
    initial: { opacity: 0, scale: 0.85 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 0.85 },
    transition: GLIDE,
} as const;

/**
 * The way into each member's own report from the cover, their faces in a row:
 * on the club's cover, everyone with a year; on a member's, the club and
 * everyone else.
 */
const ReportPicker: React.FC<{
    year: number;
    members: TeamMember[];
    /** The member whose cover this is; they're left out, and the club put in. */
    current?: TeamMember;
}> = ({ year, members, current }) => {
    const others = members.filter((m) => m !== current);
    if (!others.length && !current) return null;
    return (
        <nav className="mt-12" aria-label="Other retrospectives">
            <p className="font-sans text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">
                {current ? 'Everyone else' : 'Or start with one of us'}
            </p>
            <ul className="relative mt-5 flex flex-wrap justify-center gap-x-5 gap-y-4 sm:gap-x-8">
                {/* Faces come and go with the year; the rest close up around them. */}
                <AnimatePresence initial={false} mode="popLayout">
                    {current && (
                        <motion.li key="club" {...FACE_MOTION}>
                            <Link
                                to={retrospectivePath(year)}
                                className="group flex flex-col items-center gap-2"
                            >
                                <span
                                    className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-950/70 font-serif text-lg text-slate-100 transition-transform group-hover:scale-105 sm:h-[4.5rem] sm:w-[4.5rem] sm:text-xl"
                                    style={{ boxShadow: `0 0 0 2px ${COPPER}` }}
                                >
                                    {year}
                                </span>
                                <span className="text-sm font-medium" style={{ color: COPPER }}>
                                    The club
                                </span>
                            </Link>
                        </motion.li>
                    )}
                    {others.map((member) => (
                        <motion.li key={member.name} {...FACE_MOTION}>
                            <Link
                                to={retrospectivePath(year, member.name)}
                                className="group flex flex-col items-center gap-2"
                            >
                                <MemberFace
                                    name={member.name}
                                    color={FACE_RING}
                                    size="w-14 h-14 sm:w-[4.5rem] sm:h-[4.5rem]"
                                    // Its own layer, so the photo grows smoothly
                                    // rather than being redrawn as it starts and
                                    // ends (see `HOVER_GROW`).
                                    className="transition-transform will-change-transform group-hover:scale-105"
                                />
                                <span className="text-sm font-medium text-slate-100">
                                    {member.name}
                                </span>
                            </Link>
                        </motion.li>
                    ))}
                </AnimatePresence>
            </ul>
        </nav>
    );
};

/**
 * The cover's title rolling over to the next, like a counter: `custom` is +1
 * for a later year, -1 for an earlier one, 0 for a member switch (a fade).
 * A little blur on the way through softens the hand-over between the two.
 */
const TITLE_ROLL = {
    enter: (direction: number) => ({
        opacity: 0,
        y: direction * 28,
        filter: 'blur(6px)',
    }),
    center: {
        opacity: 1,
        y: 0,
        filter: 'blur(0px)',
        transition: GLIDE,
    },
    exit: (direction: number) => ({
        opacity: 0,
        y: direction * -28,
        filter: 'blur(6px)',
        transition: { duration: 0.3, ease: COVER_EASE },
    }),
};

/**
 * Every year with a report, as a row of links, this one marked: on the club's
 * cover the club's years, on a member's that member's own.
 */
const YearPicker: React.FC<{
    year: number;
    years: number[];
    /** The member whose cover this is, to keep to their reports. */
    member?: TeamMember;
    accent: string;
}> = ({ year, years, member, accent }) => {
    if (years.length < 2) return null;
    return (
        <motion.nav layout="position" transition={GLIDE} className="mt-12" aria-label="Other years">
            <p className="font-sans text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">
                {member ? `${member.name}'s years` : 'Every year'}
            </p>
            <ul className="mt-4 flex flex-wrap justify-center gap-2">
                {years.map((y) => (
                    <li key={y} className="relative">
                        {/* One marker for the current year, sliding to the
                            next rather than blinking out and in again. */}
                        {y === year && (
                            <motion.span
                                layoutId="retrospective-year"
                                aria-hidden="true"
                                className="absolute inset-0 rounded-full bg-slate-100/10"
                                style={{ boxShadow: `inset 0 0 0 1px ${accent}` }}
                                transition={GLIDE}
                            />
                        )}
                        {y === year ? (
                            <span
                                aria-current="page"
                                className="relative block rounded-full px-4 py-1.5 text-sm tabular-nums text-slate-50 transition-colors duration-500"
                            >
                                {y}
                            </span>
                        ) : (
                            <Link
                                to={retrospectivePath(y, member?.name)}
                                className="relative block rounded-full px-4 py-1.5 text-sm tabular-nums text-slate-400 ring-1 ring-slate-100/15 transition-colors duration-500 hover:text-slate-200"
                            >
                                {y}
                            </Link>
                        )}
                    </li>
                ))}
            </ul>
        </motion.nav>
    );
};

/** For a year or member with nothing in it: somewhere to go rather than nowhere. */
const NothingToShow: React.FC<{ year: string; years: number[]; memberName?: string }> = ({
    year,
    years,
    memberName,
}) => (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <Eyebrow>Retrospective</Eyebrow>
        <h1 className="mt-3 font-serif text-3xl text-slate-100">
            Nothing to show for {memberName ? `${memberName} in ` : ''}
            {year}
        </h1>
        {years.length > 0 && (
            <p className="mt-6 text-slate-400">
                Try{' '}
                {years.map((y, i) => (
                    <React.Fragment key={y}>
                        {i > 0 && ' · '}
                        <Link
                            to={retrospectivePath(y)}
                            className="text-slate-200 underline-offset-4 hover:underline"
                        >
                            {y}
                        </Link>
                    </React.Fragment>
                ))}
            </p>
        )}
    </div>
);

/**
 * `/retrospective/:year` and `/retrospective/:year/:memberName`: the club's year
 * or one member's, as a deck of slides with music behind it.
 *
 * Before the play control is pressed this is an ordinary page — the cover, the
 * navbar above it, and a choice of music. Pressing play is the gesture that
 * lets the music start; it opens the deck over the page.
 *
 * The current slide is in the address as `?slide=n` (the route itself already
 * lives in the hash), pushed on every move, so the back button steps back a
 * slide and a link can point at one. A link with a slide in it opens the deck
 * straight on that slide; with no tap behind it the browser may hold the music
 * back, and the bar then asks for a tap on the video. The chosen music is in
 * the address too, as `?music=<id>`.
 */
const RetrospectivePage: React.FC = () => {
    const { year: yearParam = '', memberName } = useParams();
    const year = /^\d{4}$/.test(yearParam) ? Number(yearParam) : NaN;
    const [params, setParams] = useSearchParams();

    const { films: trophies } = useTrophies();
    const { threads } = useResponses();
    const { log, failed } = useWatchedLog(ALL_MEMBERS);
    const logsReady = log !== null || failed;

    const sources = useMemo<RetrospectiveSources>(
        () => ({
            films: filmData,
            watched: log ?? {},
            summaries: listFilmSummaries,
            trophies,
            responses: { threads },
            lists: filmLists,
            members: teamMembers,
        }),
        [log, trophies, threads]
    );

    const club = useMemo(
        () => (Number.isNaN(year) || memberName ? null : buildClubRetrospective(year, sources)),
        [year, memberName, sources]
    );
    // A member's people slide counts the cast and crew of their log films,
    // which the bundle doesn't carry: fetched once the log is long enough.
    const peopleIds = useMemo(
        () =>
            Number.isNaN(year) || !memberName ? [] : logFilmsForPeople(year, memberName, sources),
        [year, memberName, sources]
    );
    const { summaries: credits, ready: creditsReady } = useFullFilmSummaries(peopleIds);
    const mine = useMemo(
        () =>
            Number.isNaN(year) || !memberName
                ? null
                : buildMemberRetrospective(year, memberName, { ...sources, credits }),
        [year, memberName, sources, credits]
    );

    const accent = COPPER;
    const art = useMemo(
        () => (club ? yearArt(club.films) : mine ? yearArt(mine.films.club, mine.films.log) : []),
        [club, mine]
    );
    // The active members with a report of their own this year.
    const withReports = useMemo(
        () =>
            Number.isNaN(year)
                ? []
                : ACTIVE.filter(
                      (m) => m === mine?.member || buildMemberRetrospective(year, m.name, sources)
                  ),
        [year, mine, sources]
    );
    // The years with a report like this one: the club's, or this member's.
    const years = useMemo(
        () => (memberName ? memberYears(memberName, sources) : yearsWithData(sources)),
        [memberName, sources]
    );
    const slides = useMemo(() => {
        if (club) return clubDeck(club, years.find((y) => y > club.year) ?? null);
        if (mine) {
            const others = withReports.filter((m) => m !== mine.member);
            return memberDeck(mine, others, COPPER, years.find((y) => y > mine.year) ?? null);
        }
        return [];
    }, [club, mine, withReports, years]);
    // Whose deck this is, in the corner of every slide.
    const faces = useMemo(
        () =>
            (mine ? [mine.member] : (club?.roster ?? [])).map((m) => ({
                name: m.name,
                color: FACE_RING,
            })),
        [club, mine]
    );

    // The music: chosen on the cover, or none, and kept in the address as
    // `?music=<id>` so a link carries it (see `openingMusic`: silence only for
    // whoever chose it). The rest are queued after it, for the player's own
    // skip buttons.
    const audition = params.get('track');
    const choices = useMemo(() => soundtrackChoices(audition), [audition]);
    const musicParam = params.get(MUSIC_PARAM);
    const choiceId = openingMusic(choices, musicParam, rememberedChoice());
    const setMusicParam = useCallback(
        (id: string) =>
            setParams(
                (prev) => {
                    const updated = new URLSearchParams(prev);
                    updated.set(MUSIC_PARAM, id);
                    return updated;
                },
                { replace: true }
            ),
        [setParams]
    );
    // An address without a choice (or with one that isn't) gets the one in use.
    useEffect(() => {
        if (musicParam !== choiceId) setMusicParam(choiceId);
    }, [musicParam, choiceId, setMusicParam]);
    const choose = (id: string) => {
        setMusicParam(id);
        rememberChoice(id);
    };
    const queue = useMemo(() => playOrder(choices, choiceId), [choices, choiceId]);
    const hasMusic = queue.length > 0;

    const soundtrack = useSoundtrack();
    const {
        start: startMusic,
        stop: stopMusic,
        reset: resetMusic,
        cue: cueMusic,
        setLevel: setMusicLevel,
    } = soundtrack;
    // Where each track in the queue begins, past its intro.
    useEffect(() => cueMusic(queue.map((track) => track.start ?? 0)), [queue, cueMusic]);
    // A different choice is a different player; the old one's state goes with it.
    useEffect(() => resetMusic(), [choiceId, resetMusic]);
    const nowPlaying = queue[soundtrack.playlistIndex] ?? queue[0];

    // A link to a slide opens the deck on it, without the cover. There's been
    // no tap to let the music start, so it is tried anyway once the deck is up
    // and, if the browser refuses, the bar asks for a tap on the video.
    const [started, setStarted] = useState(() => params.get('slide') !== null);
    const autoStart = useRef(started);
    // The player exists only during the show, plus long enough after it to
    // fade out. Each play gets a fresh one, so nothing from the last carries.
    const [session, setSession] = useState(0);
    const [lingering, setLingering] = useState(false);
    const linger = useCallback(() => {
        setLingering(true);
        window.setTimeout(() => setLingering(false), FADE_OUT_MS + 200);
    }, []);
    // The iris opens out of the play control and closes back into it, wherever
    // that is on the screen at the time.
    const playButton = useRef<HTMLButtonElement>(null);
    const [iris, setIris] = useState<IrisOrigin | null>(null);
    const aimIris = useCallback(() => {
        const rect = playButton.current?.getBoundingClientRect();
        setIris(rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null);
    }, []);
    const slideParam = params.get('slide');
    // Held until the logs and their films' credits are in, so a linked slide
    // is counted in the full deck.
    const playing =
        started && slideParam !== null && slides.length > 0 && logsReady && creditsReady;
    const index = Math.min(Math.max((Number(slideParam) || 1) - 1, 0), slides.length - 1);

    const setSlide = useCallback(
        (next: number) =>
            setParams((prev) => {
                const updated = new URLSearchParams(prev);
                updated.set('slide', String(next + 1));
                return updated;
            }),
        [setParams]
    );

    useEffect(() => {
        if (!playing || !autoStart.current) return;
        autoStart.current = false;
        if (hasMusic) startMusic();
    }, [playing, hasMusic, startMusic]);

    // The show winding down: on its last slide the music eases back under it,
    // and further back if the reader stays there a while; going back to the
    // slides, or a new show, brings it up again.
    const onLast = playing && index === slides.length - 1;
    useEffect(() => {
        if (!onLast) {
            setMusicLevel(1);
            return;
        }
        setMusicLevel(FINALE_LEVEL);
        const timer = window.setTimeout(
            () => setMusicLevel(LINGER_LEVEL, LINGER_FADE_MS),
            LINGER_AFTER_MS
        );
        return () => window.clearTimeout(timer);
    }, [onLast, setMusicLevel]);

    const play = () => {
        aimIris();
        autoStart.current = false;
        setStarted(true);
        setMusicOff(false);
        if (hasMusic) {
            // Sent now, inside the tap, and held until the new player is
            // listening; the tap is what lets it start with sound.
            resetMusic();
            setSession((n) => n + 1);
            startMusic();
        }
        if (slideParam === null) setSlide(0);
    };

    // The reader can switch the music off for the rest of the show, which also
    // gives the player's room back to the slides. Switching it on again is a
    // tap, so it can start with sound, on a fresh player.
    const [musicOff, setMusicOff] = useState(false);
    const toggleMusicOff = () => {
        if (musicOff) {
            resetMusic();
            setSession((n) => n + 1);
            setMusicOff(false);
            startMusic();
        } else {
            stopMusic();
            setMusicOff(true);
        }
    };

    const close = useCallback(() => {
        aimIris();
        autoStart.current = false;
        stopMusic();
        linger();
        setStarted(false);
        setParams(
            (prev) => {
                const updated = new URLSearchParams(prev);
                updated.delete('slide');
                return updated;
            },
            { replace: true }
        );
    }, [aimIris, stopMusic, linger, setParams]);

    // Back past the first slide takes the slide out of the address: that's a
    // close, made with the browser's button rather than ours. Only the slide
    // *leaving* the address counts: React Router applies navigations as a
    // transition, so play's own `?slide=1` lands a render after `started`,
    // and in between there's no slide yet without anything having closed.
    const hadSlide = useRef(slideParam !== null);
    useEffect(() => {
        const had = hadSlide.current;
        hadSlide.current = slideParam !== null;
        if (started && had && slideParam === null) {
            aimIris();
            stopMusic();
            linger();
            setStarted(false);
        }
    }, [started, slideParam, aimIris, stopMusic, linger]);

    // The page behind the deck doesn't scroll while the deck is up.
    useEffect(() => {
        if (!playing) return;
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = previous;
        };
    }, [playing]);

    // Which way the title rolls: a later year comes up from below, an earlier
    // one down from above, like a counter; a member switch in the same year
    // just fades. Adjusted during render, so the new title's first frame
    // already knows. Compared as the address's own strings: a malformed year
    // is NaN, which never equals itself.
    const report = `${yearParam}/${memberName ?? ''}`;
    const [shown, setShown] = useState({ report, year });
    const [direction, setDirection] = useState(0);
    if (report !== shown.report) {
        setShown({ report, year });
        const step = year - shown.year;
        setDirection(Number.isNaN(step) ? 0 : Math.sign(step));
    }

    // A member's report may be nothing but log entries, which arrive after the
    // first render; wait for them before saying there's nothing.
    if (memberName && !mine && !logsReady) return <LoadingSpinner />;

    const hasClubYear = !!club && (club.films.length > 0 || club.offDocket !== null);
    if (!mine && !hasClubYear) {
        return (
            <NothingToShow
                year={yearParam}
                years={yearsWithData(sources)}
                memberName={memberName}
            />
        );
    }

    const title = mine ? `${mine.member.name}'s ${year}` : String(year);
    // Play was pressed, and the deck is waiting on the logs (and credits) to open.
    const waiting = started && slideParam !== null && !playing;

    return (
        <>
            <MotionConfig reducedMotion="user">
                <section className="relative isolate flex min-h-[calc(100svh-5rem)] items-center overflow-hidden px-4 py-16">
                    <CoverWall
                        wallKey={`${year}/${mine?.member.name ?? ''}`}
                        images={art}
                        strength={0.45}
                        paused={playing}
                    />
                    <motion.div
                        className="relative mx-auto w-full max-w-2xl text-center"
                        initial={false}
                        animate={
                            playing
                                ? { scale: 0.94, opacity: 0, filter: 'blur(6px)' }
                                : { scale: 1, opacity: 1, filter: 'blur(0px)' }
                        }
                        transition={STEP_BACK}
                    >
                        <AnimatePresence initial={false} mode="popLayout">
                            {mine && (
                                <motion.div
                                    key={mine.member.name}
                                    layout="position"
                                    className="mx-auto mb-6 w-fit rounded-full p-1"
                                    style={{ boxShadow: `0 0 0 2px ${accent}` }}
                                    initial={{ opacity: 0, scale: 0.9 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, scale: 0.9 }}
                                    transition={GLIDE}
                                >
                                    <CircularImage
                                        src={mine.member.image}
                                        alt={mine.member.name}
                                        size="w-24 h-24 sm:w-32 sm:h-32"
                                    />
                                </motion.div>
                            )}
                        </AnimatePresence>
                        {/* Everything under the face glides as one when the face
                            comes or goes, or the cover's height changes. */}
                        <motion.div layout="position" transition={GLIDE}>
                            <Eyebrow color={accent}>The Criterion Club · Retrospective</Eyebrow>
                            <div className="relative mt-4">
                                <AnimatePresence
                                    initial={false}
                                    mode="popLayout"
                                    custom={direction}
                                >
                                    <motion.h1
                                        key={title}
                                        custom={direction}
                                        variants={TITLE_ROLL}
                                        initial="enter"
                                        animate="center"
                                        exit="exit"
                                        className="font-serif text-5xl leading-none text-slate-50 sm:text-7xl"
                                    >
                                        {title}
                                    </motion.h1>
                                </AnimatePresence>
                            </div>
                            <p className="mt-5 font-serif text-lg italic text-slate-300 sm:text-xl">
                                A year in review
                            </p>
                            {/* Always "Play": pressed before the logs are in, it
                                holds the press and the deck opens when they
                                arrive, a spinner in place of the icon meanwhile. */}
                            <button
                                ref={playButton}
                                type="button"
                                onClick={play}
                                aria-busy={waiting}
                                className={`mt-10 inline-flex items-center gap-3 rounded-full px-7 py-3 font-sans text-base font-semibold text-page shadow-lg transition-transform hover:scale-[1.03] ${
                                    waiting ? 'cursor-wait' : ''
                                }`}
                                style={{ backgroundColor: accent }}
                            >
                                {waiting ? (
                                    <span
                                        className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent"
                                        aria-hidden="true"
                                    />
                                ) : (
                                    <PlayIcon className="h-5 w-5" />
                                )}
                                Play
                            </button>
                            <fieldset className="mt-8 min-w-0">
                                <legend className="mx-auto mb-3 font-sans text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                                    Choose the score
                                </legend>
                                <ScorePicker
                                    choices={[
                                        { id: SILENCE, label: 'No music', apart: true },
                                        ...choices,
                                    ]}
                                    selectedId={hasMusic ? choiceId : SILENCE}
                                    onChoose={choose}
                                    accent={accent}
                                />
                            </fieldset>
                            <ReportPicker
                                year={year}
                                members={withReports}
                                current={mine?.member}
                            />
                            <YearPicker
                                year={year}
                                years={years}
                                member={mine?.member}
                                accent={accent}
                            />
                        </motion.div>
                    </motion.div>
                </section>
            </MotionConfig>

            <AnimatePresence custom={iris}>
                {playing && (
                    <Story
                        origin={iris}
                        slides={slides}
                        art={art}
                        index={index}
                        onIndexChange={setSlide}
                        onClose={close}
                        accent={accent}
                        faces={faces}
                        music={
                            nowPlaying
                                ? {
                                      label: nowPlaying.label,
                                      off: musicOff,
                                      onToggleOff: toggleMusicOff,
                                      blocked: soundtrack.status === 'blocked',
                                  }
                                : undefined
                        }
                    />
                )}
            </AnimatePresence>

            {hasMusic && !musicOff && (playing || lingering) && (
                <SoundtrackDock
                    key={session}
                    queue={queue}
                    soundtrack={soundtrack}
                    leaving={!playing}
                />
            )}
        </>
    );
};

export default RetrospectivePage;
