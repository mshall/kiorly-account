// KFB visual-guide library (interim, until the shared KFB-CORE schema lands; fields follow the programme brief).
// Dependency-free ESM. Used by build.mjs and by the tests. Same file is vendored in kiorly-business-mobile/tools/guides/.
export const LOCALES = ['ar', 'en', 'fr', 'es'];
export const DIR = { ar: 'rtl', en: 'ltr', fr: 'ltr', es: 'ltr' };
export const PARTS = ['outcome', 'start', 'prerequisites', 'steps', 'branches', 'confirmation', 'undo', 'errors', 'related'];
export const ACTION_KINDS = ['open', 'tap', 'type', 'choose', 'toggle', 'confirm'];
export const TOKEN = /\{\{([a-z][a-z0-9-]*):([^}]+)\}\}/g;

/** Review status per locale (programme rule): fr/es are MACHINE_DRAFT; money, legal, consent and identity content also NEEDS_NATIVE_REVIEW. */
export function reviewStatus(guide, locale) {
  const s = [];
  if (locale === 'fr' || locale === 'es') s.push('MACHINE_DRAFT');
  else s.push('AUTHORED_UNREVIEWED');
  if (guide.sensitive) s.push('NEEDS_NATIVE_REVIEW');
  return s;
}

const FALLBACK_NOTE = {
  ar: 'العنوان الإنجليزي كما يظهر في التطبيق', en: 'label not translated in the product', fr: 'libellé anglais, non traduit dans le produit', es: 'etiqueta en inglés, aún sin traducir en el producto',
};

/** Resolve one `surface:key` to the shipped label for a locale. Falls back to English (then Arabic) exactly as the products do, and reports it. */
export function label(lock, locale, ref) {
  const [surface, ...rest] = ref.split(':');
  const key = rest.join(':');
  const row = lock[surface]?.keys?.[key];
  if (!row) throw new Error(`label not in lock: ${ref}`);
  const own = row[locale];
  if (own != null && own !== '') return { text: own, fallback: false };
  const alt = row.en ?? row.ar;
  if (alt == null) throw new Error(`label has no text in any locale: ${ref}`);
  return { text: alt, fallback: true };
}

export function interpolate(lock, locale, text) {
  const out = text.replace(TOKEN, (_m, s, k) => {
    const r = label(lock, locale, `${s}:${k}`);
    return r.fallback ? `**${r.text}** (${FALLBACK_NOTE[locale]})` : `**${r.text}**`;
  });
  return out.replace(/([.!?…])\*\*\./g, '$1**'); // a label that ends with a full stop followed by the sentence's own full stop
}

export function tokensIn(value, acc = new Set()) {
  if (typeof value === 'string') { for (const m of value.matchAll(TOKEN)) acc.add(`${m[1]}:${m[2]}`); }
  else if (Array.isArray(value)) value.forEach((v) => tokensIn(v, acc));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => tokensIn(v, acc));
  return acc;
}

/** Labels a guide's steps point at (`l: 'surface:key'`) plus tokens used in prose. */
export function guideLabelRefs(g) {
  const refs = new Set();
  for (const s of g.steps) if (s.l) refs.add(s.l);
  for (const r of g.start?.breadcrumb ?? []) refs.add(r);
  for (const loc of LOCALES) tokensIn(g[loc], refs);
  return refs;
}

const VERB = {
  en: {
    web: { tap: 'Select', open: 'Open' }, mobile: { tap: 'Tap', open: 'Open' },
    type: (l, st) => `In ${l}, enter ${st}.`, choose: (l, st) => `In ${l}, choose ${st}.`, toggle: (l, st, d) => `${d === 'mobile' ? 'Tap' : 'Select'} ${l} to turn it ${st}.`,
    confirm: (l) => `In the confirmation window, select ${l}.`, tapT: (v, l) => `${v} ${l}.`, openT: (v, l) => `${v} ${l}.`,
  },
  ar: {
    web: { tap: 'اضغط على', open: 'افتح' }, mobile: { tap: 'اضغط على', open: 'افتح' },
    type: (l, st) => `في ${l} اكتب ${st}.`, choose: (l, st) => `في ${l} اختر ${st}.`, toggle: (l, st) => `اضغط على ${l} لتجعله ${st}.`,
    confirm: (l) => `في نافذة التأكيد اضغط على ${l}.`, tapT: (v, l) => `${v} ${l}.`, openT: (v, l) => `${v} ${l}.`,
  },
  fr: {
    web: { tap: 'Sélectionnez', open: 'Ouvrez' }, mobile: { tap: 'Touchez', open: 'Ouvrez' },
    type: (l, st) => `Dans ${l}, saisissez ${st}.`, choose: (l, st) => `Dans ${l}, choisissez ${st}.`, toggle: (l, st, d) => `${d === 'mobile' ? 'Touchez' : 'Sélectionnez'} ${l} pour le mettre sur ${st}.`,
    confirm: (l) => `Dans la fenêtre de confirmation, sélectionnez ${l}.`, tapT: (v, l) => `${v} ${l}.`, openT: (v, l) => `${v} ${l}.`,
  },
  es: {
    web: { tap: 'Seleccione', open: 'Abra' }, mobile: { tap: 'Toque', open: 'Abra' },
    type: (l, st) => `En ${l}, escriba ${st}.`, choose: (l, st) => `En ${l}, elija ${st}.`, toggle: (l, st, d) => `${d === 'mobile' ? 'Toque' : 'Seleccione'} ${l} para dejarlo en ${st}.`,
    confirm: (l) => `En la ventana de confirmación, seleccione ${l}.`, tapT: (v, l) => `${v} ${l}.`, openT: (v, l) => `${v} ${l}.`,
  },
};

const q = (lock, locale, ref) => { const r = label(lock, locale, ref); return r.fallback ? `**${r.text}** (${FALLBACK_NOTE[locale]})` : `**${r.text}**`; };

/** One step, as a single-action sentence in the locale. */
export function stepText(g, lock, locale, s) {
  const v = VERB[locale]; const dev = g.device === 'mobile' ? 'mobile' : 'web';
  const st = s.id && g[locale].st?.[s.id] ? interpolate(lock, locale, g[locale].st[s.id]) : '';
  if (s.k === 'read') return st;
  const l = q(lock, locale, s.l);
  switch (s.k) {
    case 'tap': return v.tapT(v[dev].tap, l);
    case 'open': return v.openT(v[dev].open, l);
    case 'type': return v.type(l, st);
    case 'choose': return v.choose(l, st);
    case 'toggle': return v.toggle(l, st, dev);
    case 'confirm': return v.confirm(l);
    default: throw new Error(`unknown step kind ${s.k}`);
  }
}

/** Steps that apply for a set of true predicates (a step with no `when` always applies; `when` may be `!name`). */
export function applicable(steps, truth) {
  return steps.filter((s) => !s.when || s.when.split('&').every((p) => (p.startsWith('!') ? !truth.has(p.slice(1)) : truth.has(p))));
}

export function predicatesOf(g) {
  const names = new Set();
  for (const s of g.steps) if (s.when) s.when.split('&').forEach((p) => names.add(p.replace(/^!/, '')));
  return [...names];
}

const H = {
  en: ['1. Outcome, who and result', '2. Where to start', '3. Before you begin', '4. Steps', '5. When your screen differs', '6. What you should see', '7. Correct, cancel or reverse', '8. Common problems', '9. Related, FAQ and feedback'],
  ar: ['١. النتيجة ولمن وماذا ستحصل', '٢. من أين تبدأ', '٣. قبل أن تبدأ', '٤. الخطوات', '٥. لو شاشتك مختلفة', '٦. ماذا يجب أن تراه', '٧. التصحيح أو الإلغاء أو التراجع', '٨. مشاكل شائعة', '٩. مواضيع مرتبطة وأسئلة وملاحظات'],
  fr: ['1. Résultat, public et issue', '2. Où commencer', '3. Avant de commencer', '4. Étapes', '5. Si votre écran est différent', '6. Ce que vous devez voir', '7. Corriger, annuler ou revenir en arrière', '8. Problèmes courants', '9. Voir aussi, FAQ et retours'],
  es: ['1. Resultado, a quién va dirigido y qué obtiene', '2. Dónde empezar', '3. Antes de empezar', '4. Pasos', '5. Si su pantalla es diferente', '6. Lo que debe ver', '7. Corregir, cancelar o revertir', '8. Problemas frecuentes', '9. Relacionado, preguntas frecuentes y comentarios'],
};
const T = {
  en: { who: 'Who', result: 'Result', crumb: 'Navigation', shortcut: 'Open directly', mobile: 'On a phone', see: 'What you see', why: 'Likely reason', next: 'Safe next step', verified: 'Last verified', not: 'not', status: 'Content status', fb: 'Feedback', cond: 'If' },
  ar: { who: 'لمن', result: 'النتيجة', crumb: 'المسار', shortcut: 'فتح مباشر', mobile: 'على الموبايل', see: 'ما تراه', why: 'السبب المحتمل', next: 'الخطوة الآمنة التالية', verified: 'آخر مراجعة', not: 'مش', status: 'حالة المحتوى', fb: 'ملاحظاتك', cond: 'لو' },
  fr: { who: 'Pour qui', result: 'Résultat', crumb: 'Chemin', shortcut: 'Ouvrir directement', mobile: 'Sur téléphone', see: 'Ce que vous voyez', why: 'Raison probable', next: 'Prochaine étape sûre', verified: 'Dernière vérification', not: 'non :', status: 'Statut du contenu', fb: 'Retours', cond: 'Si' },
  es: { who: 'Para quién', result: 'Resultado', crumb: 'Ruta', shortcut: 'Abrir directamente', mobile: 'En el teléfono', see: 'Lo que ve', why: 'Motivo probable', next: 'Siguiente paso seguro', verified: 'Última verificación', not: 'no:', status: 'Estado del contenido', fb: 'Comentarios', cond: 'Si' },
};

/** Render one guide in one locale as Markdown (the full variant: every predicate true; steps numbered gaplessly). */
export function renderGuide(g, lock, locale) {
  const x = g[locale]; const t = T[locale]; const h = H[locale];
  const I = (s) => interpolate(lock, locale, s);
  const L = [];
  L.push(`---`, `guideId: ${g.id}`, `locale: ${locale}`, `dir: ${DIR[locale]}`, `product: ${g.product}`, `area: ${g.area}`, `device: ${g.device}`, `riskTier: ${g.riskTier}`,
    `status: [${reviewStatus(g, locale).join(', ')}]`, `sourceVersion: ${g.sourceVersion}`, `lastVerifiedResult: ${g.lastVerifiedResult}`, `---`, '');
  L.push(`# ${x.title}`, '');
  L.push(`## ${h[0]}`, '', `- **${t.who}:** ${I(x.who)}`, `- **${t.result}:** ${I(x.result)}`, '', I(x.outcome), '');
  L.push(`## ${h[1]}`, '', `- **${t.crumb}:** ${g.start.breadcrumb.map((r) => q(lock, locale, r)).join(' › ')}${x.start?.crumbExtra ? ' › ' + I(x.start.crumbExtra) : ''}`);
  if (g.start.deepLink) L.push(`- **${t.shortcut}:** \`${g.start.deepLink}\``);
  L.push(`- **${t.mobile}:** ${I(x.mobile)}`, '');
  L.push(`## ${h[2]}`, '', ...x.prerequisites.map((p) => `- ${I(p)}`), '');
  L.push(`## ${h[3]}`, '');
  const full = new Set(predicatesOf(g)); let n = 0;
  for (const s of applicable(g.steps, full)) { n += 1; const w = s.when ? ` _(${t.cond} ${s.when.split('&').map((p) => (p.startsWith('!') ? `${t.not} ` : '') + I(x.when[p.replace(/^!/, '')])).join(' + ')})_` : ''; L.push(`${n}. ${stepText(g, lock, locale, s)}${w}`); }
  L.push('');
  L.push(`## ${h[4]}`, '', ...x.branches.map((b) => `- **${I(b.cond)}** ${I(b.text)}`), '');
  L.push(`## ${h[5]}`, '', I(x.confirmation), '');
  L.push(`## ${h[6]}`, '', ...x.undo.map((u) => `- ${I(u)}`), '');
  L.push(`## ${h[7]}`, '');
  for (const e of x.errors) L.push(`- **${t.see}:** ${I(e[0])}`, `  - **${t.why}:** ${I(e[1])}`, `  - **${t.next}:** ${I(e[2])}`);
  L.push('');
  L.push(`## ${h[8]}`, '', ...x.related.map((r) => `- ${I(r)}`), '', ...x.faq.flatMap((f) => [`**${I(f[0])}**`, '', I(f[1]), '']));
  L.push(`**${t.verified}:** ${g.sourceVersion} (${g.lastVerifiedResult})  `, `**${t.status}:** ${reviewStatus(g, locale).join(', ')}  `, `**${t.fb}:** ${I(x.feedback)}`, '');
  return L.join('\n');
}

/** Static validation. Returns a list of problems (empty = valid). */
export function validateGuide(g, lock) {
  const bad = [];
  const need = (c, m) => { if (!c) bad.push(`${g.id}: ${m}`); };
  for (const f of ['id', 'area', 'product', 'surface', 'device', 'riskTier', 'sourceVersion', 'lastVerifiedResult', 'contentOwner', 'permission', 'start', 'steps']) need(g[f] != null, `missing ${f}`);
  need(g.steps?.length > 0, 'no steps');
  const ids = new Set();
  for (const s of g.steps ?? []) {
    need(s.id && !ids.has(s.id), `step id missing or duplicate (${s.id})`); ids.add(s.id);
    need([...ACTION_KINDS, 'read'].includes(s.k), `bad kind ${s.k}`);
    if (s.k !== 'read') need(s.l, `step ${s.id} needs a label`);
    if (s.l) { try { label(lock, 'en', s.l); } catch (e) { bad.push(`${g.id}/${s.id}: ${e.message}`); } }
  }
  const preds = new Set(predicatesOf(g));
  for (const loc of LOCALES) {
    const x = g[loc]; need(x, `missing locale ${loc}`); if (!x) continue;
    for (const f of ['title', 'who', 'result', 'outcome', 'mobile', 'confirmation', 'feedback']) need(typeof x[f] === 'string' && x[f].length > 3, `${loc}.${f} missing`);
    for (const f of ['prerequisites', 'branches', 'undo', 'errors', 'related']) need(Array.isArray(x[f]) && x[f].length > 0, `${loc}.${f} missing`);
    need(Array.isArray(x.faq), `${loc}.faq missing`);
    for (const e of x.errors ?? []) need(Array.isArray(e) && e.length === 3 && e.every((p) => p && p.length > 2), `${loc}.errors needs see/why/next`);
    for (const s of g.steps) if (['type', 'choose', 'toggle', 'read'].includes(s.k)) need(x.st?.[s.id], `${loc}.st.${s.id} missing`);
    for (const b of x.branches ?? []) need(b.cond && b.text, `${loc} branch incomplete`);
    for (const p of preds) need(x.when?.[p], `${loc}.when.${p}`);
    const lens = g[loc].branches?.length;
    need(lens === g.en.branches.length, `${loc} branches count differs from en`);
    need(x.errors?.length === g.en.errors.length, `${loc} errors count differs from en`);
    need(x.prerequisites?.length === g.en.prerequisites.length, `${loc} prerequisites count differs from en`);
    try { renderGuide({ ...g }, lock, loc); } catch (e) { bad.push(`${g.id}/${loc}: ${e.message}`); }
  }
  return bad;
}

/** Matrix rows (KFB-CORE field list). One row per actionable step. */
export function matrixRows(g, loc = LOCALES) {
  return g.steps.filter((s) => ACTION_KINDS.includes(s.k)).map((s) => ({
    product: g.product, module: g.module, featureId: s.feature ?? g.featureId, taskId: g.id, route: g.start.route ?? g.start.deepLink, actionType: s.k,
    preconditions: g.en.prerequisites, persona: g.persona, permissionPredicate: g.permission, plan: g.plan ?? 'any', orgBranchConstraints: g.orgBranch ?? 'none',
    gates: g.gates ?? [], device: g.device, locale: loc, riskTier: g.riskTier, guideId: g.id, stepId: s.id, deepLink: g.start.deepLink ?? null,
    screenshotIds: s.shot ? [s.shot] : (g.shots ?? []), contentOwner: g.contentOwner, sourceVersion: g.sourceVersion, lastVerifiedResult: g.lastVerifiedResult, labelRef: s.l ?? null,
  }));
}
