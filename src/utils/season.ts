/**
 * Whether the site is dressed for Christmas: December 18 through
 * January 2. Read from the visitor's own clock, so it comes and goes each year
 * without a deploy.
 */
export const isChristmasSeason = (now: Date = new Date()): boolean =>
    (now.getMonth() === 11 && now.getDate() >= 18) || (now.getMonth() === 0 && now.getDate() <= 2);
