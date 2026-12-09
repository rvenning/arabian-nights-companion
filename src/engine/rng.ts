// Unbiased random integers. The source is injectable so tests can script every roll.

/** Returns a uniformly random 32-bit unsigned integer. */
export type Uint32Source = () => number;

export const cryptoSource: Uint32Source = () => {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0]!;
};

/**
 * Uniform integer in [0, n) by rejection sampling: values in the final partial block of the
 * 2^32 range are discarded so every outcome has exactly the same probability.
 */
export function uniformInt(n: number, source: Uint32Source = cryptoSource): number {
  if (!Number.isInteger(n) || n < 1 || n > 2 ** 32) throw new RangeError(`uniformInt: bad range ${n}`);
  const limit = 2 ** 32 - (2 ** 32 % n);
  for (;;) {
    const x = source() >>> 0;
    if (x < limit) return x % n;
  }
}

export interface Rng {
  d6(): number;
  /** Destiny Die: two minus, two blank and two plus faces → -1, 0, +1 with equal chance. */
  destiny(): -1 | 0 | 1;
  pick<T>(items: readonly T[]): T;
}

export function makeRng(source: Uint32Source = cryptoSource): Rng {
  return {
    d6: () => uniformInt(6, source) + 1,
    destiny: () => (uniformInt(3, source) - 1) as -1 | 0 | 1,
    pick: (items) => {
      if (!items.length) throw new RangeError('pick from empty list');
      return items[uniformInt(items.length, source)]!;
    },
  };
}

/** Deterministic source for tests and demos (xorshift32). */
export function seededSource(seed: number): Uint32Source {
  let s = seed >>> 0 || 0x9e3779b9;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s;
  };
}

/** Source that replays fixed values (raw uint32s), for scripting exact dice in tests. */
export function scriptedSource(values: number[]): Uint32Source {
  let i = 0;
  return () => {
    if (i >= values.length) throw new Error('scriptedSource exhausted');
    return values[i++]!;
  };
}
