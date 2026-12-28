# Design: one YouTube search for everyone

Spec: `docs/specs/shared-video-search.md`. It serves two people from `docs/design/ux-joy-pass.md`:

- **A reader** opens a topic that nobody has curated and wants something to watch.
- **A curator** picks from the suggestions. Without them, there is less to curate.

Both should see what they see today, on more days. Only one thing on the page is new.

## What the page shows

| The search | The topic has nothing to show | The topic has videos or suggestions |
|---|---|---|
| Is running | "Finding videos…", as today | As today |
| Found videos | The suggestions, as today. Nothing says whether they were kept or are new. | As today |
| Found nothing | ＋ No videos yet, as today | As today |
| Got no answer | "We couldn't look for suggestions just now." and **Try again**, as today | Nothing |
| **Is used up** | **New, below** | Nothing |

### The searches are used up

Under the heading "＋ No videos yet", where "We couldn't look for suggestions just now." would be:

> wiki+ has used up its YouTube searches for now. Suggestions should be back by tomorrow.

- **No "Try again".** It couldn't help, and a button that does nothing is worse than none.
- The next step follows as always. Logged out: "If you know a good one, you can add it once you log in." and the
  login button. Logged in: "Search a platform, or add one by link." with **Search YouTube ↗**, which still works,
  because it opens YouTube itself.
- "By tomorrow" is true everywhere: YouTube starts counting again at midnight Pacific, less than a day away.
- Same type, color, and place as the line it stands in for: white on the band, 14 px, AA in both looks. It is plain
  text in reading order. Like that line, it isn't announced: the heading above already says that there are no videos.

## Who gets an answer, and when YouTube is asked

| Kept answer | Reader | Curator | Robot |
|---|---|---|---|
| Up to 14 days old | Kept answer | Kept answer | Kept answer |
| 14 to 29 days old | Kept answer at once, and a new search for whoever comes next | The same | Kept answer |
| None, or older | New search, until there were 70 that day | New search, while YouTube allows | Nothing found |

The server stops at 29 days, because a browser uses an answer for a day: together that makes the 30 YouTube allows.
"Nothing found" is looked up again after a day. If YouTube refuses then, the page says that the searches are used up,
and not that there is nothing.
A robot gets "nothing found" instead of "used up", so that no search engine quotes a passing problem.

## `/about/data`

The browser no longer asks YouTube's search, so the second paragraph of "Reading needs no account" becomes:

> Your browser gets articles and search results straight from Wikipedia and its sister sites, and videos and their
> pictures straight from YouTube, TikTok, or Instagram. As with any site you visit, they see your IP address and what
> you open or search for.

The server's question to YouTube has the topic's title and nothing about the reader. What is kept is a title and
YouTube's answer, so nothing new is stored about anybody.
