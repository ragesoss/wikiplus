import "server-only";

import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  inArray,
  isNull,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm";
import type { DataStore } from "@/lib/data/store";
import type {
  ArticleSection,
  Candidate,
  Clip,
  ContributorClip,
  PublicContributor,
  RecentCurationsPage,
  Topic,
  TopicPageData,
  TopicWithStats,
  UpvoteToggle,
  WatchlistCurationsPage,
} from "@/lib/data/types";
import type { SQL } from "drizzle-orm";
import { RECENT_PAGE_DEFAULT } from "@/lib/data/types";
import {
  decodeRecentCursor,
  encodeRecentCursor,
} from "@/lib/data/recent-cursor";
import { STUB_HANDLE } from "@/lib/curation/curator-attribution";
import { getDb, type Db } from "./client";
import {
  clipPatchToUpdate,
  clipToInsert,
  rowToClip,
  rowToPublicContributor,
  rowToTopic,
} from "./mappers";
import {
  clip,
  clipVote,
  contributor,
  dismissedCandidate,
  topic,
  watchlist,
} from "./schema";

// The Postgres-backed DataStore (issue #45). Implements the FULL DataStore interface
// (lib/data/store.ts) server-side, behind the lib/data/index.ts seam (the swap point).
// Reached ONLY through the Server Actions boundary (lib/server/actions.ts) — never from
// the browser; `import "server-only"` enforces that at build time (AC7).
//
// What this store does NOT do (deliberately, per AC8): it never calls Wikipedia, Wikidata,
// or YouTube. Title→QID, the article body, the TOC, and the live YouTube candidate search
// all stay client-side. `suggestCandidates` here is the no-source no-op (returns null) —
// the live YouTube pipeline runs in the browser via lib/data/index.ts, not through this
// server store. Only topics, clips, the seeded-fallback `listCandidates`, and dismissals
// are DB-backed.

export class DrizzleDataStore implements DataStore {
  private db: Db;

  constructor(db: Db = getDb()) {
    this.db = db;
  }

  // ── Topics ───────────────────────────────────────────────────────────────────────
  async listTopics(): Promise<Topic[]> {
    // "Recently curated" ordering (homepage-recently-curated.md §4): most recently created-or-updated
    // topic first (`updated_at` advances on create + metadata upsert — the cheapest "recently active"
    // proxy, no join). A stable `title` tie-breaker keeps ordering deterministic when timestamps are
    // equal (e.g. a single seed batch), so the grid never reshuffles between loads.
    const rows = await this.db
      .select()
      .from(topic)
      .orderBy(desc(topic.updatedAt), topic.title);
    return rows.map(rowToTopic);
  }

  async listCuratedTopics(): Promise<TopicWithStats[]> {
    // The homepage "Recently curated" read (issue #126). ONE grouped aggregate over `clip` joined
    // to `topic` delivers the per-topic counts AND filters out zero-curation topics — no N-per-
    // topic reads, no second query (design topic-card-redesign.md §4 / §4.1).
    //
    // COUNT PARITY with the Topic overview card (the critical contract): the `videos`/`creators`/
    // `curators` here are computed over EXACTLY the set `listClips` returns — non-removed clips
    // (`removed_at IS NULL`), which INCLUDES held clips (`vetted = false` still counts). So the
    // join predicate matches `listClips`' filter, and the three counts mirror `deriveStats` term-
    // for-term:
    //   - videos   = count of those non-removed clips                  (deriveStats: clips.length)
    //   - creators = COUNT(DISTINCT creator_handle) among them         (deriveStats: distinct creator.handle)
    //   - curators = COUNT(DISTINCT curated_by) among them             (deriveStats: distinct non-empty curatedBy)
    // `curated_by` (the handle string) is the parity key — it is exactly the field `deriveStats`
    // dedups on; an INNER join naturally drops a NULL `curated_by` row from the distinct count, so
    // a clip with no curator handle adds to `videos` but not `curators`, matching `deriveStats`.
    //
    // FILTER (§4.1): an INNER join means a topic with no non-removed clip contributes no rows and
    // never appears — i.e. the section shows only topics with `videos ≥ 1`, for free. ORDERING: by
    // the topic's newest vouched-for video (a held one waits for review), then title. The topic row's
    // own `updated_at` is not a curation date: it also moves when a title is brought up to date or a
    // topic is marked complete.
    const rows = await this.db
      .select({
        qid: topic.wikidataQid,
        title: topic.title,
        description: topic.description,
        closedToSuggestions: topic.closedToSuggestions,
        videos: count(clip.id),
        creators: countDistinct(clip.creatorHandle),
        curators: countDistinct(clip.curatedBy),
      })
      .from(topic)
      .innerJoin(
        clip,
        and(eq(clip.topicId, topic.id), isNull(clip.removedAt))
      )
      .groupBy(
        topic.id,
        topic.wikidataQid,
        topic.title,
        topic.description,
        topic.closedToSuggestions
      )
      .orderBy(
        sql`max(${clip.createdAt}) filter (where ${clip.vetted}) desc nulls last`,
        topic.title
      );
    return rows.map((r) => ({
      qid: r.qid,
      title: r.title,
      description: r.description ?? undefined,
      closedToSuggestions: r.closedToSuggestions,
      stats: {
        videos: Number(r.videos),
        creators: Number(r.creators),
        curators: Number(r.curators),
      },
    }));
  }

  async getTopic(qid: string): Promise<Topic | null> {
    const rows = await this.db
      .select()
      .from(topic)
      .where(eq(topic.wikidataQid, qid))
      .limit(1);
    return rows[0] ? rowToTopic(rows[0]) : null;
  }

  async getTopicByTitle(title: string): Promise<Topic | null> {
    // Match the localStorage store's behavior: normalize `_`/space + case so a wikilink
    // title (`Calvin_cycle`) finds the seeded topic. Done in SQL with lower(replace()),
    // so a single indexed-shaped lookup parallels the production plan.
    const norm = title.replace(/_/g, " ").trim().toLowerCase();
    const rows = await this.db
      .select()
      .from(topic)
      .where(sql`lower(replace(${topic.title}, '_', ' ')) = ${norm}`)
      .limit(1);
    return rows[0] ? rowToTopic(rows[0]) : null;
  }

  async upsertTopic(input: Topic): Promise<Topic> {
    const rows = await this.db
      .insert(topic)
      .values({
        wikidataQid: input.qid,
        title: input.title,
        description: input.description ?? null,
      })
      .onConflictDoUpdate({
        target: topic.wikidataQid,
        set: {
          title: input.title,
          // A caller without a description leaves the one on record alone.
          ...(input.description ? { description: input.description } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();
    return rowToTopic(rows[0]);
  }

  async setTopicClosedToSuggestions(
    qid: string,
    closed: boolean
  ): Promise<Topic> {
    // Issue #159: write ONLY the `closed_to_suggestions` flag (+ updatedAt) — no other topic field,
    // and no clip/candidate touched (suppression is a presentation derivation over the unchanged
    // candidate pipeline; this never dismisses or rules out a candidate). The CURATOR role-gate ran
    // already in `setTopicClosedToSuggestionsAction`; this just persists. Keyed by the canonical QID.
    const rows = await this.db
      .update(topic)
      .set({ closedToSuggestions: closed, updatedAt: new Date() })
      .where(eq(topic.wikidataQid, qid))
      .returning();
    if (!rows[0]) throw new Error(`Topic ${qid} not found`);
    return rowToTopic(rows[0]);
  }

  async setTopicHero(qid: string, clipId: string | null): Promise<Topic> {
    // Issue #158: set/clear the topic's hero clip reference (`hero_clip_id`). The CURATOR role-gate
    // ran already in `setTopicHeroAction`; this enforces ELIGIBILITY and persists. The at-most-one
    // invariant is STRUCTURAL — a single column holds one value, so passing a new clip id REPLACES
    // any prior hero in this one atomic UPDATE (no clear-then-set, no race window). Keyed by QID.
    const topicId = await this.topicIdForQid(qid);
    if (topicId === null) throw new Error(`Topic ${qid} not found`);
    let heroId: number | null = null;
    if (clipId !== null) {
      const numericId = Number(clipId);
      if (!Number.isInteger(numericId)) {
        throw new Error(`Invalid hero clip id: ${clipId}`);
      }
      // ELIGIBILITY (curated + GENERAL only, this run — spec §3.2): the target must exist, belong to
      // THIS topic, be a `general` (whole-topic) clip, and be live (`removed_at IS NULL`). A
      // candidate is structurally ineligible (it is not a clip row). A section-anchored clip is
      // rejected here server-side (NOT just hidden in the UI), so a forged boundary call cannot hero
      // one. The check is the security boundary for eligibility; the on-tile control only mirrors it.
      const rows = await this.db
        .select({ id: clip.id, topicId: clip.topicId, general: clip.general })
        .from(clip)
        .where(and(eq(clip.id, numericId), isNull(clip.removedAt)))
        .limit(1);
      const target = rows[0];
      if (!target) throw new Error(`Clip ${clipId} not found`);
      if (target.topicId !== topicId) {
        throw new Error(`Clip ${clipId} does not belong to topic ${qid}`);
      }
      if (!target.general) {
        throw new Error(
          `Clip ${clipId} is section-anchored; the hero must be a general (whole-topic) clip`
        );
      }
      heroId = numericId;
    }
    const updated = await this.db
      .update(topic)
      .set({ heroClipId: heroId, updatedAt: new Date() })
      .where(eq(topic.wikidataQid, qid))
      .returning();
    if (!updated[0]) throw new Error(`Topic ${qid} not found`);
    return rowToTopic(updated[0]);
  }

  /** Resolve a QID → the topic's internal numeric id (or null if not present). */
  private async topicIdForQid(qid: string): Promise<number | null> {
    const rows = await this.db
      .select({ id: topic.id })
      .from(topic)
      .where(eq(topic.wikidataQid, qid))
      .limit(1);
    return rows[0]?.id ?? null;
  }

  // ── Clips ────────────────────────────────────────────────────────────────────────
  async listClips(topicQid: string): Promise<Clip[]> {
    const topicId = await this.topicIdForQid(topicQid);
    if (topicId === null) return [];
    // Issue #59 / D5c (Decision 1 / AC1/AC7): a REMOVED clip leaves the read. The query gains a
    // `removed_at IS NULL` predicate alongside the `topicId` filter, so a moderator-removed clip is
    // NOT returned to readers — it disappears from the Topic page, the General band, and the topic
    // counts. The removed-state rides the read as an EXCLUSION (a property of the clip, the same for
    // every viewer), so the cached read path does NO per-user work for it (AC7). The row persists in
    // the DB (the tombstone audit trail); it is simply filtered out here. This is DISTINCT from the
    // D5b held filter: a HELD clip (`vetted = false`, `removed_at IS NULL`) STILL lists (shown-but-
    // marked); only a REMOVED clip (`removed_at` set) is excluded (AC5).
    const rows = await this.db
      .select()
      .from(clip)
      .where(and(eq(clip.topicId, topicId), isNull(clip.removedAt)))
      .orderBy(desc(clip.createdAt));
    // Issue #55 / D4: the DISPLAYED count is DERIVED (Decision 2) — the frozen `clip.upvotes`
    // seed baseline PLUS the count of distinct real `clip_vote` rows. It is PUBLIC (the same for
    // every viewer), so it may ride this topic read (AC7); only the PER-VIEWER voted-state is off
    // the read path (`votedClipIds`). The legacy `clip.upvotes` column is NEVER mutated — the
    // derivation reads it as a baseline and adds the live vote count on top, so the count can
    // never drift from the set of real voters. One grouped COUNT for all the topic's clips.
    const counts = await this.voteCountsForClips(rows.map((r) => r.id));
    return rows.map((r) => {
      const mapped = rowToClip(r, topicQid);
      const derived = (r.upvotes ?? 0) + (counts.get(r.id) ?? 0);
      // Surface the derived total as `upvotes` for the UI. When there is neither a seed baseline
      // nor a real vote (both 0/absent), keep it `undefined` so the footer renders no count for a
      // never-seeded, never-voted clip — matching the pre-D4 "no number" affordance.
      return {
        ...mapped,
        upvotes: derived > 0 || r.upvotes != null ? derived : undefined,
      };
    });
  }

  /**
   * Count of distinct `clip_vote` rows per clip id, as a Map (issue #55 / D4 — the public, derived
   * count's vote component). One grouped query; missing ids carry 0 (no real votes). Drives both
   * the `listClips` derivation and the `toggleUpvote` return.
   */
  private async voteCountsForClips(
    clipIds: number[]
  ): Promise<Map<number, number>> {
    if (clipIds.length === 0) return new Map();
    const rows = await this.db
      .select({ clipId: clipVote.clipId, n: count() })
      .from(clipVote)
      .where(inArray(clipVote.clipId, clipIds))
      .groupBy(clipVote.clipId);
    return new Map(rows.map((r) => [r.clipId, Number(r.n)]));
  }

  /** The derived public count for ONE clip: seed baseline + distinct vote rows (Decision 2). */
  private async derivedUpvoteCount(clipId: number): Promise<number> {
    const baseRows = await this.db
      .select({ upvotes: clip.upvotes })
      .from(clip)
      .where(eq(clip.id, clipId))
      .limit(1);
    const baseline = baseRows[0]?.upvotes ?? 0;
    const voteRows = await this.db
      .select({ n: count() })
      .from(clipVote)
      .where(eq(clipVote.clipId, clipId));
    return baseline + Number(voteRows[0]?.n ?? 0);
  }

  async getTopicPage(topicQid: string): Promise<TopicPageData> {
    const [topicRecord, clips, dismissedKeys] = await Promise.all([
      this.getTopic(topicQid),
      this.listClips(topicQid),
      this.dismissedKeys(topicQid),
    ]);
    return { topic: topicRecord, clips, dismissedKeys };
  }

  async listCandidates(_topicQid: string): Promise<Candidate[]> {
    // Seeded/fallback candidates are NOT stored as rows (ARCHITECTURE: candidates are
    // computed + cached, only promote/dismiss persists). In B the seeded mock candidates
    // were a localStorage convenience for the empty-state demo; with shared Postgres the
    // empty state's suggestions come from the live YouTube pipeline (client-side) when a
    // key is present, and are otherwise empty. So the server fallback is [] — there is no
    // DB candidate table by design. The client still runs `suggestCandidates` itself.
    void _topicQid;
    return [];
  }

  async suggestCandidates(_input: {
    topicQid: string;
    topicTitle: string;
    sections: ArticleSection[];
    curatedVideoKeys: Set<string>;
    dismissedVideoKeys: Set<string>;
  }): Promise<Candidate[] | null> {
    // AC8: the server NEVER runs the YouTube pipeline (no key at runtime, no network call).
    // The live candidate search stays client-side (lib/data/index.ts → runCandidatePipeline).
    // Returning null is the "no source enabled" signal the caller already handles.
    void _input;
    return null;
  }

  async addClip(
    input: Omit<Clip, "id" | "createdAt">,
    curatorId?: number,
    agreement?: { noteLicense: string; noteLicenseAgreedAt: Date }
  ): Promise<Clip> {
    const topicId = await this.topicIdForQid(input.topicQid);
    if (topicId === null) {
      throw new Error(
        `addClip: no topic for QID ${input.topicQid} — upsert the topic first.`
      );
    }
    // Issue C: attribute to the REAL signed-in contributor passed by the auth-gated
    // boundary (AC6). Only when none is supplied (store-level tests / seed / reference
    // impl) do we fall back to the seeded "@prototype" stub — the deployed write path
    // always passes the authenticated contributor.
    const attributedId =
      curatorId ?? (await getStubContributorId(this.db));
    // Issue #52 / D1 (AC7): persist the server-stamped note-license agreement when present.
    // It comes from the boundary (lib/server/actions.ts), never from the client `input`.
    const rows = await this.db
      .insert(clip)
      .values(clipToInsert(input, topicId, attributedId, agreement))
      .returning();
    return rowToClip(rows[0], input.topicQid);
  }

  async updateClip(
    id: string,
    patch: Partial<Omit<Clip, "id">>,
    /**
     * The §5.3 re-affirmation re-stamp (issue #53 / D2, AC9), built by the auth-gated
     * boundary when the note text changed materially. Present ⇒ re-stamp `note_license` +
     * `note_license_agreed_at`; absent ⇒ leave both untouched (a chip/section-only or
     * whitespace-only edit — AC10). The store never decides materiality (the boundary does);
     * it only writes the capture it is handed. Never read off the client patch.
     */
    agreement?: { noteLicense: string; noteLicenseAgreedAt: Date }
  ): Promise<Clip> {
    const numId = Number(id);
    const rows = await this.db
      .update(clip)
      .set(clipPatchToUpdate(patch, agreement))
      .where(eq(clip.id, numId))
      .returning();
    if (!rows[0]) throw new Error(`Clip ${id} not found`);
    // Re-resolve the parent topic's QID for the returned shape.
    const t = await this.db
      .select({ qid: topic.wikidataQid })
      .from(topic)
      .where(eq(topic.id, rows[0].topicId))
      .limit(1);
    return rowToClip(rows[0], t[0]?.qid ?? patch.topicQid ?? "");
  }

  async deleteClip(id: string): Promise<void> {
    await this.db.delete(clip).where(eq(clip.id, Number(id)));
  }

  async setClipVetted(id: string, vetted: boolean): Promise<Clip> {
    const numId = Number(id);
    // Write ONLY the review-state flag (+ updatedAt) — the note, chips, curator attribution, and
    // every other field are left untouched (CURATION §7.1: a held clip keeps everything but its
    // confirmed vouch). The role/ownership gate ran already in the Server Action; this just persists.
    const rows = await this.db
      .update(clip)
      .set({ vetted, updatedAt: new Date() })
      .where(eq(clip.id, numId))
      .returning();
    if (!rows[0]) throw new Error(`Clip ${id} not found`);
    const t = await this.db
      .select({ qid: topic.wikidataQid })
      .from(topic)
      .where(eq(topic.id, rows[0].topicId))
      .limit(1);
    return rowToClip(rows[0], t[0]?.qid ?? "");
  }

  async removeClip(
    id: string,
    removedBy?: number,
    reason?: string | null
  ): Promise<Clip> {
    const numId = Number(id);
    // The boundary (`removeClipAction`) always passes the acting MODERATOR's contributor id after
    // its server-side role-gate; the optional shape only keeps the store-level tests callable. A
    // removal MUST be attributable (the §7 audit trail anchors on `removed_by`), so refuse a
    // store-level call with no remover rather than write a removerless tombstone.
    if (removedBy === undefined) {
      throw new Error("removeClip: no moderator to attribute the removal to.");
    }
    // Issue #59 / D5c (Decision 1): the SOFT-REMOVAL write — mirrors `setClipVetted` (a column-flip-
    // and-return), NOT `deleteClip` (a hard `db.delete`). Set the tombstone (`removed_at = now()`,
    // `removed_by` = the acting moderator, the OPTIONAL `removed_reason`) + `updatedAt`; every other
    // field — the note, chips, curator, `vetted` — is left UNTOUCHED, so the row persists as the §7
    // audit trail and a removed clip is independent of its held state (AC5). The MODERATOR-ONLY
    // role-gate already ran in `removeClipAction` (no own-curator arm — Decision 2); this just
    // persists. Returns the re-mapped `Clip` so the action's caller has the removed row's shape;
    // the client drops it from the in-memory set for the no-reload reflect (the read excludes it).
    const rows = await this.db
      .update(clip)
      .set({ removedAt: new Date(), removedBy, removedReason: reason ?? null, updatedAt: new Date() })
      .where(eq(clip.id, numId))
      .returning();
    if (!rows[0]) throw new Error(`Clip ${id} not found`);
    const t = await this.db
      .select({ qid: topic.wikidataQid })
      .from(topic)
      .where(eq(topic.id, rows[0].topicId))
      .limit(1);
    return rowToClip(rows[0], t[0]?.qid ?? "");
  }

  /**
   * Load just the ownership key + the stored note for a clip (issue #53 / D2). The auth-gated
   * boundary uses this to (a) evaluate the id-based ownership gate (`curatorId === session
   * contributor id`) and (b) recompute §5.3 materiality from the stored note vs. the patch —
   * both SERVER-SIDE, never trusting a client flag. Returns null when the clip does not exist.
   */
  async clipOwnership(
    id: string
  ): Promise<{ curatorId: number | null; contextNote: string } | null> {
    const rows = await this.db
      .select({ curatorId: clip.curatorId, contextNote: clip.contextNote })
      .from(clip)
      .where(eq(clip.id, Number(id)))
      .limit(1);
    return rows[0] ?? null;
  }

  // ── Per-user skin preference (issue #143) ──────────────────────────────────────────
  async setSkinPreference(
    skin: string | null,
    contributorId?: number
  ): Promise<void> {
    // The boundary (`setSkinPreferenceAction`) always passes the authenticated contributor; the
    // optional shape only keeps the store-level tests callable. With no contributor there is nothing
    // to persist (a logged-out toggle is cookie-only — spec §6.1), so this is a no-op.
    if (contributorId === undefined) return;
    // Write ONLY the preference column (+ no other field). NULL clears it (back to "no stored
    // preference" → cookie/OS default). This row is NEVER read on the render path; the login
    // mirrors it into the cookie (DB→cookie), so the bootstrap reads the cookie alone.
    await this.db
      .update(contributor)
      .set({ skinPreference: skin })
      .where(eq(contributor.id, contributorId));
  }

  // ── Public contributor profile reads (issue #54 / D3 — anonymous; AC1–AC4) ──────────
  async getContributorByUsername(
    username: string
  ): Promise<PublicContributor | null> {
    // The seeded `@prototype` stub is not a real person to profile (Decision 4 / AC4): treat it
    // as not-found BEFORE any DB read, so `/contributor/@prototype` never resolves to a browsable
    // profile of the stub's clips. (The stub also never receives a "context by" link — its clips
    // show the non-linked `seed clip · no curator` label client-side.)
    if (username === STUB_HANDLE) return null;
    // Resolve the NON-UNIQUE handle to a SINGLE identity deterministically: the lowest/earliest
    // `contributor.id` for that handle (Decision 1). The stub handle is excluded defensively
    // (`ne(...)`) so a real contributor who somehow shares the stub string is never silently
    // shadowed and the stub can never be the resolved identity. SELECT only `contributor` columns
    // — `account.email` (a different table) is never touched on this path, the AC2 privacy boundary.
    const rows = await this.db
      .select({
        id: contributor.id,
        handle: contributor.handle,
        avatarUrl: contributor.avatarUrl,
        displayName: contributor.displayName,
        createdAt: contributor.createdAt,
      })
      .from(contributor)
      .where(
        and(eq(contributor.handle, username), ne(contributor.handle, STUB_HANDLE))
      )
      .orderBy(asc(contributor.id))
      .limit(1);
    return rows[0] ? rowToPublicContributor(rows[0]) : null;
  }

  async listClipsByContributor(
    contributorId: number
  ): Promise<ContributorClip[]> {
    // Exactly this contributor's clips, joined to their parent topic for the "On <Topic>" link
    // context (the topic title + QID), newest-first (`createdAt` desc — same order as `listClips`).
    // The `curatorId` filter scopes it to this contributor; another contributor's clips are excluded.
    const rows = await this.db
      .select({ clip, topicQid: topic.wikidataQid, topicTitle: topic.title })
      .from(clip)
      .innerJoin(topic, eq(clip.topicId, topic.id))
      // Issue #59 / D5c: a removed clip leaves the read on the profile too (`removed_at IS NULL`),
      // same as `listClips` — a clip a moderator removed is gone from its curator's public profile,
      // consistent with the Topic page. The tombstone row persists; it is filtered from the read.
      .where(and(eq(clip.curatorId, contributorId), isNull(clip.removedAt)))
      .orderBy(desc(clip.createdAt));
    return rows.map((r) => ({
      ...rowToClip(r.clip, r.topicQid),
      topicTitle: r.topicTitle,
    }));
  }

  // ── Recent-curations feed (issue #160 / `/recent`) ─────────────────────────────────
  async listRecentCurations(input?: {
    cursor?: string | null;
    limit?: number;
  }): Promise<RecentCurationsPage> {
    // The unscoped, cross-topic feed: the shared keyset query with NO extra filter (every visible
    // clip across all topics). The watchlist feed reuses the SAME helper with a watched-topic filter.
    return this.recentCurationsPage(input);
  }

  /**
   * The shared cross-topic keyset feed query (issue #160 / #162). `listRecentCurations` calls it with
   * no extra filter; `listWatchlistCurations` passes `extraWhere = inArray(clip.topicId, watched)` to
   * scope it to the viewer's watched topics. Identical ordering (`created_at desc, id desc`), opaque
   * `(t, i)` cursor, vouched-only visibility (`removed_at IS NULL` AND `vetted = true`), `limit + 1`
   * has-more probe, and derived public upvote count — so the watchlist feed is the recent feed with a
   * topic-set filter, NOT a second implementation (the issue's "reuse, don't rebuild" contract).
   */
  private async recentCurationsPage(
    input?: { cursor?: string | null; limit?: number },
    extraWhere?: SQL | undefined
  ): Promise<RecentCurationsPage> {
    const limit =
      input?.limit && input.limit > 0 ? input.limit : RECENT_PAGE_DEFAULT;
    const cursor = decodeRecentCursor(input?.cursor);

    // Visibility predicate (§3.4 / OQ-2): the cross-topic public shopfront shows only VOUCHED,
    // non-removed clips. `removed_at IS NULL` matches every read; `vetted = true` EXCLUDES held
    // clips (the topic read shows held-but-marked because the curator/moderator is in context — the
    // feed is the site's vouch, so a not-yet-vouched clip does not appear here). `extraWhere` (the
    // watchlist's watched-topic filter, issue #162) is AND-ed on with no other change.
    const visible = and(isNull(clip.removedAt), eq(clip.vetted, true), extraWhere);

    // Keyset boundary (§3.4): strictly OLDER than the cursor in the `(created_at desc, id desc)`
    // order — `created_at < t OR (created_at = t AND id < i)`. This is the dupe/gap-free stable
    // page boundary an offset cannot give (an offset shifts as new curations land at the head).
    // `cursor.t` is already validated to be a real date (decodeRecentCursor), so `new Date(t)` is
    // never an Invalid Date here. `cursor.i` is the numeric serial PK in production; coerce it and
    // INCLUDE the id-tiebreak branch only when it is integer-coercible. A non-numeric string `i`
    // (a forged or cross-store cursor — `Number(i)` would be NaN, which Postgres rejects as an
    // invalid integer) DROPS the tiebreak branch and uses the `created_at < t` boundary alone —
    // a safe degrade that never sends NaN to the query (DEF-1).
    // `lt` and `eq` write the date the way the column does. A bare `sql` template hands it over as it is,
    // which the production driver refuses and the in-memory test database accepts.
    const idTiebreak = Number(cursor?.i);
    const boundary = cursor && new Date(cursor.t);
    const where = boundary
      ? and(
          visible,
          Number.isInteger(idTiebreak)
            ? or(
                lt(clip.createdAt, boundary),
                and(eq(clip.createdAt, boundary), lt(clip.id, idTiebreak))
              )
            : lt(clip.createdAt, boundary)
        )
      : visible;

    // Fetch `limit + 1` to learn whether a FURTHER page exists WITHOUT a second COUNT query: if a
    // full `limit + 1` came back, there is more (the +1 row is the next page's head → emit a
    // cursor); otherwise the feed is exhausted (`nextCursor: null`, the end marker).
    const rows = await this.db
      .select({ clip, topicQid: topic.wikidataQid, topicTitle: topic.title })
      .from(clip)
      .innerJoin(topic, eq(clip.topicId, topic.id))
      .where(where)
      .orderBy(desc(clip.createdAt), desc(clip.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    // D1 / §6.2 count parity: surface the SAME PUBLIC derived count the topic page shows — the
    // frozen seed baseline (`clip.upvotes`) PLUS the count of distinct real `clip_vote` rows — using
    // the SAME helper `listClips` uses, so a feed item never undercounts a clip that accrued votes.
    // This is the PUBLIC TOTAL only; the PER-VIEWER "have I voted" state is deliberately NOT computed
    // here (it stays off this read — the read-path principle + the logged-out model: the feed shows
    // social proof, never the interactive toggle). The derive-to-`undefined`-when-zero rule mirrors
    // `listClips` so a never-seeded, never-voted clip renders no figure (matching the topic page).
    const counts = await this.voteCountsForClips(pageRows.map((r) => r.clip.id));
    const items: ContributorClip[] = pageRows.map((r) => {
      const derived = (r.clip.upvotes ?? 0) + (counts.get(r.clip.id) ?? 0);
      return {
        ...rowToClip(r.clip, r.topicQid),
        upvotes: derived > 0 || r.clip.upvotes != null ? derived : undefined,
        topicTitle: r.topicTitle,
      };
    });
    // The cursor is the LAST emitted item's `(createdAt, id)` — the boundary the next call pages
    // strictly past. Only emit it when a further page exists, so `nextCursor === null` is the
    // single, honest "exhausted" signal the feed's end marker keys on (§3.4 / §4.4).
    const last = hasMore ? pageRows[pageRows.length - 1] : undefined;
    const nextCursor = last
      ? encodeRecentCursor({
          t: last.clip.createdAt.toISOString(),
          i: last.clip.id,
        })
      : null;
    return { items, nextCursor };
  }

  // ── Watchlist (issue #162 — per-user followed topics + the watchlist feed) ───────────
  async addWatch(topicQid: string, contributorId?: number): Promise<void> {
    // The auth-gated boundary always passes the authenticated contributor; the optional path keeps
    // the store-level tests + reference impl callable. A watch must be attributed to a real identity.
    if (contributorId === undefined) {
      throw new Error("addWatch: no contributor to attribute the watch to.");
    }
    const topicId = await this.topicIdForQid(topicQid);
    if (topicId === null) return; // nothing to watch against an unknown topic (no row to reference)
    // IDEMPOTENT on the `(contributor, topic)` unique identity: re-watching is a no-op, and a racing
    // double-add collides on the constraint and lands as exactly one row (never doubled / a throw) —
    // the `clip_vote`/`dismissed_candidate` upsert pattern.
    await this.db
      .insert(watchlist)
      .values({ contributorId, topicId })
      .onConflictDoNothing({
        target: [watchlist.contributorId, watchlist.topicId],
      });
  }

  async removeWatch(topicQid: string, contributorId?: number): Promise<void> {
    if (contributorId === undefined) {
      throw new Error("removeWatch: no contributor to scope the un-watch to.");
    }
    const topicId = await this.topicIdForQid(topicQid);
    if (topicId === null) return; // unknown topic → nothing watched to remove (idempotent no-op)
    // Delete the one (contributor, topic) row if present; deleting an absent row is a no-op landing
    // in "not watching" (idempotent).
    await this.db
      .delete(watchlist)
      .where(
        and(
          eq(watchlist.contributorId, contributorId),
          eq(watchlist.topicId, topicId)
        )
      );
  }

  async isWatching(topicQid: string, contributorId?: number): Promise<boolean> {
    // The boundary passes the authenticated viewer; an absent one (logged out) is NOT watching —
    // never a per-user query for an anonymous caller (the `votedClipIds` posture, off the read path).
    if (contributorId === undefined) return false;
    const topicId = await this.topicIdForQid(topicQid);
    if (topicId === null) return false;
    const rows = await this.db
      .select({ id: watchlist.id })
      .from(watchlist)
      .where(
        and(
          eq(watchlist.contributorId, contributorId),
          eq(watchlist.topicId, topicId)
        )
      )
      .limit(1);
    return rows.length > 0;
  }

  async listWatchlistCurations(input?: {
    cursor?: string | null;
    limit?: number;
    contributorId?: number;
  }): Promise<WatchlistCurationsPage> {
    // The boundary passes the authenticated viewer; an absent one (logged out) has an empty watchlist
    // — never a per-user feed query for an anonymous caller (the route is login-gated anyway, AC7).
    const contributorId = input?.contributorId;
    if (contributorId === undefined) {
      return { items: [], nextCursor: null, watchedTopicCount: 0 };
    }
    // The viewer's watched topic ids — the small per-user set that scopes the feed. One indexed read
    // (the `watchlist_contributor_idx`). The count drives the two-empty distinction (AC9/AC10).
    const watched = await this.db
      .select({ topicId: watchlist.topicId })
      .from(watchlist)
      .where(eq(watchlist.contributorId, contributorId));
    const watchedTopicCount = watched.length;
    if (watchedTopicCount === 0) {
      // No topics watched → no feed (AC9: the "find a topic" empty). Skip the clip query entirely.
      return { items: [], nextCursor: null, watchedTopicCount: 0 };
    }
    // REUSE the #160 keyset query with the ONLY scope difference: clips whose parent topic is in the
    // watched set (AC4/AC5). Everything else — ordering, cursor, vouched-only visibility, derived
    // counts — is identical, by construction (the shared `recentCurationsPage` helper).
    const page = await this.recentCurationsPage(
      { cursor: input?.cursor, limit: input?.limit },
      inArray(
        clip.topicId,
        watched.map((w) => w.topicId)
      )
    );
    return { ...page, watchedTopicCount };
  }

  // ── Sticky dismissals (shared + durable — AC5) ─────────────────────────────────────
  async recordDismissal(
    input: {
      topicQid: string;
      platform: string;
      videoId: string;
    },
    contributorId?: number
  ): Promise<void> {
    const topicId = await this.topicIdForQid(input.topicQid);
    if (topicId === null) return; // nothing to dismiss against an unknown topic
    // Issue C: the dismissal is attributed to the REAL signed-in contributor passed by the
    // auth-gated boundary (AC8); fall back to the stub only for store-level tests / seed.
    const attributedId =
      contributorId ?? (await getStubContributorId(this.db));
    await this.db
      .insert(dismissedCandidate)
      .values({
        topicId,
        provider: input.platform,
        providerVideoId: input.videoId,
        contributorId: attributedId,
      })
      // One record per candidate, whoever dismisses it and however often (AC5). A second person's dismissal
      // makes the record nobody's own, so that neither of them can take back what the other hid too.
      .onConflictDoUpdate({
        target: [
          dismissedCandidate.topicId,
          dismissedCandidate.provider,
          dismissedCandidate.providerVideoId,
        ],
        set: { contributorId: null },
        setWhere:
          attributedId === null
            ? undefined
            : ne(dismissedCandidate.contributorId, attributedId),
      });
  }

  async undoDismissal(
    input: {
      topicQid: string;
      platform: string;
      videoId: string;
    },
    contributorId?: number
  ): Promise<boolean> {
    const topicId = await this.topicIdForQid(input.topicQid);
    if (topicId === null) return true; // an unknown topic hides nothing
    const ownerId = contributorId ?? (await getStubContributorId(this.db));
    if (ownerId === null) {
      throw new Error("undoDismissal: no contributor to match the record to.");
    }
    const thisCandidate = and(
      eq(dismissedCandidate.topicId, topicId),
      eq(dismissedCandidate.provider, input.platform),
      eq(dismissedCandidate.providerVideoId, input.videoId)
    );
    // The ownership check is part of the delete, so there is no gap between checking and deleting.
    await this.db
      .delete(dismissedCandidate)
      .where(and(thisCandidate, eq(dismissedCandidate.contributorId, ownerId)));
    // A record that survives isn't this person's own, and the candidate stays hidden.
    const remaining = await this.db
      .select({ id: dismissedCandidate.id })
      .from(dismissedCandidate)
      .where(thisCandidate)
      .limit(1);
    return remaining.length === 0;
  }

  async dismissedKeys(topicQid: string): Promise<string[]> {
    const topicId = await this.topicIdForQid(topicQid);
    if (topicId === null) return [];
    const rows = await this.db
      .select({
        provider: dismissedCandidate.provider,
        videoId: dismissedCandidate.providerVideoId,
      })
      .from(dismissedCandidate)
      .where(eq(dismissedCandidate.topicId, topicId));
    return rows.map((r) => `${r.provider}:${r.videoId}`);
  }

  // ── Upvotes (issue #55 / D4 — one-per-user, toggleable; AC1–AC3/AC8/AC9) ───────────
  async toggleUpvote(
    clipId: string,
    contributorId?: number
  ): Promise<UpvoteToggle> {
    const numClipId = Number(clipId);
    // The boundary always passes the authenticated contributor; the optional path (stub) keeps
    // the store-level tests + reference impl callable without a session. NO self-vote special
    // case (Decision 3) — `clip.curatorId` is never consulted here.
    const voterId =
      contributorId ?? (await getStubContributorId(this.db));
    if (voterId === null) {
      throw new Error("toggleUpvote: no contributor to attribute the vote to.");
    }
    // Toggle: is there already a vote row for (clip, me)? The one-per-user invariant is the DB
    // `unique(clip_id, contributor_id)` constraint (AC3) — the read-then-act below is the toggle
    // DIRECTION, not the uniqueness guarantee; the insert is `onConflictDoNothing` so a racing
    // double-insert collides on the constraint and lands voted (not a second row, not a throw).
    const existing = await this.db
      .select({ id: clipVote.id })
      .from(clipVote)
      .where(
        and(eq(clipVote.clipId, numClipId), eq(clipVote.contributorId, voterId))
      )
      .limit(1);

    let voted: boolean;
    if (existing[0]) {
      // Present → un-vote (delete). Deleting an absent row is a no-op landing in "not voted"
      // (AC2 idempotent). The post-state is "no row for (clip, me)".
      await this.db
        .delete(clipVote)
        .where(
          and(
            eq(clipVote.clipId, numClipId),
            eq(clipVote.contributorId, voterId)
          )
        );
      voted = false;
    } else {
      // Absent → vote (insert). `onConflictDoNothing` on the unique identity: a concurrent
      // double-insert collides on the constraint, leaving exactly ONE row (AC3) — the toggle's
      // contract is "end in the flipped state," not "error on a race." Post-state is "voted".
      await this.db
        .insert(clipVote)
        .values({ clipId: numClipId, contributorId: voterId })
        .onConflictDoNothing({
          target: [clipVote.clipId, clipVote.contributorId],
        });
      voted = true;
    }

    // The returned count is the DERIVED total (seed baseline + distinct rows) — the authoritative
    // value the client reconciles to. `clip.upvotes` is read as a frozen baseline, never written.
    const count = await this.derivedUpvoteCount(numClipId);
    return { voted, count };
  }

  async votedClipIds(
    clipIds: string[],
    contributorId?: number
  ): Promise<string[]> {
    // The boundary passes the authenticated contributor; an absent one (no session) yields no
    // votes — never a per-user query for a logged-out caller (AC7). The store-level tests pass
    // an explicit id.
    if (contributorId === undefined || clipIds.length === 0) return [];
    const numIds = clipIds.map((id) => Number(id));
    const rows = await this.db
      .select({ clipId: clipVote.clipId })
      .from(clipVote)
      .where(
        and(
          eq(clipVote.contributorId, contributorId),
          inArray(clipVote.clipId, numIds)
        )
      );
    return rows.map((r) => String(r.clipId));
  }
}

// ── Stub contributor (interim attribution until issue C — AC13) ───────────────────────
// Until real sign-in lands, every write is attributed to a single seeded "prototype"
// contributor. Its id is resolved lazily and memoized per process; the seed (scripts/
// seed.ts) inserts it, but this also self-heals if the row is missing. `STUB_HANDLE` is the
// canonical client-safe constant (lib/curation/curator-attribution.ts), shared with the seed
// + the client `ContextByLink` so the stub handle is defined once.
let stubId: number | null = null;

/** Reset the memoized stub-contributor id. TEST-ONLY: each fresh pglite DB needs a clean id. */
export function _resetStubContributorCache(): void {
  stubId = null;
}

export async function getStubContributorId(db: Db): Promise<number | null> {
  if (stubId !== null) return stubId;
  // The "@prototype" stub is a singleton: pre-auth clips attribute to it (D6). Because
  // `contributor.handle` is non-unique (the identity anchor is the account row, not the handle),
  // we cannot ON CONFLICT (handle); read-first, insert only if absent. The seed creates the stub
  // once on deploy and this is memoized, so there is no contended path here.
  const existing = await db
    .select({ id: contributor.id })
    .from(contributor)
    .where(eq(contributor.handle, STUB_HANDLE))
    .limit(1);
  if (existing[0]) {
    stubId = existing[0].id;
    return stubId;
  }
  const rows = await db
    .insert(contributor)
    .values({ handle: STUB_HANDLE, displayName: "Prototype curator" })
    .returning({ id: contributor.id });
  stubId = rows[0]?.id ?? null;
  return stubId;
}
