'use client';

import { useEffect } from 'react';

// Use full document navigation for public pages. On a history-cache restore,
// keep the frozen document hidden until the Gateway has verified it again.
export function Navigation() {
  useEffect(() => {
    const root = document.documentElement;
    const hide = (event: PageTransitionEvent) => {
      if (event.persisted) root.style.visibility = 'hidden';
    };
    const show = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    const start = (event: Event) => {
      if (!event.defaultPrevented) root.dataset.loading = 'true';
    };
    const navigate = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      if (link && link.origin === location.origin && !event.defaultPrevented && !event.ctrlKey &&
        !event.metaKey && !event.shiftKey && !event.altKey && event.button === 0 &&
        (link.pathname !== location.pathname || link.search !== location.search)) start(event);
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    window.addEventListener('click', navigate);
    window.addEventListener('submit', start);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
      window.removeEventListener('click', navigate);
      window.removeEventListener('submit', start);
    };
  }, []);
  return <div className="progress" role="status"><span className="sr-only">Đang tải trang…</span></div>;
}
