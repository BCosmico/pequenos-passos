// Set at build time by astro.config.mjs from the validated PUBLIC_ADSENSE_* settings.
// Both are filled or both are ''. Page code reads these instead of import.meta.env.
declare const __ADS_CLIENT__: string;
declare const __ADS_SLOT__: string;
