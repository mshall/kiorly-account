import { describe, expect, it } from 'vitest';
import { ipFor } from './helpers.js';

/**
 * FL-07 (flaky register): the test client address generator must never hand out the same address twice in one worker; the old formula
 * `10.${floor(n/65025)%250}.${floor(n/255)%255}.${(n%254)+1}` repeated an address every 254 allocations (n=509 equalled n=255).
 */
const oldFormula = (n: number) => `10.${Math.floor(n / 65025) % 250}.${Math.floor(n / 255) % 255}.${(n % 254) + 1}`;

describe('test client addresses', () => {
  it('the old formula repeats an address (documents the defect this test guards)', () => {
    expect(oldFormula(509)).toBe(oldFormula(255));
  });
  it('ipFor never repeats across 70,000 allocations and is always a valid host address', () => {
    const seen = new Set<string>();
    for (let n = 1; n <= 70_000; n++) {
      const ip = ipFor(n);
      expect(seen.has(ip), `repeat at n=${n}: ${ip}`).toBe(false);
      seen.add(ip);
      const o = ip.split('.').map(Number);
      expect(o.length).toBe(4);
      expect(o.every((x) => Number.isInteger(x) && x >= 0 && x <= 255)).toBe(true);
      expect(o[3]).toBeGreaterThanOrEqual(1); expect(o[3]).toBeLessThanOrEqual(254);
    }
    expect(ipFor(1)).toMatch(/^10\./);
  });
});
