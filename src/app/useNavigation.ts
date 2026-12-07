import { useEffect } from 'react';
import { TAB_PATHS, navigate, parseRoute } from './navigation';
import { useApp } from './store';
/** Shows the screen for the current address, on load and on Back/Forward. */
export function syncRoute() {
  if (document.pointerLockElement) document.exitPointerLock();
  const route = parseRoute(window.location.pathname, useApp.getState().result !== null);
  useApp.setState({ ...route, locked: false, paused: true });
  // Keep the address in step with what is shown.
  if (route.screen === 'menu' && /^\/results(\.html)?\/?$/.test(window.location.pathname)) navigate(TAB_PATHS.history, true);
}
export function useNavigation() {
  useEffect(() => {
    syncRoute();
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, []);
}
