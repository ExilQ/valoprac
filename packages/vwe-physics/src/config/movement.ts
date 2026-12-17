// Provisional SI-unit profile, not measured or verified VALORANT constants.
export interface MovementProfile {
  maxSpeed:number; groundAcceleration:number; groundDeceleration:number; friction:number;
  reverseAcceleration:number; lateralModifier:number; backwardModifier:number; walkModifier:number; crouchModifier:number;
  airAcceleration:number; airMaxSpeed:number; jumpImpulse:number; gravity:number; accuracyVelocityThreshold:number;
  /** Provisional manual jump controls. They do not enable hold-to-bhop. */
  jumpBufferSeconds?:number; jumpCooldown?:number; hopSpeedCap?:number;
  /** Report-derived tactical calibration. Source profiles ignore these bounds. */
  airTakeoffAllowance?:number; airWeaponRunFactor?:number;
  reverseAirThresholdDegrees?:number; reverseAirSteeringMultiplier?:number;
  verticalIntegration?:'ballistic'|'semi-implicit';
  standingEyeHeight:number; crouchingEyeHeight:number; radius:number;
  /** reference-v11: braking while the input opposes the velocity, dv/dt = -(counterFriction*v + counterDeceleration). */
  counterFriction?:number; counterDeceleration?:number;
  /** braking-v12: above the wished speed, brake like releasing the keys (Unreal CalcVelocity). */
  overMaxBraking?:boolean;
}
export const MOVEMENT: MovementProfile = {
  maxSpeed:5.4, groundAcceleration:38, groundDeceleration:20, friction:3.5, reverseAcceleration:45,
  lateralModifier:1, backwardModifier:0.92, walkModifier:0.48, crouchModifier:0.36,
  airAcceleration:10, airMaxSpeed:5.4, jumpImpulse:Math.sqrt(2*22*1.15), gravity:22, accuracyVelocityThreshold:0.65,
  jumpBufferSeconds:.08,jumpCooldown:.08,hopSpeedCap:5.4*1.05,
  airTakeoffAllowance:.75,airWeaponRunFactor:1.05,reverseAirThresholdDegrees:150,reverseAirSteeringMultiplier:.5,verticalIntegration:'ballistic',
  standingEyeHeight:1.64,crouchingEyeHeight:1.12,radius:0.28
};

export type MovementPhysicsId='valorant'|'counterStrike';
export const LEGACY_MOVEMENT_PHYSICS_VERSION='dual-movement-1.1.0';
export const MATERIALS_MOVEMENT_PHYSICS_VERSION='dual-movement-1.2.0';
export const AIR_STEERING_MOVEMENT_PHYSICS_VERSION='dual-movement-1.3.0';
export const MOVEMENT_PHYSICS_VERSION='dual-movement-1.4.0';
/** Provisional gameplay calibration. A play video without input telemetry
 * cannot establish a native game's acceleration or per-tick turn-rate constants. */
export const VALORANT_AIR_STEERING=Object.freeze({maxTurnRate:3.6});
/** air-control-v15: Unreal falling movement (CharacterMovementComponent
 * PhysFalling -> CalcVelocity). Each tick the horizontal velocity moves toward
 * |v| * inputDirection at lateralFriction per second, so a mid-air input change
 * turns the motion while keeping its speed and an opposite input reverses it.
 * Riot does not publish this value: 8/s is Unreal's default friction, kept
 * because it meets the public observations in docs/movement/AIR_CONTROL_V15.md. */
/* The faster heading response removes most of the lag between input and motion,
 * and keeps speed through turns, so the bunny-hop gain is refitted (0.12 -> 0.27) to keep the public 427/400
 * route pace in docs/combat/BUNNY_HOP_CALIBRATION.md under the same sweeps (mean 1.0672). */
export const VALORANT_AIR_CONTROL=Object.freeze({lateralFriction:8,diagonalAcceleration:.27});
/** gameplay-v16 air and landing calibration. Riot publishes none of these values.
 * maxAcceleration is the Unreal ground acceleration valoprac already uses (2048 cm/s^2);
 * airControl is Unreal's AirControl share of it while falling (stock default 0.05; 0.25 keeps a
 * visible air strafe but no longer lets input turn the motion). A landing that is not chained
 * into a jump within the jump buffer keeps `retention - impact x impactPenalty` of its horizontal
 * speed (at least `minimum`), and the top speed returns to normal over recoverySeconds. */
export const VALORANT_AIR_RESISTANCE=Object.freeze({
 airControl:.25,maxAcceleration:20.48,
 landing:Object.freeze({retention:.82,impactPenalty:.012,minimum:.6,recoverySeconds:.3})
});
/** The updated 240 Hz study reports 2045 and 690.2 game units. See the
 * public calibration note for the conversion, route data and fit assumptions. */
export const VALORANT_BUNNY_HOP=Object.freeze({
 vertical:Object.freeze({gravity:20.45,jumpImpulse:6.902}),
 runningSpeedCap:1.10,
 runningTakeoffThreshold:.96,
 diagonalAcceleration:.12
});
export type CounterStrikePreset='cs2'|'sourceClassic';
export interface MovementPhysicsSettings {movementPhysics:MovementPhysicsId;csMovementPreset:CounterStrikePreset;jumpBufferMs:number;}
/** Independent SI calibration. Source projection/ground-friction principles
 * and the 2026 CS2 timing rules inform the algorithms, not exact native values. */
export interface MovementPhysicsProfile extends MovementProfile {
 id:MovementPhysicsId;label:string;preset:CounterStrikePreset|null;
 groundModel:'tactical'|'source';airModel:'tactical'|'projection';
 airWishSpeedCap:number;airSpeedLimit:number|null;groundStopSpeed:number;
 landingFriction:number;landingImpactPenalty:number;landingWindow:number;
 jumpSpeedLimit:number|null;jumpSpamWindow:number;jumpSpamPenalty:number;
 maxSlopeCos:number;stepHeight:number;
 /** Minimum available landing span on each horizontal axis, in metres.
  * This checks authored tread dimensions, not capsule radius or a run-speed cap. */
 stepMinLandingWidth?:number;
}
export const VALORANT_PHYSICS:MovementPhysicsProfile={...MOVEMENT,id:'valorant',label:'발로란트 물리엔진',preset:null,groundModel:'tactical',airModel:'tactical',airWishSpeedCap:5.4,airSpeedLimit:5.4*1.05,groundStopSpeed:0,landingFriction:0,landingImpactPenalty:0,landingWindow:.08,jumpSpeedLimit:5.4*1.05,jumpSpamWindow:0,jumpSpamPenalty:0,maxSlopeCos:Math.SQRT1_2,stepHeight:.3,stepMinLandingWidth:.1};
export const CS2_PHYSICS:MovementPhysicsProfile={...MOVEMENT,id:'counterStrike',label:'카운터 스트라이크 물리엔진',preset:'cs2',groundModel:'source',airModel:'projection',verticalIntegration:'semi-implicit',groundAcceleration:5.5,groundDeceleration:0,friction:5.2,reverseAcceleration:5.5,groundStopSpeed:2,backwardModifier:1,walkModifier:.52,crouchModifier:.34,airAcceleration:12,airMaxSpeed:5.4,airWishSpeedCap:.8,airSpeedLimit:null,jumpImpulse:7.4,gravity:20.32,jumpBufferSeconds:.04,jumpCooldown:.1,hopSpeedCap:5.94,accuracyVelocityThreshold:.81,landingFriction:.08,landingImpactPenalty:.008,landingWindow:.08,jumpSpeedLimit:5.94,jumpSpamWindow:.08,jumpSpamPenalty:.08,maxSlopeCos:Math.SQRT1_2,stepHeight:.3,stepMinLandingWidth:.1};
export const SOURCE_CLASSIC_PHYSICS:MovementPhysicsProfile={...CS2_PHYSICS,preset:'sourceClassic',airAcceleration:20,airWishSpeedCap:1.2,airSpeedLimit:null,jumpBufferSeconds:.08,jumpCooldown:.025,hopSpeedCap:20,jumpSpeedLimit:20,landingFriction:0,landingImpactPenalty:0,landingWindow:.14,jumpSpamWindow:0,jumpSpamPenalty:0};
export function resolveMovementPhysics(settings:MovementPhysicsSettings):MovementPhysicsProfile{
 const base=settings.movementPhysics==='counterStrike'?(settings.csMovementPreset==='sourceClassic'?SOURCE_CLASSIC_PHYSICS:CS2_PHYSICS):VALORANT_PHYSICS;
 const requested=Math.max(0,Math.min(140,Number.isFinite(settings.jumpBufferMs)?settings.jumpBufferMs:80))/1000;
 // The CS2-inspired window is centered on contact: the early buffer is at
 // most half of the total window. The late half never enables automatic hops.
 return{...base,jumpBufferSeconds:base.preset==='cs2'?Math.min(requested,base.landingWindow/2):requested};
}

/** Evidence categories are intentionally explicit. No native VALORANT capture has
 * been supplied for these formulas; third-party trainers are not official data. */
export const MOVEMENT_CALIBRATION_EVIDENCE={
 F1:{category:'provisional-calibration',source:'VALOPRAC improvement report, 2026-10-29',rule:'min(takeoffSpeed + 0.75, weaponRunSpeed * 1.05)',reverseSteering:{thresholdDegrees:150,multiplier:.5},nativeGameMeasured:false},
 F2:{category:'provisional-calibration',source:'VALOPRAC improvement report, 2026-10-29',targetHeightMeters:1.15,heightToleranceMeters:.02,gravityMetersPerSecondSquared:22,jumpImpulseMetersPerSecond:Math.sqrt(2*22*1.15),ballisticFlightSeconds:2*Math.sqrt(2*22*1.15)/22,nativeGameMeasured:false},
 F9:{category:'provisional-calibration',source:'Retained VALOPRAC profile; reference-game measurement required',walkingRatio:.48,changed:false,nativeGameMeasured:false},
 F11:{category:'provisional-calibration',source:'Unreal CharacterMovementComponent falling model; public VALORANT play observations',
  lateralFrictionPerSecond:8,reverseSteeringPenalty:false,bunnyHopGain:.27,routePaceTarget:427/400,nativeGameMeasured:false},
 F10:{category:'provisional-calibration',source:'Retained independent impact-based landing stream; reference-game audio measurement required',changed:false,nativeGameMeasured:false}
} as const;
