/**
 * Optional per-sector exception overlay on the pricing scenario (V5 P1). Local simulation only: no network, no ledger, no real transaction.
 *
 * Clinic extra no-show, dental unfinished stages, pharmacy expiry, lab recollection, radiology idle device time, nursing travel.
 */
import type { ProductId } from './plans';
import { bpOf, half } from './calc-parse';

export const SECTOR_EXCEPTION_KIND: Record<ProductId, 'no-show' | 'stages' | 'expiry' | 'recollection' | 'device-time' | 'travel'> = {
  clinic: 'no-show',
  dental: 'stages',
  pharmacy: 'expiry',
  lab: 'recollection',
  radiology: 'device-time',
  nurse: 'travel',
};

export interface ExceptionSimOk {
  ok: true;
  kind: (typeof SECTOR_EXCEPTION_KIND)[ProductId];
  /** extra recovered (or extra cost avoided) in minor units */
  extraMinor: number;
  /** pool the extra rate was applied to */
  poolMinor: number;
  label: 'simulation';
}

export type ExceptionSimOutcome = ExceptionSimOk | { ok: true; skipped: true } | { ok: false; error: 'invalid' };

/** Blank rate = no overlay. Entered rate applies to the sector pool. Never a payment. */
export function simulateSectorException(sector: ProductId, poolMinor: number, extraPct: string | undefined): ExceptionSimOutcome {
  if (!extraPct || !extraPct.trim()) return { ok: true, skipped: true };
  const bp = bpOf(extraPct);
  if (bp === null) return { ok: false, error: 'invalid' };
  const extraMinor = half(poolMinor * bp, 10_000);
  return { ok: true, kind: SECTOR_EXCEPTION_KIND[sector], extraMinor, poolMinor, label: 'simulation' };
}
