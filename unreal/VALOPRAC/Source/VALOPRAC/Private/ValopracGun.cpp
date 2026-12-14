#include "ValopracGun.h"
#include "GunFormat.h"
#include "RangeGeometry.h"
#include "ProceduralMeshComponent.h"
#include "Components/PointLightComponent.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Engine/Texture.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

namespace {
FVector JsonVector(const TSharedPtr<FJsonObject>& O,const TCHAR* Name,const FVector& Fallback=FVector::ZeroVector){
 const TArray<TSharedPtr<FJsonValue>>* A=nullptr;
 if(!O->TryGetArrayField(Name,A)||!A||A->Num()<3)return Fallback;
 return FVector((*A)[0]->AsNumber(),(*A)[1]->AsNumber(),(*A)[2]->AsNumber());
}
FLinearColor JsonColour(const FVector& V){return FLinearColor(float(V.X),float(V.Y),float(V.Z));}
double JsonNumber(const TSharedPtr<FJsonObject>& O,const TCHAR* Name,double Fallback){double V=0;return O->TryGetNumberField(Name,V)?V:Fallback;}
UTexture* JsonTexture(const TSharedPtr<FJsonObject>& O,const TCHAR* Name){
 FString Asset;if(!O->TryGetStringField(Name,Asset)||Asset.IsEmpty())return nullptr;
 return LoadObject<UTexture>(nullptr,*FString::Printf(TEXT("/Game/Weapons/Textures/%s.%s"),*Asset,*Asset));
}
// A revolver's hammer turns this far back when cocked; a magazine's tilt and drop come from GunMotion.h.
constexpr double HammerCocked=28;
}

UMaterialInstanceDynamic* UValopracGun::Surface(const TSharedPtr<FJsonObject>& M){
 const FLinearColor Tint=JsonColour(JsonVector(M,TEXT("tint"),FVector(1))),Emissive=JsonColour(JsonVector(M,TEXT("emissive")));
 const float Roughness=float(JsonNumber(M,TEXT("roughness"),.6)),Metallic=float(JsonNumber(M,TEXT("metallic"),0)),Opacity=float(JsonNumber(M,TEXT("opacity"),1));
 UMaterialInterface* Base=LoadObject<UMaterialInterface>(nullptr,Opacity<.999f?TEXT("/Game/Weapons/M_GunGlass.M_GunGlass"):TEXT("/Game/Weapons/M_Gun.M_Gun"));
 // Without Scripts/prepare_weapons.py the parts still show, in flat colours.
 if(!Base)return ARangeGeometry::Material(this,Tint,Roughness,Metallic,Emissive);
 auto* D=UMaterialInstanceDynamic::Create(Base,this);
 if(UTexture* T=JsonTexture(M,TEXT("albedo")))D->SetTextureParameterValue(TEXT("Albedo"),T);
 if(UTexture* T=JsonTexture(M,TEXT("normal")))D->SetTextureParameterValue(TEXT("Normal"),T);
 if(UTexture* T=JsonTexture(M,TEXT("rough")))D->SetTextureParameterValue(TEXT("Rough"),T);
 D->SetVectorParameterValue(TEXT("Tint"),Tint);D->SetVectorParameterValue(TEXT("Emissive"),Emissive);
 D->SetScalarParameterValue(TEXT("Roughness"),Roughness);D->SetScalarParameterValue(TEXT("Metallic"),Metallic);
 D->SetScalarParameterValue(TEXT("NormalStrength"),float(JsonNumber(M,TEXT("normalStrength"),1)));D->SetScalarParameterValue(TEXT("Opacity"),Opacity);
 // Worn edges (vertex colour R) show the bare metal or lighter wood under the finish.
 D->SetVectorParameterValue(TEXT("WearColor"),JsonColour(JsonVector(M,TEXT("wearColor"),JsonVector(M,TEXT("tint"),FVector(1)))));
 D->SetScalarParameterValue(TEXT("WearRoughness"),float(JsonNumber(M,TEXT("wearRoughness"),Roughness)));
 D->SetScalarParameterValue(TEXT("WearMetallic"),float(JsonNumber(M,TEXT("wearMetallic"),Metallic)));
 return D;
}

void UValopracGun::Clear(){
 for(auto* M:Meshes)if(M)M->DestroyComponent();for(auto* G:Groups)if(G)G->DestroyComponent();
 if(Flash)Flash->DestroyComponent();if(FlashLight)FlashLight->DestroyComponent();
 Meshes.Empty();Groups.Empty();HeatMaterials.Empty();Roles.Empty();Pivots.Empty();Flash=nullptr;FlashLight=nullptr;FlashMaterial=nullptr;
 Loaded=false;Shots=0;LastShot=-1e9;Recoil={};Heat={};Kind=valoprac::gun::Action::None;ActionTravel=Muzzle=FVector::ZeroVector;ActionRoll=0;
}

bool UValopracGun::Load(const FString& Id){
 Clear();
 TArray<uint8>* Bytes=Files.Find(Id);
 if(!Bytes){TArray<uint8> Read;if(!FFileHelper::LoadFileToArray(Read,*(FPaths::ProjectContentDir()/TEXT("Weapons")/(Id+TEXT(".vgun"))),FILEREAD_Silent))return false;
  Bytes=&Files.Add(Id,MoveTemp(Read));}
 const valoprac::vgun::File File=valoprac::vgun::open(Bytes->GetData(),size_t(Bytes->Num()));
 if(!File.ok()){UE_LOG(LogTemp,Warning,TEXT("%s.vgun: %hs"),*Id,File.error);return false;}
 const FUTF8ToTCHAR Text(reinterpret_cast<const ANSICHAR*>(File.header.data()),int32(File.header.size()));
 TSharedPtr<FJsonObject> Header;
 if(!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(FString(Text.Length(),Text.Get())),Header)||!Header.IsValid())return false;
 Muzzle=JsonVector(Header,TEXT("muzzle"));
 const TSharedPtr<FJsonObject>* Action=nullptr;
 if(Header->TryGetObjectField(TEXT("action"),Action)){FString Name;(*Action)->TryGetStringField(TEXT("kind"),Name);
  Kind=valoprac::gun::actionKind(TCHAR_TO_UTF8(*Name));ActionTravel=JsonVector(*Action,TEXT("travel"));ActionRoll=JsonNumber(*Action,TEXT("roll"),0);}
 for(const auto& Value:Header->GetArrayField(TEXT("groups"))){
  const auto G=Value->AsObject();FString Role;G->TryGetStringField(TEXT("role"),Role);
  auto* Pivot=NewObject<USceneComponent>(GetOwner());Pivot->SetupAttachment(this);Pivot->RegisterComponent();
  Pivot->SetRelativeLocation(JsonVector(G,TEXT("pivot")));Groups.Add(Pivot);Roles.Add(Role);Pivots.Add(JsonVector(G,TEXT("pivot")));
  auto* Mesh=NewObject<UProceduralMeshComponent>(GetOwner());Mesh->SetupAttachment(Pivot);Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
  Mesh->SetCastShadow(false);Mesh->RegisterComponent();Meshes.Add(Mesh);
 }
 const auto& Surfaces=Header->GetArrayField(TEXT("materials"));
 TMap<int32,UMaterialInstanceDynamic*> Shared;TArray<int32> Sections;Sections.Init(0,Meshes.Num());double Front=-1e9,Back=1e9;
 for(const auto& Value:Header->GetArrayField(TEXT("parts"))){
  const auto P=Value->AsObject();const int32 Group=int32(JsonNumber(P,TEXT("group"),-1)),Entry=int32(JsonNumber(P,TEXT("material"),-1));
  const valoprac::vgun::Part Part{size_t(JsonNumber(P,TEXT("vertices"),0)),size_t(JsonNumber(P,TEXT("indices"),0)),size_t(JsonNumber(P,TEXT("offset"),0))};
  valoprac::vgun::Arrays A;
  if(!Meshes.IsValidIndex(Group)||!Surfaces.IsValidIndex(Entry)||!valoprac::vgun::locate(File,Part,A)){
   UE_LOG(LogTemp,Warning,TEXT("%s.vgun: a part does not match its data; the gun is not shown"),*Id);Clear();return false;}
  const int32 N=int32(Part.vertices);TArray<FVector> V,Normals;TArray<FVector2D> UV;TArray<FColor> C;TArray<FProcMeshTangent> T;TArray<int32> I;
  V.SetNumUninitialized(N);Normals.SetNumUninitialized(N);UV.SetNumUninitialized(N);C.SetNumUninitialized(N);T.SetNum(N);I.SetNumUninitialized(int32(Part.indices));
  using valoprac::vgun::f32;using valoprac::vgun::snorm;
  for(int32 K=0;K<N;K++){
   const uint8* p=A.positions+K*12;V[K]=FVector(f32(p),f32(p+4),f32(p+8));
   Front=FMath::Max(Front,V[K].X+Pivots[Group].X);Back=FMath::Min(Back,V[K].X+Pivots[Group].X);
   const uint8* n=A.normals+K*4;Normals[K]=FVector(snorm(n[0]),snorm(n[1]),snorm(n[2])).GetSafeNormal(UE_SMALL_NUMBER,FVector::UpVector);
   const uint8* t=A.tangents+K*4;T[K]=FProcMeshTangent(FVector(snorm(t[0]),snorm(t[1]),snorm(t[2])).GetSafeNormal(),snorm(t[3])<0);
   UV[K]=FVector2D(f32(A.uvs+K*8),f32(A.uvs+K*8+4));const uint8* c=A.colours+K*4;C[K]=FColor(c[0],c[1],c[2],c[3]);
  }
  for(int32 K=0;K<I.Num();K++)I[K]=int32(valoprac::vgun::u32(A.indices+K*4));
  // One material per surface; a hot part (barrel, muzzle device) gets its own so only it glows.
  bool Hot=false;P->TryGetBoolField(TEXT("heat"),Hot);
  UMaterialInstanceDynamic*& Material=Shared.FindOrAdd(Entry*2+(Hot?1:0));
  if(!Material){Material=Surface(Surfaces[Entry]->AsObject());if(Hot)HeatMaterials.Add(Material);}
  const int32 Section=Sections[Group]++;
  Meshes[Group]->CreateMeshSection(Section,V,I,Normals,UV,C,T,false);Meshes[Group]->SetMaterial(Section,Material);
 }
 // Short guns (pistols) get a smaller flash.
 BuildFlash(Front-Back<35?.65:1);
 Loaded=true;LastStep=0;return true;
}

void UValopracGun::BuildFlash(double Scale){
 // Four blades along the bore and a star facing back at the shooter, bright at the root (vertex colour R).
 TArray<FVector> V;TArray<int32> I;TArray<FColor> C;const double L=13*Scale,W=3.2*Scale;
 auto Add=[&](const FVector& P,uint8 R){C.Add(FColor(R,R,R,255));return V.Add(P);};
 for(int32 B=0;B<4;B++){
  const FQuat Turn(FVector::ForwardVector,FMath::DegreesToRadians(45.0*B));
  const int32 C0=Add(FVector::ZeroVector,255),C1=Add(FVector(.45*L,0,0),190),C2=Add(FVector(L,0,0),0);
  const int32 Up=Add(Turn.RotateVector(FVector(.3*L,0,W)),0),Down=Add(Turn.RotateVector(FVector(.3*L,0,-W)),0);
  I.Append({C0,Up,C1,C1,Up,C2,C0,C1,Down,C1,C2,Down});
 }
 const int32 Centre=Add(FVector(.6,0,0),255);
 for(int32 K=0;K<16;K++){
  const double A=FMath::DegreesToRadians(22.5*K),R=(K%2?1.6:4.6)*Scale;Add(FVector(.6,FMath::Cos(A)*R,FMath::Sin(A)*R),0);
  I.Append({Centre,Centre+1+K,Centre+1+(K+1)%16});
 }
 Flash=NewObject<UProceduralMeshComponent>(GetOwner());Flash->SetupAttachment(this);Flash->SetCollisionEnabled(ECollisionEnabled::NoCollision);
 Flash->SetCastShadow(false);Flash->RegisterComponent();Flash->SetRelativeLocation(Muzzle);
 TArray<FVector> N;N.Init(FVector::BackwardVector,V.Num());
 Flash->CreateMeshSection(0,V,I,N,TArray<FVector2D>(),C,TArray<FProcMeshTangent>(),false);
 if(UMaterialInterface* Base=LoadObject<UMaterialInterface>(nullptr,TEXT("/Game/Weapons/M_GunFlash.M_GunFlash"))){
  FlashMaterial=UMaterialInstanceDynamic::Create(Base,this);Flash->SetMaterial(0,FlashMaterial);
 }else Flash->SetMaterial(0,ARangeGeometry::Material(this,FLinearColor::Black,1,0,FLinearColor(9,4.5,1.2)));
 Flash->SetVisibility(false);
 FlashLight=NewObject<UPointLightComponent>(GetOwner());FlashLight->SetupAttachment(this);FlashLight->RegisterComponent();
 FlashLight->SetRelativeLocation(Muzzle+FVector(6,0,0));FlashLight->SetIntensityUnits(ELightUnits::Candelas);FlashLight->SetIntensity(0);
 FlashLight->SetLightColor(FLinearColor(1,.62,.3));FlashLight->SetAttenuationRadius(float(450*Scale));FlashLight->SetCastShadows(false);
}

void UValopracGun::Shot(double Time,double Strength){
 if(!Loaded)return;
 LastShot=Time;Recoil.shot(Shots,Strength);Heat.shot(.045*Strength);Shots++;
}

void UValopracGun::Animate(double Time,double Reload){
 if(!Loaded)return;
 using namespace valoprac::gun;
 const double Dt=FMath::Clamp(Time-LastStep,0.0,.25),Since=Time-LastShot;LastStep=Time;Recoil.step(Dt);Heat.step(Dt);
 for(int32 G=0;G<Groups.Num();G++){
  FVector Offset=FVector::ZeroVector;FRotator Turn=FRotator::ZeroRotator;bool Hidden=false;const FString& Role=Roles[G];
  if(Role==TEXT("magazine")){const Magazine M=magazine(Reload);Offset=FVector(M.forward,0,-M.drop);Turn.Pitch=M.tilt;Hidden=M.hidden;}
  else if(Role==TEXT("action")){
   Offset=ActionTravel*FMath::Max(actionAfterShot(Kind,Since),actionReload(Reload));
   // A turn-bolt lifts before it draws back, on each shot and on the reload's rack.
   if(Kind==Action::Bolt&&ActionRoll!=0)Turn.Roll=ActionRoll*FMath::Max(boltLift(Since),smooth(.78,.82,Reload)*(1-smooth(.97,.995,Reload)));
  }
  else if(Role==TEXT("hammer"))Turn.Pitch=HammerCocked*hammerAfterShot(Kind,Since);
  else if(Role==TEXT("cylinder")){
   const double Swing=cylinderSwing(Reload);Offset=FVector(0,-2.4*Swing,-.8*Swing);Turn.Roll=cylinderAngle(Shots,Since)-Swing*14;
  }
  Groups[G]->SetRelativeLocationAndRotation(Pivots[G]+Offset,Turn);Groups[G]->SetVisibility(!Hidden,true);
 }
 const double Light=Shots?flash(Since):0;
 if(Flash){
  Flash->SetVisibility(Light>0);
  if(Light>0){const uint32 Shot=Shots-1;const double S=flashScale(Shot);
   Flash->SetRelativeRotation(FRotator(0,0,flashTurn(Shot)));Flash->SetRelativeScale3D(FVector(S*(.8+.4*Light),S,S));
   if(FlashMaterial)FlashMaterial->SetScalarParameterValue(TEXT("Intensity"),float(12*Light));}
 }
 if(FlashLight)FlashLight->SetIntensity(float(90*Light));
 const float Glow=float(Heat.glow());for(auto* M:HeatMaterials)if(M)M->SetScalarParameterValue(TEXT("Heat"),Glow*6);
}

FVector UValopracGun::RecoilOffset()const{return FVector(Recoil.pose().back,0,0);}
FRotator UValopracGun::RecoilRotation()const{const auto P=Recoil.pose();return FRotator(P.rise,P.yaw,P.roll);}
