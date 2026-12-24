/** Raw markdown of every account guide (`Docs/guides/account/**\/*.md`), injected at build time by apps/dev-idp/src/guides-source.ts (esbuild and vitest). */
declare module 'virtual:kiorly-account-guides' {
  const texts: string[];
  export default texts;
}
