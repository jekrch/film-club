# Criterion Club Watch-along (browser extension)

For watching on a computer: links a watch-along on the club's site to the film
playing in a streaming tab in the same browser.

- The watch-along's clock follows the film. Play, pause, skip or buffer there,
  and the clock keeps up, with no syncing by hand.
- Reactions appear over the picture as the film reaches them, in fullscreen
  too: the club's, and your own (lighter, as "You") the moment you make them
  and again when you rewind.
- You can react without leaving the film. Move the mouse and a **React**
  button appears (or press **Alt+R**). Tap emoji to build a reaction, add a
  comment, and send; hold an emoji to send it alone straight away. The
  grid button opens every emoji, with search, your favourites and recents,
  and the club's uploads.
- Put it where you like: drag the React button (or the composer's top)
  anywhere on the film, and the reactions follow it there. The sliders
  button snaps it back to a corner and sets the size (small, medium,
  large). Both are kept for every site.

- Ad breaks don't throw it off. On sites with ads, the clock waits at the
  film's time while an ad plays, and picks up again when the film does.
- Tap a reaction's timecode in the watch-along (the feed, your reactions,
  the floating window) and the film jumps there and comes to the front.
  The scrubber, Go to and ±5 move the film too. If a site won't let it
  move, the watch-along says where to skip to.
- With no film linked yet, tapping a reaction's timecode opens the film there:
  its page (the film's streaming link, or its Criterion Channel page) opens in
  a new tab. Press play, and once the film itself is playing (not a trailer),
  it skips to that moment and links. A shared link to a moment
  (`/watch/tt…?at=1:02:13`) offers the same. If the film is already open in a
  tab, that tab is used. This is skipped when your track's source is a disc or
  a cinema.

It reads the player's time and moves it only when you tap a time. It opens a
tab only when you ask for the film. It never plays or pauses the film, and it reads nothing else from the page. Netflix's
player breaks if a page moves its video directly, so on Netflix the jump goes
through Netflix's own player (`netflix-seek.js`, which runs in the page). That
API is unofficial and could change.

The current version is **0.4.3**.

## Install (Chrome, Edge, Brave, Arc)

1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose this `extension` folder.
4. Check that the extension's card shows version 0.4.3.

To update, pull the repo and press the reload arrow on the extension's card.
The card should then show the version above.

## Install (Firefox)

Open `about:debugging#/runtime/this-firefox`, click **Load Temporary
Add-on**, and choose `manifest.json`. A temporary add-on is removed when
Firefox restarts. To keep it installed, it has to be signed through
addons.mozilla.org as an unlisted add-on.

## Releasing

Bump `version` in `manifest.json` and the version above, commit, then before
pushing `main`:

    bun run package:extension -- --tag --release

That writes `dist-extension/criterion-club-watch-along-<version>.zip`, tags
the commit `extension-v<version>`, pushes the tag and attaches the zip to a
GitHub release (never marked latest). The site's install link downloads that
zip, and it follows the manifest's version, so push `main` only once the
release is up. The zip's manifest leaves out the `localhost` entries.

## Use

1. Start the film in a tab on a supported site.
2. Open the film's watch-along on the club's site and start the session.
3. Press the TV button at the top, then **Follow** next to the film.

**Unlink** (in the banner or the sheet) hands the clock back.

## Sites

Netflix, Max, Hulu, Disney+, Prime Video, the Criterion Channel, MUBI,
Kanopy, YouTube, Apple TV+, Peacock, Paramount+, Tubi, Plex, Hoopla,
Shudder and Pluto TV. To add another, put its address in `host_permissions`,
the second `content_scripts` entry and `web_accessible_resources` in
`manifest.json`, then reload the extension.

## How it fits together

| File              | Runs in                        | Does                                                                                                   |
| ----------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `bridge.js`       | the club's site                | Passes messages between the watch-along page and the background                                        |
| `video.js`        | every frame of streaming sites | Finds the film's `<video>`, reports its time, decides when a reaction shows                            |
| `background.js`   | the extension                  | Relays: lists films, links one to a watch-along, forwards time and reactions; opens the film at a time |
| `overlay.*`       | a frame over the film          | Draws the reaction cards                                                                               |
| `netflix-seek.js` | Netflix's page itself          | Jumps Netflix's player to a tapped time through its own API                                            |
| `icons/`          | the browser's extension pages  | The club's pillar mark, made by `scripts/generate_brand_assets.py`: don't edit by hand                 |

Opening the film at a time: the page sends `open` with the film's URL and
the time. The background opens the tab and keeps the jump in
`chrome.storage.session` (so it survives the worker being stopped while the
member signs in), keyed by the tab. When a video long enough to be the film
(70% of its runtime, or 20 minutes, whichever is shorter) plays in that tab, it's moved to the time,
then linked, and the page hears `opened`. Only sites listed under
`content_scripts` can be opened.

The page side is `src/watch/streamLink.ts`. The overlay is the extension's own
page in a frame, so a streaming site's content policy can't block the club's
pictures. Apart from those pending jumps, the background keeps no state: if the browser stops it, every end
reconnects and the watch-along page links again.
