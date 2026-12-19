/**
 * Runs in Netflix's own page (not the extension's isolated world), because
 * that's where Netflix's player lives. Netflix's player breaks if a page sets
 * its <video>'s time directly (error M7375), so a jump from the watch-along
 * goes through the player's own API instead, as other watch-party tools do.
 *
 * video.js asks with a window message `{ cc: 'watch-film-seek', ms }`. The
 * worst a page could do with the same message is move its own film.
 */
(() => {
    if (window.__ccWatchNetflixSeek) return;
    window.__ccWatchNetflixSeek = true;

    window.addEventListener('message', (event) => {
        if (event.source !== window || event.data?.cc !== 'watch-film-seek') return;
        const ms = Number(event.data.ms);
        if (!Number.isFinite(ms) || ms < 0) return;
        try {
            const videoPlayer = window.netflix.appContext.state.playerApp.getAPI().videoPlayer;
            const sessions = videoPlayer.getAllPlayerSessionIds();
            const player = videoPlayer.getVideoPlayerBySessionId(sessions[sessions.length - 1]);
            player.seek(Math.round(ms));
        } catch {
            // Not on a film, or Netflix has changed its player: video.js sees
            // the film didn't move and says so.
        }
    });
})();
