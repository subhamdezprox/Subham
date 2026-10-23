import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

export const FB_PIXEL_ID = '2342293343264919';

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    _fbq?: unknown;
  }
}

/**
 * MetaPixel component
 * Listens for client-side route changes and triggers `PageView` events.
 * The initial page load PageView is handled by the base Meta Pixel script in index.html,
 * so this component skips the first render to avoid duplicate PageView events.
 */
export default function MetaPixel() {
  const location = useLocation();
  const isFirstRender = useRef(true);

  useEffect(() => {
    // Avoid duplicate PageView on initial page load
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    // Trigger PageView on subsequent client-side navigations
    if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
      window.fbq('track', 'PageView');
    }
  }, [location.pathname, location.search]);

  return null;
}
