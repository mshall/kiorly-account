/**
 * Which Passport keys are tier T3 (consent, privacy, terms, legal, financial, clinical, guardian and deletion wording).
 * They are never served in French or Spanish until NATIVE_CRITICAL_APPROVED: the user sees the approved English (or Arabic) source instead.
 * Mirrors `_docs/i18n-fr-es/critical-keys.json` (surface `passport` plus the universal token classes). The list errs on holding more.
 */
export const CRITICAL_NAMESPACES: readonly string[] = ['draft', 'prv'];
export const CRITICAL_KEYS_EXACT: readonly string[] = ['draft.consent', 'draft.deletion', 'draft.guardian', 'draft.majority', 'draft.merge', 'draft.export', 'nav.privacy'];
export const CRITICAL_TOKENS: ReadonlySet<string> = new Set([
  // consent
  'consent', 'guardian', 'majority', 'privacy', 'terms', 'gdpr', 'erasure', 'deletion', 'withdraw',
  // financial
  'price', 'pricing', 'invoice', 'refund', 'billing', 'payment', 'pay', 'receipt', 'deposit', 'fee', 'charge', 'balance', 'statement', 'settlement', 'commission', 'tax', 'vat', 'credit', 'topup', 'subscription', 'quote', 'amountdue',
  // clinical
  'diagnosis', 'prescription', 'rx', 'erx', 'dose', 'dosage', 'allergy', 'emergency', 'discharge', 'finding', 'findings', 'laterality', 'medication', 'dispense', 'specimen', 'referral', 'abnormal', 'vitals', 'result', 'results', 'critical',
  // legal
  'legal', 'liability', 'disclaimer', 'licence', 'license', 'compliance',
]);

export function isCriticalKey(key: string): boolean {
  if (CRITICAL_KEYS_EXACT.includes(key)) return true;
  if (CRITICAL_NAMESPACES.includes(key.split('.')[0]!)) return true;
  const parts = key.replace(/([a-z])([A-Z])/g, '$1.$2').toLowerCase().split(/[.\-_:]/);
  return parts.some((p) => CRITICAL_TOKENS.has(p));
}

export type ReviewStatus = 'MACHINE_DRAFT' | 'NEEDS_NATIVE_REVIEW';
/** MACHINE_DRAFT text may be shown for ui and error domains in TEST; NEEDS_NATIVE_REVIEW text is held and never merged into a runtime dictionary. */
export const reviewStatusOf = (key: string): ReviewStatus => (isCriticalKey(key) ? 'NEEDS_NATIVE_REVIEW' : 'MACHINE_DRAFT');
