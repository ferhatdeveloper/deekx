/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_RUSTDESK_ID_SERVER: string;
  readonly VITE_RUSTDESK_PUB_KEY: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
