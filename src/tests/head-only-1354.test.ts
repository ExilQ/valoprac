import {beforeEach,describe,expect,it,vi} from 'vitest';

// 13.54: headshot-only lasts for one training. Before, the choice (or a stray round on the range console's
// button) was saved, so later trainings ignored body shots from guns while the knife still killed.
const items:Record<string,string>={};
vi.stubGlobal('localStorage',{getItem:(k:string)=>items[k]??null,setItem:(k:string,v:string)=>{items[k]=String(v);},removeItem:(k:string)=>{delete items[k];}});
const {useApp}=await import('../app/store');
const {SETTINGS_KEY}=await import('../config/settings');
const {SYNCED_FIELDS}=await import('../app/sync/entries');
const app=()=>useApp.getState(),rule=()=>app().settings.eliminationRule,saved=()=>JSON.parse(items[SETTINGS_KEY]).eliminationRule;

describe('13.54 headshot-only lasts for one training',()=>{
 beforeEach(()=>{app().menu();app().setMode('free');app().updateSettings({practiceMap:'range',eliminationRule:'damage'});});
 it('keeps a rule chosen before the start through that training, then returns to damage',()=>{
  app().updateSettings({eliminationRule:'head'});app().start();expect(rule()).toBe('head');
  app().menu();expect(rule()).toBe('damage');expect(saved()).toBe('damage');
 });
 it('forgets a rule turned on during the training, as the range console does, on every way out',()=>{
  for(const leave of [()=>app().menu(),()=>app().setTab('maps'),()=>useApp.setState({screen:'results'})]){
   app().start();app().updateSettings({eliminationRule:'head'});expect(rule()).toBe('head');
   leave();expect(rule()).toBe('damage');expect(saved()).toBe('damage');app().menu();}
 });
 it('leaves the other rules alone',()=>{
  app().updateSettings({eliminationRule:'any'});app().start();app().menu();expect(rule()).toBe('any');expect(saved()).toBe('any');
 });
 it('keeps the skill test on headshots and returns to damage after it, even from a headshot-only choice',()=>{
  app().updateSettings({eliminationRule:'head'});app().startSkillTest(true);expect(rule()).toBe('head');
  app().menu();expect(rule()).toBe('damage');expect(saved()).toBe('damage');
 });
 it('returns to damage after a training that borrowed the damage rule',()=>{
  app().updateSettings({eliminationRule:'head'});app().startClutch('haven',2);expect(rule()).toBe('damage');
  app().menu();expect(rule()).toBe('damage');expect(saved()).toBe('damage');
 });
 it('does not carry the rule to other devices',()=>{expect(SYNCED_FIELDS).not.toContain('eliminationRule');});
});
