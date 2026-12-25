// 13.48 nicknames on the leaderboard. The page uses the same rules for its hint; the server decides.
export const NAME_LENGTH={min:2,max:12} as const;
export type NameProblem='length'|'letters'|'link'|'reserved'|'rude';
/** One spelling for look-alike input: full-width letters, decomposed Hangul and runs of spaces. */
export const tidyName=(raw:string)=>raw.normalize('NFKC').replace(/\s+/g,' ').trim();
/** Hangul syllables, Latin letters, digits, and single spaces, hyphens or underscores between them. */
const LETTERS=/^[가-힣A-Za-z0-9]+(?:[ _-][가-힣A-Za-z0-9]+)*$/;
const LOOKALIKE:Record<string,string>={'0':'o','1':'i','3':'e','4':'a','5':'s','7':'t','8':'b','9':'g'};
/** Two names that read the same have the same skeleton, so one cannot pose as the other. */
export const nameSkeleton=(name:string)=>tidyName(name).toLowerCase().replace(/[ _-]/g,'').replace(/[0-9]/g,d=>LOOKALIKE[d]??d).replace(/l/g,'i');
const skeletons=(words:readonly string[])=>words.map(nameSkeleton);
const LINKS=skeletons(['http','www','discord','telegram','디스코드','텔레그램','오픈채팅','카톡','dotcom','닷컴']);
const RESERVED=skeletons(['valoprac','발로프랙','admin','moderator','official','운영자','관리자','운영진','공식','riotgames','라이엇게임즈','라이엇','valorant','발로란트']);
/** Too short to look for inside other names. */
const RESERVED_WHOLE=skeletons(['riot','gm','system','시스템']);
const RUDE=skeletons(['씨발','시발','씨팔','시팔','씹','좆','존나','병신','븅신','개새끼','개색기','새끼','지랄','보지','자지','섹스','창녀','창년','느금마','니애미','애미','엠창','한남충','김치녀','틀딱','홍어','일베',
 'fuck','shit','bitch','cunt','nigger','nigga','faggot','retard','whore','slut','penis','vagina','porn','rape','hitler','nazi','kys']);
/** Harmless words that contain a listed one. */
const HARMLESS=skeletons(['시발점','grape','drape']);
/** Hangul letters hide words such as "시1발"; the digits between syllables are dropped for a second look. */
const squeezed=(name:string)=>tidyName(name).toLowerCase().replace(/[^가-힣]/g,'');

export function nameProblem(raw:unknown):NameProblem|null{
 if(typeof raw!=='string'||raw.length>100)return 'length';
 const name=tidyName(raw),length=[...name].length;
 if(length<NAME_LENGTH.min||length>NAME_LENGTH.max)return 'length';
 if(/[./:@]/.test(name))return 'link';
 if(!LETTERS.test(name))return 'letters';
 let skeleton=nameSkeleton(name);
 if(LINKS.some(w=>skeleton.includes(w)))return 'link';
 if(RESERVED_WHOLE.includes(skeleton)||RESERVED.some(w=>skeleton.includes(w)))return 'reserved';
 for(const w of HARMLESS)skeleton=skeleton.replaceAll(w,'');
 const korean=HARMLESS.reduce((text,w)=>text.replaceAll(w,''),squeezed(name));
 return RUDE.some(w=>skeleton.includes(w)||/[가-힣]/.test(w)&&korean.includes(w))?'rude':null;
}
