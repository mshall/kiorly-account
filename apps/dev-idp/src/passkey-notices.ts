import { messageLocale } from '@kiorly/locale';
import type { Account, Accounts } from './accounts.js';
import type { Audit } from './audit.js';
import type { DevInbox, Notifier, NotifyTemplate } from './notify.js';

/**
 * Tells the person on every channel the account has about a change to their passkeys (added, removed, suspended) and writes the audit row.
 * Channels: WhatsApp on the verified phone through the notifier, e-mail on a VERIFIED address (mock e-mail channel, like every other message today).
 * A delivery failure is swallowed: a notice never breaks the action it reports, and bodies and recipients are never logged.
 */
export class PasskeyNotices {
  constructor(private readonly accounts: Accounts, private readonly audit: Audit, private readonly notifier: Notifier, private readonly inbox: DevInbox) {}

  async notify(sub: string, template: Extract<NotifyTemplate, 'passkey_added' | 'passkey_removed' | 'passkey_suspended' | 'totp_first_factor_enabled' | 'totp_first_factor_disabled'>, credentialId: string, extra: Record<string, unknown> = {}): Promise<string[]> {
    const channels: string[] = [];
    const a: Account | undefined = await this.accounts.findBySub(sub);
    if (a) {
      const locale = messageLocale(a);
      if (a.phone) { try { await this.notifier.send(a.phone, template, locale, {}, { credential: credentialId.slice(0, 8) }); channels.push('whatsapp'); } catch { /* swallowed */ } }
      if (a.email && a.email_verified) {
        try {
          await this.inbox.record({ channel: 'email', to: a.email, template: `kx_${template}`, locale, body: `[Kiorly Passport] ${template.replace('_', ' ')}`, data: { purpose: 'security_notice' } });
          channels.push('email');
        } catch { /* swallowed */ }
      }
    }
    await this.audit.record(`${template.replace('_', '.')}.notified`, sub, { channels, ...extra });
    return channels;
  }
}
