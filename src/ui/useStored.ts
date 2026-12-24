import {useState} from 'react';
import {create} from 'zustand';

/** 13.32: counts how often preferences came in from outside: from the account, or from a settings file. */
const useArrivals=create<{count:number}>(()=>({count:0}));
export const preferencesArrived=()=>useArrivals.setState(s=>({count:s.count+1}));
/**
 * State over a preference that has a storage key of its own. When preferences come in from outside it reads again, so
 * an open editor neither shows the old value nor saves it over the new one.
 */
export function useStored<T>(load:()=>T){
 const count=useArrivals(s=>s.count),[seen,setSeen]=useState(count),state=useState(load);
 if(seen!==count){setSeen(count);state[1](load());}
 return state;
}
