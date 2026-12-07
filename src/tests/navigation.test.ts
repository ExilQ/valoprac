import { afterEach, describe, it, expect, vi } from 'vitest';
import { parseRoute } from '../app/navigation';
import { syncRoute } from '../app/useNavigation';
import { useApp } from '../app/store';
import type { SessionData } from '../engine/types';
describe('Production SPA route restoration', () => {
  it('restores the training start screen from a direct training URL', () => { expect(parseRoute('/training.html')).toEqual({ screen: 'training', activeTab: 'training' }); });
  it('restores settings and statistics after refresh', () => {
    expect(parseRoute('/settings.html')).toEqual({ screen: 'menu', activeTab: 'settings' });
    expect(parseRoute('/statistics')).toEqual({ screen: 'menu', activeTab: 'history' });
  });
  it('returns to a usable menu when a result has no in-memory session', () => { expect(parseRoute('/results').screen).toBe('menu'); expect(parseRoute('/unknown').activeTab).toBe('training'); });
});
describe('Results address',()=>{
  const browser=(pathname:string)=>{const location={pathname,search:'',hash:''};
    const replaceState=vi.fn((_state:unknown,_title:string,path:string)=>{location.pathname=path;});
    vi.stubGlobal('window',{location,history:{state:null,replaceState,pushState:vi.fn()},dispatchEvent:vi.fn()});
    vi.stubGlobal('document',{pointerLockElement:null,exitPointerLock:vi.fn()});
    return {location,replaceState};};
  afterEach(()=>{vi.unstubAllGlobals();useApp.setState({result:null,screen:'menu',activeTab:'training'});});
  it('reopens results that are still in memory on Back/Forward',()=>{
    expect(parseRoute('/results.html',true)).toEqual({screen:'results',activeTab:'history'});
    browser('/results.html');useApp.setState({result:{} as SessionData,screen:'training'});
    syncRoute();
    expect(useApp.getState().screen).toBe('results');
  });
  it('shows statistics and its address after a reload, when the result is gone',()=>{
    const page=browser('/results.html');
    syncRoute();
    expect(useApp.getState()).toMatchObject({screen:'menu',activeTab:'history'});
    expect(page.replaceState).toHaveBeenCalledOnce();
    expect(page.location.pathname).toBe('/statistics.html');
  });
});
