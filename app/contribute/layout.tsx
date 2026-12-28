import type { Metadata } from "next";

// Names the route: its page is a client component, which can't export metadata itself.
export const metadata: Metadata = { title: "Add a clip" };

export default function ContributeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
