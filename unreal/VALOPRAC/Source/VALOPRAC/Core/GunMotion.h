#pragma once
// 13.14: how the Unreal guns move (portable, no Unreal types). Times are seconds; lengths are cm and
// angles degrees in the gun's frame (X toward the muzzle, Y right, Z up).
//
// - Recoil: four damped springs (push back, muzzle rise, yaw and roll) kicked by every shot, so a
//   burst shakes and settles instead of snapping back on a curve.
// - Action: a slide or charging handle runs back and home within about 60 ms of each shot; a pump
//   and a bolt are worked by hand after the shot; a revolver's hammer falls and is cocked again,
//   turning the cylinder one chamber.
// - Reload: the magazine is released, drops and tilts away, a fresh one comes up, is seated with a
//   small bounce, then the action is racked (a revolver swings its cylinder out and back instead).
// - Muzzle flash: bright for about 50 ms, a little different in size and turn each shot.
// - Barrel heat: every shot adds heat, which drains over seconds; long strings make the barrel glow.
#include <algorithm>
#include <cmath>
#include <cstdint>

namespace valoprac::gun {
enum class Action {None,Cycle,Pump,Bolt,Revolver};
inline Action actionKind(const char* name){
 const auto is=[name](const char* s){const char* a=name;while(*a&&*a==*s){a++;s++;}return *a==*s;};
 return is("cycle")?Action::Cycle:is("pump")?Action::Pump:is("bolt")?Action::Bolt:is("revolver")?Action::Revolver:Action::None;
}
inline double clamp01(double x){return std::clamp(x,0.0,1.0);}
inline double smooth(double a,double b,double x){const double t=clamp01((x-a)/(b-a));return t*t*(3-2*t);}
inline double span(double a,double b,double x){return clamp01((x-a)/(b-a));}
inline uint32_t hash(uint32_t x){x^=x>>16;x*=0x7feb352dU;x^=x>>15;x*=0x846ca68bU;x^=x>>16;return x;}
/** -1..1 from a shot number and a channel. */
inline double jitter(uint32_t shot,uint32_t channel){return double(hash(shot*977U+channel*131U+17U)%20001U)/10000.0-1;}

/** Damped spring toward zero, stepped in small fixed steps so it behaves the same at any frame rate. */
struct Spring {
 double x=0,v=0,frequency=10,damping=.5;
 void step(double dt){
  const double w=2*3.14159265358979*frequency;
  for(double left=std::min(dt,.25);left>1e-9;){const double h=std::min(left,1.0/480);v+=(-w*w*x-2*damping*w*v)*h;x+=v*h;left-=h;}
 }
};
struct Pose {double back=0,rise=0,yaw=0,roll=0;};
struct Recoil {
 Spring back{0,0,13,.42},rise{0,0,8.5,.5},yaw{0,0,7,.6},roll{0,0,6,.55};
 /** `strength` 1 is a rifle; a heavy revolver is about 1.8. */
 void shot(uint32_t index,double strength){
  back.v-=260*strength;rise.v+=470*strength*(1+.12*jitter(index,1));
  yaw.v+=70*strength*jitter(index,2);roll.v+=120*strength*jitter(index,3);
 }
 void step(double dt){back.step(dt);rise.step(dt);yaw.step(dt);roll.step(dt);}
 Pose pose()const{return {back.x,rise.x,yaw.x,roll.x};}
};

/** Slide, charging handle, pump or bolt travel 0..1 after a shot (`since` seconds ago). */
inline double actionAfterShot(Action kind,double since){
 if(since<0)return 0;
 switch(kind){
  case Action::Cycle:return since<.012?since/.012:1-smooth(.014,.06,since);
  case Action::Pump:return smooth(.12,.24,since)*(1-smooth(.26,.4,since));
  case Action::Bolt:return smooth(.32,.46,since)*(1-smooth(.5,.66,since));
  default:return 0;
 }
}
/** A bolt is lifted (turned) before it draws back and turned down after it closes: 0..1. */
inline double boltLift(double since){return since<0?0:smooth(.2,.3,since)*(1-smooth(.68,.78,since));}
/** Hammer: 1 cocked. It falls at the shot, then the slide (or the thumb, on a revolver) cocks it again. */
inline double hammerAfterShot(Action kind,double since){
 if(since<0)return 1;
 if(since<.005)return 1-since/.005;
 return kind==Action::Revolver?smooth(.09,.24,since):smooth(.005,.012,since);
}
/** Revolver cylinder angle (degrees) for the chamber count fired and the time since the last shot. */
inline double cylinderAngle(uint32_t shots,double since){
 const double turning=shots?smooth(.09,.24,since<0?1:since):1;
 return 60.0*(double(shots)-(shots?1-turning:0));
}

/** Magazine during a reload (0..1 of the reload time). */
struct Magazine {double drop=0,forward=0,tilt=0;bool hidden=false;};
inline Magazine magazine(double r){
 Magazine m;if(r<=0||r>=1)return m;
 if(r<.3){const double t=span(.08,.3,r);m.drop=t*t*26;m.forward=t*3;m.tilt=-t*18;return m;}
 if(r<.5){m.hidden=true;m.drop=26;return m;}
 if(r<.72){const double t=smooth(.5,.72,r);m.drop=(1-t)*18+2;m.forward=(1-t)*4;m.tilt=(1-t)*12;return m;}
 const double t=span(.72,.8,r);m.drop=2*(1-t)-std::sin(t*3.14159265358979)*.6;return m;
}
/** Action travel while reloading: racked at the end (pump and bolt are worked the same way). */
inline double actionReload(double r){return r<=0||r>=1?0:smooth(.82,.88,r)*(1-smooth(.9,.97,r));}
/** Revolver crane swing 0..1 (out) while reloading. */
inline double cylinderSwing(double r){return r<=0||r>=1?0:smooth(.06,.2,r)*(1-smooth(.74,.88,r));}

/** Muzzle flash brightness 0..1 and its size for this shot. */
inline double flash(double since){return since<0||since>=.05?0:std::pow(1-since/.05,1.6);}
inline double flashScale(uint32_t shot){return 1+.22*jitter(shot,4);}
inline double flashTurn(uint32_t shot){return 180*jitter(shot,5);}

/** Barrel heat: +perShot each shot, draining with a time constant of `cooling` seconds. */
struct Heat {
 double value=0;
 void shot(double perShot){value=std::min(1.5,value+perShot);}
 void step(double dt,double cooling=7){value*=std::exp(-std::max(0.0,dt)/cooling);}
 /** How brightly the barrel glows: nothing for a few shots, a dull red after a long string. */
 double glow()const{return smooth(.35,1.2,value);}
};
}
