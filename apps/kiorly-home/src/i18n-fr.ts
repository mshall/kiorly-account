import type { Dict } from './i18n';

// Kiorly Home, French (register: vous). Review status: MACHINE_DRAFT (TEST only; hidden behind platform.i18n_fr, default OFF).
// Product names are not translated. Apostrophes are typographic and the narrow no-break space precedes ; ? ! (the no-break space precedes :).
export const fr: Dict = {
  appName: 'Kiorly', skip: 'Aller au contenu', language: 'Français', theme: 'Thème', themeLight: 'Clair', themeDark: 'Sombre', themeAuto: 'Système',
  tagline: 'Une seule connexion pour tous les lieux de travail Kiorly', langToggle: 'Langue',
  signInTitle: 'Se connecter', signInLede: 'Sélectionnez le produit dans lequel travaille votre équipe', productChooser: 'Lieu de travail', switchNote: 'Changer d’espace de travail : choisissez le produit que vous souhaitez ouvrir.',
  nurseHint: 'Les infirmiers, les aides-soignants et les régulateurs se connectent avec leur compte Kiorly Clinic ; vous arrivez directement sur les visites à domicile du jour.',
  method: 'Méthode de connexion', methodPassport: 'Kiorly Passport', methodPassword: 'Mot de passe',
  signInBtn: 'Se connecter avec Kiorly Passport', passportHint: 'Utilise votre numéro de mobile vérifié. Votre propriétaire le relie à votre compte de personnel.',
  email: 'E-mail', password: 'Mot de passe', org: 'Établissement du laboratoire (facultatif)', orgHint: 'uniquement si votre e-mail est utilisé dans plusieurs laboratoires', submit: 'Se connecter', submitting: 'Connexion en cours…',
  invalid: 'E-mail ou mot de passe incorrect', invalidLab: 'E-mail ou mot de passe incorrect', rateLimited: 'Trop de tentatives. Patientez une minute, puis réessayez.', network: 'Impossible de joindre le serveur. Vérifiez votre connexion.',
  notAllowed: 'Cette connexion n’est pas disponible ici. Utilisez la page de connexion du produit.', passwordDisabled: (p: string) => `${p} se connecte uniquement avec Kiorly Passport. Utilisez le bouton Passport.`, serverError: 'Un problème est survenu. Veuillez réessayer.',
  patientNote: 'Vous cherchez la prise de rendez-vous des patients ? Elle reste sur Kiorly.', patientLink: 'Aller sur Kiorly', newHere: 'Nouveau sur ce produit ?', createWorkspace: (p: string) => `Créer un espace de travail ${p}`,
  callbackWorking: 'Connexion en cours…', callbackFailed: 'Nous n’avons pas pu terminer la connexion.', tryAgain: 'Réessayer',
  hintTitle: (p: string) => `Votre compte a un espace de travail ${p}`, hintLede: (chosen: string, p: string) => `Vous avez choisi ${chosen}, mais ce compte appartient à ${p}. Vous pouvez ouvrir l’un ou l’autre.`, hintOpen: (p: string) => `Ouvrir ${p}`, hintContinue: (p: string) => `Continuer vers ${p}`,
  editionOf: 'Édition de Kiorly Clinic',
  opening: (p: string) => `Ouverture de ${p}…`, openingFallback: 'Rien ne se passe ?', openNow: 'Ouvrir maintenant',
  signedInAs: (n: string) => `Connecté sous le nom ${n}`, signOut: 'Se déconnecter', signingOut: 'Déconnexion en cours…',
  product: { clinic: 'Kiorly Clinic', nurse: 'Kiorly Nurse', pharmacy: 'Kiorly Pharmacy', lab: 'Kiorly Lab', radiology: 'Kiorly Radiology', dental: 'Kiorly Dental' },
  short: { clinic: 'Kiorly Clinic', nurse: 'Kiorly Nurse', pharmacy: 'Kiorly Pharmacy', lab: 'Kiorly Lab', radiology: 'Kiorly Radiology', dental: 'Kiorly Dental' },
  tile: { clinic: 'Clinique', nurse: 'Soins infirmiers', pharmacy: 'Pharmacie', lab: 'Laboratoire', radiology: 'Radiologie', dental: 'Dentaire' },
  passportOnlyHint: 'Ce produit vous connecte avec Kiorly Passport.',
  paneHeadline: 'Une seule connexion pour tout votre lieu de travail', paneSub: 'Ouvrez le produit dans lequel travaille votre équipe, avec un seul compte sécurisé.',
  hl: { clinic: 'Rendez-vous, dossiers et facturation', nurse: 'Visites à domicile et soins sur le terrain', pharmacy: 'Délivrance, stock et ventes', lab: 'Demandes, résultats et comptes rendus', radiology: 'Réservations, imagerie et comptes rendus', dental: 'Schémas, plans de traitement et facturation' },
  paneTrust: 'Connexion sécurisée avec Kiorly Passport', byKiorly: 'par Kiorly',
};
