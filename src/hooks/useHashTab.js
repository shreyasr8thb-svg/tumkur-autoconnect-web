import { useState, useEffect, useCallback } from 'react';

/**
 * Clean tab state manager with browser history / Android back support
 * and zero `#hash` pollution in the address bar.
 */
export function useHashTab(defaultTab = 'home') {
  const [tab, setTabState] = useState(() => {
    if (typeof window === 'undefined') return defaultTab;
    const initialHash = window.location.hash.replace('#', '');
    if (window.location.hash) {
      try {
        window.history.replaceState({ tab: initialHash || defaultTab }, '', window.location.pathname + window.location.search);
      } catch {
        // ignore history error
      }
    }
    return initialHash || defaultTab;
  });

  const setTab = useCallback((newTab) => {
    setTabState((prev) => {
      if (newTab !== prev && typeof window !== 'undefined') {
        try {
          window.history.pushState({ tab: newTab }, '', window.location.pathname + window.location.search);
        } catch {
          // ignore history error
        }
      }
      return newTab;
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handlePopState = (e) => {
      setTabState(e.state?.tab || defaultTab);
      if (window.location.hash) {
        try {
          window.history.replaceState({ tab: e.state?.tab || defaultTab }, '', window.location.pathname + window.location.search);
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [defaultTab]);

  return [tab, setTab];
}
