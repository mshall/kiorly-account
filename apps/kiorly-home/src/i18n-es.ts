import type { Dict } from './i18n';

// Kiorly Home, Spanish (register: usted). Review status: MACHINE_DRAFT (TEST only; hidden behind platform.i18n_es, default OFF).
// Product names are not translated.
export const es: Dict = {
  appName: 'Kiorly', skip: 'Ir al contenido', language: 'Español', theme: 'Tema', themeLight: 'Claro', themeDark: 'Oscuro', themeAuto: 'Sistema',
  tagline: 'Un solo inicio de sesión para todos los lugares de trabajo de Kiorly', langToggle: 'Idioma',
  signInTitle: 'Iniciar sesión', signInLede: 'Seleccione el producto en el que trabaja su equipo', productChooser: 'Lugar de trabajo', switchNote: 'Cambiar de espacio de trabajo: elija el producto que desea abrir.',
  nurseHint: 'Los enfermeros, los auxiliares y los coordinadores inician sesión con su cuenta de Kiorly Clinic; llegará directamente a las visitas a domicilio de hoy.',
  method: 'Método de inicio de sesión', methodPassport: 'Kiorly Passport', methodPassword: 'Contraseña',
  signInBtn: 'Iniciar sesión con Kiorly Passport', passportHint: 'Usa su número de móvil verificado. Su propietario lo vincula a su cuenta de personal.',
  email: 'Correo electrónico', password: 'Contraseña', org: 'Establecimiento del laboratorio (opcional)', orgHint: 'solo si su correo electrónico se usa en varios laboratorios', submit: 'Iniciar sesión', submitting: 'Iniciando sesión…',
  invalid: 'Correo electrónico o contraseña incorrectos', invalidLab: 'Correo electrónico o contraseña incorrectos', rateLimited: 'Demasiados intentos. Espere un minuto e inténtelo de nuevo.', network: 'No se pudo conectar con el servidor. Compruebe su conexión.',
  notAllowed: 'Este inicio de sesión no está disponible desde aquí. Use la página de inicio de sesión del propio producto.', passwordDisabled: (p: string) => `${p} solo inicia sesión con Kiorly Passport. Use el botón de Passport.`, serverError: 'Algo salió mal. Inténtelo de nuevo.',
  patientNote: '¿Busca la reserva de citas para pacientes? Eso sigue en Kiorly.', patientLink: 'Ir a Kiorly', newHere: '¿Es nuevo en este producto?', createWorkspace: (p: string) => `Crear un espacio de trabajo de ${p}`,
  callbackWorking: 'Iniciando su sesión…', callbackFailed: 'No pudimos completar el inicio de sesión.', tryAgain: 'Intentar de nuevo',
  hintTitle: (p: string) => `Su cuenta tiene un espacio de trabajo de ${p}`, hintLede: (chosen: string, p: string) => `Eligió ${chosen}, pero esta cuenta pertenece a ${p}. Puede abrir cualquiera de los dos.`, hintOpen: (p: string) => `Abrir ${p}`, hintContinue: (p: string) => `Continuar a ${p}`,
  editionOf: 'Edición de Kiorly Clinic',
  opening: (p: string) => `Abriendo ${p}…`, openingFallback: '¿No pasa nada?', openNow: 'Abrir ahora',
  signedInAs: (n: string) => `Sesión iniciada como ${n}`, signOut: 'Cerrar sesión', signingOut: 'Cerrando su sesión…',
  product: { clinic: 'Kiorly Clinic', nurse: 'Kiorly Nurse', pharmacy: 'Kiorly Pharmacy', lab: 'Kiorly Lab', radiology: 'Kiorly Radiology', dental: 'Kiorly Dental' },
  short: { clinic: 'Kiorly Clinic', nurse: 'Kiorly Nurse', pharmacy: 'Kiorly Pharmacy', lab: 'Kiorly Lab', radiology: 'Kiorly Radiology', dental: 'Kiorly Dental' },
  tile: { clinic: 'Clínica', nurse: 'Enfermería', pharmacy: 'Farmacia', lab: 'Laboratorio', radiology: 'Radiología', dental: 'Dental' },
  passportOnlyHint: 'Este producto inicia su sesión con Kiorly Passport.',
  paneHeadline: 'Un solo inicio de sesión para todo su lugar de trabajo', paneSub: 'Abra el producto en el que trabaja su equipo con una sola cuenta segura.',
  hl: { clinic: 'Citas, historias clínicas y facturación', nurse: 'Visitas a domicilio y atención en campo', pharmacy: 'Dispensación, existencias y ventas', lab: 'Órdenes, resultados e informes', radiology: 'Reservas, imágenes e informes', dental: 'Odontogramas, planes de tratamiento y facturación' },
  paneTrust: 'Inicio de sesión seguro con Kiorly Passport', byKiorly: 'de Kiorly',
};
