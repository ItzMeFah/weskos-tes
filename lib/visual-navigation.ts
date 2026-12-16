export function previewDestination(href: string): string | null {
  try {
    const url = new URL(href, window.location.href);
    if (url.origin !== window.location.origin || !/^\/(?:$|services\/[^/]+\/?$|insights(?:\/[^/]+)?\/?$|(?:privacy-policy|terms-of-service|cookie-policy|photo-credits)\/?$)/.test(url.pathname)) return null;
    url.searchParams.set("admin-preview", "1");
    url.searchParams.set("visual-edit", "1");
    return `${url.pathname}${url.search}${url.hash}`;
  } catch { return null; }
}
