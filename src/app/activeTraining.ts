/**
 * 13.55: the training on screen, as a way to end it and keep its record before
 * something else takes the screen (a quick match that was found while training).
 * GameStage registers it while a runtime runs; nothing else imports the runtime.
 */
type Saver=()=>boolean;
let active:Saver|null=null;
/** GameStage: `save` ends the running training and saves it, returning false when there was nothing to keep. */
export function setActiveTraining(save:Saver|null){active=save;}
/** Unregisters `save` only if it is still the one registered (a newer runtime may have replaced it). */
export function clearActiveTraining(save:Saver){if(active===save)active=null;}
/** Ends the training on screen and saves it as far as it went; false when none ran or it had nothing to keep. */
export function saveActiveTraining():boolean{try{return active?.()??false;}catch{return false;}}
