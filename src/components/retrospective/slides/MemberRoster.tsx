import React, { useEffect, useState } from 'react';
import { animate, AnimatePresence, motion, useMotionValue, useTransform } from 'framer-motion';
import { PencilSquareIcon, QuestionMarkCircleIcon } from '@heroicons/react/24/outline';
import { putProfile } from '../../../api/clubApi';
import { useClubAuth } from '../../../auth/GoogleAuth';
import GoogleSignInButton from '../../../auth/GoogleSignInButton';
import type { FantasyRoster } from '../../../utils/retrospectiveUtils';
import { TEAM_NAME_LIMIT } from '../../../utils/profileEditUtils';
import { give } from '../../../hooks/useSqueeze';
import Slide, { Eyebrow, Masked, Reveal } from '../Slide';
import { SettledContext, useArrival, useReading, useStill } from '../slideClock';
import TeamPhoto from '../TeamPhoto';
import { saveTeamName, useTeamName } from '../teamNames';
import { prefersReducedMotion } from '../../../utils/motion';
import { beat, formatScore, MOTION, rosterSteps, rosterStrips, twinPortrait } from './format';
import { TwinFace } from './MemberAge';

interface MemberRosterProps {
    /** Whose team it is: who may rename it. */
    member: string;
    roster: FantasyRoster;
    accent: string;
}

/** What's under the name: the team, how it was made, or a new name for it. */
type View = 'team' | 'how' | 'rename';

/** How long a strip takes to drop into its slot in the team photo. */
const DROP_S = 0.75;
/** Fast in, a touch past its slot, and back: a strip landing, not drifting. */
const DROP_EASE = [0.34, 1.35, 0.64, 1] as const;
/** How long a strip's number takes to count up to the film's. */
const TICK_S = 0.8;
/** How long the light takes to cross the finished photo. */
const SHEEN_S = 1.1;

/**
 * A strip of the team photo dropping into its slot at `at` seconds, from
 * above (`from` -1) or below (1), overshooting a touch, its still settling
 * from a little larger as it lands. Its picture and its dressing (number,
 * shade) each drop in one, in step. On a settled slide it's simply there.
 */
const StripDrop: React.FC<{
    at: number;
    from: 1 | -1;
    /** The strip's backing, behind its picture until it loads, dropping in with it. */
    backed?: boolean;
    children: React.ReactNode;
}> = ({ at, from, backed = false, children }) => {
    const still = useStill();
    useArrival(still ? 0 : at + DROP_S);
    const className = `absolute inset-0 ${backed ? 'bg-slate-900' : ''}`;
    // Not a motion element with `initial={false}`: its `transitionEnd` leaves
    // it at `none`, and the next render (the photo measuring itself) would
    // drop it in again from nothing, after the whole of `at`.
    if (still) return <div className={className}>{children}</div>;
    return (
        <motion.div
            className={className}
            initial={{ transform: `translateY(${from * 125}%) scale(1.18)` }}
            animate={{ transform: 'translateY(0%) scale(1)', transitionEnd: { transform: 'none' } }}
            transition={{ duration: DROP_S, ease: DROP_EASE, delay: at }}
        >
            {children}
        </motion.div>
    );
};

/** A camera's flash going off over a strip as it lands at `at`. */
const Flash: React.FC<{ at: number }> = ({ at }) => {
    const still = useStill();
    if (still) return null;
    return (
        <motion.div
            className="pointer-events-none absolute inset-0 bg-white"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.75, 0] }}
            transition={{ duration: 0.55, times: [0, 0.12, 1], delay: at + DROP_S * 0.55 }}
        />
    );
};

/**
 * A strip's number counting up from nothing to its film's place in the
 * club's count, like a scoreboard, from `at`. On a settled slide, just the
 * number.
 */
const Ticker: React.FC<{ to: number; at: number }> = ({ to, at }) => {
    const still = useStill();
    const value = useMotionValue(still ? to : 0);
    const shown = useTransform(value, (v) => `#${Math.round(v)}`);
    useArrival(still ? 0 : at + TICK_S);
    useEffect(() => {
        if (still) {
            value.set(to);
            return;
        }
        const run = animate(value, to, { duration: TICK_S, delay: at, ease: [0.16, 1, 0.3, 1] });
        return () => run.stop();
    }, [still, to, at, value]);
    return <motion.span aria-label={`#${to}`}>{shown}</motion.span>;
};

/** This year's pick's bar, in their colour, sweeping across the top of its strip from `at`. */
const RookieBar: React.FC<{ at: number; accent: string }> = ({ at, accent }) => {
    const still = useStill();
    const className = 'absolute inset-x-0 top-0 h-1.5 origin-left';
    // A plain bar when still, for the reason StripDrop's is a plain box.
    if (still) return <div className={className} style={{ backgroundColor: accent }} />;
    return (
        <motion.div
            className={className}
            style={{ backgroundColor: accent }}
            initial={{ transform: 'scaleX(0)' }}
            animate={{ transform: 'scaleX(1)', transitionEnd: { transform: 'none' } }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1], delay: at }}
        />
    );
};

/** A light crossing the whole team photo once, at `at`, leaning with its strips. */
const PhotoSheen: React.FC<{ at: number }> = ({ at }) => {
    const still = useStill();
    useArrival(still ? 0 : at + SHEEN_S);
    if (still) return null;
    return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
            <motion.div
                className="absolute inset-0"
                style={{
                    background:
                        'linear-gradient(105deg, transparent 35%, rgba(255,255,255,0.06) 43%, rgba(255,255,255,0.28) 50%, rgba(255,255,255,0.06) 57%, transparent 65%)',
                }}
                initial={{ transform: 'translateX(-100%)' }}
                animate={{ transform: 'translateX(100%)' }}
                transition={{ duration: SHEEN_S, delay: at, ease: 'easeInOut' }}
            />
        </div>
    );
};

/** "…" after "Meet the", a dot at a time from `at`, like someone drawing it out. */
const Ellipsis: React.FC<{ at: number }> = ({ at }) => {
    const still = useStill();
    if (still) return <>…</>;
    return (
        <>
            {[0, 1, 2].map((i) => (
                <motion.span
                    key={i}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.15, delay: at + i * 0.22 }}
                >
                    .
                </motion.span>
            ))}
        </>
    );
};

/**
 * The slide's opening, before the team: what we did with their favourites,
 * on its own in the middle of the slide, its second line at `draft`
 * (seconds), the whole of it going at `out` to leave the slide to "Meet the…"
 * and the team. It lies over the slide rather than in it, so it never crowds
 * the team's header and the photo's empty slots don't cover it; a settled
 * slide, where the team is simply there, goes without.
 */
const BuildUp: React.FC<{ draft: number; out: number; accent: string }> = ({
    draft,
    out,
    accent,
}) => {
    const still = useStill();
    if (still) return null;
    const line = (at: number) => ({
        initial: { opacity: 0, transform: 'translateY(0.75rem)' },
        animate: { opacity: 1, transform: 'translateY(0rem)' },
        transition: { ...MOTION.settle, delay: at },
    });
    return (
        <motion.div
            className="pointer-events-none absolute inset-0 z-10 flex items-center px-6 sm:px-12 lg:px-20"
            initial={{ opacity: 1 }}
            animate={{ opacity: 0, transform: 'translateY(-0.75rem)' }}
            transition={{ duration: 0.5, delay: out, ease: MOTION.leave.ease }}
        >
            <div className="mx-auto w-full max-w-3xl font-serif text-3xl leading-snug text-balance text-slate-100 sm:text-5xl sm:leading-tight">
                <motion.p {...line(beat(0))}>
                    We took the stars of your club favourites, one a year,
                </motion.p>
                <motion.p className="mt-2 sm:mt-3" {...line(draft)}>
                    and drafted them into an{' '}
                    <span className="italic" style={{ color: accent }}>
                        all-star fantasy team.
                    </span>
                </motion.p>
            </div>
        </motion.div>
    );
};

/** The spotlights' light: warm, as the follow spot's is (see Spotlight). */
const LIGHT = (alpha: number) => `rgba(255,236,200,${alpha})`;
/** A beam's edge: the same light, a shade more amber where it thins out. */
const EDGE = (alpha: number) => `rgba(255,196,128,${alpha})`;
/** A beam's body: the same light, warm all through, so it never reads grey. */
const CORE = (alpha: number) => `rgba(255,226,180,${alpha})`;
/** A beam's spread either side of where it points, in degrees. */
const BEAM_HALF_DEG = 4.5;

/**
 * A beam's light across its width, as a cone from its lamp: a firm edge, a
 * full body, a little hotter down its middle, the way a spot's beam looks in
 * haze. A conic gradient from the lamp, so its edges taper with it, with no
 * blur to pay for.
 */
const beamLight = (half: number): string =>
    `conic-gradient(from ${180 - half}deg at 50% 0%, transparent 0deg, ` +
    `${EDGE(0.16)} ${half * 0.2}deg, ${CORE(0.3)} ${half * 0.5}deg, ${CORE(0.4)} ${half}deg, ` +
    `${CORE(0.3)} ${half * 1.5}deg, ${EDGE(0.16)} ${half * 1.8}deg, transparent ${half * 2}deg)`;
/**
 * And along its length: full from the lamp, still strong across the name
 * (about a third of the way), then thinning into the dark.
 */
const BEAM_FALLOFF =
    'linear-gradient(to bottom, black 15%, rgba(0,0,0,0.7) 40%, rgba(0,0,0,0.3) 70%, transparent 95%)';
/** The lamp itself, glaring where it hangs at the slide's top corner. */
const LAMP_GLARE = `radial-gradient(closest-side, ${CORE(0.8)}, ${EDGE(0.3)} 30%, ${EDGE(0.06)} 60%, transparent)`;
/** Where the lights land: a hot oval, warm at its rim. */
const HIT = `radial-gradient(closest-side, ${CORE(0.4)}, ${EDGE(0.16)} 55%, transparent)`;

/** Where a beam is pointing at a moment of its sweep: toward which mark, and how far off it. */
type Mark = readonly ['near' | 'far' | 'settle', number];
/**
 * The arena's lights: two hung over each top corner, sweeping right across
 * the slide and back, twice, out of step with each other so they scissor,
 * then all four landing on the name, each pair fanned a little across it.
 * `side` -1 hangs left, 1 right; `near` is down its own side, `far` the far
 * corner, `settle` the name.
 */
const BEAMS: readonly { side: -1 | 1; path: readonly Mark[] }[] = [
    {
        side: -1,
        path: [
            ['near', 0],
            ['far', 0],
            ['near', 6],
            ['far', -5],
            ['settle', -3],
        ],
    },
    {
        side: -1,
        path: [
            ['far', -8],
            ['near', 4],
            ['far', 0],
            ['near', 10],
            ['settle', 3],
        ],
    },
    {
        side: 1,
        path: [
            ['near', 2],
            ['far', -4],
            ['near', 4],
            ['far', 0],
            ['settle', -3],
        ],
    },
    {
        side: 1,
        path: [
            ['far', 0],
            ['near', 8],
            ['far', -6],
            ['near', 12],
            ['settle', 3],
        ],
    },
];

/** Where a light hangs and where it settles, in the slide's pixels. */
interface Rigging {
    width: number;
    height: number;
    /** The point both lights settle on: the middle of the name's first line. */
    target: { x: number; y: number };
    /** That line's width and height, for the pool the lights make on it. */
    span: number;
    line: number;
}

/**
 * Arena lights for the team coming out (see {@link BEAMS}): they come on with
 * "Meet the…" and sweep the whole slide, crossing and recrossing, then land
 * together on the team's name as it rises at `name` (seconds). Then they go
 * down. They lie
 * over the slide, adding light to whatever they cross (screen, so they never
 * darken or hide it), and on a settled slide there are none (the name keeps its
 * pool of light, see {@link NamePool}).
 */
const Spotlights: React.FC<{
    meet: number;
    name: number;
    nameRef: React.RefObject<HTMLElement | null>;
}> = ({ meet, name, nameRef }) => {
    const still = useStill();
    const layer = React.useRef<HTMLDivElement>(null);
    const [rig, setRig] = useState<Rigging | null>(null);
    const on = meet - 0.2;
    // Rigged just before they come on: by then the slide has come in and
    // squeezed its content to fit, so the name is where it'll stay. Measured
    // any sooner, it's still on its way up and they'd land below it.
    const rigAt = Math.max(0, on - 0.1);
    useEffect(() => {
        if (still) return;
        const timer = window.setTimeout(() => {
            const box = layer.current?.getBoundingClientRect();
            const title = nameRef.current;
            if (!box || !title) return;
            // The first line's middle, wherever the name wraps. Its words are
            // still waiting below their line to rise, all by the same amount,
            // so the line is read across from them and down from the heading.
            const head = title.getBoundingClientRect();
            const lineHeight = parseFloat(getComputedStyle(title).lineHeight) || head.height;
            const words = [...title.querySelectorAll('*')]
                .filter((el) => !el.firstElementChild)
                .map((el) => el.getBoundingClientRect())
                .filter((r) => r.width > 0);
            const top = Math.min(...words.map((r) => r.top));
            const first = words.filter((r) => r.top - top < lineHeight / 2);
            const left = first.length ? Math.min(...first.map((r) => r.left)) : head.left;
            const right = first.length ? Math.max(...first.map((r) => r.right)) : head.right;
            setRig({
                width: box.width,
                height: box.height,
                target: {
                    x: (left + right) / 2 - box.left,
                    y: head.top + lineHeight / 2 - box.top,
                },
                span: right - left,
                line: lineHeight,
            });
        }, rigAt * 1000);
        return () => window.clearTimeout(timer);
    }, [still, nameRef, rigAt]);
    if (still) return null;
    // Everything below mounts at `rigAt`, so is timed from there.
    const delay = on - rigAt;
    const sweep = name + 0.5 - on;
    const fade = sweep + 1.6;
    const toRad = Math.PI / 180;
    return (
        <div
            ref={layer}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 overflow-hidden mix-blend-screen"
        >
            {rig && (
                // Where they land, hottest while they're all on it.
                <motion.div
                    className="absolute"
                    style={{
                        left: rig.target.x - rig.span * 0.6,
                        top: rig.target.y - rig.line * 1.3,
                        width: rig.span * 1.2,
                        height: rig.line * 2.6,
                        background: HIT,
                    }}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: [0, 0, 1, 0] }}
                    transition={{
                        duration: fade,
                        delay,
                        times: [0, (sweep - 0.15) / fade, (sweep + 0.5) / fade, 1],
                    }}
                />
            )}
            {rig &&
                BEAMS.map(({ side, path }, i) => {
                    const { width, height, target } = rig;
                    // Each pair hung a little apart on its corner's truss.
                    const inset = width * (-0.02 + (i % 2) * 0.05);
                    const from = { x: side < 0 ? inset : width - inset, y: -height * 0.04 };
                    // Degrees off straight down, toward the slide's far side.
                    const aim = (x: number, y: number) =>
                        Math.atan2(Math.abs(x - from.x), y - from.y) / toRad;
                    const angles = {
                        near: 4,
                        far: aim(side < 0 ? width : 0, height * 0.8),
                        settle: aim(target.x, target.y),
                    };
                    // Pointing right of straight down is turning anticlockwise.
                    const swing = path.map(([to, by]) => side * (angles[to] + by));
                    const length = Math.hypot(width, height) * 1.15;
                    const spread = 2 * length * Math.tan(BEAM_HALF_DEG * toRad);
                    const glare = Math.min(width, height) * 0.32;
                    return (
                        <motion.div
                            key={i}
                            className="absolute"
                            style={{ left: from.x - spread / 2, top: from.y }}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: [0, 1, 1, 0] }}
                            transition={{
                                duration: fade,
                                delay,
                                times: [0, 0.3 / fade, (sweep + 0.5) / fade, 1],
                            }}
                        >
                            <div
                                className="absolute rounded-full"
                                style={{
                                    width: glare,
                                    height: glare,
                                    left: spread / 2 - glare / 2,
                                    top: -glare / 2,
                                    background: LAMP_GLARE,
                                }}
                            />
                            <motion.div
                                style={{
                                    width: spread,
                                    height: length,
                                    transformOrigin: '50% 0',
                                    background: beamLight(BEAM_HALF_DEG),
                                    maskImage: BEAM_FALLOFF,
                                    WebkitMaskImage: BEAM_FALLOFF,
                                }}
                                initial={{ rotate: swing[0] }}
                                animate={{ rotate: swing }}
                                transition={{
                                    duration: sweep,
                                    delay,
                                    times: [0, 0.28, 0.55, 0.8, 1],
                                    ease: 'easeInOut',
                                }}
                            />
                        </motion.div>
                    );
                })}
        </div>
    );
};

/**
 * The warm pool the spotlights leave the team's name in, swelling as they
 * cross on it at `name` (seconds), and staying. On a settled slide it's
 * simply there.
 */
const NamePool: React.FC<{ name: number }> = ({ name }) => {
    const still = useStill();
    return (
        <motion.div
            aria-hidden="true"
            // An ellipse that fades out inside its box, so the box's edges never show.
            className="pointer-events-none absolute -inset-y-10 -left-20 -z-10 w-[85%]"
            style={{ background: `radial-gradient(closest-side, ${LIGHT(0.14)}, transparent)` }}
            initial={still ? false : { opacity: 0, transform: 'scale(0.5)' }}
            animate={{ opacity: 1, transform: 'scale(1)' }}
            transition={{ ...MOTION.land, delay: name + 0.15 }}
        />
    );
};

/** A small pill of a button, under the team's name. */
const PILL =
    'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-slate-300 ring-1 ring-slate-100/15 transition-colors hover:bg-slate-100/5 hover:text-slate-50 disabled:opacity-50 sm:text-sm';

/**
 * Their fantasy team: every character they've had, one a year, drafted the
 * year they were theirs. The team's name (see `fantasyTeamName`) over a
 * team photo cut from each pick's still, leaning like a sports-page banner
 * (see {@link TeamPhoto}), each strip wearing their film's number in the
 * club's count; then the roster read
 * down, each pick with their film, the year they were drafted and their
 * points (what the member scored the film); then their coach, their age
 * twin from the slide before, their face faded into the corner as it was
 * there. All their own: nobody else's team is on it.
 *
 * Buttons under the name swap the photo and roster for how the team was
 * made (see {@link HowItWorks}), or for a new name for it (see
 * {@link RenameTeam}), which its member can give it once signed in; a deck
 * playing itself holds the slide while either is open. The team comes back
 * simply there, under whatever it's now called. The slide glides to recentre
 * on whichever is showing rather than jumping (see `useGlide`).
 */
const MemberRoster: React.FC<MemberRosterProps> = ({ member, roster, accent }) => {
    const { picks, coach } = roster;
    const { team, custom } = useTeamName(member, roster);
    const { status, canEditAs } = useClubAuth();
    const steps = rosterSteps(picks.length, !!coach);
    const nameRef = React.useRef<HTMLHeadingElement>(null);
    const coachFace = coach && steps.coach !== null && twinPortrait(coach);
    const crowded = picks.length > 4;
    const [view, setView] = useState<View>('team');
    /** Whether anything's been opened, after which the team is simply there. */
    const [opened, setOpened] = useState(false);
    /** A word on the last rename, by the buttons, until something else is opened. */
    const [notice, setNotice] = useState<string | null>(null);
    useReading(view !== 'team');
    const still = useStill();
    const show = (next: View) => {
        setOpened(true);
        setNotice(null);
        setView(next);
    };
    // Anyone signed out might be them; signed in, only they (or an admin) may.
    const mayRename = status !== 'signed-in' || canEditAs(member);
    // The reader's own doing, so it plays on a settled slide too: only a
    // reader who wants less motion gets the cut.
    const calm = prefersReducedMotion();
    const swap = {
        initial: calm ? false : { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0, transition: { duration: calm ? 0 : 0.18 } },
        transition: { duration: calm ? 0 : 0.35 },
    } as const;
    return (
        <Slide
            glideKey={view}
            backdrop={
                <>
                    <Spotlights meet={beat(steps.meet)} name={beat(steps.name)} nameRef={nameRef} />
                    <BuildUp
                        draft={beat(steps.draft)}
                        out={beat(steps.meet) - 0.6}
                        accent={accent}
                    />
                    {coachFace && <TwinFace src={coachFace} step={steps.coach!} />}
                </>
            }
        >
            <div className="relative isolate">
                <NamePool name={beat(steps.name)} />
                <Reveal step={steps.meet}>
                    <Eyebrow color={accent}>
                        {/^the\s/i.test(team) ? 'Meet' : 'Meet the'}
                        <Ellipsis at={beat(steps.meet) + 0.35} />
                    </Eyebrow>
                </Reveal>
                <h2
                    ref={nameRef}
                    className="mt-2 font-serif text-5xl leading-[0.95] text-balance text-slate-50 sm:text-7xl"
                >
                    <Masked step={steps.name}>{team}</Masked>
                </h2>
            </div>
            <Reveal step={steps.stats}>
                <p className="mt-3 text-xs uppercase tracking-[0.14em] text-slate-400 sm:text-base sm:tracking-[0.2em]">
                    <span className="whitespace-nowrap">Est. {picks[0].year}</span> ·{' '}
                    <span className="whitespace-nowrap">{picks.length} drafted</span> ·{' '}
                    <span className="whitespace-nowrap">0 trades</span>
                </p>
            </Reveal>
            <Reveal step={steps.last + 0.6}>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                    {view === 'team' ? (
                        <>
                            <button type="button" onClick={() => show('how')} className={PILL}>
                                <QuestionMarkCircleIcon className="h-4 w-4" aria-hidden="true" />
                                How this team was picked
                            </button>
                            {mayRename && (
                                <button
                                    type="button"
                                    onClick={() => show('rename')}
                                    className={PILL}
                                >
                                    <PencilSquareIcon className="h-4 w-4" aria-hidden="true" />
                                    Rename
                                </button>
                            )}
                        </>
                    ) : (
                        <button type="button" onClick={() => show('team')} className={PILL}>
                            Back to the team
                        </button>
                    )}
                    {notice && (
                        <p role="status" className="text-xs text-slate-400 sm:text-sm">
                            {notice}
                        </p>
                    )}
                </div>
            </Reveal>
            {/* Not `initial={false}`: that would reach every motion component
                inside and stop the team's own entrance (the strips dropping in,
                the rows coming up) from playing the first time. */}
            <AnimatePresence mode="wait">
                {view === 'how' ? (
                    <motion.div key="how" {...swap}>
                        <HowItWorks roster={roster} custom={custom} accent={accent} />
                    </motion.div>
                ) : view === 'rename' ? (
                    <motion.div key="rename" {...swap}>
                        <RenameTeam
                            member={member}
                            team={team}
                            custom={custom}
                            generated={roster.generated}
                            accent={accent}
                            onSaved={(message) => {
                                setView('team');
                                setNotice(message);
                            }}
                            onCancel={() => setView('team')}
                        />
                    </motion.div>
                ) : (
                    <motion.div key="team" {...swap}>
                        <SettledContext.Provider value={opened || still}>
                            <div className="relative" style={{ marginTop: give('1.5rem', '1rem') }}>
                                <TeamPhoto
                                    strips={rosterStrips(roster)}
                                    // Each strip's backing drops in with it (see StripDrop).
                                    backed={false}
                                    style={{ height: give('15rem', '9rem') }}
                                    wrap={(i, picture) => (
                                        <StripDrop
                                            at={beat(steps.slices[i])}
                                            from={i % 2 ? 1 : -1}
                                            backed
                                        >
                                            {picture}
                                        </StripDrop>
                                    )}
                                    overlay={(i, box) => (
                                        <>
                                            <StripDrop
                                                at={beat(steps.slices[i])}
                                                from={i % 2 ? 1 : -1}
                                            >
                                                <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-slate-950/90 to-transparent" />
                                                {i === picks.length - 1 && (
                                                    <RookieBar
                                                        at={beat(steps.slices[i]) + DROP_S}
                                                        accent={accent}
                                                    />
                                                )}
                                                <span
                                                    className={`font-figures lining-nums absolute bottom-1.5 -translate-x-1/2 leading-none text-slate-50 sm:bottom-3 sm:text-3xl ${
                                                        crowded ? 'text-[0.8rem]' : 'text-lg'
                                                    }`}
                                                    // The middle of the strip's foot, which leans left of its box's.
                                                    style={{
                                                        left: `${(box.clip[2][0] / 2 + 0.04) * 100}%`,
                                                    }}
                                                >
                                                    <Ticker
                                                        to={picks[i].number}
                                                        at={beat(steps.slices[i]) + DROP_S * 0.5}
                                                    />
                                                </span>
                                            </StripDrop>
                                            <Flash at={beat(steps.slices[i])} />
                                        </>
                                    )}
                                />
                                <PhotoSheen
                                    at={beat(steps.slices[picks.length - 1]) + DROP_S + 0.2}
                                />
                            </div>
                            <div
                                role="list"
                                className="flex flex-col"
                                style={{
                                    marginTop: give('1.5rem', '0.75rem'),
                                    gap: give('0.6rem', '0.3rem'),
                                }}
                            >
                                {picks.map((pick, i) => {
                                    const { character } = pick;
                                    return (
                                        <Reveal key={pick.year} step={steps.rows[i]}>
                                            <div
                                                role="listitem"
                                                className="flex items-baseline gap-3 sm:gap-4"
                                            >
                                                <span
                                                    className="font-figures lining-nums w-10 shrink-0 text-lg leading-none sm:w-12 sm:text-xl"
                                                    style={{ color: accent }}
                                                >
                                                    #{pick.number}
                                                </span>
                                                <span className="min-w-0 flex-1">
                                                    <span className="font-serif text-lg leading-tight text-slate-50 sm:text-xl">
                                                        {character.name}
                                                    </span>
                                                    <span className="block text-xs leading-snug text-slate-400 sm:ml-2 sm:inline sm:text-sm">
                                                        <span className="italic">
                                                            {character.film.title}
                                                        </span>{' '}
                                                        · drafted {pick.year}
                                                    </span>
                                                </span>
                                                <span className="shrink-0 whitespace-nowrap text-sm tabular-nums text-slate-300">
                                                    {pick.score === null
                                                        ? 'pre-season'
                                                        : `${formatScore(pick.score)} pts`}
                                                </span>
                                            </div>
                                        </Reveal>
                                    );
                                })}
                            </div>
                            {coach && steps.coach !== null && (
                                // The coach's room comes in with the last row, empty, so a
                                // slide that scrolls is followed down to it then, in one go
                                // with the roster (see useFollow), and the coach lands in it
                                // after the pause without moving the slide. The room clips
                                // what's in it: the name's words wait well below their
                                // windows, and unclipped they'd give a slide that only just
                                // fits a scrollbar until they rise.
                                <Reveal step={steps.rows[steps.rows.length - 1]}>
                                    <div className="overflow-hidden">
                                        <Reveal step={steps.coach}>
                                            <div
                                                className="flex items-baseline gap-3 border-t border-slate-100/10 sm:gap-4"
                                                style={{
                                                    marginTop: give('1rem', '0.5rem'),
                                                    paddingTop: give('1rem', '0.5rem'),
                                                }}
                                            >
                                                <span className="min-w-0 flex-1">
                                                    <span className="font-serif text-xl leading-tight text-slate-50 sm:text-3xl">
                                                        <Masked step={steps.coach}>
                                                            {coach.name}
                                                        </Masked>
                                                    </span>
                                                    <span className="block text-xs leading-snug text-slate-400 sm:ml-2 sm:inline sm:text-sm">
                                                        your age twin
                                                    </span>
                                                </span>
                                                <span
                                                    className="shrink-0 whitespace-nowrap text-sm uppercase tracking-[0.14em]"
                                                    style={{ color: accent }}
                                                >
                                                    Head coach
                                                </span>
                                            </div>
                                        </Reveal>
                                    </div>
                                </Reveal>
                            )}
                        </SettledContext.Provider>
                    </motion.div>
                )}
            </AnimatePresence>
        </Slide>
    );
};

/** One part of the explainer: what it's about, small, over how it works. */
const Part: React.FC<{ label: string; accent: string; children: React.ReactNode }> = ({
    label,
    accent,
    children,
}) => (
    <div>
        <p
            className="text-xs font-semibold uppercase tracking-[0.2em] sm:text-sm"
            style={{ color: accent }}
        >
            {label}
        </p>
        <p className="mt-1 text-base leading-relaxed text-slate-300 sm:text-lg">{children}</p>
    </div>
);

/**
 * How their team was made, in their own particulars: the name from their
 * first pick's director and country, a pick a year from their highest scored
 * club film (or one picked for them), the numbers from the club's count, and
 * the points from their scores. Taps on it don't turn the slide.
 */
/**
 * A new name for their team, for its member, signed in: the field starts on
 * what it's called now; saving puts it on their profile (`teamName`), blank
 * or "use the name it's given" takes it back off. Signed out, the way to sign
 * in; signed in as someone else, whose team it is. Taps on it don't turn the
 * slide, and typing in it isn't the deck's keys (see Story).
 */
const RenameTeam: React.FC<{
    member: string;
    team: string;
    custom: boolean;
    generated: string;
    accent: string;
    onSaved: (notice: string) => void;
    /** Back to the team, the name as it was. */
    onCancel: () => void;
}> = ({ member, team, custom, generated, accent, onSaved, onCancel }) => {
    const { status, member: signedInAs, canEditAs, withToken } = useClubAuth();
    const [value, setValue] = useState(team);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const save = async (name: string | null) => {
        setSaving(true);
        setError(null);
        try {
            // An admin renaming someone else's team names them; anyone else is themselves.
            const owner =
                signedInAs && signedInAs.toLowerCase() !== member.toLowerCase()
                    ? member
                    : undefined;
            const result = await withToken((token) =>
                putProfile(token, { teamName: name, ...(owner ? { owner } : {}) })
            );
            saveTeamName(member, result.member.teamName ?? null);
            onSaved(
                result.changed
                    ? 'Saved. Live for everyone in about a minute.'
                    : 'That’s already its name.'
            );
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Couldn’t save the name.');
        } finally {
            setSaving(false);
        }
    };

    const body =
        status !== 'signed-in' ? (
            <>
                <p className="text-base text-slate-300 sm:text-lg">
                    Sign in to rename {member}’s team.
                </p>
                <GoogleSignInButton className="mt-4" />
            </>
        ) : !canEditAs(member) ? (
            <p className="text-base text-slate-300 sm:text-lg">
                You’re signed in as {signedInAs}. Only {member} can rename this team.
            </p>
        ) : (
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    const name = value.trim().replace(/\s+/g, ' ');
                    void save(name && name !== generated ? name : null);
                }}
            >
                <label className="block">
                    <span
                        className="text-xs font-semibold uppercase tracking-[0.2em] sm:text-sm"
                        style={{ color: accent }}
                    >
                        Team name
                    </span>
                    <input
                        type="text"
                        value={value}
                        maxLength={TEAM_NAME_LIMIT}
                        onChange={(e) => {
                            setValue(e.target.value);
                            setError(null);
                        }}
                        disabled={saving}
                        onKeyDown={(e) => {
                            if (e.key === 'Escape') onCancel();
                        }}
                        placeholder={generated}
                        autoFocus
                        className="mt-2 w-full max-w-md rounded-md border border-slate-600/60 bg-slate-900/70 px-3 py-2 font-serif text-2xl text-slate-50 placeholder:text-slate-500 focus:border-slate-300/60 focus:outline-none sm:text-3xl"
                    />
                </label>
                <p className="mt-1 text-xs text-slate-500">
                    {value.trim().length}/{TEAM_NAME_LIMIT}. Leave it blank for the name it’s given.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                        type="submit"
                        disabled={saving}
                        className="rounded-full px-4 py-1.5 text-sm font-semibold text-slate-950 transition hover:brightness-110 disabled:opacity-60"
                        style={{ backgroundColor: accent }}
                    >
                        {saving ? 'Saving…' : 'Save'}
                    </button>
                    <button type="button" onClick={onCancel} disabled={saving} className={PILL}>
                        Cancel
                    </button>
                    {custom && (
                        <button
                            type="button"
                            onClick={() => void save(null)}
                            disabled={saving}
                            className={PILL}
                        >
                            Go back to {generated}
                        </button>
                    )}
                </div>
                {error && (
                    <p role="alert" className="mt-3 text-sm text-rose-300">
                        {error}
                    </p>
                )}
            </form>
        );
    return (
        <div data-deck-explore="" style={{ marginTop: give('1.5rem', '1rem') }}>
            {body}
        </div>
    );
};

const HowItWorks: React.FC<{
    roster: FantasyRoster;
    /** Whether they've named it themselves, as of this visit (see `useTeamName`). */
    custom: boolean;
    accent: string;
}> = ({ roster: { generated, naming, picks, coach }, custom, accent }) => {
    const first = picks[0];
    const film = <em>{first.character.film.title}</em>;
    const chosen = picks.filter((p) => p.character.chosen);
    return (
        <div
            data-deck-explore=""
            className="flex max-w-xl flex-col"
            style={{ marginTop: give('1.5rem', '1rem'), gap: give('1.25rem', '0.75rem') }}
        >
            <Part label="The name" accent={accent}>
                {custom && (
                    <>
                        You named this one yourself. Left to itself, it would be {generated}
                        {naming ? ', and here’s why. ' : '. '}
                    </>
                )}
                {naming ? (
                    <>
                        Your first pick, {first.character.name} in {film}, is the franchise player.
                        The team takes the surname of the film’s director, {naming.director}, and a
                        nickname that’s yours alone, the {naming.mascot}: your name picks it, and no
                        one else in the club has it. The first pick never changes, so neither does
                        the name{custom ? ' it’s given' : ''}.
                    </>
                ) : (
                    <>
                        A team is named for its first pick’s director, and {film} has none on file,
                        so {custom ? 'it would play' : 'the team plays'} under your name and
                        nickname.
                    </>
                )}
                {!custom && ' Don’t like it? Rename it.'}
            </Part>
            <Part label="The players" accent={accent}>
                One drafted a year: the lead of the club film you scored highest that year
                {chosen.length > 0 && (
                    <>
                        , unless one was picked for you, as{' '}
                        <em>{chosen[0].character.film.title}</em> was in {chosen[0].year}
                    </>
                )}
                . A team takes the field once it has three.
            </Part>
            <Part label="The numbers" accent={accent}>
                Each wears their film’s place in the club’s count: #1 was the first film we watched
                together.
                {picks.some((p) => !p.screened) &&
                    ' A film not screened yet takes the next number after the last one that was.'}
            </Part>
            <Part label="The points" accent={accent}>
                What you scored their film
                {picks.some((p) => p.score === null) && ', and pre-season until you have'}.
            </Part>
            {coach && (
                <Part label="The coach" accent={accent}>
                    {coach.name}, your age twin: the star nearest your film age. Your film age moves
                    with what you watch, so coaches come and go.
                </Part>
            )}
        </div>
    );
};

export default MemberRoster;
