# Spec: one YouTube search for everyone

Asked for by the owner on 2026-12-28, after a deploy: "youtube search isn't working, 429".

## Problem

Every topic page asks YouTube for suggestions, and YouTube answers HTTP 429: too many requests.

- **The limit is small.** Since June 1, 2026, YouTube counts searches separately and allows a project
  [100 a day](https://developers.google.com/youtube/v3/determine_quota_cost), for all its visitors together. The
  count starts again at midnight Pacific.
- **The use grows with every visitor.** Each browser searches for itself, once per topic and day. A class of 30
  that opens the same four topics needs 120 searches. Search engines whose robots run a page's JavaScript need one
  for every topic they look at, and every link in an article leads to another topic.
- **It was hidden.** A refused search used to look like "nothing found", and the browser remembered that for a day.
  Since PR #194 the page says that the search failed, so it is noticed now.

`docs/ARCHITECTURE.md` already names the way out: search on the server, and share the answer.

## What changes

1. The server searches, once per article title. Every visitor gets that answer.
2. An answer is kept in the database: looked up again after 14 days, and never shown beyond 30 days
   ([YouTube's policy](https://developers.google.com/youtube/terms/developer-policies)).
3. When YouTube refuses, kept answers are still shown. Without one, the page says what is going on.
4. Robots don't start searches, and part of every day's searches is for the people who curate.

## Acceptance criteria

1. **Shared.** After one visitor's search for a title, the next visitor gets the same videos without a search. This
   holds for 14 days. After that, a visitor still gets them at once, and a new search runs for whoever comes next.
   "Nothing found" holds for one day.
2. **At the same moment.** Visitors who open a topic together cause one search.
3. **Refused or slow, with a kept answer.** The page shows the kept answer, up to 30 days old, and doesn't wait.
4. **Refused, without one.** An empty topic says that the searches are used up and doesn't offer "Try again". A topic
   with something to show doesn't mention it. A "nothing found" that is more than a day old isn't an answer.
5. **A pause.** After a refusal, nobody asks YouTube for 15 minutes, logged in or not.
6. **Deleted in time.** Nothing older than 30 days is shown. It is deleted when the next answer comes in.
7. **Robots** get kept answers and never start a search. A robot is whoever calls itself one, as honest ones do.
8. **For curators.** Once there were 70 searches in a day, counted from midnight Pacific, only people who are logged
   in can start one. This also holds for many visitors at the same moment, and when YouTube's answers can't be used.
   A search that YouTube refuses, or that finds no connection, doesn't count.
9. **Any other failure** (no connection, no answer within 5 seconds) is not remembered. The page offers "Try again",
   as it does today.
10. **The key stays on the server.** It isn't in anything a browser downloads or gets as an answer. A reader's
    browser no longer asks YouTube's search, and `/about/data` no longer says that it does.
11. **Without a key** nothing changes: no search, no "Finding videos…".
12. **Merging is enough.** No new secret, no new setting, nothing to do on the server. The migration only adds a table.

## Out of scope

- More searches from YouTube: only the owner can ask for them
  ([guide](https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits)).
- The key as a runtime secret that only works from the server's address. It needs a change on the server.
- Redis. This is a small table that has to survive a deploy, and Postgres is already there.

## Assumptions

- **YouTube accepts the key from the server.** The key is limited to requests that name the site as their origin. The
  server names it the way the browsers do. This can't be tried without the key; `docs/ops/vps-setup.md` says what to
  do if YouTube refuses it.
- **70** is a guess to start from. The table shows how many searches there are and when.
- Somebody can still use up the readers' 70 on purpose. The kept answers and the curators' 30 stay out of reach.

## How to tell that it works

`youtube_search` gets fewer than 100 new rows a day, and the server's log has no "YouTube search: 429".
