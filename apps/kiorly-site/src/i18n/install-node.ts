/**
 * Build and test side: loads the catalogue and installs the French and Spanish dictionaries for `t()`. Imported by render.ts only (never by a browser bundle).
 * Held entries (tier T3: pricing, legal and consent wording awaiting a native and a domain reviewer) are NOT installed: the page shows the approved English source.
 */
import catalogJson from './catalog.json';
import { installDictionaries, type Dict } from './t';

export interface CatalogEntry { en: string; fr: string; es: string; /** tier T3: held until native and domain review */ held?: boolean; /** source modules (file names) the English text comes from */ src?: string[] }
export const CATALOG = catalogJson as unknown as Record<string, CatalogEntry>;

export function dictionaryFor(lang: 'fr' | 'es', filter?: (e: CatalogEntry) => boolean): Dict {
  const d: Dict = {};
  for (const [h, e] of Object.entries(CATALOG)) if (!e.held && e[lang] && (!filter || filter(e))) d[h] = e[lang];
  return d;
}
installDictionaries({ fr: dictionaryFor('fr'), es: dictionaryFor('es'), held: new Set(Object.entries(CATALOG).filter(([, e]) => e.held).map(([h]) => h)) });
