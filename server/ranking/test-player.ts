// Real runs for the service's tests, played by the same scripted player as the game's own tests.
import {encodeReplay} from '../../src/engine/replay/codec';
import {playChallenge} from '../../src/tests/support/challengePlayer';
export {playChallenge,encodeReplay};
/** gzip without the page's own checks, for files that a page would not make. */
export async function pack(value:unknown){return new Uint8Array(await new Response(new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());}
