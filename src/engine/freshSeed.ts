/** A new training seed in the range replays accept (1 .. 2^31-1). */
export function freshSeed():number{
 const word=new Uint32Array(1);
 if(globalThis.crypto?.getRandomValues)globalThis.crypto.getRandomValues(word);else word[0]=Math.floor(Math.random()*0x100000000);
 return word[0]%2147483647+1;
}
