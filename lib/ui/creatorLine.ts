/**
 * A creator's credit on one line: "@handle · YouTube". Some videos come without a handle, and the creator's
 * name stands in for it there, so that a creator is credited wherever we know who it is.
 */
export const creatorLine = ({
  creator,
  platformLabel,
}: {
  creator: { handle: string; name?: string };
  platformLabel: string;
}) =>
  [creator.handle || creator.name, platformLabel].filter(Boolean).join(" · ");
