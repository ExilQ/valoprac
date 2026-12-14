import type {VisualMaterialId} from './materials';

/**
 * 13.11: real gun finishes (appearance only). Each entry follows a finish used on real firearms:
 * the colour is the finish as it reads under daylight, roughness and metalness follow how glossy
 * and how metallic it is, and `wear` is what shows on worn edges (the bare metal or the lighter
 * wood under the finish). Clearcoat is for oiled or lacquered wood and polished bluing.
 */
export type GunFinishId='blued'|'parkerized'|'nitride'|'anodized'|'oxide'|'bright'|'stainless'|'caseHardened'|'brass'|'cerakoteFde'|'cerakoteOdg'|
  'polymer'|'polymerFde'|'polymerOdg'|'walnut'|'birch'|'rubber';

export interface GunFinish {
  readonly label:string;
  readonly family:VisualMaterialId;
  readonly color:number;
  readonly roughness:number;
  readonly metalness:number;
  /** Texture repeat in metres: gun parts are small, so grain and machining marks are finer than on walls. */
  readonly tile:number;
  readonly clearcoat?:number;
  readonly clearcoatRoughness?:number;
  /** Edge wear: how strongly worn edges show, and what shows through. */
  readonly wear:{readonly amount:number;readonly color:number;readonly roughness:number;readonly metalness:number};
}

const bareSteel={color:0xaab1b5,roughness:.26,metalness:1};
export const GUN_FINISHES:Readonly<Record<GunFinishId,GunFinish>>={
  // Hot salt bluing: a deep blue-black, polished, the edges rub through to bright steel (revolvers, 870s, 1911s).
  blued:{label:'블루잉 강철',family:'steel',tile:.09,color:0x1e2631,roughness:.24,metalness:.92,clearcoat:.35,clearcoatRoughness:.2,wear:{amount:.75,...bareSteel}},
  // Manganese phosphate: grey-black and matte (MP5, AK, machine guns).
  parkerized:{label:'파커라이징 강철',family:'painted-metal',tile:.08,color:0x2c2f31,roughness:.66,metalness:.55,wear:{amount:.55,...bareSteel}},
  // Ferritic nitrocarburizing on slides: flat black-grey with a faint sheen.
  nitride:{label:'질화 처리 슬라이드',family:'steel',tile:.09,color:0x24272a,roughness:.46,metalness:.78,wear:{amount:.42,...bareSteel}},
  // Type III hard anodizing on aluminium receivers: satin black, worn edges show grey aluminium.
  anodized:{label:'경질 아노다이징 알루미늄',family:'painted-metal',tile:.08,color:0x1d2022,roughness:.5,metalness:.62,wear:{amount:.5,color:0xa3a9ac,roughness:.34,metalness:.95}},
  // Black oxide pins, screws, springs and small parts.
  oxide:{label:'흑착색 소부품',family:'steel',tile:.09,color:0x17191b,roughness:.4,metalness:.86,wear:{amount:.5,...bareSteel}},
  // Machined or chrome-lined bright steel: bolts, crowns, flutes.
  bright:{label:'가공 강철',family:'brushed-metal',tile:.07,color:0x9ea6aa,roughness:.24,metalness:1,wear:{amount:0,...bareSteel}},
  stainless:{label:'스테인리스',family:'brushed-metal',tile:.07,color:0xa9acaa,roughness:.3,metalness:1,wear:{amount:.25,color:0xcfd3d3,roughness:.16,metalness:1}},
  // Colour case hardening on double rifles: mottled bronze, blue and straw under a clear lacquer.
  caseHardened:{label:'케이스 하드닝',family:'brushed-metal',tile:.07,color:0x6d6152,roughness:.3,metalness:.9,clearcoat:.45,clearcoatRoughness:.18,wear:{amount:.35,...bareSteel}},
  brass:{label:'황동',family:'brushed-metal',tile:.07,color:0xc9a25b,roughness:.3,metalness:1,wear:{amount:0,...bareSteel}},
  // Ceramic coatings in flat dark earth and olive drab.
  cerakoteFde:{label:'세라코트 FDE',family:'painted-metal',tile:.08,color:0x9a8565,roughness:.62,metalness:.12,wear:{amount:.42,color:0x7d8286,roughness:.36,metalness:.9}},
  cerakoteOdg:{label:'세라코트 올리브',family:'painted-metal',tile:.08,color:0x4a5140,roughness:.6,metalness:.1,wear:{amount:.4,color:0x7d8286,roughness:.36,metalness:.9}},
  // Glass-filled polymer: black, tan or olive, matte with a slight polish where hands rub.
  polymer:{label:'폴리머',family:'plastic',tile:.06,color:0x222426,roughness:.7,metalness:0,wear:{amount:.3,color:0x34373a,roughness:.42,metalness:0}},
  polymerFde:{label:'폴리머 FDE',family:'plastic',tile:.06,color:0x8c7756,roughness:.72,metalness:0,wear:{amount:.3,color:0xa48e6c,roughness:.45,metalness:0}},
  polymerOdg:{label:'폴리머 올리브',family:'plastic',tile:.06,color:0x495042,roughness:.72,metalness:0,wear:{amount:.3,color:0x5d6455,roughness:.45,metalness:0}},
  // Oil-finished walnut and shellacked birch: grain, warm colour and a soft clear gloss.
  walnut:{label:'호두나무',family:'wood',tile:.22,color:0x553320,roughness:.5,metalness:0,clearcoat:.55,clearcoatRoughness:.32,wear:{amount:.35,color:0x8c623f,roughness:.6,metalness:0}},
  birch:{label:'셸락 자작나무',family:'wood',tile:.22,color:0x66331c,roughness:.42,metalness:0,clearcoat:.75,clearcoatRoughness:.2,wear:{amount:.35,color:0xa86a3e,roughness:.55,metalness:0}},
  rubber:{label:'고무',family:'rubber',tile:.05,color:0x17191a,roughness:.92,metalness:0,wear:{amount:0,color:0x17191a,roughness:.92,metalness:0}},
};
