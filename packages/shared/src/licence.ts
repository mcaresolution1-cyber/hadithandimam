/** Licence rules shared by the API, workers and admin (spec §5, §6). */
export type PermissionStatus = 'cleared' | 'pending' | 'denied';

export interface LicensedSource {
  license: string | null;
  permissionStatus: PermissionStatus;
  commercialOk: boolean;
}

export interface PublishPolicy {
  /** ALLOW_NONCOMMERCIAL_SOURCES: true only while the app is free and non-profit. */
  allowNonCommercial: boolean;
}

export type PublishDecision = { ok: true } | { ok: false; reason: string };

/**
 * Whether content from this source may be published.
 * The database enforces cleared + licence (books_publish_gate); this adds the
 * non-commercial rule, which depends on deployment config.
 */
export function canPublish(source: LicensedSource | null, policy: PublishPolicy): PublishDecision {
  if (!source) return { ok: false, reason: 'no source record' };
  if (source.permissionStatus !== 'cleared')
    return { ok: false, reason: `permission ${source.permissionStatus}` };
  if (!source.license?.trim()) return { ok: false, reason: 'no licence recorded' };
  if (!source.commercialOk && !policy.allowNonCommercial)
    return { ok: false, reason: 'non-commercial licence and ALLOW_NONCOMMERCIAL_SOURCES is off' };
  return { ok: true };
}

export function policyFromEnv(
  env: Record<string, string | undefined> = process.env,
): PublishPolicy {
  return {
    allowNonCommercial: (env.ALLOW_NONCOMMERCIAL_SOURCES ?? 'false').toLowerCase() === 'true',
  };
}
