/** The seasons the site is decorated for. */
export type Season = 'christmas' | 'newyear';

/**
 * What the site is dressed for, if anything: Christmas from December 18, then
 * New Year's from December 30 through January 2. Read from the visitor's own
 * clock, so it comes and goes each year without a deploy.
 */
export const currentSeason = (now: Date = new Date()): Season | null => {
    const month = now.getMonth();
    const day = now.getDate();
    if ((month === 11 && day >= 30) || (month === 0 && day <= 2)) return 'newyear';
    if (month === 11 && day >= 18) return 'christmas';
    return null;
};
