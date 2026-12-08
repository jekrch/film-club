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
import { beat, formatScore, rosterSteps, rosterStrips } from './format';
import { Headshot } from './shared';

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
const StripDrop: React.FC<{ at: number; from: 1 | -1; children: React.ReactNode }> = ({
    at,
    from,
    children,
}) => {
    const still = useStill();
    useArrival(still ? 0 : at + DROP_S);
    return (
        <motion.div
            className="absolute inset-0"
            initial={still ? false : { transform: `translateY(${from * 125}%) scale(1.18)` }}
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
    return (
        <motion.div
            className="absolute inset-x-0 top-0 h-1.5 origin-left"
            style={{ backgroundColor: accent }}
            initial={still ? false : { transform: 'scaleX(0)' }}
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
 * twin from the slide before. All their own: nobody else's team is on it.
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
        <Slide glideKey={view}>
            <Reveal>
                <Eyebrow color={accent}>Your fantasy team</Eyebrow>
            </Reveal>
            <h2 className="mt-2 font-serif text-5xl leading-[0.95] text-balance text-slate-50 sm:text-7xl">
                <Masked>{team}</Masked>
            </h2>
            <Reveal step={1}>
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
                                    style={{ height: give('15rem', '9rem') }}
                                    wrap={(i, picture) => (
                                        <StripDrop at={beat(steps.slices[i])} from={i % 2 ? 1 : -1}>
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
                                <Reveal step={steps.coach}>
                                    <div
                                        className="flex items-center gap-3 border-t border-slate-100/10 sm:gap-4"
                                        style={{
                                            marginTop: give('1rem', '0.5rem'),
                                            paddingTop: give('1rem', '0.5rem'),
                                        }}
                                    >
                                        <Headshot
                                            src={coach.profileUrl}
                                            name={coach.name}
                                            accent={accent}
                                            size="h-10 w-10 sm:h-12 sm:w-12"
                                        />
                                        <span className="min-w-0 flex-1">
                                            <span className="font-serif text-lg leading-tight text-slate-50 sm:text-xl">
                                                {coach.name}
                                            </span>
                                            <span className="block text-xs leading-snug text-slate-400 sm:ml-2 sm:inline sm:text-sm">
                                                your age twin
                                            </span>
                                        </span>
                                        <span className="shrink-0 whitespace-nowrap text-sm uppercase tracking-[0.14em] text-slate-300">
                                            Head coach
                                        </span>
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
