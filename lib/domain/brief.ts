import { z } from "zod";

export const BRIEF_MAX_ITEMS = 8;
/** Most items one ticker can take, so a busy holding cannot crowd out the others. */
export const BRIEF_MAX_PER_TICKER = 3;

export const BRIEF_KINDS = ["filing", "insider", "price", "news"] as const;
export type BriefKind = (typeof BRIEF_KINDS)[number];

/**
 * Placeholder for the thesis check in #4. Nothing computes it yet, so every group carries null.
 * #4 owns the final set of values and may replace this union.
 */
export type ThesisStatus = "intact" | "weakened";

const briefEventSchema = z.object({
  ticker: z.string().min(1),
  kind: z.enum(BRIEF_KINDS),
  /** UTC ISO string. */
  occurredAt: z.iso.datetime(),
  summary: z.string().min(1),
  /** Required: every brief item cites a source that was fetched. */
  source: z.object({ id: z.string().min(1), url: z.string().min(1) }),
});

export type BriefEvent = z.infer<typeof briefEventSchema>;

export type BriefGroup = {
  ticker: string;
  events: BriefEvent[];
  thesisStatus: ThesisStatus | null;
};

export type Brief = {
  items: BriefEvent[];
  groups: BriefGroup[];
  /** True when nothing changed since the last brief. */
  empty: boolean;
};

const KIND_RANK: Record<BriefKind, number> = { filing: 0, insider: 1, price: 2, news: 3 };

/**
 * Keeps events after `since` (exclusive), ranks them by kind and then newest first, caps each ticker and then the list (counting what was cut),
 * and groups what is left by ticker. Throws on an event without a source, so nothing uncited is shown.
 */
export function buildBrief(input: { events: BriefEvent[]; since: string; maxItems: number }): Brief {
  const events = input.events.map((event) => briefEventSchema.parse(event));
  const sinceMs = Date.parse(input.since);

  const changed = events
    .filter((event) => Date.parse(event.occurredAt) > sinceMs)
    .sort((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind] || Date.parse(b.occurredAt) - Date.parse(a.occurredAt));

  const taken = new Map<string, number>();
  const items = changed
    .filter((event) => {
      const n = taken.get(event.ticker) ?? 0;
      taken.set(event.ticker, n + 1);
      return n < BRIEF_MAX_PER_TICKER;
    })
    .slice(0, input.maxItems);

  const byTicker = new Map<string, BriefEvent[]>();
  for (const item of items) byTicker.set(item.ticker, [...(byTicker.get(item.ticker) ?? []), item]);
  const groups = [...byTicker].map(([ticker, grouped]) => ({ ticker, events: grouped, thesisStatus: null }));

  return { items, groups, empty: items.length === 0, omitted: changed.length - items.length };
}
