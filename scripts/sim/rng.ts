/**
 * Deterministic Mulberry32 PRNG returning numbers in [0, 1).
 */
export function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Parses a seed specification such as "1..1000", "10,20,30", or "42".
 */
export function parseSeedRange(spec: string): number[] {
  const trimmed = spec.trim();
  const rangeMatch = /^(\d+)\.\.(\d+)$/.exec(trimmed);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    if (end < start) {
      throw new Error(`Invalid seed range "${spec}": end < start`);
    }
    const seeds: number[] = [];
    for (let s = start; s <= end; s++) {
      seeds.push(s);
    }
    return seeds;
  }

  if (trimmed.includes(",")) {
    return trimmed
      .split(",")
      .map((part) => {
        const n = Number(part.trim());
        if (!Number.isInteger(n) || n < 0) {
          throw new Error(`Invalid seed "${part}" in "${spec}"`);
        }
        return n;
      });
  }

  const single = Number(trimmed);
  if (!Number.isInteger(single) || single < 0) {
    throw new Error(`Invalid seed specification "${spec}"`);
  }
  return [single];
}
