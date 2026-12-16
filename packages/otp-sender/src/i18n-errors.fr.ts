import type { OtpErrorCode } from './i18n-errors.js';

/**
 * French user-facing OTP error copy (register: vous). Review status: MACHINE_DRAFT (TEST only, hidden behind platform.i18n_fr).
 * Never includes the code. The narrow no-break space precedes ?, ! and ;, and the no-break space precedes a colon.
 */
export const FR: Record<OtpErrorCode, string | ((n: number) => string)> = {
  invalid_phone: 'Saisissez un numéro de mobile valide au format international.',
  phone_rate_limited: 'Trop de codes ont été demandés pour ce numéro. Réessayez dans une heure.',
  ip_rate_limited: 'Trop de demandes depuis votre réseau. Réessayez plus tard.',
  resend_cooldown: 'Veuillez patienter avant de demander un autre code.',
  locked: 'Trop de tentatives erronées. Ce numéro est bloqué pour un court moment.',
  send_failed: 'Nous n’avons pas pu envoyer le code. Veuillez réessayer.',
  expired: 'Ce code a expiré. Demandez-en un nouveau.',
  wrong: (n: number) => (n === 1 ? 'Code incorrect. Il reste 1 tentative.' : `Code incorrect. Il reste ${n} tentatives.`),
  invalid: 'Saisissez le code numérique.',
  no_challenge: 'Demandez d’abord un code.',
  session_invalid: 'Cette session de connexion n’est plus valide. Recommencez.',
  realm_not_allowed: 'La connexion par téléphone n’est pas disponible pour ce type de compte.',
  delivery_gated: 'Les messages réels sont désactivés. Utilisez le canal de test synthétique.',
  already_used: 'Ce code a déjà été utilisé. Demandez-en un nouveau.',
};
