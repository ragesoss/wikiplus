// Every video card carries its clip's id as `data-card`: in the General band, in the side column, and on a
// profile. That is how the page finds a card again after an update.

const allCards = () => [
  ...document.querySelectorAll<HTMLElement>("[data-card]"),
];

export const findCard = (id: string | null) =>
  allCards().find((card) => card.dataset.card === id);

/** Scrolls only if the card is out of view, and only far enough to show it. */
export function showCard(card: HTMLElement) {
  requestAnimationFrame(() =>
    card.scrollIntoView({ block: "nearest", inline: "nearest" }),
  );
}

/**
 * Where the focus goes when a card leaves: to the next card in the same list, so a curator can keep working
 * through it, or to the one before it if it was the last. With no card left, `orElse` says where. Call this
 * while the card is still on the page, and call the function it returns to move the focus.
 */
export function planFocusAfterRemoving(
  id: string,
  orElse: () => void,
): () => void {
  const list = (card?: HTMLElement) => card?.closest("section, aside, main");
  const cards = allCards();
  const at = cards.findIndex((card) => card.dataset.card === id);
  const neighbor = [cards[at + 1], cards[at - 1]].find(
    (card) => at >= 0 && card && list(card) === list(cards[at]),
  );
  return () => {
    const control =
      neighbor?.querySelector<HTMLElement>('button[aria-label^="Play:"]') ??
      neighbor?.querySelector<HTMLElement>("button, a");
    if (!neighbor?.isConnected || !control) return orElse();
    control.focus({ preventScroll: true });
    showCard(neighbor);
  };
}
