/**
 * Quote-only “maximum worthwhile subscription” arithmetic (V5 P1). Integer minor units; no I/O.
 *
 * Founder fixture: monthly benefit 1000 minus add-ons 200 = max base 800; a fee of 600 leaves 200;
 * a setup of 1200 breaks even in 6 months. A blank amount is unknown, never treated as free (0).
 */
import { minorOf, type ParseError } from './calc-parse';

export interface QuoteViableInput {
  /** monthly benefit the visitor assumes (required to compute a max base) */
  monthlyBenefit: string;
  /** monthly add-on charges; blank = unknown, not 0 */
  monthlyAddOns?: string;
  /** optional published or assumed monthly fee */
  monthlyFee?: string;
  /** optional one-off setup */
  setup?: string;
}

export type QuoteViableField = 'monthlyBenefit' | 'monthlyAddOns' | 'monthlyFee' | 'setup';

export interface QuoteViableOk {
  ok: true;
  label: 'scenario';
  /** monthlyBenefit − monthlyAddOns */
  maxBase: number;
  /** maxBase − monthlyFee when both known */
  remainder: number | null;
  remainderUnknown: boolean;
  /** ceil(setup / remainder) when remainder > 0 and setup known */
  setupBreakEvenMonths: number | null;
  setupUnknown: boolean;
  remainderReason: 'ok' | 'fee-unknown' | 'fee-exceeds-base' | 'zero-remainder';
  breakEvenReason: 'ok' | 'setup-unknown' | 'no-positive-remainder';
}

export type QuoteViableOutcome = QuoteViableOk | { ok: false; errors: Partial<Record<QuoteViableField, ParseError>> };

function knownMinor(f: QuoteViableField, raw: string | undefined, errors: Record<string, ParseError>): { known: false } | { known: true; minor: number } {
  if (!raw || !raw.trim()) return { known: false };
  const m = minorOf(raw);
  if (m === null) { errors[f] = 'invalid'; return { known: false }; }
  return { known: true, minor: m };
}

export function computeMaxViable(i: QuoteViableInput): QuoteViableOutcome {
  const errors: Partial<Record<QuoteViableField, ParseError>> = {};
  if (!i.monthlyBenefit?.trim()) errors.monthlyBenefit = 'required';
  const benefit = i.monthlyBenefit?.trim() ? minorOf(i.monthlyBenefit) : null;
  if (i.monthlyBenefit?.trim() && benefit === null) errors.monthlyBenefit = 'invalid';
  const addOns = knownMinor('monthlyAddOns', i.monthlyAddOns, errors);
  if (!i.monthlyAddOns?.trim()) errors.monthlyAddOns = 'required'; // blank add-ons are unknown: do not treat as free
  if (Object.keys(errors).length || benefit === null || !addOns.known) return { ok: false, errors };

  const maxBase = benefit - addOns.minor;
  const fee = knownMinor('monthlyFee', i.monthlyFee, errors);
  const setup = knownMinor('setup', i.setup, errors);
  if (Object.keys(errors).length) return { ok: false, errors };

  let remainder: number | null = null;
  let remainderUnknown = false;
  let remainderReason: QuoteViableOk['remainderReason'] = 'ok';
  if (!fee.known) { remainderUnknown = true; remainderReason = 'fee-unknown'; }
  else {
    remainder = maxBase - fee.minor;
    if (remainder < 0) remainderReason = 'fee-exceeds-base';
    else if (remainder === 0) remainderReason = 'zero-remainder';
  }

  let setupBreakEvenMonths: number | null = null;
  let setupUnknown = false;
  let breakEvenReason: QuoteViableOk['breakEvenReason'] = 'ok';
  if (!setup.known) { setupUnknown = true; breakEvenReason = 'setup-unknown'; }
  else if (remainder === null || remainder <= 0) { breakEvenReason = 'no-positive-remainder'; }
  else setupBreakEvenMonths = Math.ceil(setup.minor / remainder);

  return {
    ok: true, label: 'scenario', maxBase, remainder, remainderUnknown, setupBreakEvenMonths, setupUnknown, remainderReason, breakEvenReason,
  };
}

/** The founder example as a named fixture (tests only; the page never hard-codes these as published prices). */
export const QUOTE_VIABLE_EXAMPLE = { monthlyBenefit: '1000', monthlyAddOns: '200', monthlyFee: '600', setup: '1200' } as const;
