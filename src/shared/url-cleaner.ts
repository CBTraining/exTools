/**
 * Local URL tracker-parameter stripper.
 * Removes common analytics, click-ID, and referral parameters while preserving
 * all functional query parameters (search queries, video IDs, timestamps, etc.).
 */

const TRACKING_PREFIXES = [
  'utm_',
  'ga_',
  'hsa_',
  'pk_',
  'mtm_',
  'matomo_',
  'mc_',
  'oly_',
  'pd_rd_',
  'pf_rd_',
  'stm_',
  'vero_',
  'wicked',
  '_hs',
  '_ga',
  '_gl',
  'ns_',
  'at_',
];

const EXACT_TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'dclid',
  'msclkid',
  'yclid',
  'twclid',
  'ttclid',
  'li_fat_id',
  'epik',
  'igshid',
  'igsh',
  'si',
  's_cid',
  'mkt_tok',
  'rb_clickid',
  'ref_src',
  'ref_url',
  'spm',
  'scm',
  'scid',
  'hsctatracking',
  'trk',
  'trkcampaign',
  'trackingid',
  'share_id',
  'share_source',
  'sender_device',
  'sender_web_id',
  'is_from_webapp',
  'web_id',
  'rdid',
  'share_url',
  'mibextid',
  'fb_action_ids',
  'fb_action_types',
  'fb_source',
  'fb_ref',
  '_kx',
  'icid',
  'irclickid',
  'irgwc',
  'guccounter',
  'guce_referrer',
  'guce_referrer_sig',
  'ncid',
  'cmpid',
  'cvid',
]);

const YOUTUBE_TRACKING_PARAMS = new Set(['pp', 'feature', 'kw']);
const TWITTER_TRACKING_PARAMS = new Set(['s', 't']);
const REDDIT_TRACKING_PARAMS = new Set(['rdt', 'context']);
const AMAZON_TRACKING_PARAMS = new Set([
  'ref',
  'ref_',
  'tag',
  'qid',
  'sr',
  'dib',
  'dib_tag',
  'crid',
  'sprefix',
  'keywords',
  'psc',
  'linkcode',
  'camp',
  'creative',
  'creativeasin',
  'ascsubtag',
  'content-id',
  'hvadid',
  'hvdev',
  'hvlocphy',
  'hvnetw',
  'hvqmt',
  'hvtargid',
  'hydadcr',
]);

export interface CleanedUrlResult {
  cleanUrl: string;
  removedCount: number;
  removedParams: string[];
  changed: boolean;
}

function isAmazonHost(host: string): boolean {
  return /(^|\.)amazon\.[a-z.]{2,}$/i.test(host);
}

function isYouTubeHost(host: string): boolean {
  return /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(host);
}

function isTwitterHost(host: string): boolean {
  return /(^|\.)(x\.com|twitter\.com)$/i.test(host);
}

function isRedditHost(host: string): boolean {
  return /(^|\.)reddit\.com$/i.test(host);
}

function shouldStripParam(key: string, host: string): boolean {
  const lower = key.toLowerCase();
  if (EXACT_TRACKING_PARAMS.has(lower)) return true;
  for (const prefix of TRACKING_PREFIXES) {
    if (lower.startsWith(prefix)) return true;
  }
  if (isYouTubeHost(host) && YOUTUBE_TRACKING_PARAMS.has(lower)) return true;
  if (isTwitterHost(host) && TWITTER_TRACKING_PARAMS.has(lower)) return true;
  if (isRedditHost(host) && REDDIT_TRACKING_PARAMS.has(lower)) return true;
  if (isAmazonHost(host) && AMAZON_TRACKING_PARAMS.has(lower)) return true;
  return false;
}

export function cleanTrackingUrl(rawUrl: string): CleanedUrlResult {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      cleanUrl: rawUrl,
      removedCount: 0,
      removedParams: [],
      changed: false,
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      cleanUrl: rawUrl,
      removedCount: 0,
      removedParams: [],
      changed: false,
    };
  }

  const host = parsed.hostname.toLowerCase();
  const removedParams: string[] = [];

  // Strip Amazon /ref=... path segment on product/store pages
  if (isAmazonHost(host) && /\/ref=[^/]+/i.test(parsed.pathname)) {
    parsed.pathname = parsed.pathname.replace(/\/ref=[^/]+.*$/i, '');
    removedParams.push('ref');
  }

  const keysToDelete: string[] = [];
  for (const [key] of parsed.searchParams.entries()) {
    if (shouldStripParam(key, host)) {
      keysToDelete.push(key);
    }
  }

  const seenDeleted = new Set<string>();
  for (const key of keysToDelete) {
    if (!seenDeleted.has(key)) {
      seenDeleted.add(key);
      parsed.searchParams.delete(key);
      removedParams.push(key);
    }
  }

  const cleanUrl = parsed.toString();
  return {
    cleanUrl,
    removedCount: removedParams.length,
    removedParams,
    changed: removedParams.length > 0 && cleanUrl !== rawUrl,
  };
}
