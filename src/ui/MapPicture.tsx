import {useState} from 'react';

/** Maps with no picture: the retired corner room, and the hearing room, whose layout is the answer. */
const WITHOUT_PICTURE:ReadonlySet<string>=new Set(['tactical','listen']);
export const hasMapPicture=(map:string)=>!WITHOUT_PICTURE.has(map);
export const mapPicturePath=(map:string,small=false)=>`/map-pictures/${map}${small?'-small':''}.webp`;

/** The map as the game draws it (scripts/render-map-pictures.mjs). Decorative: the map's name stands beside it. */
export function MapPicture({map,large=false}:{map:string;large?:boolean}){
 const [missing,setMissing]=useState<string|null>(null);
 if(!hasMapPicture(map)||missing===map)return <span className="map-picture map-picture-none" aria-hidden="true"/>;
 return <img key={map} className="map-picture" src={mapPicturePath(map,!large)} width={large?1280:480} height={large?720:270} alt="" draggable={false}
  loading={large?'eager':'lazy'} decoding="async" onError={()=>setMissing(map)}/>;
}
