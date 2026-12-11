/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL del proyecto de Supabase (Settings → API → Project URL). */
  readonly VITE_SUPABASE_URL?: string;
  /** Clave pública «anon» (Settings → API). Es pública: la seguridad la dan las políticas RLS. */
  readonly VITE_SUPABASE_ANON_KEY?: string;
}
interface ImportMeta { readonly env: ImportMetaEnv }
