import {describe,expect,it} from 'vitest';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {BuyMenu,shopKeyAction} from '../ui/BuyMenu';
import {PauseMenu} from '../ui/PauseMenu';
const noop=()=>{};
const pauseProps={title:'x',subtitle:'y',facts:[] as [string,string][],ready:true,overview:null,
 onResume:noop,onResumeLocked:noop,onShop:noop,onRestart:noop,onFinish:noop,onExit:noop,onInspect:noop,onDiagnostics:noop};
describe('rebound shop key',()=>{
 it('closes the shop with the bound key and still pauses on Escape',()=>{
  expect(shopKeyAction('KeyV','KeyV')).toBe('resume');
  expect(shopKeyAction('KeyB','KeyV')).toBeNull();
  expect(shopKeyAction('Escape','KeyV')).toBe('pause');
  expect(shopKeyAction('KeyB','KeyB')).toBe('resume');
 });
 it('labels the shop and pause menu with the bound key instead of a fixed B',()=>{
  const buy=renderToStaticMarkup(h(BuyMenu,{weapon:'rifleA',primary:'rifleA',secondary:'classic',
  onBuy:noop,onClose:noop,shopKey:'KeyV'} as never));
  const pause=renderToStaticMarkup(h(PauseMenu,{...pauseProps,shopKey:'KeyV'} as never));
  for(const html of [buy,pause]){expect(html).toContain('<kbd>V</kbd>');expect(html).not.toContain('<kbd>B</kbd>');}
 });
 it('defaults to B when no binding is passed',()=>{
  const buy=renderToStaticMarkup(h(BuyMenu,{weapon:'rifleA',primary:'rifleA',secondary:'classic',onBuy:noop,onClose:noop} as never));
  expect(buy).toContain('<kbd>B</kbd>');
 });
});
