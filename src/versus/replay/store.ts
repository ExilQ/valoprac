/** The saved match recordings as the screens see them. */
import {create} from 'zustand';
import {encodeMatch,matchDuration,type MatchRecording} from './format';
import {loadMatches,saveMatch,type StoredMatch} from './storage';

interface MatchReplays {/** Newest first; null until read. */matches:StoredMatch[]|null;
  /** The result whose recording is being saved, or could not be. */
  saving:string|null;failed:string|null;}
export const useMatchReplays=create<MatchReplays>(()=>({matches:null,saving:null,failed:null}));
export async function refreshMatches(){try{useMatchReplays.setState({matches:await loadMatches()});}catch{useMatchReplays.setState(s=>({matches:s.matches??[]}));}}
/** Packs and saves a finished match. The result page is already open, so a failure only shows there. */
export async function keepMatch(id:string,recording:MatchRecording){
  useMatchReplays.setState({saving:id,failed:null});
  try{
    const bytes=await encodeMatch(recording);
    await saveMatch({id,createdAt:recording.createdAt,seconds:matchDuration(recording),wins:recording.wins,losses:recording.losses,map:recording.setup.map,bytes});
    await refreshMatches();useMatchReplays.setState({saving:null});
  }catch{useMatchReplays.setState({saving:null,failed:id});}
}
