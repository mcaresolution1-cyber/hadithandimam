/** A cover image's src: full URLs as they are, API paths (/v1/covers/…) through the web's /api. */
export const coverSrc = (url: string | null | undefined): string | null =>
  !url ? null : /^https?:\/\//.test(url) ? url : `/api${url}`;
