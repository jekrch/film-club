import { useEffect, useRef, useState, type JSX } from 'react';
import { ArrowPathIcon, FlagIcon, MinusIcon, PlusIcon } from '@heroicons/react/24/outline';

import {
    MemberFace,
    Reveal,
    Segmented,
    Sheet,
    SheetBody,
    SheetSection,
    SwitchRow,
    Toggle,
} from './primitives';
import { FIELD, GHOST, PRIMARY, SECONDARY } from './ui';
import { formatOffset, formatTimecode, parseTimeInput, resolveTimeInput } from '../../watch/clock';
import type { WatchSession } from '../../watch/useWatchSession';
import type { StreamLink } from '../../watch/streamLink';
import {
    SOURCE_LABELS,
    WATCH_LIMITS,
    type SourceKind,
    type TrackSource,
} from '../../types/watchAlong';
import { version as EXTENSION_VERSION } from '../../../extension/manifest.json';

interface WatchMenuProps {
    session: WatchSession;
    open: boolean;
    onClose: () => void;
    onOpenTimeline: () => void;
    onOpenPublish: () => void;
    onLeave: () => void;
    /** The browser extension's link to a streaming tab. */
    stream: StreamLink;
    onOpenStream: () => void;
}

/**
 * Where members get the extension: the zip on its GitHub release, made by
 * `scripts/package_extension.py`. Follows the manifest's version, so a bump
 * needs its release up before the site deploys (see the extension's README).
 */
const EXTENSION_URL = `https://github.com/jekrch/film-club/releases/download/extension-v${EXTENSION_VERSION}/criterion-club-watch-along-${EXTENSION_VERSION}.zip`;

/** A mouse and a keyboard: somewhere the extension could run. Not a phone. */
const onDesktop = (): boolean =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/**
 * Whether the browser extension is here, what it's following, and how to get
 * it when it isn't. Only on a computer: there's nothing to install on a phone.
 */
const ExtensionStatus = ({
    stream,
    onOpenStream,
    started,
}: {
    stream: StreamLink;
    onOpenStream: () => void;
    /** Following a tab waits for the session to start. */
    started: boolean;
}): JSX.Element | null => {
    const [showHow, setShowHow] = useState(false);
    if (!stream.installed && !onDesktop()) return null;

    const status = !stream.installed
        ? 'Not installed'
        : stream.following
          ? stream.lost
              ? 'Lost the film’s tab'
              : `Following ${stream.link?.host || 'a streaming tab'}`
          : 'Connected';

    return (
        <SheetSection title="Watching on this computer">
            <div className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                    <p className="flex items-center gap-2 text-[15px] text-white/90">
                        <span
                            className={`h-2 w-2 flex-shrink-0 rounded-full ${
                                !stream.installed
                                    ? 'bg-white/25'
                                    : stream.lost
                                      ? 'bg-amber-300'
                                      : 'bg-emerald-400'
                            }`}
                            aria-hidden="true"
                        />
                        Browser extension
                        <span className="text-white/45">· {status}</span>
                    </p>
                    <p className="mt-0.5 text-[13px] text-white/40">
                        {stream.installed && !started
                            ? 'Start the session, then the clock can follow a film playing in another tab.'
                            : stream.installed
                              ? 'The clock can follow a film playing in another tab, with the club’s reactions over the picture.'
                              : 'Install it, and the clock follows a film playing in another tab, with the club’s reactions over the picture.'}
                    </p>
                </div>
                {stream.installed ? (
                    started && (
                        <button
                            type="button"
                            onClick={onOpenStream}
                            className={`${SECONDARY} h-9 flex-shrink-0 px-4 text-[13px]`}
                        >
                            {stream.following ? 'Manage' : 'Follow a tab'}
                        </button>
                    )
                ) : (
                    <button
                        type="button"
                        onClick={() => setShowHow((shown) => !shown)}
                        aria-expanded={showHow}
                        className={`${SECONDARY} h-9 flex-shrink-0 px-4 text-[13px]`}
                    >
                        How to install
                    </button>
                )}
            </div>
            {!stream.installed && (
                <Reveal show={showHow}>
                    <ol className="mb-1 mt-1 list-decimal space-y-1.5 rounded-2xl bg-white/[0.04] py-3 pl-8 pr-4 text-[13px] leading-relaxed text-white/65">
                        <li>
                            Download the{' '}
                            <a
                                href={EXTENSION_URL}
                                target="_blank"
                                rel="noreferrer"
                                className="text-white underline decoration-white/30 underline-offset-2"
                            >
                                extension
                            </a>{' '}
                            and unzip it.
                        </li>
                        <li>
                            In Chrome or Edge, open{' '}
                            <code className="rounded bg-white/10 px-1">chrome://extensions</code>{' '}
                            and turn on <span className="text-white/85">Developer mode</span>.
                        </li>
                        <li>
                            Press <span className="text-white/85">Load unpacked</span> and choose
                            the unzipped folder.
                        </li>
                        <li>Reload this page.</li>
                    </ol>
                </Reveal>
            )}
        </SheetSection>
    );
};

const describeSource = (source: TrackSource | null): string =>
    source
        ? [source.label ?? SOURCE_LABELS[source.kind], source.edition].filter(Boolean).join(' · ')
        : '';

const SOURCE_OPTIONS = (Object.keys(SOURCE_LABELS) as SourceKind[]).map(
    (kind) => [kind, SOURCE_LABELS[kind]] as const
);

/** Where the start mark is set, moved, or cleared. Optional, and said so. */
const StartMarkControl = ({ session }: { session: WatchSession }): JSX.Element => {
    const [text, setText] = useState('');
    const parsed = text.trim() ? parseTimeInput(text) : null;
    const target = parsed ? resolveTimeInput(parsed, 0) : null;
    const mark = session.draft.startMark;

    return (
        <div className="py-2">
            <div className="flex items-center justify-between gap-3">
                <p className="text-[15px] text-white/90">
                    {mark === null
                        ? 'Film start not marked'
                        : `Film starts at ${formatTimecode(mark)}`}
                </p>
                {mark !== null && (
                    <button
                        type="button"
                        onClick={() => session.setStartMark(null)}
                        className="text-[13px] text-white/45 hover:text-white"
                    >
                        Clear
                    </button>
                )}
            </div>
            <p className="mt-0.5 text-[13px] text-white/40">
                Optional. If your copy opens with logos, mark where the film's first image appears
                so reactions line up across copies.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                    type="button"
                    onClick={() => session.setStartMark(session.now)}
                    className={`${SECONDARY} h-9 px-4 text-[13px]`}
                >
                    <FlagIcon className="h-4 w-4" />
                    It starts now
                </button>
                <form
                    className="flex items-center gap-1"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (target === null) return;
                        session.setStartMark(target);
                        setText('');
                    }}
                >
                    <input
                        value={text}
                        onChange={(event) => setText(event.target.value)}
                        placeholder="0:24"
                        aria-label="Film starts at"
                        className={`${FIELD} h-9 w-20 px-3 text-[13px] tabular-nums`}
                    />
                    <button
                        type="submit"
                        disabled={target === null}
                        className={`${GHOST} h-9 px-3 text-[13px]`}
                    >
                        Set
                    </button>
                </form>
            </div>
        </div>
    );
};

/** The source picker: a preset, and optionally the service's name and the edition. */
export const SourceFields = ({ session }: { session: WatchSession }): JSX.Element => {
    const { source } = session.draft;
    return (
        <div>
            <Segmented
                options={SOURCE_OPTIONS}
                value={source.kind}
                onChange={(kind) => session.setSource({ ...source, kind })}
            />
            <div className="mt-2 grid grid-cols-2 gap-2">
                <input
                    value={source.label ?? ''}
                    onChange={(event) =>
                        session.setSource({ ...source, label: event.target.value || null })
                    }
                    maxLength={WATCH_LIMITS.sourceLabel}
                    placeholder="Service or disc"
                    aria-label="Service or disc"
                    className={`${FIELD} h-10 px-3 text-[14px]`}
                />
                <input
                    value={source.edition ?? ''}
                    onChange={(event) =>
                        session.setSource({ ...source, edition: event.target.value || null })
                    }
                    maxLength={WATCH_LIMITS.edition}
                    placeholder="Edition"
                    aria-label="Edition"
                    className={`${FIELD} h-10 px-3 text-[14px]`}
                />
            </div>
        </div>
    );
};

/**
 * Everything that isn't reacting: the member's track, whose tracks to show and
 * how to line them up, their own start mark and source, and the screen's settings.
 */
const WatchMenu = ({
    session,
    open,
    onClose,
    onOpenTimeline,
    onOpenPublish,
    onLeave,
    stream,
    onOpenStream,
}: WatchMenuProps): JSX.Element => {
    const { prefs, setPrefs, draft, tracks, canRecord, published } = session;
    const [confirm, setConfirm] = useState<'discard' | 'clear' | 'unpublish' | null>(null);
    const [discarding, setDiscarding] = useState(false);
    /** What the confirmation says, kept while it closes so its words don't vanish mid-exit. */
    const lastConfirm = useRef(confirm);
    if (confirm) lastConfirm.current = confirm;
    const shownConfirm = lastConfirm.current;

    // Once, when the discard box opens, after it has grown: it sits at the
    // very bottom of a long sheet. Not on every render, which would pin the
    // sheet there while the clock ticks.
    const discardRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!discarding) return;
        const timer = window.setTimeout(
            () => discardRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
            280
        );
        return () => window.clearTimeout(timer);
    }, [discarding]);
    // Fresh each time it opens; reset then rather than as it closes, so its
    // last state stays put while it slides away.
    useEffect(() => {
        if (open) {
            setDiscarding(false);
            setConfirm(null);
            setError(null);
        }
    }, [open]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const run = async (action: () => Promise<void> | void) => {
        setBusy(true);
        setError(null);
        try {
            await action();
            setConfirm(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'That didn’t work. Try again.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <Sheet open={open} onClose={onClose} label="Watch-along settings">
            <SheetBody>
                {canRecord && (
                    <SheetSection title="Your track">
                        <div className="flex gap-2 py-2">
                            <button
                                type="button"
                                onClick={onOpenTimeline}
                                className={`${SECONDARY} h-10 flex-1 text-[14px]`}
                            >
                                Edit reactions · {draft.history.cues.length}
                            </button>
                            <button
                                type="button"
                                onClick={onOpenPublish}
                                disabled={draft.history.cues.length === 0}
                                className={`${PRIMARY} h-10 flex-1 text-[14px]`}
                            >
                                {published ? 'Update' : 'Publish'}
                            </button>
                        </div>
                        <div className="flex flex-wrap gap-x-5 gap-y-1 pt-1 text-[13px]">
                            {draft.history.cues.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setConfirm('clear')}
                                    className="text-white/45 hover:text-white"
                                >
                                    Start over
                                </button>
                            )}
                            {published && session.unpublishedChanges && (
                                <button
                                    type="button"
                                    onClick={() => setConfirm('discard')}
                                    className="text-white/45 hover:text-white"
                                >
                                    Discard changes
                                </button>
                            )}
                            {published && session.canSync && (
                                <button
                                    type="button"
                                    onClick={() => setConfirm('unpublish')}
                                    className="text-red-300/80 hover:text-red-200"
                                >
                                    Unpublish
                                </button>
                            )}
                        </div>
                        <Reveal show={confirm !== null}>
                            <div className="mt-3 rounded-2xl bg-white/[0.05] p-4 text-[14px] text-white/80">
                                <p>
                                    {shownConfirm === 'clear' &&
                                        'Clear every reaction? You can undo it, and nothing changes for the club until you publish.'}
                                    {shownConfirm === 'discard' &&
                                        'Go back to the track as you last published it?'}
                                    {shownConfirm === 'unpublish' &&
                                        'Take your track down? The club stops seeing it. Your draft stays on this device.'}
                                </p>
                                <div className="mt-3 flex gap-2">
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                            void run(
                                                shownConfirm === 'clear'
                                                    ? session.clearCues
                                                    : shownConfirm === 'discard'
                                                      ? session.discard
                                                      : session.unpublish
                                            )
                                        }
                                        className="h-9 rounded-full bg-red-400/90 px-4 text-[13px] font-medium text-black disabled:opacity-40"
                                    >
                                        {busy ? 'Working…' : 'Yes'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setConfirm(null)}
                                        className={`${SECONDARY} h-9 px-4 text-[13px]`}
                                    >
                                        Cancel
                                    </button>
                                </div>
                                {error && <p className="mt-2 text-[13px] text-red-300">{error}</p>}
                            </div>
                        </Reveal>
                    </SheetSection>
                )}

                <SheetSection title="The club">
                    <SwitchRow
                        label="Show the club's reactions"
                        hint="Off for an untouched first watch."
                        checked={prefs.showClub}
                        onChange={(showClub) => setPrefs((p) => ({ ...p, showClub }))}
                    />
                    <SwitchRow
                        label="Spotlight"
                        hint="Shows each one large, with a glow at the screen's edge, and keeps the screen on while they play. For a phone set beside you."
                        checked={prefs.spotlight}
                        onChange={(spotlight) => setPrefs((p) => ({ ...p, spotlight }))}
                    />
                    {tracks.length === 0 ? (
                        <p className="pb-2 text-[13px] text-white/40">
                            Nobody else has watched along with this one yet.
                        </p>
                    ) : (
                        <ul className={prefs.showClub ? '' : 'opacity-40'}>
                            {tracks.map((track) => {
                                const offset = draft.offsets[track.member] ?? 0;
                                const hidden = draft.hidden.includes(track.member);
                                return (
                                    <li key={track.member} className="py-2.5">
                                        <div className="flex items-center gap-3">
                                            <MemberFace member={track.member} size="h-9 w-9" />
                                            <div className="min-w-0 flex-1">
                                                <p className="text-[15px] text-white/90">
                                                    {track.member}
                                                    <span className="ml-2 text-[13px] text-white/35">
                                                        {track.cues.length}
                                                    </span>
                                                </p>
                                                <p className="truncate text-[13px] text-white/40">
                                                    {describeSource(track.source)}
                                                    {track.startMark !== null &&
                                                        ` · starts ${formatTimecode(track.startMark)}`}
                                                </p>
                                            </div>
                                            <div
                                                className="flex items-center rounded-full bg-white/[0.05]"
                                                title="Running early or late?"
                                            >
                                                <button
                                                    type="button"
                                                    aria-label={`${track.member}'s reactions a second earlier`}
                                                    onClick={() =>
                                                        session.setOffset(track.member, offset - 1)
                                                    }
                                                    className={`${GHOST} h-8 w-8`}
                                                >
                                                    <MinusIcon className="h-3.5 w-3.5" />
                                                </button>
                                                <span className="w-11 text-center text-[12px] tabular-nums text-white/60">
                                                    {formatOffset(offset)}
                                                </span>
                                                <button
                                                    type="button"
                                                    aria-label={`${track.member}'s reactions a second later`}
                                                    onClick={() =>
                                                        session.setOffset(track.member, offset + 1)
                                                    }
                                                    className={`${GHOST} h-8 w-8`}
                                                >
                                                    <PlusIcon className="h-3.5 w-3.5" />
                                                </button>
                                            </div>
                                            <Toggle
                                                checked={!hidden}
                                                onChange={() => session.toggleHidden(track.member)}
                                                label={`Show ${track.member}'s reactions`}
                                            />
                                        </div>
                                        {track.note && (
                                            <p className="ml-12 mt-1 font-serif text-[13px] italic text-white/45">
                                                {track.note}
                                            </p>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    <button
                        type="button"
                        onClick={session.refreshClub}
                        className="mt-1 inline-flex items-center gap-1.5 text-[13px] text-white/45 hover:text-white"
                    >
                        <ArrowPathIcon className="h-3.5 w-3.5" />
                        Check for new tracks
                    </button>
                </SheetSection>

                <SheetSection title="Your copy">
                    <StartMarkControl session={session} />
                    {canRecord && (
                        <div className="pt-3">
                            <p className="mb-2 text-[15px] text-white/90">Where you're watching</p>
                            <SourceFields session={session} />
                        </div>
                    )}
                </SheetSection>

                <ExtensionStatus
                    stream={stream}
                    onOpenStream={onOpenStream}
                    started={draft.started}
                />

                <SheetSection title="Settings">
                    {canRecord && (
                        <div className="py-2">
                            <p className="text-[15px] text-white/90">Time reactions from</p>
                            <p className="mb-2 mt-0.5 text-[13px] text-white/40">
                                Opening the tray catches the moment, even if composing takes a
                                while.
                            </p>
                            <Segmented
                                options={[
                                    ['open', 'Opening the tray'],
                                    ['send', 'Sending'],
                                ]}
                                value={prefs.stampAt}
                                onChange={(stampAt) => setPrefs((p) => ({ ...p, stampAt }))}
                            />
                        </div>
                    )}
                    <SwitchRow
                        label="Pure black"
                        hint="No film still behind the clock."
                        checked={prefs.pureBlack}
                        onChange={(pureBlack) => setPrefs((p) => ({ ...p, pureBlack }))}
                    />
                    <SwitchRow
                        label="Keep the screen on"
                        hint="The clock keeps time either way."
                        checked={prefs.keepAwake}
                        onChange={(keepAwake) => setPrefs((p) => ({ ...p, keepAwake }))}
                    />
                    <SwitchRow
                        label="Announce reactions"
                        hint="Reads arriving reactions to a screen reader."
                        checked={prefs.announce}
                        onChange={(announce) => setPrefs((p) => ({ ...p, announce }))}
                    />
                </SheetSection>

                <div className="border-t border-white/[0.06] pt-4">
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                session.endSession();
                                onLeave();
                            }}
                            className={`${SECONDARY} h-10 px-5 text-[14px]`}
                        >
                            End session
                        </button>
                        <button
                            type="button"
                            onClick={() => setDiscarding(true)}
                            className="h-10 rounded-full px-4 text-[14px] text-red-300/85 transition-colors hover:bg-red-400/10 hover:text-red-200"
                        >
                            Discard session
                        </button>
                        <span className="ml-auto text-[12px] text-white/30">
                            {session.stored ? 'Saved on this device' : 'Not saved on this device'}
                        </span>
                    </div>
                    <Reveal show={discarding}>
                        <div
                            ref={discardRef}
                            className="mt-3 rounded-2xl border border-red-400/20 bg-red-400/[0.06] p-4 text-[14px] text-white/80"
                        >
                            <p className="font-medium text-white">Discard this session?</p>
                            <p className="mt-1 text-[13px] text-white/55">
                                {canRecord && draft.history.cues.length > 0
                                    ? `Your ${draft.history.cues.length} unpublished ${
                                          draft.history.cues.length === 1 ? 'reaction' : 'reactions'
                                      }, the clock and the start mark are deleted from this device and the backup. `
                                    : 'The clock and the start mark are reset. '}
                                {published
                                    ? 'Your published track stays up.'
                                    : 'This can’t be undone.'}
                            </p>
                            <div className="mt-3 flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        session.discardSession();
                                        setDiscarding(false);
                                        onClose();
                                    }}
                                    className="h-9 rounded-full bg-red-400/90 px-4 text-[13px] font-medium text-black"
                                >
                                    Discard
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setDiscarding(false)}
                                    className={`${SECONDARY} h-9 px-4 text-[13px]`}
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    </Reveal>
                </div>
                <p className="mt-4 text-[12px] leading-relaxed text-white/30">
                    The club doesn’t host or link to films. A watch-along carries only reactions, so
                    bring your own copy.
                </p>
            </SheetBody>
        </Sheet>
    );
};

export default WatchMenu;
