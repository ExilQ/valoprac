import {describe,expect,it} from 'vitest';
import {Mesh,MeshStandardMaterial} from 'three';
import {KNIFE_SKIN_IDS} from '../config/weapons';
import {characterPartSourceGeometry} from '../engine/rendering/CharacterGeometry';
import {defenderWeaponGeometry} from '../engine/rendering/DefenderWeaponGeometry';
import {createKnifeView} from '../engine/rendering/KnifeView';
import {FIELD_CHARACTER_GEOMETRY,PUSH_FIELD_GEOMETRY,usesChestPanelRelief,type CharacterGeometryVersion} from '../engine/targets/characterProfile';
import {sharedPlaneArea} from './helpers/coplanar';

// Audit M51 (after M50's first-person guns). The agent torso's left chest panel lay in the undershirt panel's plane
// (its mirror stood 0.003 proud), so the undershirt's edge showed through the panel as a dashed line; at range the
// world camera's depth steps reach about a millimetre, so third-person faces of different colours keep 1.5 mm
// (body units) apart. The knife skins and the defenders' guns share no plane between colours (guard).
const vertexColoured=(g:Mesh['geometry'])=>new Mesh(g,new MeshStandardMaterial({vertexColors:true}));
const bodyShared=(version:CharacterGeometryVersion)=>Math.max(...Array.from({length:11},(_,i)=>
 sharedPlaneArea(vertexColoured(characterPartSourceGeometry(i,version)),{tolerance:.0015})));

describe('M51: coplanar faces on the bodies, knives and third-person guns',()=>{
 it('the field-agent-10 body keeps every colour off another colour\'s plane; field-agent-9 keeps its flush chest panel',()=>{
  expect(usesChestPanelRelief(FIELD_CHARACTER_GEOMETRY)).toBe(true);expect(usesChestPanelRelief(PUSH_FIELD_GEOMETRY)).toBe(false);
  expect(bodyShared(FIELD_CHARACTER_GEOMETRY)).toBe(0);
  expect(bodyShared(PUSH_FIELD_GEOMETRY)).toBeGreaterThan(.02);
 });
 for(const skin of KNIFE_SKIN_IDS)it(`knife ${skin} shares no plane between colours`,()=>{
  expect(sharedPlaneArea(createKnifeView(g=>g,m=>m,undefined,skin).root)).toBe(0);});
 for(const id of ['rifleA','rifleB','operator','sheriff'] as const)it(`third-person ${id} keeps colours 0.5 mm apart`,()=>{
  // The operator's rail side sits 1 mm inside its scope mount's side: buried, one depth step at 30 m.
  expect(sharedPlaneArea(vertexColoured(defenderWeaponGeometry(id)),{tolerance:.0005})).toBe(0);});
});
