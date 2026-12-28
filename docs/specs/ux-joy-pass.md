# Product spec: UX joy pass

- **Role:** Product · **Status:** ready to build · **Slug:** `ux-joy-pass`
- **Ask (owner, verbatim):** "do a thorough UI/UX review and update of wikiplus and push it as a
  branch. i want the site to be a joy to use. one-shot it."
- **Lane:** **Heavy.** Almost all of this is UI, but undoing "Not relevant" needs one new signed-in
  Server Action, so it gets the full pipeline and a security review. No schema change, no migration,
  no new secret, no host change.
- **Curation check:** `docs/CURATION_STANDARD.md` has no rule about dismissing suggestions, and
  nothing here changes a note, stance, accuracy, credit, or moderation rule. No Curation pass needed.
- **Feeds:** `docs/design/ux-joy-pass.md`

## 1. Problem

The app works, and its look is distinctive. The review ran the real app at phone, tablet, and desktop
widths, in both skins, signed in and signed out (66 screens, plus accessibility and flow checks). It
found that the site is often silent, hard to find your way around, and slow to show the thing people
came for, which is the videos.

| What we saw | Evidence |
|---|---|
| Actions fail silently. | A failed upvote low on the page put its message 2,461 px above the visible area. No action confirms that it worked. |
| One mis-tap hides a video for everyone, for good. | "Not relevant" is shared and permanent, and has no undo. |
| On a phone, the videos come last. | The first video starts at 1,063 px, below a full contents list, on a topic with a two-line intro. |
| Nearly every tab has the same name. | Every page but the two About pages is titled "Wiki+plus", topics included. A topic's name appears for about 0.1 s and is then overwritten. |
| The watchlist can't be reached. | Nothing links to `/watchlist`. You can watch a topic, but you need to know the URL to see the result. |
| Topic pages open on a blank page. | The first thing sent is an unstyled grey "Loading…", with no header. |
| An empty topic says so three times and offers no next step. | "0 uncurated videos", the band line, and the rail line. |
| Some topics with videos say they have none. | When every video belongs to a section, or when the videos couldn't be loaded, the band still says "No videos found for this topic yet". |
| Some text is too faint. | The Wikipedia attribution on the dark skin is 2.5:1. The minimum is 4.5:1. |
| The home page promises video and shows none. | "Wiki, plus video." sits beside an empty half page on desktop. |
| Closing a video on a phone loses your place. | A video played 4,008 px down the page: closing it scrolled the page up to 610 px. |
| Videos wait in a queue. | A topic makes four server requests, one after another, before its first video can show: about 770 ms on a connection with a 150 ms round trip. |
| The article is rebuilt while you read it. | Scrolling a long article past 40 steps rebuilt 19,638 page elements. Selected text was lost, a wide table snapped back to its first column, and pressing Tab at the end of a section went back to the start of that section, so a keyboard reader could never leave it. |
| A half-written note loses its cursor. | Start a note in "Add a video", look at the video in another tab, come back, and keep typing: the rest of the sentence goes into the link field. |
| When a login runs out, the site gives the wrong advice. | Every action says "please try again", which can't work. The login prompt and the "too fast" notice written for these cases never appear in production, because the server's error arrives there without its name or text. |
| Looking at a topic edits it. | Each time somebody signed in opens a topic, the page saves it again. That erases the description on its home page card, moves it to the front of "Recently curated", and uses one of the reader's 60 saves a minute. Adding a video to a topic doesn't move it. |
| Two buttons do nothing on a new topic. | On a topic nobody had opened before, "Mark topic complete" and "Make hero" ignore the click until the page is reloaded. |

## 2. Who gains what

- **Readers** reach a video sooner, always know what page they are on, and get a clear next step when
  a topic has no videos.
- **Curators** see that their work was saved, can take back a mistake, and don't lose a half-written
  note.
- **Keyboard and screen-reader users** can skip the header, find the main content, and hear the
  result of what they did.

## 3. Acceptance criteria

### Finding your way
- **AC1. Page titles.** Home, a topic, `/recent`, `/watchlist`, a contributor profile, `/contribute`,
  `/about`, `/about/data`, and the 404 page each have a title that names the page. A topic's title is
  in the server's HTML and is still correct after the page finishes loading.
- **AC2. Skip link and landmarks.** On every page the first Tab stop is a "Skip to content" link that
  moves focus past the header. Every page has exactly one `main` landmark, and the header is not
  inside it.
- **AC3. Links to the feeds.** The signed-in account menu links to the watchlist and to recent
  curations. The footer links to recent curations, How it works, and About your data.
- **AC4. Feeds say what they are.** `/recent` and `/watchlist` show their name on screen, link to each
  other, fit the window with no part of the video panel cut off, and have a visible control that moves
  to the next curation. In every window from 320 × 568 up, the whole video, its title, the first line of its
  note, and that control are in view together. While a status message shows, the whole video, the title, and the
  control still are. The rest of the note, the chips, and the creator follow in the same panel, which scrolls.

### Topic page
- **AC5. First paint.** The server's HTML for a topic contains the site header and the loading
  skeleton, not a bare "Loading…".
- **AC6. Videos sooner on phones.** Below 1024 px the contents list starts closed and opens on tap. On
  a 390 × 844 screen, a curated topic with a two-line intro shows its first video before the reader
  scrolls a full screen. At 1024 px and up the contents list is always open.
- **AC7. The General strip.** When the row is wider than the window, a mouse user gets previous and
  next buttons. The curator badge never covers note text. Curated cards in the row are the same
  height.
- **AC8. Empty topics.** A topic with no videos and no suggestions says so once and offers one next
  step: signed out, "Log in to curate videos for this topic"; signed in, the search links and
  "＋ Add video". No other topic says it has no videos. If the search for suggestions didn't get through,
  the page says so and offers "Try again", and the next visit searches again.
- **AC30. When Wikipedia can't be reached.** If the lookup behind the address doesn't get through, the
  page says it couldn't load the article, and "Try again" works. It says an article doesn't exist only
  when Wikipedia says so. An article that isn't in Wikidata finishes loading and says why it can't have
  videos.
- **AC9. Side-column cards.** A curated card shows the video's title. On a suggestion, only the
  creator's name links to the creator; the video title does not leave the site.
- **AC10. Overview card.** The counts have even spacing above and below, and "1 uncurated video" is
  singular.
- **AC26. Videos arrive sooner.** Once a topic is identified, its settings, its curated videos, and the
  list of suggestions hidden as not relevant come from one server request.

- **AC27. The article stays put.** Scrolling, voting, and other page updates never rebuild the article.
  Selected text, keyboard focus, and a wide table's sideways scroll stay, and Tab moves through the
  whole article.

### Knowing what happened
- **AC11. Failures are always visible.** When a topic-page action fails, its message appears inside
  the visible window wherever the reader has scrolled, is announced to screen readers, and can be
  closed. It never covers a docked video player.
- **AC12. Success is confirmed.** Publishing, saving an edit, deleting, removing as a moderator, and
  "Not relevant" each show a short confirmation.
- **AC13. "Not relevant" can be undone.** The confirmation has an Undo button. Undo puts the
  suggestion back and removes the shared record, so other readers see it again too. Only the person
  who hid a suggestion can undo it. A signed-out or expired caller is refused, and undo counts toward
  the existing write limit.
- **AC14. Retry.** When the topic's videos or the home page's topic list fail to load, a "Try again"
  button loads them without a page refresh.
- **AC25. You keep your place.** Closing a player returns keyboard focus to the control that opened
  it. Removing a card moves focus to a neighboring card. Neither one scrolls the page away from what
  the reader was looking at. When the video that is playing is removed, its player closes. A button
  that saves keeps the focus while it works and after, whether or not the save succeeds, and only the
  button that was pressed says it is working, in words that match what it is doing. Opening the search on
  a phone puts the cursor in its field within the same tap.

- **AC28. The right words when a login runs out.** In a production build, an action taken after the
  login has run out opens the login prompt, and the write limit shows its calm notice. A form with a
  note in it stays open, keeps the note, and offers a way to log in from a new tab.
- **AC42. A login that doesn't work isn't a dead end.** Cancelled, finished too late, or broken on the way: the
  reader is back on the page they started it from, at the same spot and logged out, and a message says so. They
  never see an error page of the login library. A logout that fails says so too.

### Curating
- **AC15. Adding by link.** Pressing Enter in the link field looks the video up. Pasting a link we
  recognize looks it up without another click. A short share link, such as the one TikTok's "Copy link"
  gives on a phone, gets an answer that says how to turn it into one we can use. A link without
  `https://` works too, here and on `/contribute`.
- **AC16. Notes are safe.** Closing the curate, add, or edit window with an unsaved note asks before
  discarding it, and so does leaving the page. Looking up another link keeps the note.
- **AC29. The cursor stays put.** While a window is open, nothing but the reader moves the focus in it:
  not a page update, and not coming back from another tab.
- **AC17. Phone player.** For a signed-in reader, the Curate panel on a curated video has a working
  upvote.

### Home
- **AC18. A real curation on the home page.** The newest curated video appears beside the intro on
  desktop and under it on phones. It plays in place, shows its curator note, and links to its topic.
  If there is none, or it can't load, the page looks as it does today, with no error.

### Look and accessibility
- **AC19. Contrast.** The automated accessibility check reports no contrast failures on the reviewed
  pages in either skin, and the attribution line on the dark skin is at least 4.5:1.
- **AC20. Target size.** Upvotes, section links on cards, footer links, "See all recent curations",
  "Curated on …" links, and the links in the login prompt are at least 24 px tall.
- **AC21. Dark home header.** On the dark skin the logo is centered as it is on the light skin and
  lines up with the login button.
- **AC31. Turning the phone.** After a phone is turned, the header is drawn for the new width, also when
  the phone is a small one or its search was opened first.
- **AC22. Focus boxes.** Headings that receive focus from a script show no focus box. Every control
  keeps its visible keyboard focus.
- **AC23. `/contribute`.** The page uses the site's button style, explains that adding from a topic
  page is easier, and offers a next step after a clip is added.

### Found while checking the finished build
- **AC32. Looking isn't editing.** Opening a topic saves it only when it is new to wiki+, or when its
  title or short description differs from Wikipedia's. A save never erases a title or a description, and
  is refused under anything but a Wikidata ID. "Recently curated" lists topics by their newest video. On a
  topic that is new to wiki+, "Mark topic complete" and "Make hero" work without a reload.
- **AC33. Names and signs.** The name a screen reader or voice control uses for a control contains the
  words the control shows. In high-contrast mode the play sign is still a triangle.
- **AC34. The feeds go on.** `/recent` and `/watchlist` load page after page until their end, also on the
  production database.
- **AC35. The server decides what a clip plays and shows.** A saved clip plays the video its link leads to,
  and shows that video's picture. What a browser sends can't point the picture, the player, or the credit
  link at another site, not by way of the platform's own redirects either. It can't give a new clip upvotes
  or another platform's name.
- **AC36. Every save says how it ended.** Also when its window was closed first, when another window is
  open by then, and on a profile page. The words name what wasn't saved. A save never takes the focus away
  from what the reader is doing by then.
- **AC37. Back takes you back.** After Back, Forward, or a reload, a reader is where they were: at the same
  place in the article, with the same sections open on a phone; at the same video in a feed; at the same
  height on every other page. Following a link starts at the top. A topic just left comes back at once,
  without asking Wikipedia again.
- **AC38. A half-written clip stays.** What was typed on `/contribute` is still there after following a
  link or going back, for as long as the tab is open, with or without a note. A clip that has been added is
  never offered for adding again, also when the reader left the page while it was being added.
- **AC39. The keyboard's place is always in view.** The control that has the keyboard focus is marked by a
  ring that stands out from everything around it by at least 3:1, on every surface and in both skins. Tab and
  Shift+Tab never leave that control under the header, a docked player, or a status message, or mostly
  outside the window.
- **AC40. Lost words are never lost quietly.** When a note or an edit isn't saved after its window has
  closed, the message names the video. A later success doesn't wipe it away, and neither does another failure
  or going to another page.
- **AC41. Long words and names fit.** However long a word is in a title, a note, a web address, or a name, it
  stays in its box and the page keeps its width, from 320 px up. In the header, a reader's name never covers
  the logo.

### Safety
- **AC24. Nothing else breaks.** Type check, unit tests, end-to-end tests, and the build pass. No new
  third-party host is contacted on page load. The cached topic read does no per-user work.
  *(Made precise during the build: the home page's featured video shows its poster image, which comes
  from the same image hosts the topic page and the feeds already use. The video player itself still
  loads only after a click.)*

### Decided by the owner after the first report
The report left three questions open, each with a recommendation, and the owner took all three. In the feeds, the
note comes first (AC4). The other two:
- **AC43. A topic is called what Wikipedia calls it.** Whatever a browser sends, the server saves the title and the
  short description Wikipedia has for the article. A title that leads to another article, or to none, changes
  nothing and makes no topic, and neither does a page that isn't an article, such as a category. A topic that exists
  can be curated without waiting for Wikipedia, and stays as it is when no answer comes. A new one isn't made then:
  the person is told once Wikipedia's five seconds are up, however many things they tried meanwhile, and what they
  wrote is kept. The write limit also holds for saves that arrive at the same moment.
- **AC44. `/about/data` is complete.** It says that wiki+ stores which topics somebody watches, and whether they
  picked the light or the dark look. It says that watched topics are never shown publicly. It names what stays in the
  browser, also for somebody who never logs in, that the web server keeps a log, and what Wikipedia and the video
  sites see. No heading promises more than the text below it.

## 4. Out of scope

- **A footer on the topic page.** Its omission is a recorded decision (`docs/design/privacy-notice.md`
  §2.2).
- **Loading web fonts.** The About page work decided against it (`docs/design/about-page.md` §8).
  Worth an owner decision for the whole site; logged as a follow-up.
- The note license text, stance and accuracy vocabularies, sign-in copy, and the privacy notice beyond AC44.
- "Add a video" for signed-out readers, which the owner has ruled out.
- Database schema, read-path caching, and the paste-a-video home page entry from issue #15.

## 5. Success measure

There is no analytics yet, so this pass is judged by the same checks that found the problems:

| Measure | Before | Target | Finished build |
|---|---|---|---|
| Distance to the first video on a phone (390 × 844) | 1,063 px | under 844 px | 662 px |
| Failed actions whose message is off screen | all of them, once scrolled | none | none |
| Pages with a title of their own | 2 of 9 | 9 of 9 | 9 of 9 |
| Contrast failures in the automated check | present in both skins | 0 | 0 |
| Time to the first video, 150 ms round trip | about 770 ms | under 550 ms | about 470 ms |

When analytics arrive, watch the share of topic visits that play a video, and how often Undo is used.

## 6. Assumptions and follow-ups

- **Assumption:** "a joy to use" means fixing friction and finishing rough edges within the committed
  Indigo Press identity, not replacing it.
- **Assumption (AC43):** the server asks Wikipedia, where the recommendation said Wikidata. One answer from
  Wikipedia has the Wikidata ID, the title, and the short description, all as the topic page shows them. Wikidata can
  still link an article's old title after a rename, and it has a description of its own.
- **What AC43 costs:** a topic that is new to wiki+ can be saved only while the server reaches Wikipedia, as it
  already has to for a login. And where the article's page and Wikipedia's API disagree about the words of the short
  description, the server asks each time somebody signed in opens the topic. Nothing is written then.
- **Assumption (AC44):** the light or dark look, the browser's storage, and the server's log go in with the watched
  topics, because the page says it is the whole picture. The same goes for what other sites see. What it says of the log
  follows from `deploy/Caddyfile`, which leaves Caddy's own set of fields as it is. The heading "Reading is
  anonymous" became "Reading needs no account", because the log has IP addresses.

**For the owner to decide**

- **How long the web server's log is kept.** Nothing in `deploy/` limits it, so `/about/data` can't say.
- **Fonts.** Whether to load the design's own (Source Sans and Open Sans) site-wide.
- **Upright videos in the feeds on a phone.** Safari on an iPhone leaves 664 px for the page. There the video is
  179 px wide, less than the 200 px YouTube asks for. More would take the room of the note.
- **A phone player on a wide, short window.** It fills every window under 1,024 px that is wider than tall. That
  is right for a phone on its side, and hides the page in half a laptop screen.
- **A Content-Security-Policy** for the whole site, as a second line of defense.
- **Browser tests in the PR checks.** `.github/workflows/pr-ci.yml` leaves them out until they pass. On this
  branch all of them do, in about a minute and a half.

**Known gaps, none of them new**

- Apart from topics (AC43), saves that arrive at the same moment can pass the write limit together, because each is
  counted only once it is done. They reach nothing but wiki+'s own database.
- Somebody who returns to a topic before a slow save has landed is offered the same suggestion again, and can
  publish it twice.
- Suggestions from YouTube credit an account name made from the channel's title, which can be somebody else's.
- A link to a section of another article opens that article at its top.
- Clips saved before the check on clip addresses are not checked again.
- While a video fills a phone's window, a message is behind it. One that only says "done" can be gone by the
  time the video is closed.
- Short share links have to be opened by hand. Following them on the server needs a request to TikTok, with its
  own security review.

**To look at on real devices and the live site**

- Safari on an iPhone: Back and Forward, the player when the phone is turned, and focus after a tap.
- Live answers from Wikipedia, YouTube, and TikTok, and with them the list of TikTok's picture domains.
- A real login at Wikipedia, also one that is cancelled. The tests let a stand-in send the reader back. Whether
  Wikipedia's own Cancel button sends them back at all isn't confirmed. If it doesn't, AC42 covers only the other
  ways a login fails.
