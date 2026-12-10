// The one public address: every share link, card footer and "play at" text uses this
// (Vercel per-deploy URLs differ, so never build links from location.origin)
export const SITE_URL = 'https://make-it-say-it-tau.vercel.app';
export const SITE_HOST = SITE_URL.replace(/^https?:\/\//, '');
