/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_KIORLY_URL?: string;
  readonly VITE_KIOREX_URL?: string; // legacy fallback
}
