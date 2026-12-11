import type {ExerciseKind} from '../training/exercises/types';

export const EXERCISE_KINDS:readonly ExerciseKind[]=['warmup','flash','exposure'];
export const EXERCISE_TITLES:Record<ExerciseKind,string>={warmup:'1분 워밍업',flash:'플래시 회피 훈련',exposure:'노출 반응 훈련'};
export const SCORE_LABEL:Record<ExerciseKind,string>={warmup:'제거',flash:'회피 성공',exposure:'제거'};
