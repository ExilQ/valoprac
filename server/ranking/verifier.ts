// The parts of the game the ranking service needs, bundled into dist/verifier.js (pnpm build:ranking).
export {verifyFile} from '../../src/ranking/verify';
export {CHALLENGE_ATTEMPTS,CHALLENGE_SECONDS,canPlay,challengeDay,challengeTask,dayBefore,dayEnd,isDay,planDay} from '../../src/ranking/challenge';
export {nameProblem,nameSkeleton,tidyName} from '../../src/ranking/names';
