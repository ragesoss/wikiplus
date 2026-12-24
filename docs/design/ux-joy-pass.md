# Design spec: UX joy pass

- **Role:** UX / Design · **Status:** design contract, committed before any code · **Slug:**
  `ux-joy-pass`
- **Designs against:** `docs/specs/ux-joy-pass.md` (AC1–AC44)
- **Stays inside:** the Indigo Press identity, the faithful Wikipedia article column, the
  `SiteHeader` hosts, and the owner decisions listed in §1.

## 0. The idea in one line

Get people to a video sooner, always tell them what just happened, and never leave them stuck.

## 1. What this pass must not change

These are recorded decisions. The pass works around them.

- Signed-out readers never see "Add a video". Their one invitation is "Log in to curate videos for
  this topic".
- Home keeps its headline, its intro copy, the lone `Recently curated` heading, topics with at least
  one curated video only, and the line "Couldn't load topics — please refresh."
- Curated videos come before suggestions and are never mixed with them. The "unvetted" signal appears
  once per group, not on every card.
- Every trust signal on a curated card stays: chips, note, and "context by".
- The topic page has no footer. The header mark is never forked.
- Gold is a sparing accent. A meaning is never carried by color alone.
- The contents list stays inline in the page on phones: no drawer and no bottom sheet.

## 2. People and stories

- **Rosa, a reader on a phone.** "I tapped a link to Photosynthesis. I want to see the video, not
  scroll past a list of headings first." → §4.1, §4.2
- **Dev, a reader on a laptop with six tabs open.** "I want to find the Photosynthesis tab again."
  → §3.1
- **Mina, a new curator.** "I pressed Publish. Did it work?" → §5
- **Cory, a curator sorting suggestions on a phone.** "I hit Not relevant on the wrong video. Give it
  back." → §5.3
- **Sam, who uses a keyboard and a screen reader.** "Let me skip the header, and tell me when
  something fails." → §3.2, §5
- **Priya, who has just heard of wiki+.** "Show me what this is." → §6

## 3. Finding your way

### 3.1 Page titles (AC1)

The pattern is `<page> - Wiki+plus`, which mirrors Wikipedia's own.

| Page | Title |
|---|---|
| Home | `Wiki+plus: Wikipedia, plus video` |
| Topic | `<Article title> - Wiki+plus`, from the address on the server, then the article's display title once it loads |
| `/recent` | `Recent curations - Wiki+plus` |
| `/watchlist` | `Your watchlist - Wiki+plus` |
| Contributor profile | `<username> - Wiki+plus` |
| `/contribute` | `Add a clip - Wiki+plus` |
| `/about` | `How it works - Wiki+plus` |
| `/about/data` | `About your data - Wiki+plus` |
| 404 | `Page not found - Wiki+plus` |

Topic pages also get a description for link previews: "The Wikipedia article on <title>, with short
videos chosen and explained by curators." Titles come from the address alone, so the read path makes
no extra request.

### 3.2 Skip link and landmarks (AC2)

- "Skip to content" is the first Tab stop on every page. It is hidden until focused, then appears at
  the top left as a white hardbox button with a 2 px ink border.
- It moves focus to `#main-content`.
- Each page has one `<main>`. The header is a `<header>` and the footer a `<footer>`, both outside it. On
  the topic page, `<main>` covers the intro, the General strip, and the article with its side column. The
  article sections keep the name "Wikipedia article" as a region.

### 3.3 Menu and footer (AC3)

- **Account menu:** the reader's name (small, muted, not an item) · My curations · My watchlist · Recent
  curations · About your data · (divider) · Sign out.
- **Footer:** Recent curations · How it works · About your data · the skin toggle. The row wraps on
  phones. Each item is at least 24 px tall and spaced so taps don't collide.

### 3.4 Feed pages (AC4)

`/recent` and `/watchlist` share one layout that fills the window exactly, so the page itself never
scrolls and the video is never cut off:

```
┌──────────────────────────────────────────────┐
│ header, already in its slim 56 px state      │
├──────────────────────────────────────────────┤
│ Recent curations │ Your watchlist     44 px  │  ← the current one is underlined and bold
├───────────────────────────────┬──────────────┤
│                               │ title        │
│         video                 │ curator note │
│                               │ …            │
│                               ├──────────────┤
│                               │ Curated on X → ·  Next ↓ │  ← always visible
└───────────────────────────────┴──────────────┘
```

- The two names are links. The current one has `aria-current="page"`, bold text, and a 3 px indigo
  underline, so it is never color alone. It is also the page's visible `<h1>`.
- **Next ↓** scrolls to the next curation, moves focus to its play button, and reads "Next curation"
  to screen readers. On the last loaded item it goes to the end panel. From the second item on, an
  **↑** button ("Previous curation") sits beside it.
- Smooth scrolling is off when the reader prefers reduced motion.
- **The end of what is loaded.** The next videos load while the reader is still one video away. If they
  come later than that, a reader who is already at the end sees the first of them as soon as it is there.
  The end panel is one button all along: "Show more curations", "Loading more curations…", and, under
  "Couldn't load more curations.", "Try again".
- Phones use the same order stacked: video, details, then the pinned row.
- **Video, title, note, and Next share every window.** The video and its panel sit side by side from 1,024 px,
  on a phone on its side, and in any window clearly wider than it is tall (5:4). Everywhere else they are stacked,
  and then the video gives way: it gets narrower, on its black stage, until 184 px are left for the panel under a
  wide video and 120 px under an upright one. It never gets shorter than 120 px. All of it counts from what the
  feed has left, so a status message makes the video smaller and doesn't push "Next" out of the window. Under a
  long message, the title is what stays in view of the panel.
- **The note comes right after the title**, then "context by", the chips, and the creator (`recent-feed.md` §2.1).
  With 12 px above the title, 8 px between the title and the card, and 12 px inside the card, the note's first line
  ends 115 px below the panel's top under a title of two lines. So it shows even in the smallest panel. Safari on an
  iPhone leaves 664 px for the page. There about five lines of the note show under an upright video. The rest is in
  the same panel, which scrolls. The note can't take more from the video: it is 179 px wide there, and YouTube asks
  for at least 200.
- Loading, empty, error, and signed-out states keep their words and sit under the same name row.

## 4. Topic page

### 4.1 First paint (AC5)

The server sends the real header and the same skeleton the page uses while the article loads. When the
app starts, nothing moves. The skeleton does not show the article title, because the address may
redirect to a different canonical title.

The header logo follows the same rule on every page. The server can't know the window's width, so
until the app has measured it, CSS alone places the logo at the spot the measured layout will use. The
beam needs the real width, so it stays dark until then and lights up once.

Once the topic is identified, one request brings its settings, its curated videos, and the list of
hidden suggestions (AC26). The browser sends server calls one at a time, so three calls would wait for
each other.

### 4.2 Contents on phones (AC6)

- Below 1024 px the "Contents" bar is a button: the word Contents, the number of sections, and a
  chevron. It starts closed. The list opens in place beneath it.
- `aria-expanded` and `aria-controls` are wired. The target is at least 44 px tall.
- It stays as the reader left it. Jumping to a section does not close it, so the page does not shift
  under the jump.
- Each row of the opened list is at least 44 px tall, for a finger.
- At 1024 px and up it is the plain heading and an open list, as today.

### 4.3 The General strip (AC7)

- **Scroll buttons.** When the row overflows, a 44 px square button sits at each end of the row, level
  with the thumbnails: "‹" (Previous videos) and "›" (More videos). Each press moves by most of one
  window. At an end, that end's button is hidden. They appear only for a mouse or trackpad at 768 px
  and up. Touch readers swipe.
- **Resting place.** A swipe, a wheel, or a button press comes to rest with a card (or the search
  buttons that lead an uncurated row) at the content edge, never halfway through one. The row always
  opens at its beginning, and stays there when something comes in ahead of its first item (the search
  buttons arrive with the reader's session; a newly curated video goes first).
- **Curator badge.** The note keeps enough space on its right for the badge, so no words sit under it.
  The badge shows the first letter or number of the name, skipping a leading "@".
- **Even cards.** Curated cards in the row share one height, and notes line up along the bottom.
- **Faint text.** The line "— auto-found candidates, not yet vetted" is solid white.

### 4.4 Empty topics (AC8)

When a topic has no videos and no suggestions, and the search for them has finished:

| Reader | Band heading | Line | Next step |
|---|---|---|---|
| Signed out | ＋ No videos yet | If you know a good one, you can add it once you log in. | **Log in to curate videos for this topic** |
| Signed in | ＋ No videos yet | Search a platform, or add one by link. | Search TikTok ↗ · Search YouTube ↗ · **＋ Add video** |

- The heading says it, so the line doesn't say it again.
- Until the page knows whether somebody is signed in, only the heading shows. Nobody who is signed in sees
  an invitation to log in, and the login button in the header waits in the same way.
- The "uncurated" label and the "auto-found candidates" line don't appear, because there are none.
- The overview card drops its "0 uncurated videos" box and keeps "Watch topic".
- The side column no longer repeats the message. With nothing in it, it isn't there at all.

"No videos yet" is said only when it is true: the topic's videos were read, the search for suggestions has
ended, and neither the band nor the side column has a video. When every video belongs to a section, the band has nothing of its own:

| Reader | What shows |
|---|---|
| Signed out | No band, and no "General" row in the contents list. |
| Signed in | ＋ No general videos yet. "Every video so far is tied to a section of the article. Search a platform, or add one by link." Then the same three buttons. |

**The search for suggestions didn't get through** (offline, or YouTube's daily limit is used up). The topic's
own videos were read, so "＋ No videos yet" is still true, but there might be suggestions. Under the heading:
"We couldn't look for suggestions just now." and **Try again**, then the line and the next step as above.
Trying again shows "Finding videos…", as the first search did. A topic that has something to show doesn't
mention it: suggestions are an extra. A search that didn't get through is never remembered as "nothing
found", so the next visit searches again.

### 4.5 Side-column cards (AC9)

- **Curated card:** the video's title sits directly under the thumbnail (bold, up to two lines), then
  the creator, chips, note, and "context by". This is the order `docs/TOPIC_PAGE_DESIGN.md` already
  documents.
- **Suggestion:** the title is plain text under the thumbnail. Below it, only the creator's name and
  platform link out.
- Section links on cards get a 24 px tall target.
- **Every other place that credits a creator** follows the same rules. The strip, the hero card, and both
  players show "@handle · YouTube" on one line. Where the handle isn't known, the creator's name takes its
  place. The profile uses the side card's credit, so a creator without an address isn't a link there either.

### 4.6 Overview card (AC10)

Equal space above and below the counts. "1 uncurated video", "5 uncurated videos". Tooltips on the
contents badges use real plurals ("3 curated videos").

### 4.7 Load failure (AC14)

The overview card says "Couldn't load curated videos. The article is unaffected." with a **Try again**
button. The card is near the top at every width; the side column is below the whole article on a phone.
The message is said once: no band and no side column show with it. While it tries again the card says
"Loading curated videos…". The button leaves the article alone.

The home page keeps its line word for word and adds the same button after it.

### 4.8 The article stays put (AC27)

The article's own HTML is put on the page once and left alone until the article itself changes.
Scrolling past a heading, voting, or a finished video search updates only what they are about. A
reader's selected text, keyboard focus, and position in a wide table are theirs to keep.

### 4.9 When Wikipedia can't be reached (AC30)

The page asks Wikipedia which article an address means, then loads that article. Either request can fail
on a weak connection.

| What happened | What shows |
|---|---|
| The lookup didn't get through | The article's title from the address, then the card "Couldn't load the article" with **Try again** and Open on Wikipedia. No plus side: without the lookup, nobody knows which videos belong here. |
| The lookup didn't get through, but wiki+ knows the topic | The page goes on with the title and ID it has stored, as today. |
| The article didn't load | The same title and card. If the topic has videos, the card adds "The curated videos are still here." It doesn't say where, because that differs by screen. |
| Wikipedia answered that there is no such article | The "Topic not found" page, as today. This is the only case that shows it. |
| The article isn't in Wikidata | The article, and the band "＋ No videos yet. This article isn't in Wikidata yet, and wiki+ needs that to keep its videos in one place." No buttons, no Watch, no "Mark topic complete": there is nothing to attach them to. |

- **Try again** shows the loading skeleton. Focus moves to the page's main content, because the button is
  gone.
- `/contribute` says "Couldn't reach Wikipedia to look up that topic" when Wikidata doesn't answer, and
  "No Wikipedia article matches that QID" only when it did.

### 4.10 Looking isn't editing (AC32)

wiki+ keeps a small record of each topic: its title, its short description, and what curators set. Hiding
a suggestion, watching, "Mark topic complete", and "Make hero" all hang on that record.

- Somebody signed in who opens a topic creates the record if there is none. If the record's title or short
  description differs from the article's, it is brought up to date. Otherwise nothing is saved.
- It waits for both the article and the topic's own data, so it knows what is already there. A signed-out
  reader saves nothing and asks for nothing.
- Without a short description in the article, the one on record stays. The article and Wikipedia's API don't space
  one alike: the article can have line breaks, and either can have a no-break space where the other has a plain one.
  wiki+ makes all of them plain spaces, on both sides, so the two can agree.
- The page uses the record it just made, so every button works right away.
- If making the record fails, the next save tries again first. Without a record, "Not relevant" and Watch
  would say they worked and save nothing.
- The server takes a record only under a Wikidata ID (a Q and a number), and only with a title, no longer
  than a title on Wikipedia can be (255 characters).
- **The title and the short description are Wikipedia's (AC43).** Before the server makes a record, or changes one of
  the two, it asks Wikipedia for the article under the title it was sent. If that article has the topic's Wikidata
  ID, its title and its description are saved. What the browser sent is only what to look for. If nothing would
  change, nobody is asked.
- **A note never waits for a title.** For a topic on record, the server answers with the record it has and asks
  Wikipedia afterwards. A new title or description is there for the next reader. Without an answer, or with another
  article's, the record stays as it is.
- **A new topic waits, but only once.** Without an answer it isn't made, so the save fails with the words it always
  had ("Couldn't publish…"), the note stays, and trying again asks again. Wikipedia gets five seconds. The page is
  already making the record when the reader starts, so whatever they save meanwhile waits for that same answer and
  doesn't ask for one of its own. A link they follow opens at once.
- **Only an article is a topic.** Categories, help pages, and the like have Wikidata IDs, too. The server doesn't
  take them, and `/topic/Category:…` says that there is no such article.
- **Saves that arrive together take turns at the write limit.** Checking it and counting are one step for a topic,
  since each one can make the server ask Wikipedia.
- The home page's "Recently curated" is ordered by each topic's newest video, then by title. A video that
  is held for review doesn't count. So the order agrees with "Latest curation" beside the intro: that
  video's topic comes first.

### 4.11 Back to where you were (AC37)

An article is something to wander through: a link in the middle of a section, a look around, and back. On the
baseline, Back starts the article over from the top, with every section on a phone closed again, after
loading it from Wikipedia a second time.

| Page | What Back, Forward, and a reload bring back |
|---|---|
| Topic | The section at the top of the window and how far into it, and the open sections on a phone. |
| `/recent`, `/watchlist` | The video that was in the window. |
| Every other page | The height. |

- **Following a link starts at the top,** with the sections closed, also to a page that was open before. The
  top means the whole header, unfolded. The router leaves the window where it is when the start of the text
  is in it already, so on the baseline a topic opened from a scrolled home page starts 38 px down.
- The place is kept in the browser's own history entry, so every visit has its own, and none of it leaves
  the browser.
- **The page holds the place while it settles.** Videos, pictures, and the cards above can arrive later and
  push the text down. The page corrects for that until the reader does anything (scrolls, taps, presses a
  key), and for five seconds at most once the text is there. A reader who has moved on is never moved back.
  The browser's own ways of keeping a place stand back meanwhile. On "How it works" they aren't enough: the
  page is 1,223 px tall when it comes back and 1,614 px a moment later, and the reader ends up 78 px off.
- **The last six topics stay in memory** in this tab, so going back to one shows it at once and asks
  Wikipedia for nothing. Its videos are read again, because they may have changed.
- **The wordmark opens the home page inside the app,** as the other links do. On the baseline it loads the
  whole app again, which is slower and would empty that memory.
- **An address that needs correcting loads its article once.** `/topic/photosynthesis/` becomes
  `/topic/Photosynthesis/`. On the baseline that takes two lookups and downloads the article twice, and it
  is what typing a name in lower case into the search leads to.
- **A feed asks for enough videos to reach the one that was in the window,** in one go, up to 120.
- **Logging in** comes back to the same place too. "You'll come right back to this page" should mean the
  spot, not the top of it.
- A place that can't be found (the section is gone, the feed no longer has the video, or it is further down
  than that) falls back to the height, or to the start of the feed.

## 5. Knowing what happened

### 5.1 One message, always in view (AC11, AC12)

A single status message replaces the six notices that sat in the page flow.

- **Where:** bottom right on desktop, 20 px in. The docked suggestion player is bottom left, so they
  never meet. On phones it spans the bottom with 12 px margins, and it moves above a player docked at
  the bottom.
- **Look:** a white hardbox card with a 2 px ink border, a hard offset shadow, and a 6 px bar on its
  left edge. A word and a glyph carry the type; the bar color only supports them.

| Type | Glyph | Bar | Announced |
|---|---|---|---|
| Done | ✓ | sprout | politely |
| Notice (the write limit) | ⓘ | brand | politely |
| Problem | ! | red | politely, as today: these are not emergencies and must not interrupt |

- **How long:** "Done" with no button leaves after 6 seconds, and waits while the pointer or keyboard
  focus is on it. Anything with a button, and every problem or notice, stays until it is closed,
  replaced, or acted on. Nobody has to race a timer.
- **One at a time.** A new message replaces the old one, except one about lost words, which comes back (§5.6).
- **Close:** a 44 px ✕ button named "Dismiss message".
- **Motion:** it slides up 8 px and fades in over 160 ms. With reduced motion it just appears.
- **Focus** does not move to it. It is a labeled region ("Status message") placed just before the
  General strip in reading order, so it is one step back from where focus lands after a card is
  removed.

### 5.2 Words

Failure wording is unchanged. New confirmations:

| After | Message | Button |
|---|---|---|
| Publishing a suggestion | Published. Your note is now live on this topic. | |
| Adding by link | Added. Your video and note are now live on this topic. | |
| Saving an edit | Saved. Your changes are live. | |
| Deleting | Deleted. Your curation is off this topic. | |
| Moderator remove | Removed. This curation is no longer shown. | |
| Not relevant | Hidden for everyone as not relevant. | Undo |
| Undo worked | Restored. It's back in the suggestions. | |
| Undo failed | Couldn't undo that — please try again. | Undo |
| Undo, but someone else hid it too | Someone else also marked this as not relevant, so it stays hidden. | |

Buttons that already change in place (Watch, Mark complete, upvote, hero) get no message on success,
because the button itself shows the result.

### 5.3 Undo for "Not relevant" (AC13)

- Hiding still happens at once and is saved at once.
- Undo puts the suggestion back in the place it came from, then removes the saved record.
- While the undo is being saved the button is disabled, so it can't be pressed twice.
- If saving the undo fails, the suggestion is hidden again and the "Couldn't undo" message shows. The
  screen always matches what is stored.
- If the session has expired, the usual login prompt opens.
- Server rule: a signed-in person can remove only a record they created. If the record belongs to
  someone else, nothing changes and the message says the suggestion stays hidden. A suggestion that two
  people hid is nobody's alone, so neither of them can bring it back, whoever was first.
- Ctrl+Z (⌘Z on a Mac) does the same thing while the Undo button is showing, so a keyboard user far
  down the page doesn't have to walk back to the button. It does nothing while typing in a field or
  while a window is open.

- Hiding the next suggestion takes this message away at once, before the new one shows. Undo, and Ctrl+Z,
  always mean the suggestion that was hidden last.

### 5.4 Keeping your place (AC25)

- **Closing a player** changes nothing on the page, so focus goes back to the control that opened it.
  If that control is gone, focus goes to the band heading.
- **Removing a card** (not relevant, publish, delete, moderator remove) moves focus to the next card in
  the same list, or the one before it if it was the last. The strip, the side column, and the list on a
  profile work the same way, so a curator can work through any of them. With no card left, focus goes to
  the band heading, or to the heading of the profile's list.
- **Removing a card from inside a player** moves focus to the band heading. The card may be far from
  where the reader is now, and the page shouldn't jump to it.
- **A player goes with its video.** Whatever removes the card, from the player or from the page, also
  closes the player that is showing it. That includes adding the same video by link, and marking the topic
  complete. Undo brings back the card, not the player.
- **A card that an edit moves to another section** counts as one that left the list: the curator stays
  where they are working. **A button that gives way to the first video** (＋ Add video on an empty topic)
  hands the focus to the band heading.
- **A save moves the focus only to rescue it:** when it takes the control that has the focus off the page.
  Otherwise the focus stays where the reader has it by then, in another window, in a field, or on another
  page.
- **Try again** gives way to a loading state. The focus moves to the page's main content, as it does for the
  article. In a feed, the button at the end keeps the focus while the next videos load, and then hands it to
  the first of them.
- **A button that saves keeps the focus** while it works and after, also when the save fails. It is marked
  `aria-disabled`, never `disabled`, which drops the focus to the top of the page. Pressing it again does
  nothing.
- **Only the button that was pressed says it is working**, and the word names what is happening: "Adding…"
  or "Removing…" for Watch, "Marking…" or "Reopening…" for complete, "Setting…" or "Clearing…" for the
  hero. While the word shows, it is also the button's name. The other hero buttons dim and keep their
  words.
- **A video that becomes the hero takes the focus along**, to its "Unmark hero" button. Clearing it takes
  the focus back to its "Make hero" button in the row, and so does a save that fails.
- **Tab stays inside an open window**, also when nothing in the window has the focus.
- **The phone search takes the focus within the tap that opens it**, and gives it back to the magnifier
  within the tap or key press that closes it. iOS brings up its keyboard only when the focus moves during
  the tap itself, and a key pressed in between must land on something.
- None of these scroll the page. The one exception: if the card that gets the focus is out of view, the
  page moves just enough to show it.

### 5.5 When a login runs out (AC28)

- **A single action** (a vote, "Not relevant", Watch): the action is rolled back and the login prompt
  opens. Its words fit any action. Title: "Log in again". Text: "Your session ended, so that didn't go
  through. Log in, and you'll come right back to this page."
- **A form with a note in it** (curate, add, edit): the form stays open with everything in it. Above
  the buttons, in the calm blue style and with focus on it: "Your session ended — please log in again.
  Your note is still here." and a link, **Log in from a new tab ↗**. The new tab opens the same page,
  where the login button is. The form then works from where it was left. Closing the form for the login
  prompt would throw the note away.
- **Delete and moderator remove** have nothing to lose, so they close and the login prompt opens.

- **`/contribute`** shows the same notice, and keeps the form on screen while there is a note in it.
- **Every login button is ready again** for a reader who comes back from Wikipedia without logging in, or
  whose request to log in didn't get through. It doesn't stay on "Connecting…".

**When a login doesn't work (AC42).** The design for logging in asks for an honest notice on the page where it
was started (`wikimedia-oauth.md` §4), but nothing ever led there. The login library showed a page of its own
instead: "Server error. There is a problem with the server configuration. Check the server logs for more
information.", without a way back. Leaving Wikipedia's permission page open for 15 minutes was enough to get it.

| What happened | Where the reader is | What they read |
|---|---|---|
| Wikipedia says no: the reader cancelled there | back on their page, at the same spot, logged out | ⓘ Login cancelled. You can try again whenever you're ready. |
| Anything else: too late, Wikipedia or wiki+ out of order | the same | ! Couldn't sign in just now — please try again. |
| The reader is logged in already: they went back to Wikipedia's page and approved again | the same, logged in | nothing |
| The request for Wikipedia's page doesn't get through, or the browser keeps no cookies | still on their page | the second one: in the login prompt they pressed the button in, or else in the status message |

- **In the status message,** also on pages that have none of their own. It stays until it is closed, until the
  reader is logged in, or until they go to another page: unlike a lost note, it is no news there. A topic that
  corrects its own address is still the same page.
- **"Try again" is the login button** in the header, or in the prompt that is open. Pressing one takes the message
  away, so it never speaks of an earlier try while a prompt speaks of this one.
- **Wikipedia's no** arrives without its reason: Auth.js passes on only that there was one. So a fault that
  Wikipedia itself reports this way reads as cancelled too.
- **Whether the browser keeps cookies** is found out by setting one. Asked directly, it says yes also where the
  reader has blocked them.
- **Logging out can fail as well.** The reader stays where they are, still logged in, and reads: ! Couldn't sign
  you out just now — please try again. The page makes sure that the server answers first, because the library takes
  silence for a logout.
- **A page that can't be found again** (the browser kept no trace of it) gives way to the home page.
- **What happened** gets to the page as one word in a cookie, which the page deletes when it reads it, and which
  is gone after a minute anyway. It holds nothing about the reader, so `/about/data` doesn't name it.
- `/contribute` looked for an error in its own address, where none ever arrived. It uses the message like every
  other page.

This replaces the earlier design for the three forms (`curate-add-persistence.md` §7.2,
`clip-edit-delete.md` §8), which closed them.

### 5.6 When a save ends after its window has closed (AC36)

A window can be closed while its save is still under way. The save goes on, and the status message says how
it ended, also when another window is open by then. A success uses the words in §5.2. A failure names what
was lost:

| What failed | Message |
|---|---|
| Publishing, adding | Couldn't publish “*title*”. Your note wasn't saved. |
| Saving an edit | Couldn't save your changes to “*title*”. |
| Deleting | Couldn't delete “*title*” — please try again. |
| Moderator remove | Couldn't remove “*title*” — please try again. |
| Publishing, adding, or an edit, over the write limit | You're doing that a bit too fast — give it a moment, then try again. Your note on “*title*” wasn't saved. (or: Your changes to “*title*” weren't saved.) |
| The same, after the login ran out | Your session ended, so your note on “*title*” wasn't saved. (or: your changes to “*title*” weren't saved.) |

**The title** is the video's own, cut at 60 characters. By the time the message shows, the reader may be
writing the next note, and "your note wasn't saved" would read as if it meant that one (AC40).

**A loss waits its turn (AC40).** A message about a lost note or lost changes is the only sign that something
the reader wrote is gone, and it can arrive behind an open window. So a later message covers it, but doesn't
replace it: when the later one leaves, the loss is back, and it is announced again. It goes when the reader
closes it. Several losses line up the same way, the newest on top. The second click of a double click on ✕
closes nothing, so it can't close a loss that has only just come up.

**A loss follows the reader (AC40).** A save goes on when the reader leaves the page, and it can still fail. So a
loss belongs to the app, not to a page: it shows on the page the reader is on by then, and stays through the
next ones until they close it. A page that has no status message of its own gets one for this. No login prompt
opens on the new page, because it wasn't asked for there; the message says that the session ended. Anything
else that failed on a page the reader has left is not told: nothing they wrote is gone. A page that brings a
status message of its own when it has loaded takes the loss over, and with it the focus, if it was on the ✕.

After the login ran out, the login prompt opens with these words and the button to log in. It keeps them while
it is open: a second loss is added ("Your session ended, so your note on “*title*” wasn't saved, and your note
on “*title*” wasn't saved."), and an action that failed without a loss changes nothing. While a window
that holds a note is open, the prompt would cover it, and logging in there would load a new page over the
note. The status message says it then, for a single action too: "Your session ended, so that didn't go
through."

**One key press, one window.** When a login prompt sits on top of a player, Esc closes the prompt and leaves
the player open. Only the window on top answers the keyboard.

## 6. Home (AC18)

At 1024 px and up the intro becomes two columns. The words stay as they are on the left. On the right,
the newest curation:

```
┌──────────────────────────────┐
│  [ video, plays in place ]   │
├──────────────────────────────┤
│  LATEST CURATION             │
│  Video title                 │
│  @creator · YouTube          │
│  [Explainer] [Accurate]      │
│  ┃ CURATOR NOTE              │
│  ┃ three lines at most       │
│  context by Name             │
│  See it on Photosynthesis →  │
└──────────────────────────────┘
```

- It is the hardbox card used everywhere else. No new style.
- A tall video keeps its shape inside the frame. A video that can't be embedded opens on its platform,
  as elsewhere.
- Below 1024 px it follows the intro and spans the column.
- While it loads, the card's outline and grey bars hold its place. If there is no curation or the read
  fails, the card disappears and the intro returns to its centered layout.
- At tablet widths the video and its details sit side by side, so the video doesn't fill the screen.
- The intro, the card, and "Recently curated" share one left edge.

## 7. Curating

- **Add by link (AC15).** Enter looks the link up. Pasting a recognized YouTube, TikTok, or Instagram
  link looks it up at once. The "Fetch details" button stays.
- **Short share links (AC15).** `vm.tiktok.com/…`, `vt.tiktok.com/…`, `tiktok.com/t/…`, and
  `instagram.com/share/…` don't say which video they lead to. Pasting one answers at once, in the same red
  box as an unrecognized link: "This is a short share link, and we can't tell which video it leads to. Paste
  it into your browser's address bar, then copy the full address that appears." `/contribute` says the same.
- **YouTube live links** (`youtube.com/live/…`) are recognized like any other.
- **Unsaved note (AC16).** If the note has text that isn't saved, then Esc, a click outside, ✕, Cancel,
  and the browser's Back show a panel over the window, with the note still visible behind it. The
  buttons are **Keep writing** (focused) and **Discard**. Esc or a click outside means keep writing, and
  puts the cursor back in the note. An untouched form closes as it does today.

  | Window | Question | Line below it |
  |---|---|---|
  | Curate, Add | Discard your note? | It isn't published yet, and closing this window deletes it. |
  | Edit, note changed | Discard your changes? | Your published note stays as it is. |

  Closing or reloading the tab brings up the browser's own question. Back is held where the browser
  allows a page to hold it; elsewhere it works as it does today. Looking up another link in the add
  window keeps what is written. Closing the window while the note is being saved asks nothing, because
  the note is already on its way. If that save then fails, the status message says so: "Couldn't publish.
  Your note wasn't saved."
- **The link that was looked up is the link that is saved.** Editing the link field after a lookup
  doesn't change the video being added until that link is looked up too, and doesn't get in the way of
  publishing it.
- **A link without `https://`** (`www.youtube.com/watch?v=…`, as some apps copy it) is looked up and saved
  as the full address.
- **A lookup that can't be sent** (offline, or the server is restarting) ends like one that found nothing
  out: "Couldn't fetch video details", with **Try again** and **Add anyway**.
- **A lookup moves the cursor only for someone who waits for it.** The note gets the cursor if it is still
  at the link that was looked up. If the curator has gone on, to the note or another field, it stays there.
- **The cursor (AC29).** A window sets its focus once, when it opens, and gives it back once, when it
  closes. Neither one scrolls the page.
- **Window title bar.** Every window has the same one, with a 44 px ✕.
- **Phone player (AC17).** The Curate panel on a curated video shows "Found this useful?" and the
  upvote control at 44 px.

## 8. `/contribute` (AC23)

- Intro line: "The easiest way to add a video is from its topic page. Find a topic and choose ＋ Add
  video." with a link home.
- The button uses the primary style. After a clip is added, the page offers "Add another" and "See
  recent curations".
- The page looks up the article's title from the ID before it saves. An ID with no article is refused
  with "No Wikipedia article matches that QID — check it and try again." (Saving under the bare ID
  would overwrite the title of a topic that already exists.) The server checks the title once more (§4.10). Some
  IDs belong to a title that only leads on to another article. They get the same words, because trying again
  wouldn't help.
- When the clip is added, the page names and links the topic by the title it looked up. Wikidata usually follows a
  rename right away. The topic's record waits until somebody opens the topic, and its title may be another article's
  by then.
- **What was typed stays (AC38).** The page sends readers to a topic page, so it has to survive the trip.
  Whatever differs from the form as it opened is kept for the tab, and is there again after a link, Back, or
  a reload. It goes when the clip is added or the tab is closed. It is kept per account: somebody else who
  opens the page in the same tab starts with an empty form.
  Leaving asks nothing, except when the tab closes or loads another site while there is a note in the form.
  The browser's own question comes up then.
- **Leaving while the clip is being added** doesn't stop it. Whoever comes back before it is done finds the
  form as they left it, still "Adding…", and then sees how it ends. After it is done, the form is empty. If it
  failed, everything is still in it. Only a reload in that moment can't tell how it ended, so it keeps the
  form: better a clip offered twice than a note lost.
- **Another account logs in while the form is open** (the login ran out, and the new tab came back with a
  different one). The words stay on the screen, and from then on they are kept for the new account only. The
  form has just said "Your note is still here", and the likeliest reason is one person with two accounts.
- What was kept is read with care: a part that doesn't fit its field is left out, and the page always opens.
- "Add another" puts the cursor in the video field, because the topic stays filled in.

## 9. `/about`

Below the projector scene come two buttons: **Find a topic →** (home) and **See recent curations**. The
scene itself keeps its geometry. The footer lines up with the header's width.

## 9a. Contributor profile

A profile that couldn't be loaded says "Couldn't load this profile" with **Try again**. "No such
contributor" is only for a name that was looked up and not found. Your own empty profile links to
"Find a topic to curate". Name badges show the first letter or number of a name, skipping "@".

Editing and deleting from your own profile use the same windows as a topic page, so they answer in the same
status message, with the same words (§5.2, §5.6).

A video that is still in review says so on a profile too, with the marking it has on its topic page: a reader
can always tell it from one that passed (CURATION §7.1).

## 9b. "About your data" (AC44)

The page says it is the whole picture, so it names everything that is stored about a person, and who else learns
something. The words are in `docs/design/privacy-notice.md` §4.2. New are:

- a fourth item in the list of what wiki+ stores (the watchlist and the look), and watched topics among what is never
  shown publicly;
- the section "What stays in your browser";
- under the first heading, what Wikipedia and the video sites see, and what the web server's log has. That heading is
  "Reading needs no account", since both of them see an IP address.

The page's tone and the short notice in the login window stay.

## 10. Look and accessibility

| Fix | From | To |
|---|---|---|
| Attribution line, dark skin (AC19) | 2.5:1 | the article's own muted and link tokens, at least 6:1 |
| Band sub-line (AC19) | 3.65:1 | solid white, 4.7:1 |
| Violet labels, dark skin (AC19) | 4.0–4.2:1 | a lighter violet, at least 4.5:1 on every surface it sits on |
| Loading and empty lines on home, feeds, and profile (AC19) | about 2.9:1 | secondary ink |
| Upvotes, card section links, footer links, "See all recent curations", "Curated on …", login prompt links (AC20) | 17–23 px | at least 24 px |
| Dark home header (AC21) | logo left and low | centered at 768 px and up, left below that, on the login button's line |
| Script-focused headings (AC22) | thick box | none |
| Header after the window's width changes (AC31) | kept the small mark, or the old beam width, until a reload | measured again whichever form it is in |
| Form controls and scrollbars, dark skin | light | dark, through `color-scheme` |
| Error boxes and the active search result, dark skin | fixed light fills | skin tokens |

**Names contain the words shown (AC33).** Someone who says "click Watch topic" needs a control with that
name.

| Shows | Is named |
|---|---|
| ＋ Watch topic | Watch topic — follow it in your watchlist |
| ✓ Mark topic complete | Mark topic complete — close it to suggestions |
| ★ Make hero | Make hero: *title of the video* |
| Unmark hero | Unmark hero: *title of the video* |
| Reopen to suggestions | Reopen to suggestions — un-mark this topic complete |
| Show suggestions anyway | Show suggestions anyway — for this topic, in this session |
| Remove (moderator) | Remove (moderator): *title of the video* |
| Curated on Photosynthesis → | Curated on Photosynthesis |
| ▲ 6 · Voted | Voted — 6 upvotes. Activate to remove your upvote. |

**High contrast (AC33).** A play sign made of borders turns into a square there, which means "stop". The
sign is a drawn triangle that takes the text color, the same everywhere it appears.

### 10.1 Seeing where the keyboard is (AC39)

**What was wrong.** The page-wide ring is indigo. On the indigo band and in the windows' title bars it was
indigo on indigo. The cards cut it off around their pictures. On the players' dark bars it came to 2.9:1. A
component that asked for a ring of another color didn't get it, because the page-wide rule won.

**One ring, everywhere.** 3 px, `--color-focus-ring`, 2 px away from the control, as before. New: a 2 px line in
the page's own light or dark color fills the gap (`--color-focus-line`: white, and near-black on the dark
skin). On the page and on cards the line blends in and the ring shows. On the band or a bar, the line shows.

**Inside the control**, where a ring around it would be cut off or fall on two surfaces:

| Control | Ring |
|---|---|
| ✕ in a window's title bar, the phone player's buttons, ✕ and Undo on a status message, the feeds' names, the strip's ‹ and ›, the curator badge, the account menu's items | 3 px, in the color of the control's own text |
| A video's picture, the logo, and the projector on `/about` | a white and an ink line side by side, because any color can be behind them |

A component only says which of these it needs (`focus-inside`, `focus-on-picture`). It never styles a ring of its
own. A row that shortens a long credit gets 6 px of padding, taken back by its margin, so it doesn't cut off the
ring of the link inside it.

**Two quiet cues stay.** The search field's border turns indigo and thickens, like Wikipedia's own search. The
account button keeps its thin line, now dark enough to see (3.9:1, from 2.6:1).

**In view.** Moving to a control with Tab or Shift+Tab brings it 72 px below the window's top edge, clear of the
sticky header, and 12 px above its bottom edge. A docked player's height, or a status message's, is added at
the edge where it sits. On a phone the message sits on top of the player, so both count. On a wide window they
are side by side, so the taller one does. The message is measured, because its words and the window's width
make it anything from 60 to 170 px tall.

**At the end of a page** there is nothing left to scroll, so the page itself has to be longer while something
covers its last lines: by the desktop player's height, as it already is on a phone, and by a message's. Without
it the article's attribution stays under the player, and the last section's button under the message. A feed
fills the window exactly and never scrolls it, so it gives up that much height instead, and its "Next" stays in
reach. It ends above the message and begins below the header, so a control inside it needs no more room than
12 px.

**A field in a form** comes into view whole. The browser alone brings only the line with the cursor, and leaves
the rest of a note field under the edge of the window or under a message.

**When the window is too short for all of that**, the control comes first. A laptop shows a page in about 620 to
700 px, and an upright video, the header, and a message can take more than that together. So the room at the
bottom is never more than the window has left below the header and the control (48 px for a button, 28 for a
link, 200 for a video's picture).

**Behind a video that fills the window** (a phone on its side, or a page zoomed in until it is as short as one)
nothing can be seen, so nothing can be reached either: the page and its header are `inert` until the player is
docked again or closed, and "Skip to content" is gone. Tab goes from the play button straight to the player.

**An on-screen keyboard is not a turned phone.** Some browsers make the window shorter while the keyboard is up,
and then it is wider than it is tall. The player stays docked then, because filling the window would take the
search field away in the middle of a word. The width tells the two apart: a phone on its side is at least 500 px
wide, and an upright one never is. A window with a mouse has no such keyboard, so there any width counts, down
to a page that is zoomed in to 400%.

**In the strip**, moving to a card that is partly outside the row brings the whole card into view, clear of the
"›" button. The browser alone leaves it there once 32 px of it show.

### 10.2 The credit link and the watch link (AC35)

The credit under a video links to its creator, and the server decides whether it may. It has to be the
creator's own page on the video's platform: `/@name`, `/channel/…`, `/c/…`, or `/user/…` on YouTube, `/@name`
on TikTok, `/name` on Instagram. "On the platform's own site" isn't enough, because each of them has an address
that sends people on to any other site. Anything else leaves the name without a link.

A watch link is saved as an `https://` address without a user name in front of it. The platform's name on a
card comes from the platform, not from the browser.

### 10.3 Long words and names (AC41)

A curator pastes a web address into a note, a video is titled with its file name, an article's title is one word
of eighty letters. On a phone each of these made the page up to 800 px wider, or ran out of its card. A signed-in
reader's name of about twelve letters or more was printed across the logo.

- **Words** break at the edge of their box when there is no space to break at. Titles of two lines still end in
  an ellipsis, and credits still take one line.
- **Header.** Below 640 px the avatar stands for the name on every page, as it does on topic pages. From 640 px
  the name shows up to 128 px of itself, then an ellipsis. The account menu begins with the whole name.
- **Profile.** The heading shows the whole name, on as many lines as it takes.
- **Feeds.** The topic's name takes the room that's left beside Previous and Next, which never shrink.
- **Windows.** The reader's name in a title bar gives way before the title and the ✕ do.

**The other way around, a last line of one word looks like a mistake.** "If you know a good one, you can add it
once you log / in." did that on phones, and so did a text on nearly every other page at one width or another.
Paragraphs and headings now bring a second word down with it, in browsers that can. The article keeps
Wikipedia's own line breaks.

## 11. Every state, at a glance

| Surface | Loading | Empty | Error | Populated |
|---|---|---|---|---|
| Topic | §4.1 | §4.4 | §4.4 (suggestions), §4.7, §4.9 | §4.2–§4.6 |
| Status message | Undo button disabled | nothing shown | problem type | §5.1 |
| Feeds | existing skeleton under the name row, with the note first (§3.4) | existing panel under the name row | existing panel with Try again | §3.4 |
| Home curation | outline and bars | column absent | column absent | §6 |
| Contents (phones) | skeleton | not shown without sections | not affected | closed, then open |

## 12. How it will be checked

- New gallery scenes: the status message (hidden with Undo, a failed vote, and a cancelled login), contents
  open on a phone, videos that failed to load, Wikipedia out of reach, an article that isn't in Wikidata, the
  vote in the phone player, and the curate window as it opens, with a half-written note, and after the login
  ran out. The home and empty-topic scenes show their new state.
- The same 66 captures and the same contrast, target-size, and position measurements as the review,
  run before and after.
- The focus ring is measured, not judged by eye: every Tab stop on every page, both skins, phone and desktop,
  is photographed with and without the focus. A stop passes when an area at least as large as a 2 px line
  around the control changes by 3:1 or more. A second run tabs forward and back through every page and
  measures how much of each focused control can be seen.
- Every text that people or platforms supply is replaced by one very long word, on 18 screens at four widths,
  and each line of it is compared with the boxes around it.
- In the browser tests and the gallery, a stand-in answers the server's questions to Wikipedia, as fixtures already
  answer the browser's. The unit tests cover each kind of answer: this article, another one, none, an error, silence.
- Three browser tests need the real server and database: a renamed article's topic gets the new title, a topic on
  record is watched at once while Wikipedia is silent, and of 70 saves sent at the same moment only as many go through
  as the write limit allows.
