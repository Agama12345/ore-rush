/* set at build time (see vite.config.ts / the Windows workflow); "dev" when run locally */
declare const __BUILD__: string;
export const BUILD: string = typeof __BUILD__ === "string" ? __BUILD__ : "dev";
