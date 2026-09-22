import { useEffect } from 'react';
import seoData from '../seo/seoData.json';

const BASE_URL = seoData.baseUrl;
const DEFAULT_OG_IMAGE = seoData.defaultOgImage;
const SCRIPT_ID = '__page-structured-data__';

type PageMeta = { title: string; description: string };
const PAGES = seoData.pages as Record<string, PageMeta>;

interface PageSEOProps {
  /** Route path, e.g. "/about". Title/description default to seoData.json for this path. */
  path: string;
  title?: string;
  description?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  /** 404 / non-indexable views: emits robots noindex and no canonical. */
  noindex?: boolean;
  structuredData?: object | object[];
}

const setMeta = (attr: 'name' | 'property', key: string, value: string) => {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', value);
};

const setCanonical = (href: string | null) => {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (href === null) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
};

export default function PageSEO({
  path,
  title = PAGES[path]?.title ?? seoData.siteName,
  description = PAGES[path]?.description ?? '',
  ogTitle,
  ogDescription,
  ogImage = DEFAULT_OG_IMAGE,
  noindex = false,
  structuredData,
}: PageSEOProps) {
  const canonicalUrl = `${BASE_URL}${path === '/' ? '/' : path}`;
  const resolvedOgTitle = ogTitle ?? title;
  const resolvedOgDesc = ogDescription ?? description;
  const structuredDataJson = structuredData
    ? JSON.stringify(Array.isArray(structuredData) && structuredData.length === 1 ? structuredData[0] : structuredData)
    : '';

  useEffect(() => {
    document.title = title;

    setMeta('name', 'title', title);
    setMeta('name', 'description', description);
    setMeta('name', 'robots', noindex ? 'noindex, follow' : 'index, follow');
    setCanonical(noindex ? null : canonicalUrl);

    setMeta('property', 'og:type', 'website');
    setMeta('property', 'og:site_name', seoData.siteName);
    setMeta('property', 'og:title', resolvedOgTitle);
    setMeta('property', 'og:description', resolvedOgDesc);
    // A noindex view (404) has no canonical URL of its own, so share the URL actually requested.
    const shareUrl = noindex ? window.location.href : canonicalUrl;
    setMeta('property', 'og:url', shareUrl);
    setMeta('property', 'og:image', ogImage);
    setMeta('property', 'og:image:alt', seoData.defaultOgImageAlt);

    setMeta('name', 'twitter:card', 'summary_large_image');
    setMeta('name', 'twitter:title', resolvedOgTitle);
    setMeta('name', 'twitter:description', resolvedOgDesc);
    setMeta('name', 'twitter:url', shareUrl);
    setMeta('name', 'twitter:image', ogImage);

    // Replaces the build-time (prerendered) script of the same id, so the page never carries two copies.
    document.getElementById(SCRIPT_ID)?.remove();
    if (structuredDataJson) {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.id = SCRIPT_ID;
      script.textContent = structuredDataJson;
      document.head.appendChild(script);
    }
  }, [title, description, canonicalUrl, resolvedOgTitle, resolvedOgDesc, ogImage, noindex, structuredDataJson]);

  return null;
}
