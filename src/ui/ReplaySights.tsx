import {Crosshair} from '../components/Crosshair';
import {ScopeOverlay} from '../components/ScopeOverlay';
import {OpticOverlay} from '../components/OpticOverlay';
import {hasCombatOptic} from '../config/gunplay';
import {ALL_WEAPONS} from '../config/weapons';
import type {Settings,WeaponId} from '../engine/types';

/** The crosshair or scope over a first-person replay picture. */
export function ReplaySights({weapon,ads,amount,zoom,state,settings}:{weapon:WeaponId;ads:boolean;amount:number;zoom:number;state?:string;settings:Settings}){
 const operator=weapon==='operator',gun=!operator&&weapon!=='knife'?ALL_WEAPONS[weapon]:null,optic=!!gun&&(!!gun.alt?.scope||hasCombatOptic(weapon));
 return <>
  {operator&&<ScopeOverlay amount={amount} zoom={zoom} state={state} zoomBinding={settings.operatorZoomBinding}/>}
  {gun&&(gun.alt?.scope?<ScopeOverlay amount={amount} zoom={gun.adsZoom} fixed={{name:gun.name,zoom:gun.adsZoom}}/>
    :hasCombatOptic(weapon)&&<OpticOverlay amount={amount} name={gun.name} zoom={gun.adsZoom}/>)}
  {(amount<.1||!operator&&!optic)&&<Crosshair settings={settings} ads={ads} weapon={weapon}/>}
 </>;
}
