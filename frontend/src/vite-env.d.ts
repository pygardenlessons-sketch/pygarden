/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Адреса бекенду на сайті, наприклад https://api.pygarden.com. Локально не потрібна. */
  readonly VITE_API_URL?: string;
}
