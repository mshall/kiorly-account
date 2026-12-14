/**
 * Synthetic / test OTP delivery only (FINAL-GAP-08).
 * Never posts to live SMS/WhatsApp. Codes are held in-memory for tests;
 * toString/JSON never include clear codes (artifact hygiene).
 */

import type { OtpChannel, OtpMessage } from './channels.js';
import { maskPhone } from './core.js';

export class SyntheticOtpChannel implements OtpChannel {
  readonly name = 'synthetic';
  private readonly inbox = new Map<string, string[]>();

  async send(msg: OtpMessage): Promise<void> {
    const list = this.inbox.get(msg.phone) ?? [];
    list.push(msg.code);
    this.inbox.set(msg.phone, list);
  }

  /** Test helper — never call from production logging paths. */
  lastCodeFor(phone: string): string | undefined {
    const list = this.inbox.get(phone);
    return list?.[list.length - 1];
  }

  clear(): void {
    this.inbox.clear();
  }

  /** Safe summary for logs/debug — masked phone only, no OTP. */
  toJSON(): { name: string; deliveries: number } {
    let deliveries = 0;
    for (const list of this.inbox.values()) deliveries += list.length;
    return { name: this.name, deliveries };
  }

  toString(): string {
    const phones = [...this.inbox.keys()].map(maskPhone).join(',');
    return `SyntheticOtpChannel(phones=${phones || 'none'})`;
  }
}

/**
 * Live messaging gate: refuses anything that is not synthetic unless an explicit
 * opt-in is set. Keeps Messaging Hub / real SMS behind a separate go-live flag.
 */
export function assertSyntheticDeliveryOnly(
  channel: OtpChannel,
  opts: { allowLiveMessaging?: boolean } = {},
): void {
  if (opts.allowLiveMessaging) return;
  if (channel.name !== 'synthetic' && channel.name !== 'log') {
    throw new Error('LIVE_MESSAGING_GATED: Keycloak phone OTP uses synthetic/test delivery only until messaging gates open');
  }
}
