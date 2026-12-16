import {FixedStepper} from '../../../packages/vwe-physics/src/step/FixedStepper';
/** VWE 6.2: valoprac's clock is VWE's FixedStepper at 120 Hz, paying up to 120
 * ticks (one second of debt) per frame, the same as the old FixedClock. */
export const FIXED_DT=1/120;
export class FixedClock extends FixedStepper {
  constructor(){super(120,120);}
}
