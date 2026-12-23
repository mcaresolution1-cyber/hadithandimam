import NextLink from 'next/link';
import type { AnchorHTMLAttributes } from 'react';

/** True for links that leave the app: another origin, mailto/tel, or a file download. */
export function isExternalHref(href: string) {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href);
}

/**
 * Every internal link in the UI kit goes through Next's <Link>, so moving between pages is a
 * client-side transition: the shell, the audio player and scroll state survive. External and
 * in-page (#) links stay plain anchors; external ones open in a new tab.
 */
export function UiLink({
  href,
  prefetch,
  replace,
  scroll,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  prefetch?: boolean;
  replace?: boolean;
  scroll?: boolean;
}) {
  if (isExternalHref(href))
    // eslint-disable-next-line no-restricted-syntax -- external link
    return <a href={href} target="_blank" rel="noopener noreferrer" {...rest} />;
  // In-page anchors, and API routes (sign-in redirects, file downloads) that are not app pages:
  // a document navigation, never prefetched.
  if (href.startsWith('#') || /^\/api\//.test(href))
    // eslint-disable-next-line no-restricted-syntax -- not an app page
    return <a href={href} {...rest} />;
  return <NextLink href={href} prefetch={prefetch} replace={replace} scroll={scroll} {...rest} />;
}
