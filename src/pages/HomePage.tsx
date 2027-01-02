import { useState, useEffect, useMemo } from 'react';
import FilmList from '../components/films/FilmList';
import { Film, filmData } from '../types/film';
import { TeamMember, teamMembers as teamMembersData } from '../types/team';
import { calculateClubAverage } from '../utils/ratingUtils';
import SelectionCommitteeHero from '../components/home/SelectionCommitteeHero';
import ScreeningsStrip from '../components/screenings/ScreeningsStrip';
import OffDocketStrip from '../components/home/OffDocketStrip';
import { findUpNextFilm, isUpcomingPod, parseWatchDate } from '../utils/filmUtils';
import { identifyCurrentSelector } from '../utils/teamUtils';
import { buildWall, offDocketNotes, type OffDocketNote } from '../utils/wallUtils';
import PageLayout from '../components/layout/PageLayout';
import CorinthianPillar from '../components/layout/CorinthianPillar';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { ALL_MEMBERS, useWatchedLog } from '../hooks/useWatchedLog';

// --- Helper function to format total minutes ---
const formatTotalMinutes = (totalMinutes: number): string => {
    if (isNaN(totalMinutes) || totalMinutes < 0) {
        return '0 days : 00 hrs : 00 m';
    }
    const minutesPerDay = 1440;
    const minutesPerHour = 60;
    const days = Math.floor(totalMinutes / minutesPerDay);
    const remainingMinutesAfterDays = totalMinutes % minutesPerDay;
    const hours = Math.floor(remainingMinutesAfterDays / minutesPerHour);
    const minutes = remainingMinutesAfterDays % minutesPerHour;
    const pad = (num: number) => String(num).padStart(2, '0');
    const dayLabel = days === 1 ? 'day' : 'days';
    return `${days} ${dayLabel} : ${pad(hours)} hrs : ${pad(minutes)} m`;
};

// Fades the colonnade as it runs down the page: full strength behind the banner,
// dimmer below it, and only fading out over the last stretch so the pillars carry
// past the bottom section.
const PILLAR_TRAIL_MASK =
    'linear-gradient(to bottom, rgba(0,0,0,1) 0px, rgba(0,0,0,1) 280px, rgba(0,0,0,0.6) 440px, rgba(0,0,0,0.5) 90%, rgba(0,0,0,0.35) 97%, rgba(0,0,0,0) 100%)';

// One value for both sides: the banner has no fill, so both pillars stand on the same ground.
const PILLAR_OPACITY = 0.14;

// The pillars scale up with the viewport. The SVG geometry is derived from a pixel
// width, so this has to be a JS value rather than responsive classes.
const usePillarWidth = (): number => {
    const isXl = useMediaQuery('(min-width: 1280px)');
    const isLg = useMediaQuery('(min-width: 1024px)');
    return isXl ? 130 : isLg ? 100 : 75;
};

// --- HomePage Component ---
const HomePage = () => {
    const [topClubRatedFilms, setTopClubRatedFilms] = useState<Film[]>([]);
    const [recentClubPicks, setRecentClubPicks] = useState<Film[]>([]);
    const [lastMeetingDateTime, setLastMeetingDateTime] = useState<Date | null>(null);
    const [timeSinceLastMeeting, setTimeSinceLastMeeting] = useState<string>('');
    const [totalRuntimeString, setTotalRuntimeString] = useState<string>('');
    const [currentSelectorName, setCurrentSelectorName] = useState<string | null>(null);
    const [activeCycleMembersList, setActiveCycleMembersList] = useState<TeamMember[]>([]);
    const [upNextFilm, setUpNextFilm] = useState<Film | undefined>(undefined);
    // The members' own logs and lists, which need the logs fetched first. The
    // strip stays empty until then rather than showing lists alone and
    // rewriting itself a moment later.
    const { log: watched } = useWatchedLog(ALL_MEMBERS);
    const offDocket = useMemo<OffDocketNote[]>(
        () => (watched ? offDocketNotes(buildWall({ watched })) : []),
        [watched]
    );
    const pillarWidth = usePillarWidth();

    // --- Data Fetching and Processing Effect ---
    useEffect(() => {
        const allFilms = filmData;
        const teamMembers = teamMembersData as TeamMember[];

        // Calculate Cycle Info (Active Members)
        const sortedActiveMembers = teamMembers
            .filter((member) => typeof member.queue === 'number' && member.queue > 0)
            .sort((a, b) => (a.queue ?? Infinity) - (b.queue ?? Infinity));
        setActiveCycleMembersList(sortedActiveMembers);

        let determinedSelectorName: string | null = null;

        // Try to find the film without a watch date (the 'up next' film). An
        // undated holiday pod is upcoming too, but never the rotation's pick.
        const foundUpNextFilm = findUpNextFilm(allFilms);
        setUpNextFilm(foundUpNextFilm);

        determinedSelectorName = identifyCurrentSelector(
            foundUpNextFilm,
            sortedActiveMembers,
            determinedSelectorName,
            allFilms
        );

        setCurrentSelectorName(determinedSelectorName);

        // Calculate Total Runtime (only for watched films)
        const totalMinutes = allFilms.reduce((sum, film) => {
            if (
                film?.movieClubInfo?.watchDate &&
                film?.runtime &&
                typeof film.runtime === 'string'
            ) {
                const minutes = parseInt(film.runtime, 10);
                if (!isNaN(minutes)) return sum + minutes;
            }
            return sum;
        }, 0);
        setTotalRuntimeString(formatTotalMinutes(totalMinutes));

        // Process Film Lists (Top Rated)
        const topRated = [...allFilms]
            .filter((film) => {
                const ratings = film.movieClubInfo?.clubRatings;
                return (
                    ratings &&
                    Object.values(ratings).filter((rating) => rating && rating?.score !== null)
                        .length >= 2
                );
            })
            .sort((a, b) => {
                const avgA = parseFloat(
                    calculateClubAverage(a.movieClubInfo?.clubRatings)?.toString() ?? '0'
                );
                const avgB = parseFloat(
                    calculateClubAverage(b.movieClubInfo?.clubRatings)?.toString() ?? '0'
                );
                return avgB - avgA;
            })
            .slice(0, 6);
        setTopClubRatedFilms(topRated);

        // Process Film Lists (Recent Picks - based *only* on watched films)
        const watchedFilmsSorted = [...allFilms]
            .filter((film) => film.movieClubInfo?.watchDate)
            .sort(
                (a, b) =>
                    (parseWatchDate(b.movieClubInfo?.watchDate)?.getTime() ?? 0) -
                    (parseWatchDate(a.movieClubInfo?.watchDate)?.getTime() ?? 0)
            );

        // Newest first, left to right: the up-next pick leads, then any pod the
        // club hasn't met for yet, then what's been watched. Pods are reversed
        // because films.json is in the order films were added, so the newest
        // pod sits right after the up-next pick.
        const upcomingPods = allFilms.filter(isUpcomingPod).reverse();
        const recentPicks = [
            ...(foundUpNextFilm ? [foundUpNextFilm] : []),
            ...upcomingPods,
            ...watchedFilmsSorted.slice(0, 8),
        ];
        setRecentClubPicks(recentPicks);

        // Determine Last Meeting Time
        if (watchedFilmsSorted.length > 0 && watchedFilmsSorted[0].movieClubInfo?.watchDate) {
            const mostRecentParsedDate = parseWatchDate(
                watchedFilmsSorted[0].movieClubInfo.watchDate
            );
            if (mostRecentParsedDate) {
                const meetingDate = new Date(mostRecentParsedDate);
                meetingDate.setUTCHours(22, 0, 0, 0);
                if (!isNaN(meetingDate.getTime())) {
                    setLastMeetingDateTime(meetingDate);
                } else {
                    console.warn('Failed to create valid date for last meeting time.');
                    setLastMeetingDateTime(null);
                }
            } else {
                setLastMeetingDateTime(null);
            }
        } else {
            setLastMeetingDateTime(null);
        }
    }, []);

    // --- Timer Update Effect ---
    useEffect(() => {
        if (!lastMeetingDateTime) {
            setTimeSinceLastMeeting('');
            return;
        }
        const updateTimer = () => {
            const now = new Date();
            const diffMs = now.getTime() - lastMeetingDateTime.getTime();
            if (diffMs < 0) {
                setTimeSinceLastMeeting('Awaiting meeting time...');
                return;
            }
            const totalSeconds = Math.floor(diffMs / 1000);
            const days = Math.floor(totalSeconds / 86400);
            const hours = Math.floor((totalSeconds % 86400) / 3600);
            const minutes = Math.floor((totalSeconds % 3600) / 60);
            const seconds = totalSeconds % 60;
            const pad = (num: number) => String(num).padStart(2, '0');
            const dayLabel = days === 1 ? 'day' : 'days';
            setTimeSinceLastMeeting(
                `${pad(days)} ${dayLabel} : ${pad(hours)} hrs : ${pad(minutes)} m : ${pad(seconds)} s`
            );
        };
        updateTimer();
        const intervalId = setInterval(updateTimer, 1000);
        return () => clearInterval(intervalId);
    }, [lastMeetingDateTime]);

    // --- Render Logic ---
    return (
        <PageLayout>
            <div className="relative">
                {/* The colonnade: one continuous run of pillars down the whole page, behind
          the content. The banner has no fill, so the pillars show through it. */}
                <div
                    className="absolute inset-x-0 top-0 -bottom-8 -z-10 pointer-events-none"
                    style={{
                        maskImage: PILLAR_TRAIL_MASK,
                        WebkitMaskImage: PILLAR_TRAIL_MASK,
                    }}
                    aria-hidden="true"
                >
                    <CorinthianPillar
                        side="left"
                        flipped
                        width={pillarWidth}
                        opacity={PILLAR_OPACITY}
                    />
                    <CorinthianPillar
                        side="right"
                        flipped
                        width={pillarWidth}
                        opacity={PILLAR_OPACITY}
                    />
                </div>
                <SelectionCommitteeHero
                    members={activeCycleMembersList}
                    currentSelectorName={currentSelectorName}
                    upNextFilm={upNextFilm}
                    fallbackFilms={recentClubPicks}
                    timeSinceLastMeeting={timeSinceLastMeeting}
                    totalRuntime={totalRuntimeString}
                />
                <OffDocketStrip notes={offDocket} />
                {/* Film Lists Section. Spaced here rather than by the lists:
                    their section heads carry no padding of their own, so the
                    gap above each is the page's to set. */}
                <div className="mt-7 space-y-14">
                    {recentClubPicks.length > 0 && (
                        <FilmList
                            films={recentClubPicks}
                            title="Recent Club Picks"
                            appendAllFilmsCard={true}
                            headingStyle="section"
                            headingSize="sm"
                        />
                    )}
                    {/* Below the picks, so arriving late it moves nothing on screen. */}
                    <ScreeningsStrip />
                    {topClubRatedFilms.length > 0 && (
                        <FilmList
                            films={topClubRatedFilms}
                            title="Top Club Rated Films"
                            headingStyle="section"
                            headingSize="sm"
                        />
                    )}
                </div>
                {/* End Film Lists Section */}
            </div>
        </PageLayout>
    );
};

export default HomePage;
