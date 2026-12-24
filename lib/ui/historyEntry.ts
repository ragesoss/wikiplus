// What the browser's history keeps for this app: the reader's place on each page they opened, so Back,
// Forward, and a reload can return them to it (docs/TOPIC_PAGE_DESIGN.md, "Back to the same spot").
//
// The place sits in the history entry's own state, next to the router's fields. Three things would lose it
// or the page, so this module listens from the start (components/auth/Providers.tsx loads it on every page):
//   - The router drops fields it doesn't know when it has to ask the server for a page again, which it does
//     when the reader goes back after a reload. So the place is taken from the event that announces it.
//   - An in-page link (the skip link, a reference's "↑") makes an entry with no state at all, and the router
//     ignores Back to one: the address changes and the page doesn't. So it gets the state of the page it is on.
//   - Logging in leaves the site and comes back in a new entry. So the place travels in sessionStorage.

const FIELD = "wikiplusPlace";
const LOGIN_KEY = "wikiplus.login-place";

/** The page the address leads to. What follows a "#" is only a spot on it. */
export const pageAddress = () => location.pathname + location.search;

/** A place that came with the last Back, Forward, or login, and the page it is on. */
let arrival: { page: string; place: unknown } | null = null;
/** The entry in front when the reader last clicked, for an in-page link to copy. */
let clickedFrom: { page: string; state: unknown } | null = null;

function placeFromLogin() {
  try {
    const kept = JSON.parse(sessionStorage.getItem(LOGIN_KEY) ?? "null");
    sessionStorage.removeItem(LOGIN_KEY);
    return kept?.page === pageAddress() ? kept : null;
  } catch {
    return null; // Storage is off: the page opens at the top.
  }
}

if (typeof window !== "undefined") {
  arrival = placeFromLogin();
  // Back from the login page without logging in, to this page just as it was left: it is still at the place,
  // and a later visit isn't a return from the login.
  window.addEventListener("pageshow", ({ persisted }) => {
    if (persisted) placeFromLogin();
  });

  window.addEventListener(
    "click",
    () => {
      clickedFrom = { page: pageAddress(), state: history.state };
    },
    true,
  );
  const completeInPageEntry = () => {
    if (history.state === null && clickedFrom?.page === pageAddress())
      history.replaceState(clickedFrom.state, "");
  };
  window.addEventListener("hashchange", completeInPageEntry);
  window.addEventListener("popstate", ({ state }) => {
    if (state) arrival = { page: pageAddress(), place: state[FIELD] };
    else completeInPageEntry();
  });
}

/** Keep where the reader is with the page in front. */
export function keepPlace(place: object): void {
  // The router reloads the page when it meets an entry with a state that isn't its own.
  if (!history.state?.__NA) return;
  try {
    history.replaceState({ ...history.state, [FIELD]: place }, "");
  } catch {
    // Safari allows only so many of these in a while. The next one will do.
  }
}

/** For a page that has just opened: the place the reader is coming back to, or null if they aren't. */
export function takePlace(): unknown {
  const arrived = arrival?.page === pageAddress() ? arrival.place : null;
  arrival = null;
  const place = history.state?.[FIELD] ?? arrived ?? null;
  // The router may have dropped it from the entry, and the page keeps a new one only when it has loaded. The
  // reader can leave before that.
  if (place) keepPlace(place);
  return place;
}

/** For a reader who is leaving to log in: the page they return to gets the place this one has kept. */
export function handPlaceToLogin(): void {
  try {
    sessionStorage.setItem(
      LOGIN_KEY,
      JSON.stringify({ page: pageAddress(), place: history.state?.[FIELD] }),
    );
  } catch {
    // Storage is off or full: the page opens at the top.
  }
}
