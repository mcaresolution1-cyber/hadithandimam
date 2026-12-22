import { defineCloudflareConfig } from '@opennextjs/cloudflare';
import r2IncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache';

/*
 * Cloudflare Workers build (OpenNext). The ISR and fetch cache (revalidate: 300 on API reads)
 * live in the R2 bucket bound as NEXT_INC_CACHE_R2_BUCKET in wrangler.jsonc. See
 * docs/deployment.md.
 */
export default defineCloudflareConfig({ incrementalCache: r2IncrementalCache });
