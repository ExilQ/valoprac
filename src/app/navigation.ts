import type { Screen } from './store';
export const TAB_PATHS = { training: '/', coach:'/coach.html', versus:'/versus.html', maps:'/maps.html', settings: '/settings.html', history: '/statistics.html', weapons:'/weapons.html',aim:'/aim.html',tools:'/tools.html' } as const;
/** The results page exists only while its session is in memory (after a
 * reload it is not); without it the saved record is under statistics. */
export function parseRoute(pathname: string, hasResult = false): { screen: Screen; activeTab: keyof typeof TAB_PATHS } {
  const path = pathname.replace(/\/+$/, '').replace(/\.html$/, '') || '/';
  if (path === '/results') return hasResult ? { screen: 'results', activeTab: 'history' } : { screen: 'menu', activeTab: 'history' };
  if (path === '/training') return { screen: 'training', activeTab: 'training' };
  if (path === '/coach') return { screen: 'menu', activeTab: 'coach' };
  if (path === '/versus') return { screen: 'menu', activeTab: 'versus' };
  if (path === '/maps') return { screen: 'menu', activeTab: 'maps' };
  if (path === '/tools') return { screen: 'menu', activeTab: 'tools' };
  if (path === '/aim') return { screen: 'menu', activeTab: 'aim' };
  if (path === '/settings') return { screen: 'menu', activeTab: 'settings' };
  if (path === '/statistics') return { screen: 'menu', activeTab: 'history' };
  if (path === '/weapons') return { screen: 'menu', activeTab: 'weapons' };
  return { screen: 'menu', activeTab: 'training' };
}
export const LOCATION_CHANGED = 'valoprac:location-change';

export function navigate(path: string, replace = false) {
  if (typeof window === 'undefined') return;
  const {pathname, search, hash} = window.location;
  if (pathname + search + hash === path) return;
  try {
    if (replace) window.history.replaceState(window.history.state, '', path);
    else window.history.pushState(null, '', path);
  } catch {
    return;
  }
  window.dispatchEvent(new Event(LOCATION_CHANGED));
}

/** Preserve browser link behaviors for modified, auxiliary and external clicks. */
export function shouldNavigateLocally(event:{button:number;metaKey:boolean;ctrlKey:boolean;shiftKey:boolean;altKey:boolean;defaultPrevented:boolean}){
 return event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey&&!event.defaultPrevented;
}
