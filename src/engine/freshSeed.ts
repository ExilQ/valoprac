/** A new training seed in the range replays accept (1 .. 2^31-1). */
export function freshSeed():number{
 const word=new Uint32Array(1);
 if(globalThis.crypto?.getRandomValues)globalThis.crypto.getRandomValues(word);else word[0]=Math.floor(Math.random()*0x100000000);
 return word[0]%2147483647+1;
}

/**
 * The seed of the next attempt. A pinned session (no `reseed`: exercises,
 * scenarios, challenges) keeps its seed; otherwise the latest settings decide:
 * a fresh seed when randomSeed is on, their fixed seed when it is off.
 */
export function nextAttemptSeed(current:number,choice:{randomSeed:boolean;seed:number},reseed?:()=>number):number{
  if(!reseed)return current;
  return choice.randomSeed?reseed():choice.seed;
}
