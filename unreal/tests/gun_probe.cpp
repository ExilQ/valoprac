// 13.14: checks the .vgun reader and the gun motion curves without Unreal.
//   gun_probe            synthetic file and motion checks
//   gun_probe FILE.vgun  also validates every part of an exported gun
#include "GunFormat.h"
#include "GunMotion.h"
#include <cstdio>
#include <fstream>
#include <iterator>
#include <regex>
#include <string>
#include <vector>
using namespace valoprac;
static int failures=0;
static void check(bool ok,const char* what){if(!ok){std::fprintf(stderr,"FAIL %s\n",what);failures++;}}
static void put32(std::vector<uint8_t>& b,uint32_t v){for(int i=0;i<4;i++)b.push_back(uint8_t(v>>(8*i)));}

static std::vector<uint8_t> synthetic(){
 std::string header=R"({"parts":[{"vertices":3,"indices":3,"offset":0}]})";while(header.size()%4)header+=' ';
 std::vector<uint8_t> b={'V','G','U','N'};put32(b,vgun::Version);put32(b,uint32_t(header.size()));b.insert(b.end(),header.begin(),header.end());
 const float p[9]={0,0,0,10,0,0,0,10,0};for(float f:p){uint32_t u;std::memcpy(&u,&f,4);put32(b,u);}
 for(int i=0;i<3;i++){b.push_back(0);b.push_back(0);b.push_back(127);b.push_back(0);}
 for(int i=0;i<3;i++){b.push_back(127);b.push_back(0);b.push_back(0);b.push_back(127);}
 for(int i=0;i<6;i++)put32(b,0);
 for(int i=0;i<3;i++){b.push_back(255);b.push_back(200);b.push_back(0);b.push_back(255);}
 put32(b,0);put32(b,2);put32(b,1);return b;
}

static void format(){
 auto b=synthetic();auto f=vgun::open(b.data(),b.size());check(f.ok(),"synthetic file opens");
 vgun::Arrays a;check(vgun::locate(f,{3,3,0},a),"synthetic part located");
 check(vgun::f32(a.positions+12)==10.f,"position read back");check(vgun::snorm(a.normals[2])==1.f,"normal read back");
 check(vgun::u32(a.indices+4)==2,"winding read back");
 check(!vgun::locate(f,{3,3,4},a),"part past the end refused");check(!vgun::locate(f,{3,4,0},a),"index count not a triangle list refused");
 b[b.size()-4]=9;f=vgun::open(b.data(),b.size());check(!vgun::locate(f,{3,3,0},a),"index past the vertices refused");
 b[4]=2;check(!vgun::open(b.data(),b.size()).ok(),"other version refused");
 const uint8_t junk[16]={};check(!vgun::open(junk,16).ok(),"other file refused");
}

static void motion(){
 using namespace gun;
 Recoil r;r.shot(0,1);double peak=0;for(int i=0;i<60;i++){r.step(1.0/120);peak=std::min(peak,r.pose().back);}
 check(peak<-1.2&&peak>-4,"rifle shot pushes back 1-4 cm");r.step(2);check(std::abs(r.pose().back)<.01&&std::abs(r.pose().rise)<.01,"recoil settles");
 Recoil a,b;a.shot(3,1);b.shot(3,1);for(int i=0;i<10;i++)a.step(1.0/30);for(int i=0;i<100;i++)b.step(1.0/300);
 check(std::abs(a.pose().rise-b.pose().rise)<.05,"recoil is the same at 30 and 300 fps");
 check(actionAfterShot(Action::Cycle,.012)>.99&&actionAfterShot(Action::Cycle,.07)<.01,"slide cycles inside 70 ms");
 check(actionAfterShot(Action::Pump,.3)>.5&&actionAfterShot(Action::Pump,.5)==0,"pump is worked after the shot");
 check(hammerAfterShot(Action::Revolver,.006)<.05&&hammerAfterShot(Action::Revolver,.3)==1,"revolver hammer falls and is cocked");
 check(std::abs(cylinderAngle(1,1)-60)<1e-9&&std::abs(cylinderAngle(2,0)-60)<1e-9&&std::abs(cylinderAngle(2,1)-120)<1e-9,"cylinder turns one chamber");
 check(magazine(.4).hidden&&!magazine(.1).hidden&&!magazine(.6).hidden,"magazine leaves and returns");
 double last=magazine(.5).drop;bool smoothDrop=true;for(double t=.5;t<1;t+=.001){double d=magazine(t).drop;if(std::abs(d-last)>1.5)smoothDrop=false;last=d;}
 check(smoothDrop&&magazine(1).drop==0,"magazine comes up without jumps and seats");
 check(actionReload(.88)>.9&&actionReload(.99)==0,"action racked at the end of a reload");
 check(flash(0)==1&&flash(.05)==0&&flashScale(7)>.7&&flashScale(7)<1.3,"flash lasts 50 ms");
 Heat h;for(int i=0;i<5;i++)h.shot(.045);check(h.glow()==0,"a few shots do not glow");for(int i=0;i<30;i++)h.shot(.045);check(h.glow()>.5,"a long string glows");
 h.step(30);check(h.glow()==0,"barrel cools");
 check(actionKind("bolt")==Action::Bolt&&actionKind("revolver")==Action::Revolver&&actionKind("x")==Action::None,"action names");
}

static void exported(const char* path){
 std::ifstream in(path,std::ios::binary);std::vector<uint8_t> b((std::istreambuf_iterator<char>(in)),{});
 auto f=vgun::open(b.data(),b.size());check(f.ok(),"exported file opens");if(!f.ok())return;
 const std::string header(f.header);const std::regex part(R"re("vertices":(\d+),"indices":(\d+),"offset":(\d+))re");
 size_t parts=0,triangles=0,end=0;
 for(auto it=std::sregex_iterator(header.begin(),header.end(),part);it!=std::sregex_iterator();++it){
  vgun::Part p{std::stoul((*it)[1]),std::stoul((*it)[2]),std::stoul((*it)[3])};vgun::Arrays a;
  check(vgun::locate(f,p,a),"exported part located");parts++;triangles+=p.indices/3;end=std::max(end,p.offset+p.vertices*vgun::VertexBytes+p.indices*4);
  for(size_t i=0;i<p.vertices;i+=97){const float x=vgun::f32(a.positions+i*12),n=vgun::snorm(a.normals[i*4])*vgun::snorm(a.normals[i*4]);
   check(std::isfinite(x)&&std::abs(x)<200&&n<=1,"exported vertex in range");}
 }
 check(parts>0&&end==f.size,"parts fill the data block");std::printf("{\"file\":\"%s\",\"parts\":%zu,\"triangles\":%zu}\n",path,parts,triangles);
}

int main(int argc,char** argv){
 format();motion();for(int i=1;i<argc;i++)exported(argv[i]);
 if(failures)return 1;
 if(argc==1)std::printf("{\"gun\":\"ok\"}\n");
 return 0;
}
