#include "ValopracPawn.h"
#include "ValopracNative.h"
#include "TrainingTarget.h"
#include "RangeGeometry.h"
#include "GeneratedProfiles.h"
#include "ValopracGun.h"
#include "Camera/CameraComponent.h"
#include "Components/CapsuleComponent.h"
#include "Components/AudioComponent.h"
#include "ProceduralMeshComponent.h"
#if VALOPRAC_WITH_STREAMING
#include "PixelStreaming2InputComponent.h"
#endif
#include "ValopracGameMode.h"
#include "Kismet/KismetSystemLibrary.h"
#include "GameFramework/PlayerController.h"
#include "InputCoreTypes.h"
#include "Kismet/GameplayStatics.h"
#include "Engine/World.h"
#include "Engine/GameUserSettings.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Materials/MaterialInstanceDynamic.h"
namespace {const TCHAR* Ids[]={TEXT("rifleA"),TEXT("rifleB"),TEXT("sheriff")};
// Browser KNIFE_ATTACKS (src/config/weapons.ts) and KNIFE_SWING_SECONDS; back hits deal double (knifeBackMultiplier).
struct FKnifeAttack{double Damage,Range,Recovery,Cone,Swing;};const FKnifeAttack Slash{50,2.2,.5,16,.34},Stab{75,1.9,.95,12,.46};constexpr double KnifeEquip=.6,KnifeRun=6.75/5.4;
TSharedPtr<FJsonObject> Read(const FString& Name){FString S;TSharedPtr<FJsonObject> O;if(FFileHelper::LoadFileToString(S,*(FPaths::ProjectContentDir()/TEXT("Data")/Name)))FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(S),O);return O;}
FKey BrowserKey(FString S){S.RemoveFromStart(TEXT("Key"));S.ReplaceInline(TEXT("Digit"),TEXT(""));if(S==TEXT("Space"))S=TEXT("SpaceBar");if(S==TEXT("ShiftLeft"))S=TEXT("LeftShift");if(S==TEXT("ShiftRight"))S=TEXT("RightShift");if(S==TEXT("ControlLeft"))S=TEXT("LeftControl");if(S==TEXT("ControlRight"))S=TEXT("RightControl");return FKey(*S);}
}
AValopracPawn::AValopracPawn(){PrimaryActorTick.bCanEverTick=true;Capsule=CreateDefaultSubobject<UCapsuleComponent>(TEXT("Body"));RootComponent=Capsule;Capsule->InitCapsuleSize(28,92.5);Capsule->SetCollisionResponseToChannel(ECC_Visibility,ECR_Ignore);Camera=CreateDefaultSubobject<UCameraComponent>(TEXT("Camera"));Camera->SetupAttachment(Capsule);Camera->SetRelativeLocation({0,0,71.5});Camera->bUsePawnControlRotation=false;GunRoot=CreateDefaultSubobject<USceneComponent>(TEXT("Weapon"));GunRoot->SetupAttachment(Camera);Gun=CreateDefaultSubobject<UValopracGun>(TEXT("Gun"));Gun->SetupAttachment(GunRoot);
 // Browser KNIFE_VIEW_ROOT (.17,-.15,-.46) in camera space.
 KnifeRoot=CreateDefaultSubobject<USceneComponent>(TEXT("Knife"));KnifeRoot->SetupAttachment(Camera);KnifeRoot->SetRelativeLocation({46,17,-15});KnifeRoot->SetVisibility(false,true);
#if VALOPRAC_WITH_STREAMING
 Bridge=CreateDefaultSubobject<UPixelStreaming2Input>(TEXT("PixelStreamingBridge"));
#endif
AutoPossessPlayer=EAutoReceiveInput::Player0;
 Keys={{TEXT("forward"),EKeys::W},{TEXT("backward"),EKeys::S},{TEXT("left"),EKeys::A},{TEXT("right"),EKeys::D},{TEXT("walk"),EKeys::LeftShift},{TEXT("crouch"),EKeys::LeftControl},{TEXT("jump"),EKeys::SpaceBar},{TEXT("reload"),EKeys::R},{TEXT("weapons"),EKeys::B}};
}
void AValopracPawn::BeginPlay(){Super::BeginPlay();LastContact=FPlatformTime::Seconds();Session=FPlatformMisc::GetEnvironmentVariable(TEXT("VALOPRAC_SESSION_ID"));if(Session.IsEmpty())Session=TEXT("local");
 Movement.config=valoprac::movementProfile();Capsule->SetCapsuleRadius(float(Movement.config.radius*100));for(int I=0;I<3;I++)Weapons.emplace_back(valoprac::profile(I),Seed+I*907);MeshData=Read(TEXT("weapon-meshes.json"));
#if VALOPRAC_WITH_STREAMING
 if(auto* Input=Cast<UPixelStreaming2Input>(Bridge))Input->OnInputEvent.AddDynamic(this,&AValopracPawn::Command);
#endif

 SetActorLocation({-500,0,92.5});for(auto Id:Ids)for(auto Action:{TEXT("fire"),TEXT("reload"),TEXT("equip"),TEXT("elimination")}){FString Name=FString(Id)+TEXT("_")+Action;Sounds.Add(Name,LoadObject<USoundBase>(nullptr,*(TEXT("/Game/Audio/")+Name+TEXT(".")+Name)));}
 if(MeshData){const TArray<TSharedPtr<FJsonValue>>* Knife=nullptr;if(MeshData->TryGetArrayField(TEXT("knife"),Knife))BuildParts(*Knife,KnifeRoot,KnifeParts);KnifeRoot->SetVisibility(false,true);}
 BuildWeapon();ResetTargets();if(auto* PC=Cast<APlayerController>(GetController())){PC->bShowMouseCursor=false;PC->SetInputMode(FInputModeGameOnly());}
 // Native client: a local session (desktop installer, or a streaming worker started
 // without a session id) starts in the profile's map with its sensitivity, field of
 // view and weapon; Esc opens the pause menu.
 if(Session==TEXT("local")){Desktop=true;const FValopracProfile Profile=ValopracNative::LoadProfile();
  Sensitivity=Profile.Sensitivity;AdsSensitivity=Profile.AdsSensitivity;Fov=Profile.FieldOfView;Quality=Profile.Quality;if(Camera)Camera->SetFieldOfView(float(Fov));
  Primary=Profile.Weapon==TEXT("rifleB")?1:0;Switch(Profile.Weapon==TEXT("sheriff")?2:Primary);
  ValopracNative::ListMaps(MapIds,MapTitles);ApplyMap(Profile.Map);MenuMap=FMath::Max(0,MapIds.IndexOfByKey(MapId));
  Paused=false;Send();}
}
void AValopracPawn::SetupPlayerInputComponent(UInputComponent* C){Super::SetupPlayerInputComponent(C);C->BindKey(EKeys::LeftMouseButton,IE_Pressed,this,&AValopracPawn::FireDown);C->BindKey(EKeys::LeftMouseButton,IE_Released,this,&AValopracPawn::FireUp);C->BindKey(EKeys::RightMouseButton,IE_Pressed,this,&AValopracPawn::AdsDown);C->BindKey(EKeys::RightMouseButton,IE_Released,this,&AValopracPawn::AdsUp);C->BindKey(EKeys::One,IE_Pressed,this,&AValopracPawn::SelectOne);C->BindKey(EKeys::Two,IE_Pressed,this,&AValopracPawn::SelectTwo);C->BindKey(EKeys::Three,IE_Pressed,this,&AValopracPawn::SelectThree);C->BindKey(EKeys::Escape,IE_Pressed,this,&AValopracPawn::TogglePause);}
void AValopracPawn::ClearInput(){Input=valoprac::Input();AdsToggled=false;}
void AValopracPawn::FireDown(){if(!Paused){Input.fire=true;Input.presses=1;}}void AValopracPawn::FireUp(){Input.fire=false;}
void AValopracPawn::AdsDown(){if(Paused)return;if(AdsToggle)AdsToggled=!AdsToggled;Input.ads=AdsToggle?AdsToggled:true;}void AValopracPawn::AdsUp(){if(!AdsToggle)Input.ads=false;}
void AValopracPawn::Reload(){Input.reload=true;}
// Desktop slots follow the browser (weaponForSlot): 1 primary, 2 sidearm, 3 knife.
// The streaming bridge keeps its original 1/2/3 = rifleA/rifleB/sheriff mapping.
void AValopracPawn::SelectOne(){Switch(Desktop?Primary:0);}void AValopracPawn::SelectTwo(){Switch(Desktop?2:1);}void AValopracPawn::SelectThree(){if(Desktop)EquipKnife();else Switch(2);}void AValopracPawn::OpenMenu(){Paused=true;ClearInput();Send();}
void AValopracPawn::Tick(float Delta){Super::Tick(Delta);if(Weapons.empty())return;auto* PC=Cast<APlayerController>(GetController());if(!PC)return;
 if(Desktop&&Paused)MenuInput(PC);
 if(!Paused&&Session!=TEXT("local")&&FPlatformTime::Seconds()-LastContact>3){Paused=true;ClearInput();for(auto& V:Voices)if(V.IsValid())V->Stop();Send();}
 if(!Paused&&!Finished){if(Delta>.5f){Paused=true;ClearInput();Send();return;}Input.forward=int(PC->IsInputKeyDown(Keys[TEXT("forward")]))-int(PC->IsInputKeyDown(Keys[TEXT("backward")]));Input.strafe=int(PC->IsInputKeyDown(Keys[TEXT("right")]))-int(PC->IsInputKeyDown(Keys[TEXT("left")]));Input.walk=PC->IsInputKeyDown(Keys[TEXT("walk")]);Input.crouch=PC->IsInputKeyDown(Keys[TEXT("crouch")]);Input.jump|=PC->WasInputKeyJustPressed(Keys[TEXT("jump")]);Input.reload|=PC->WasInputKeyJustPressed(Keys[TEXT("reload")]);if(PC->WasInputKeyJustPressed(Keys[TEXT("weapons")])){OpenMenu();return;}
 float X=0,Y=0;PC->GetInputMouseDelta(X,Y);auto& W=Weapons[WeaponId];double Scale=Sensitivity*Degrees*(!KnifeOut&&W.ads&&W.reloadUntil<0&&Time>=W.equipUntil?AdsSensitivity/W.p.adsZoom:1);auto R=W.recoil.compensate(Y*Scale,-X*Scale,W.p.cameraScale);Pitch=FMath::Clamp(Pitch+R[0],-85.0,85.0);Yaw+=R[1];Clock.advance(Delta,[this](double Dt){FixedStep(Dt);});}
 auto& W=Weapons[WeaponId];double Alpha=FMath::Clamp(Clock.debt/valoprac::Dt,0.0,1.0);auto& A=Movement.previous;auto& B=Movement.position;FVector Foot(float(-(A.z+(B.z-A.z)*Alpha)*100),float((A.x+(B.x-A.x)*Alpha)*100),float((A.y+(B.y-A.y)*Alpha)*100));
 Camera->SetWorldLocation(Foot+FVector(0,0,float((1.64-.52*Movement.crouch)*100)));Camera->SetWorldRotation(FRotator(float(FMath::Clamp(Pitch+W.recoil.pitch,-89.0,89.0)),float(-Yaw-W.recoil.yaw),0));
 double DesiredFov=!Paused&&!KnifeOut&&W.ads&&W.reloadUntil<0&&Time>=W.equipUntil?FMath::RadiansToDegrees(2*std::atan(std::tan(FMath::DegreesToRadians(Fov)*.5)/W.p.adsZoom)):Fov;Camera->SetFieldOfView(FMath::FInterpTo(Camera->FieldOfView,float(DesiredFov),Delta,18));
 const bool Hd=Gun&&Gun->IsLoaded();double Age=Time-W.lastShot,Kick=Hd?0:std::exp(-Age*23);double Reload=W.reloadUntil>=0?FMath::Clamp((Time-W.reloadStarted)/W.p.reloadTime,0.0,1.0):0;double Equip=FMath::Clamp(W.equipUntil-Time,0.0,1.0);FVector Hip(42,20,-18),Ads(39,0,-6);double Blend=!Paused&&W.ads&&W.reloadUntil<0&&Time>=W.equipUntil?1:0;FVector Pose=FMath::Lerp(Hip,Ads,float(Blend));Pose.X-=float(Kick*(WeaponId==2?8:4));Pose.Z-=float(std::sin(Reload*valoprac::Pi)*16+Equip*28);Pose.Y+=float(std::sin(Time*2)*.15+std::sin(Time*9)*Movement.speed*.14);FRotator Turn(float(Kick*(WeaponId==2?14:5)+std::sin(Reload*valoprac::Pi)*18),0,float(std::sin(Reload*valoprac::Pi)*-23));
 // 13.14: the HD gun moves its own parts and adds its recoil springs to the hand pose.
 if(Hd){Pose+=Gun->RecoilOffset();Turn+=Gun->RecoilRotation();if(!KnifeOut)Gun->Animate(Time,Reload);}
 GunRoot->SetRelativeLocation(Pose);GunRoot->SetRelativeRotation(Turn);
 for(UProceduralMeshComponent* Part:GunParts){if(Part->ComponentHasTag(TEXT("magazine")))Part->SetRelativeLocation({0,0,float(-std::sin(Reload*valoprac::Pi)*16)});if(Part->ComponentHasTag(TEXT("cylinder")))Part->SetRelativeRotation(FRotator(0,float(std::sin(Reload*valoprac::Pi)*65),float(W.magazineShot*60)));}
 if(KnifeOut){
  // Original swing curves (not the browser keyframes): slash sweeps right-to-left,
  // stab thrusts forward; the draw lifts the blade from below the screen.
  const double Draw=FMath::Clamp((KnifeEquipUntil-Time)/KnifeEquip,0.0,1.0),Phase=FMath::Clamp((Time-SwingStart)/(SwingStab?Stab.Swing:Slash.Swing),0.0,1.0);
  const double Arc=Phase<1?std::sin(Phase*valoprac::Pi):0;FVector P(46,17,-15);FRotator R(0,0,0);
  if(Phase<1&&!SwingStab){R.Yaw=float(40-Phase*85);R.Roll=float(-Arc*35);P.Y-=float(Arc*10);}
  if(Phase<1&&SwingStab){P.X+=float(Arc*22);P.Y-=float(Arc*8);R.Pitch=float(-Arc*8);}
  P.Z-=float(Draw*30+std::sin(Time*9)*Movement.speed*.12);R.Pitch+=float(Draw*-35);KnifeRoot->SetRelativeLocation(P);KnifeRoot->SetRelativeRotation(R);}
}
void AValopracPawn::FixedStep(double Dt){if(Paused||Finished)return;Time+=Dt;auto& W=Weapons[WeaponId];const bool RequestedAds=Input.ads;
 if(KnifeOut){if(Time>=KnifeEquipUntil&&Time>=KnifeReadyAt){if(Input.ads)Melee(true);else if(Input.fire||Input.presses)Melee(false);}Input.ads=false;W.ads=false;Movement.modifier=KnifeRun;}
 else{Input.ads=Input.ads&&W.p.adsZoom>1&&W.reloadUntil<0&&Time>=W.equipUntil;W.ads=Input.ads;Movement.modifier=Input.ads?W.p.adsMoveModifier:1;}Brake.update(Input,FMath::DegreesToRadians(Yaw),Movement,Time);Movement.step(Input,FMath::DegreesToRadians(Yaw),Dt,Time);
 Capsule->SetCapsuleHalfHeight(float(92.5-25*Movement.crouch));FVector Desired(float(-Movement.position.z*100),float(Movement.position.x*100),float(Movement.position.y*100+Capsule->GetScaledCapsuleHalfHeight()));FHitResult Collision;SetActorLocation(Desired,true,&Collision);if(Collision.IsValidBlockingHit()){FVector Actual=GetActorLocation();Movement.position={Actual.Y/100,(Actual.Z-Capsule->GetScaledCapsuleHalfHeight())/100,-Actual.X/100};if(FMath::Abs(Collision.Normal.Y)>.5)Movement.velocity.x=0;if(FMath::Abs(Collision.Normal.X)>.5)Movement.velocity.z=0;}
 Movement.speed=std::hypot(Movement.velocity.x,Movement.velocity.z);Brake.observe(Movement,Time);Analysis.observeBrake(Brake);
 for(ATrainingTarget* T:Targets){if(!T->Enabled)continue;if(T->Active&&T->Behavior==TEXT("appearing")&&Time-T->SpawnTime>2){T->Active=false;T->DeadAt=Time;T->SetActorEnableCollision(false);}T->Step(Time,Dt);if(!T->Active&&Time-T->DeadAt>=SpawnInterval){FVector P=T->Anchor;if(MapAngles.Num()==0&&(Mode==TEXT("precision")||Behavior==TEXT("appearing")))P.Y=float(T->Random.range(-850,850));T->SpawnAt(P,Time,Seed+T->Generation*31+Targets.IndexOfByKey(T));}}
 if(!KnifeOut){double PreviousReload=W.reloadUntil;W.step(Time,Dt,Input,[this](){Fire();if(Gun)Gun->Shot(Time,WeaponId==2?1.8:1);});if(PreviousReload<0&&W.reloadUntil>=0)Play(TEXT("reload"));}for(int I=0;I<3;I++)if(I!=WeaponId||KnifeOut){auto& Other=Weapons[I];Other.recoil.recover(Dt,Other.p,Time-Other.lastShot);Other.bloom=std::max(0.0,Other.bloom-Other.p.bloomRecovery*Dt);}
 SampleTracking();Input.ads=RequestedAds;Input.presses=0;Input.jump=false;Input.reload=false;if(Time>=NextState){NextState=Time+.1;Send();}if(Mode!=TEXT("free")&&Time>=Duration){Finished=true;Paused=true;ClearInput();Send(TEXT("finished"));}
}
void AValopracPawn::Play(const FString& Action){Voices.RemoveAll([](const auto& V){return !V.IsValid()||!V->IsPlaying();});if(Voices.Num()>=48){if(Voices[0].IsValid())Voices[0]->Stop();Voices.RemoveAt(0);}auto* Sound=Sounds.Find(FString(Ids[WeaponId])+TEXT("_")+Action);if(Sound&&*Sound){float Volume=float(MasterVolume*(Action==TEXT("fire")?FiringVolume:Action==TEXT("elimination")?FeedbackVolume:HandlingVolume));if(auto* Voice=UGameplayStatics::SpawnSound2D(this,*Sound,Volume))Voices.Add(Voice);}}
void AValopracPawn::Switch(int Id){if(Id<0||Id>2||(Id==WeaponId&&!KnifeOut)||Weapons.empty())return;for(auto& V:Voices)if(V.IsValid())V->Stop();Voices.Empty();ClearInput();if(KnifeOut){KnifeOut=false;KnifeRoot->SetVisibility(false,true);GunRoot->SetVisibility(true,true);}WeaponId=Id;Weapons[Id].equip(Time);BuildWeapon();Play(TEXT("equip"));Send();}
void AValopracPawn::EquipKnife(){if(KnifeOut||Weapons.empty())return;for(auto& V:Voices)if(V.IsValid())V->Stop();Voices.Empty();ClearInput();Weapons[WeaponId].ads=false;Weapons[WeaponId].reloadUntil=-1;KnifeOut=true;KnifeEquipUntil=Time+KnifeEquip;SwingStart=-100;GunRoot->SetVisibility(false,true);KnifeRoot->SetVisibility(true,true);Send();}
void AValopracPawn::Melee(bool bStab){
 const FKnifeAttack& A=bStab?Stab:Slash;KnifeReadyAt=Time+A.Recovery;SwingStart=Time;SwingStab=bStab;
 const auto& M=Movement;const double Eye=M.config.standingEyeHeight+(M.config.crouchingEyeHeight-M.config.standingEyeHeight)*M.crouch;
 const FVector Origin(float(-M.position.z*100),float(M.position.x*100),float((M.position.y+Eye)*100));
 const double P=FMath::DegreesToRadians(Pitch),Y=FMath::DegreesToRadians(Yaw);const FVector Direction(float(std::cos(Y)*std::cos(P)),float(-std::sin(Y)*std::cos(P)),float(std::sin(P)));
 FCollisionQueryParams Query(SCENE_QUERY_STAT(ValopracMelee),false,this);FHitResult Hit;const double Range=A.Range*100;
 const bool Blocking=GetWorld()->LineTraceSingleByChannel(Hit,Origin,Origin+Direction*Range,ECC_Visibility,Query);
 ATrainingTarget* Target=Cast<ATrainingTarget>(Hit.GetActor());FName Zone=Target&&Hit.GetComponent()&&Hit.GetComponent()->ComponentTags.Num()?Hit.GetComponent()->ComponentTags[0]:FName(TEXT("miss"));double Best=Target?Hit.Distance:DBL_MAX;
 if(!Target||!Target->Active){Target=nullptr;Best=DBL_MAX;
  // The blade sweeps an arc: accept the nearest visible target inside the cone,
  // aimed a quarter metre under the head as in Simulation.melee.
  const double Limit=std::cos(FMath::DegreesToRadians(A.Cone));
  for(ATrainingTarget* Candidate:Targets){if(!Candidate->Enabled||!Candidate->Active)continue;const FVector Point=Candidate->HeadPosition()-FVector(0,0,25*Candidate->GetActorScale3D().Z);const double D=FVector::Dist(Point,Origin);if(D>Range||D>=Best)continue;
   if(FVector::DotProduct((Point-Origin).GetSafeNormal(),Direction)<Limit)continue;
   FHitResult Wall;if(GetWorld()->LineTraceSingleByChannel(Wall,Origin,Point,ECC_Visibility,Query)&&Wall.GetActor()!=Candidate)continue;
   Target=Candidate;Zone=TEXT("torso");Best=D;}
 }
 if(!Target){Send();return;}
 double Damage=A.Damage;const FVector Face=FRotator(0,Target->FacingYaw,0).Vector();if(FVector::DotProduct(GetActorLocation()-Target->GetActorLocation(),Face)<0)Damage*=2;
 LastHitAt=Time;LastHitZone=Zone.ToString();const bool FirstOnTarget=Target->ShotsReceived==0;const int Id=Targets.IndexOfByKey(Target);
 // Knife kills by health (or on any hit under the "any" rule), never by zone alone.
 if(Target->Hit(TEXT("torso"),Damage,false,AnyHit,Time))Analysis.recordKill({Time,Time-Target->SpawnTime,Id,Target->Generation,FirstOnTarget});
 Send();}
void AValopracPawn::BuildWeapon(){for(UProceduralMeshComponent* P:GunParts)P->DestroyComponent();GunParts.Empty();
 // 13.14: the HD gun from Content/Weapons; the flat-colour meshes in weapon-meshes.json stay as the fallback.
 if(Gun&&Gun->Load(Ids[WeaponId])){if(KnifeOut)GunRoot->SetVisibility(false,true);return;}if(!MeshData)return;auto Obj=MeshData->GetObjectField(TEXT("weapons"));BuildParts(Obj->GetArrayField(Ids[WeaponId]),GunRoot,GunParts);if(KnifeOut)GunRoot->SetVisibility(false,true);}
void AValopracPawn::BuildParts(const TArray<TSharedPtr<FJsonValue>>& Meshes,USceneComponent* Parent,TArray<TObjectPtr<UProceduralMeshComponent>>& Out){for(const auto& Value:Meshes){auto M=Value->AsObject();auto* Mesh=NewObject<UProceduralMeshComponent>(this);Mesh->SetupAttachment(Parent);Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);Mesh->SetCastShadow(false);Mesh->ComponentTags.Add(*M->GetStringField(TEXT("part")));Mesh->RegisterComponent();Out.Add(Mesh);TArray<FVector> V,N;TArray<int32> I;TArray<FVector2D> UV;auto& Positions=M->GetArrayField(TEXT("positions"));auto& Normals=M->GetArrayField(TEXT("normals"));auto& Uvs=M->GetArrayField(TEXT("uvs"));for(int K=0;K<Positions.Num();K+=3){V.Add({-Positions[K+2]->AsNumber()*100,Positions[K]->AsNumber()*100,Positions[K+1]->AsNumber()*100});N.Add({-Normals[K+2]->AsNumber(),Normals[K]->AsNumber(),Normals[K+1]->AsNumber()});}for(const auto& Ind:M->GetArrayField(TEXT("indices")))I.Add(int32(Ind->AsNumber()));for(int K=0;K<Uvs.Num();K+=2)UV.Add({Uvs[K]->AsNumber(),Uvs[K+1]->AsNumber()});for(int K=0;K<I.Num();K+=3)Swap(I[K+1],I[K+2]);Mesh->CreateMeshSection(0,V,I,N,UV,TArray<FColor>(),TArray<FProcMeshTangent>(),false);auto& C=M->GetArrayField(TEXT("color"));auto& E=M->GetArrayField(TEXT("emissive"));Mesh->SetMaterial(0,ARangeGeometry::Material(this,FLinearColor(C[0]->AsNumber(),C[1]->AsNumber(),C[2]->AsNumber()),M->GetNumberField(TEXT("roughness")),M->GetNumberField(TEXT("metallic")),FLinearColor(E[0]->AsNumber(),E[1]->AsNumber(),E[2]->AsNumber())));}}
void AValopracPawn::ResetTargets(){while(Targets.Num()<12){auto* T=GetWorld()->SpawnActor<ATrainingTarget>();Targets.Add(T);}int Count=Mode==TEXT("free")&&AnalysisWall?0:(Mode==TEXT("free")||Mode==TEXT("tracking"))&&Behavior==TEXT("peek")?1:Mode==TEXT("free")?TargetCount:Mode==TEXT("spray")?1:Mode==TEXT("braking")?3:5;if(MapAngles.Num())Count=FMath::Min(Count,MapAngles.Num());/* one target per defender angle, never stacked */for(int I=0;I<Targets.Num();I++){ATrainingTarget* T=Targets[I];T->Enabled=I<Count;T->Active=I<Count;T->SetActorHiddenInGame(I>=Count);T->SetActorEnableCollision(I<Count);if(I>=Count)continue;T->Behavior=Mode==TEXT("tracking")||Mode==TEXT("free")?Behavior:TEXT("stationary");T->SpeedMultiplier=Mode==TEXT("free")?TargetSpeed:1;T->SetActorScale3D(FVector(Mode==TEXT("free")?Size:1));FVector P(((Mode==TEXT("free")?Distance:20)-5)*100,float((I-(Count-1)*.5)*260),0);if(T->Behavior==TEXT("peek"))P={1700,-1000,0};T->FacingYaw=180.f;
  // Exported maps: targets stand on the map's defender angles, facing the spawn.
  if(MapAngles.Num()){P=MapAngles[I%MapAngles.Num()];const FVector To=MapSpawn-P;T->FacingYaw=float(FMath::RadiansToDegrees(std::atan2(To.Y,To.X)));}
  T->SpawnAt(P,Time,Seed+I*101);}}
void AValopracPawn::Configure(const TSharedPtr<FJsonObject>& P){const FString PreviousMode=Mode,PreviousBehavior=Behavior;const double PreviousDistance=Distance,PreviousSize=Size,PreviousSpeed=TargetSpeed,PreviousInterval=SpawnInterval;const int PreviousCount=TargetCount;const bool PreviousWall=AnalysisWall;FString NewMode;if(P->TryGetStringField(TEXT("mode"),NewMode)&&TArray<FString>{TEXT("free"),TEXT("precision"),TEXT("braking"),TEXT("spray"),TEXT("tracking")}.Contains(NewMode))Mode=NewMode;const TSharedPtr<FJsonObject>* Ptr=nullptr;if(!P->TryGetObjectField(TEXT("settings"),Ptr))return;auto S=*Ptr;
 auto Number=[&](const TCHAR* Name,double& Value,double Lo,double Hi){double V;if(S->TryGetNumberField(Name,V)&&FMath::IsFinite(V))Value=FMath::Clamp(V,Lo,Hi);};Number(TEXT("sensitivity"),Sensitivity,.01,5);Number(TEXT("degreesPerCount"),Degrees,.005,.3);Number(TEXT("adsSensitivity"),AdsSensitivity,.1,2);Number(TEXT("fov"),Fov,60,120);Number(TEXT("duration"),Duration,15,600);Number(TEXT("targetDistance"),Distance,5,32);Number(TEXT("targetSize"),Size,.5,2);Number(TEXT("targetSpeed"),TargetSpeed,0,2.5);Number(TEXT("spawnInterval"),SpawnInterval,.1,10);Number(TEXT("volume"),MasterVolume,0,1);Number(TEXT("firingVolume"),FiringVolume,0,1);Number(TEXT("handlingVolume"),HandlingVolume,0,1);Number(TEXT("feedbackVolume"),FeedbackVolume,0,1);double Count=TargetCount;Number(TEXT("targetCount"),Count,1,12);TargetCount=int(Count);S->TryGetBoolField(TEXT("analysisWall"),AnalysisWall);S->TryGetStringField(TEXT("behavior"),Behavior);FString Rule=TEXT("head"),Ads;S->TryGetStringField(TEXT("eliminationRule"),Rule);HeadOnly=Mode!=TEXT("free")||Rule==TEXT("head");AnyHit=Mode==TEXT("free")&&Rule==TEXT("any");S->TryGetStringField(TEXT("adsMode"),Ads);AdsToggle=Ads==TEXT("toggle");double RequestedSeed=Seed;Number(TEXT("seed"),RequestedSeed,1,4294967295.0);if(Time==0&&Seed!=uint32(RequestedSeed)){Seed=uint32(RequestedSeed);Weapons.clear();for(int I=0;I<3;I++)Weapons.emplace_back(valoprac::profile(I),Seed+I*907);ResetTargets();}
 for(auto& W:Weapons){S->TryGetBoolField(TEXT("infiniteReserve"),W.infinite);S->TryGetBoolField(TEXT("autoReload"),W.autoReload);}
 const TSharedPtr<FJsonObject>* B;if(S->TryGetObjectField(TEXT("bindings"),B))for(auto& Key:Keys){FString K;if((*B)->TryGetStringField(Key.Key,K)){FKey Candidate=BrowserKey(K);if(Candidate.IsValid())Key.Value=Candidate;}}
 FString Preset;S->TryGetStringField(TEXT("graphicsPreset"),Preset);int Quality=Preset==TEXT("low")?0:Preset==TEXT("high")?2:Preset==TEXT("ultra")?3:1;if(GEngine)if(auto* G=GEngine->GetGameUserSettings()){G->SetOverallScalabilityLevel(Quality);
 auto Q=[&](const FString& V){return V==TEXT("off")?0:V==TEXT("low")?0:V==TEXT("high")?2:V==TEXT("ultra")?3:1;};FString Value;
 if(S->TryGetStringField(TEXT("shadowQuality"),Value))G->SetShadowQuality(Q(Value));if(S->TryGetStringField(TEXT("textureQuality"),Value))G->SetTextureQuality(Q(Value));if(S->TryGetStringField(TEXT("effectsQuality"),Value))G->SetVisualEffectQuality(Q(Value));bool Enabled=true;if(S->TryGetBoolField(TEXT("antialias"),Enabled))G->SetAntiAliasingQuality(Enabled?Quality:0);if(S->TryGetBoolField(TEXT("postProcessing"),Enabled))G->SetPostProcessingQuality(Enabled?Quality:0);
 double Limit=120;Number(TEXT("frameLimit"),Limit,0,240);G->SetFrameRateLimit(Limit);double Scale=1;Number(TEXT("renderScale"),Scale,.5,1.5);G->SetResolutionScaleValueEx(float(Scale*100));G->ApplyNonResolutionSettings();}
 if(PreviousMode!=Mode||PreviousBehavior!=Behavior||PreviousDistance!=Distance||PreviousSize!=Size||PreviousSpeed!=TargetSpeed||PreviousInterval!=SpawnInterval||PreviousCount!=TargetCount||PreviousWall!=AnalysisWall)ResetTargets();
}
void AValopracPawn::Command(const FString& Descriptor){if(Descriptor.Len()>65536)return;TSharedPtr<FJsonObject> O;if(!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Descriptor),O)||!O)return;double V=0,Seq=0;FString S,Type;if(!O->TryGetNumberField(TEXT("v"),V)||V!=1||!O->TryGetStringField(TEXT("session"),S)||S!=Session||!O->TryGetNumberField(TEXT("seq"),Seq)||Seq<1||Seq>9007199254740991.0||std::floor(Seq)!=Seq||!O->TryGetStringField(TEXT("type"),Type))return;LastContact=FPlatformTime::Seconds();int64 Q=int64(Seq);if(Q<=LastSeq){Send(TEXT("ack"),Q);return;}LastSeq=Q;const TSharedPtr<FJsonObject>* Ptr=nullptr;auto P=O->TryGetObjectField(TEXT("payload"),Ptr)?*Ptr:MakeShared<FJsonObject>();FString Error;
 if(Type==TEXT("configure"))Configure(P);else if(Type==TEXT("weapon")){FString W;P->TryGetStringField(TEXT("weapon"),W);int I=0;for(;I<3;I++)if(W==Ids[I]){Switch(I);break;}if(I==3)Error=TEXT("invalid-weapon");}
 else if(Type==TEXT("pause")){Paused=true;ClearInput();for(auto& X:Voices)if(X.IsValid())X->Stop();}
 else if(Type==TEXT("resume")){if(!Finished)Paused=false;}
 else if(Type==TEXT("ackEvents")){double Through=0;if(P->TryGetNumberField(TEXT("through"),Through)&&Through>=0&&Through<=9007199254740991.0&&std::floor(Through)==Through)Analysis.acknowledge(uint64_t(Through));else Error=TEXT("invalid-event-ack");}
 else if(Type==TEXT("resetTargets"))ResetTargets();else if(Type==TEXT("resetStats")){Analysis.reset();Brake=valoprac::Braking();}
 else if(Type==TEXT("finish")){Finished=true;Paused=true;ClearInput();Send(TEXT("finished"),Q);return;}
 else if(Type!=TEXT("hello")&&Type!=TEXT("ping"))Error=TEXT("unsupported-command");Send(TEXT("ack"),Q,Error);
}
void AValopracPawn::Send(const TCHAR* Type,int64 Ack,const FString& Error){if(Weapons.empty())return;auto& W=Weapons[WeaponId];auto O=MakeShared<FJsonObject>();O->SetNumberField(TEXT("v"),1);O->SetStringField(TEXT("session"),Session);O->SetNumberField(TEXT("revision"),++Revision);O->SetStringField(TEXT("type"),Type);if(Ack)O->SetNumberField(TEXT("ack"),Ack);O->SetStringField(TEXT("weapon"),KnifeOut?TEXT("knife"):Ids[WeaponId]);O->SetStringField(TEXT("mode"),Mode);O->SetNumberField(TEXT("ammo"),W.ammo);O->SetNumberField(TEXT("reserve"),W.infinite?-1:W.reserve);O->SetBoolField(TEXT("reloading"),W.reloadUntil>=0);O->SetBoolField(TEXT("paused"),Paused);O->SetNumberField(TEXT("time"),Time);O->SetNumberField(TEXT("shots"),double(Analysis.shots));O->SetNumberField(TEXT("hits"),double(Analysis.heads+Analysis.bodies+Analysis.limbs));O->SetNumberField(TEXT("heads"),double(Analysis.heads));O->SetNumberField(TEXT("eliminations"),double(Analysis.eliminations));O->SetNumberField(TEXT("speed"),Movement.speed);O->SetBoolField(TEXT("accurate"),Movement.accurate());O->SetNumberField(TEXT("recoilPitch"),W.recoil.pitch);O->SetNumberField(TEXT("recoilYaw"),W.recoil.yaw);if(!Error.IsEmpty())O->SetStringField(TEXT("error"),Error);O->SetBoolField(TEXT("finished"),Finished);TSharedPtr<FJsonObject> A;const FString Json=UTF8_TO_TCHAR(Analysis.json().c_str());if(FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Json),A))O->SetObjectField(TEXT("analytics"),A);FString Out;FJsonSerializer::Serialize(O,TJsonWriterFactory<>::Create(&Out));
#if VALOPRAC_WITH_STREAMING
 if(auto* Stream=Cast<UPixelStreaming2Input>(Bridge))Stream->SendPixelStreaming2Response(Out);
#endif
}
void AValopracPawn::EndPlay(const EEndPlayReason::Type Reason){for(auto& V:Voices)if(V.IsValid())V->Stop();Voices.Empty();
#if VALOPRAC_WITH_STREAMING
 if(auto* Stream=Cast<UPixelStreaming2Input>(Bridge))Stream->OnInputEvent.RemoveDynamic(this,&AValopracPawn::Command);
#endif
 Super::EndPlay(Reason);}

// ---- Desktop client: pause menu, map switching, profile ----
void AValopracPawn::Teleport(const FVector& Foot,float UnrealYaw){
 // Movement.position is the source of truth (FixedStep moves the capsule from it),
 // so a teleport rewrites it in browser metres.
 Movement.position={Foot.Y/100,Foot.Z/100,-Foot.X/100};Movement.previous=Movement.position;Movement.velocity={};Movement.speed=0;
 SetActorLocation(Foot+FVector(0,0,Capsule->GetScaledCapsuleHalfHeight()));Yaw=-UnrealYaw;Pitch=0;}
void AValopracPawn::ApplyMap(const FString& Id){
 auto* GM=GetWorld()?Cast<AValopracGameMode>(GetWorld()->GetAuthGameMode()):nullptr;if(!GM)return;FValopracMap Map;
 if(!GM->EnsureMap(Id,Map)&&!GM->EnsureMap(TEXT("range"),Map))return;
 MapId=Map.Id;MapTitle=Map.Title;MapAngles=Map.Angles;MapSpawn=Map.Spawn;Teleport(Map.Spawn,Map.SpawnYaw);ResetTargets();}
void AValopracPawn::SaveProfile(){FValopracProfile P;P.Map=MapId;P.Weapon=Ids[Primary];P.Quality=Quality;P.Sensitivity=Sensitivity;P.AdsSensitivity=AdsSensitivity;P.FieldOfView=Fov;P.bLoaded=true;ValopracNative::SaveProfile(P);}
void AValopracPawn::TogglePause(){if(!Desktop){OpenMenu();return;}if(Paused)Resume();else{Paused=true;ClearInput();for(auto& V:Voices)if(V.IsValid())V->Stop();MenuMap=FMath::Max(0,MapIds.IndexOfByKey(MapId));Send();}}
void AValopracPawn::Resume(){
 if(MapIds.IsValidIndex(MenuMap)&&MapIds[MenuMap]!=MapId){ApplyMap(MapIds[MenuMap]);Analysis.reset();Brake=valoprac::Braking();}
 if(KnifeOut==false&&WeaponId!=2&&WeaponId!=Primary)Switch(Primary);
 FValopracProfile Q;Q.Quality=Quality;Q.FrameRateLimit=0;ValopracNative::ApplyQuality(Q);SaveProfile();
 Finished=false;Paused=false;ClearInput();Send();}
void AValopracPawn::MenuInput(APlayerController* PC){
 auto Pressed=[PC](const FKey& K){return PC->WasInputKeyJustPressed(K);};const int Maps=FMath::Max(1,MapIds.Num());
 if(Pressed(EKeys::Up))MenuMap=(MenuMap+Maps-1)%Maps;if(Pressed(EKeys::Down))MenuMap=(MenuMap+1)%Maps;
 if(Pressed(EKeys::Left)||Pressed(EKeys::Right))Primary=1-Primary;
 if(Pressed(EKeys::Hyphen))Sensitivity=FMath::Clamp(Sensitivity-.01,.01,5.0);if(Pressed(EKeys::Equals))Sensitivity=FMath::Clamp(Sensitivity+.01,.01,5.0);
 if(Pressed(EKeys::LeftBracket))Fov=FMath::Clamp(Fov-1,80.0,110.0);if(Pressed(EKeys::RightBracket))Fov=FMath::Clamp(Fov+1,80.0,110.0);
 if(Pressed(EKeys::G))Quality=Quality==TEXT("ultra")?TEXT("high"):TEXT("ultra");
 if(Pressed(EKeys::R)){Analysis.reset();Brake=valoprac::Braking();ResetTargets();}
 if(Pressed(EKeys::Enter))Resume();
 if(Pressed(EKeys::Q)){SaveProfile();UKismetSystemLibrary::QuitGame(this,PC,EQuitPreference::Quit,false);}
}
