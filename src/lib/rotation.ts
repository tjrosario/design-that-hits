/**
 * lib/rotation.ts
 *
 * Choosing the next thing from a pool so neighbors differ and nothing comes round early.
 *
 * Two rules, and they are not the same rule. Neighbors differ is about the seam between
 * one pick and the next: whatever a reader sees back to back should not read as a repeat.
 * Nothing comes round early is about the whole run: everything gets a turn before anything
 * gets a second one. A pool can satisfy either alone and still look repetitive, so both
 * are applied here, in that order.
 *
 * The posting calendar had this rule written into its day loop, for designs. Scenes need
 * the same rule over a different field, so it lives here and both call it rather than the
 * second one being a copy that drifts.
 */

/** What a pick is compared on, and what it is remembered as. */
export interface RotationKeys<T> {
  /**
   * What a pick must not share with the one before it.
   *
   * Coarser than `keyOf` on purpose. A design said two ways is one design to a reader, so
   * the calendar groups on the card while remembering the card and version separately.
   */
  groupOf: (item: T) => string;
  /** What is remembered as given out. Defaults to `groupOf`, which suits a flat pool. */
  keyOf?: (item: T) => string;
  /**
   * Which of several equally-due candidates to prefer, higher winning. Optional.
   *
   * Only ever breaks a tie, so it cannot starve an item: the least-recently-used rule is
   * settled first and this chooses among whatever is left level with it. That matters most
   * on the first pass through a pool, where nothing has been used and every item ties, so
   * the whole first cycle is ordered by this instead of by position.
   *
   * Scored against the last few picks rather than only the last, which is what stops the
   * run falling into a short cycle. Scoring on the previous pick alone makes the best
   * answer the furthest frame from it, and the furthest frame from that is the one just
   * left, so a month of picks alternated between the two extremes of the catalog: no two
   * neighbors alike, and a visible two-beat rhythm instead.
   *
   * `recent` is most-recent first and holds at most `RECENT` entries.
   */
  prefer?: (item: T, recent: readonly T[]) => number;
  /**
   * Spend every group before any group comes round again. Off by default.
   *
   * On where a group is the thing a reader counts, as a design is to the posting calendar:
   * a month shorter than the pool has to spend it on different designs, and without this
   * one design took two days while others went unposted.
   *
   * Off where a group is only a likeness, as a tonal band is to a design's frames. Nine
   * frames of one band and one of another would then alternate, spending the lone frame
   * five times and leaving four of the nine unused, when what is wanted there is every
   * frame once and merely not two of a band running.
   */
  cycleGroups?: boolean;
}

/** How many recent picks a preference is scored against. */
const RECENT = 3;

export interface RotationState<T> {
  /** The round each key was last given out on, which starts empty and is written through. */
  lastUsed: Map<string, number>;
  /** The round each group was last given out on, which is the coarser of the two rules. */
  groupUsed: Map<string, number>;
  /** The last few picks, most recent first, for `prefer` to score against. */
  recent: T[];
}

/**
 * A fresh state for a run, or one carrying a pick the caller has already made.
 *
 * `from` matters where a run is opened by something the rotation did not choose, such as a
 * design's hero shot: without it the first rotated pick is unconstrained and can land in
 * the same group as the thing it follows.
 */
export function startRotation<T>(from: T | null = null): RotationState<T> {
  return { lastUsed: new Map(), groupUsed: new Map(), recent: from === null ? [] : [from] };
}

/**
 * The next pick from `pool`, given what the run has already handed out.
 *
 * `round` is the pick's place in the sequence. It seeds where the scan starts, so two runs
 * at different places in the rotation break ties differently and do not open on the same
 * item. Mutates `state`, because a run is a sequence and each pick depends on the last.
 *
 * Returns null only for an empty pool.
 */
export function nextInRotation<T>(
  pool: readonly T[],
  round: number,
  state: RotationState<T>,
  keys: RotationKeys<T>,
): T | null {
  if (pool.length === 0) return null;
  const groupOf = keys.groupOf;
  const keyOf = keys.keyOf ?? keys.groupOf;
  const previous = state.recent[0] ?? null;

  /* From this round's own place in the pool, so consecutive rounds start their scan on
     different items and the tie among never-used items breaks differently each time. */
  const start = ((round % pool.length) + pool.length) % pool.length;
  const order = Array.from({ length: pool.length }, (_, k) => pool[(start + k) % pool.length]);

  const previousGroup = previous === null ? null : groupOf(previous);
  const open = order;

  /*
    Given out longest ago, counting never-used as older than any used: everything once
    before anything twice, then the oldest of those.

    Settled on the group first where `cycleGroups` asks for it, and on the key always. The
    two answer different questions: the group is what a reader counts as a repeat, and the
    key is what earns a turn inside one. Keying alone let one design take two days of a
    month while others went unposted; grouping alone left frames unused.
  */
  let ready = open;
  if (keys.cycleGroups) {
    const dueGroup = open.reduce(
      (oldest, item) => Math.min(oldest, state.groupUsed.get(groupOf(item)) ?? -1),
      Infinity,
    );
    ready = open.filter((item) => (state.groupUsed.get(groupOf(item)) ?? -1) === dueGroup);
  }
  const due = ready.reduce(
    (oldest, item) => Math.min(oldest, state.lastUsed.get(keyOf(item)) ?? -1),
    Infinity,
  );
  const level = ready.filter((item) => (state.lastUsed.get(keyOf(item)) ?? -1) === due);

  /* Never the same group twice running, among those equally due. Applied here rather than
     before the recency rules, because filtering first made adjacency outrank completeness:
     a pool of nine frames in one band and one in another alternated, spending the lone
     frame five times and leaving four of the nine unused. A run that has only one group
     still due has to repeat it, and repeating a group beats skipping a frame. */
  const fresh = level.filter((item) => groupOf(item) !== previousGroup);
  const choices = fresh.length > 0 ? fresh : level;

  /* Among those equally due, the caller's preference if it has one, else the first in
     scan order, which is what the position tie-break settles. */
  const prefer = keys.prefer;
  const pick =
    prefer && state.recent.length > 0
      ? choices.reduce((a, b) => (prefer(b, state.recent) > prefer(a, state.recent) ? b : a))
      : choices[0];

  state.lastUsed.set(keyOf(pick), round);
  state.groupUsed.set(groupOf(pick), round);
  state.recent.unshift(pick);
  state.recent.length = Math.min(state.recent.length, RECENT);
  return pick;
}

/**
 * A whole run of `count` picks, for callers that want the sequence rather than one step.
 *
 * Picks repeat once the pool is exhausted, which is the point: a run longer than the pool
 * cycles it rather than running out.
 */
export function rotate<T>(
  pool: readonly T[],
  count: number,
  keys: RotationKeys<T>,
  from: T | null = null,
): T[] {
  const state = startRotation(from);
  const out: T[] = [];
  for (let round = 0; round < count; round++) {
    const pick = nextInRotation(pool, round, state, keys);
    if (!pick) break;
    out.push(pick);
  }
  return out;
}
