import { sql, type SQL } from 'drizzle-orm';
import { policyFromEnv } from '@hl/shared';

/**
 * The public catalogue: published books whose source is cleared, and, for non-commercial
 * licences, only while ALLOW_NONCOMMERCIAL_SOURCES is on. `b` and `s` are the books and sources
 * aliases in the calling query.
 */
export function visibleBook(env: Record<string, string | undefined> = process.env): SQL {
  const { allowNonCommercial } = policyFromEnv(env);
  return sql`(b.status = 'published' and s.permission_status = 'cleared'
    and nullif(trim(coalesce(b.license, s.license)), '') is not null
    and (s.commercial_ok or ${allowNonCommercial}))`;
}
