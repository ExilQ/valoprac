#include "TrainingTarget.h"
#include "RangeGeometry.h"
#include "Components/StaticMeshComponent.h"
#include "Components/PoseableMeshComponent.h"
#include "Engine/SkeletalMesh.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

// Desktop client: the 11 hit parts follow the browser Target rig
// (src/engine/targets/Target.ts, exported to Content/Data/character-rig.json by
// scripts/export-unreal-character.mjs). Browser metres (+Y up, target faces +Z)
// map to Unreal centimetres as (-z, x, y) * 100, so the target faces local -X.
// Status: written against UE 5.7 APIs, NOT compiled in the authoring environment.

namespace {
FVector Ue(const TArray<TSharedPtr<FJsonValue>>& A,double Scale=100){return A.Num()>=3?FVector(-A[2]->AsNumber()*Scale,A[0]->AsNumber()*Scale,A[1]->AsNumber()*Scale):FVector::ZeroVector;}
// The browser-to-Unreal axis map is a reflection, so a rotation (x,y,z,w) keeps
// its angle and its axis becomes -(M a) = (z, -x, -y).
FQuat UeQuat(const TArray<TSharedPtr<FJsonValue>>& Q){return Q.Num()==4?FQuat(Q[2]->AsNumber(),-Q[0]->AsNumber(),-Q[1]->AsNumber(),Q[3]->AsNumber()).GetNormalized():FQuat::Identity;}
TSharedPtr<FJsonObject> RigJson(){
 static TSharedPtr<FJsonObject> Cached;static bool Tried=false;if(Tried)return Cached;Tried=true;
 FString Text;if(FFileHelper::LoadFileToString(Text,*(FPaths::ProjectContentDir()/TEXT("Data/character-rig.json"))))FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text),Cached);
 return Cached;
}
// The 24 proper rotations that map axes onto axes (signed permutations, det +1).
TArray<FQuat> AxisRotations(){
 TArray<FQuat> Out;const int P[6][3]={{0,1,2},{0,2,1},{1,0,2},{1,2,0},{2,0,1},{2,1,0}};
 for(const auto& Perm:P)for(int S=0;S<8;S++){
  FVector Image[3]={FVector::ZeroVector,FVector::ZeroVector,FVector::ZeroVector};
  for(int I=0;I<3;I++)Image[Perm[I]][I]=((S>>I)&1)?-1.0:1.0; // v'[I] = sign * v[Perm[I]]
  const FMatrix M(Image[0],Image[1],Image[2],FVector::ZeroVector);
  if(M.Determinant()>0)Out.Add(FQuat(M).GetNormalized());
 }
 return Out;
}
}

ATrainingTarget::ATrainingTarget(){PrimaryActorTick.bCanEverTick=false;RootComponent=CreateDefaultSubobject<USceneComponent>(TEXT("Rig"));Upper=CreateDefaultSubobject<USceneComponent>(TEXT("Upper"));Upper->SetupAttachment(RootComponent);
 // Defaults mirror character-rig.json; ApplyRig() re-reads the file at first spawn.
 Head=Part(Upper,TEXT("head"),TEXT("head"),{0,0,168},{34,34,34},true);Chest=Part(Upper,TEXT("chest"),TEXT("torso"),{0,0,120.8f},{28,48,50});Part(Upper,TEXT("abdomen"),TEXT("torso"),{0,0,88.8f},{27,43,20});
 const TCHAR* Side[2]={TEXT("Left"),TEXT("Right")};
 for(int i=0;i<2;i++){float Sign=i==0?-1:1;
  auto* Arm=CreateDefaultSubobject<USceneComponent>(*FString::Printf(TEXT("arm%s"),Side[i]));Arm->SetupAttachment(Upper);Arm->SetRelativeLocation({0,Sign*34,136});Arms.Add(Arm);
  Part(Arm,*FString::Printf(TEXT("upperArm%s"),Side[i]),TEXT("arm"),{0,0,-20},{18,17,40});Part(Arm,*FString::Printf(TEXT("forearm%s"),Side[i]),TEXT("arm"),{-7,0,-50},{16,15,22});
  auto* Hip=CreateDefaultSubobject<USceneComponent>(*FString::Printf(TEXT("hip%s"),Side[i]));Hip->SetupAttachment(RootComponent);Hip->SetRelativeLocation({0,Sign*11.18f,79});Hips.Add(Hip);
  auto* Knee=CreateDefaultSubobject<USceneComponent>(*FString::Printf(TEXT("knee%s"),Side[i]));Knee->SetupAttachment(Hip);Knee->SetRelativeLocation({0,0,-37});Knees.Add(Knee);
  Part(Hip,*FString::Printf(TEXT("thigh%s"),Side[i]),TEXT("leg"),{0,0,-18.5f},{20,21,37});Part(Knee,*FString::Printf(TEXT("shin%s"),Side[i]),TEXT("leg"),{-1,0,-21},{18,18,42});}
 Body=CreateDefaultSubobject<UPoseableMeshComponent>(TEXT("Body"));Body->SetupAttachment(RootComponent);Body->SetCollisionEnabled(ECollisionEnabled::NoCollision);Body->SetVisibility(false);
}
UPrimitiveComponent* ATrainingTarget::Part(USceneComponent* Parent,const TCHAR* Name,FName Zone,const FVector& P,const FVector& Size,bool Sphere){auto* Mesh=CreateDefaultSubobject<UStaticMeshComponent>(Name);Mesh->SetupAttachment(Parent);Mesh->SetRelativeLocation(P);Mesh->SetRelativeScale3D(Size/100);Mesh->SetStaticMesh(LoadObject<UStaticMesh>(nullptr,Sphere?TEXT("/Engine/BasicShapes/Sphere.Sphere"):TEXT("/Engine/BasicShapes/Cube.Cube")));Mesh->SetCollisionEnabled(ECollisionEnabled::QueryOnly);Mesh->SetCollisionResponseToAllChannels(ECR_Ignore);Mesh->SetCollisionResponseToChannel(ECC_Visibility,ECR_Block);Mesh->ComponentTags.Add(Zone);Parts.Add(Mesh);PartsByName.Add(FName(Name),Mesh);return Mesh;}

void ATrainingTarget::ApplyRig(){
 if(bRigApplied)return;bRigApplied=true;
 if(PartsByName.Num()==0)for(UPrimitiveComponent* P:Parts)PartsByName.Add(P->GetFName(),P);
 const TSharedPtr<FJsonObject> Rig=RigJson();if(!Rig)return;
 TMap<FName,USceneComponent*> Pivots={{TEXT("upper"),Upper},{TEXT("armLeft"),Arms[0]},{TEXT("armRight"),Arms[1]},{TEXT("hipLeft"),Hips[0]},{TEXT("hipRight"),Hips[1]},{TEXT("kneeLeft"),Knees[0]},{TEXT("kneeRight"),Knees[1]}};
 for(const auto& V:Rig->GetArrayField(TEXT("pivots"))){const auto O=V->AsObject();if(USceneComponent** C=Pivots.Find(FName(O->GetStringField(TEXT("name"))))){(*C)->SetRelativeLocation(Ue(O->GetArrayField(TEXT("position"))));(*C)->SetRelativeRotation(UeQuat(O->GetArrayField(TEXT("rotation"))));}}
 for(const auto& V:Rig->GetArrayField(TEXT("parts"))){const auto O=V->AsObject();auto* Found=PartsByName.Find(FName(O->GetStringField(TEXT("name"))));if(!Found)continue;UPrimitiveComponent* P=*Found;
  P->SetRelativeLocation(Ue(O->GetArrayField(TEXT("position"))));P->SetRelativeRotation(UeQuat(O->GetArrayField(TEXT("rotation"))));
  P->SetRelativeScale3D(Ue(O->GetArrayField(TEXT("size"))).GetAbs()/100);}
 const TSharedPtr<FJsonObject>* H=nullptr;
 if(Rig->TryGetObjectField(TEXT("helpers"),H))for(const auto& E:(*H)->Values){const auto O=E.Value->AsObject();FHelper X;X.Bone=FName(E.Key);X.Parent=FName(O->GetStringField(TEXT("parent")));X.Child=FName(O->GetStringField(TEXT("child")));X.T=float(O->GetNumberField(TEXT("t")));O->TryGetBoolField(TEXT("level"),X.bLevel);Helpers.Add(X);}
}

FTransform ATrainingTarget::PartLocal(const UPrimitiveComponent* P)const{const FTransform R=P->GetComponentTransform().GetRelativeTransform(GetActorTransform());return FTransform(R.GetRotation(),R.GetLocation());}

void ATrainingTarget::InitBody(){
 // Runs once, with every pivot at rest. Fits the imported skeleton's reference
 // pose to the rig (axis order, handedness and units depend on the importer) and
 // records actor-local rest transforms for delta posing.
 if(bBodyTried)return;bBodyTried=true;
 USkeletalMesh* Mesh=LoadObject<USkeletalMesh>(nullptr,TEXT("/Game/Characters/SK_FieldAgent.SK_FieldAgent"));const TSharedPtr<FJsonObject> Rig=RigJson();
 if(!Mesh||!Rig){UE_LOG(LogTemp,Log,TEXT("VALOPRAC target: SK_FieldAgent not imported, drawing hit parts"));return;}
 Body->SetSkinnedAssetAndUpdate(Mesh);Body->SetRelativeTransform(FTransform::Identity);
 const auto& Bones=Rig->GetArrayField(TEXT("bones"));const auto& Rest=Rig->GetArrayField(TEXT("restBones"));
 TArray<FName> Names;TArray<FVector> Expected,Measured;
 for(int I=1;I<Bones.Num()&&I-1<Rest.Num();I++){const FName Name(*Bones[I]->AsString());if(Body->GetBoneIndex(Name)==INDEX_NONE)continue;const auto& M=Rest[I-1]->AsArray();if(M.Num()!=16)continue;
  const TArray<TSharedPtr<FJsonValue>> T={M[12],M[13],M[14]};Names.Add(Name);Expected.Add(Ue(T));Measured.Add(Body->GetBoneTransformByName(Name,EBoneSpaces::ComponentSpace).GetLocation());}
 const FName RootName(*(Bones.Num()?Bones[0]->AsString():FString(TEXT("root"))));const bool HasRoot=Body->GetBoneIndex(RootName)!=INDEX_NONE;
 if(Names.Num()<8){UE_LOG(LogTemp,Warning,TEXT("VALOPRAC target: SK_FieldAgent has %d of the rig bones, drawing hit parts"),Names.Num());return;}
 const FVector MeasuredRoot=HasRoot?Body->GetBoneTransformByName(RootName,EBoneSpaces::ComponentSpace).GetLocation():FVector::ZeroVector;
 double E2=0,M2=0;for(int I=0;I<Names.Num();I++){E2+=Expected[I].SizeSquared();M2+=(Measured[I]-MeasuredRoot).SizeSquared();}
 const double Scale=M2>0?FMath::Sqrt(E2/M2):1;double Best=DBL_MAX;FQuat BestRotation=FQuat::Identity;
 for(const FQuat& R:AxisRotations()){double Error=0;for(int I=0;I<Names.Num();I++)Error+=(R.RotateVector((Measured[I]-MeasuredRoot)*Scale)-Expected[I]).SizeSquared();if(Error<Best){Best=Error;BestRotation=R;}}
 const double Rms=FMath::Sqrt(Best/Names.Num());
 if(Rms>4){UE_LOG(LogTemp,Warning,TEXT("VALOPRAC target: SK_FieldAgent does not fit the rig (%.1f cm RMS), drawing hit parts"),Rms);return;}
 Calibration=FTransform(BestRotation,-BestRotation.RotateVector(MeasuredRoot*Scale),FVector(Scale));Body->SetRelativeTransform(Calibration);
 for(UPrimitiveComponent* P:Parts)PartRest.Add(P->GetFName(),PartLocal(P));
 TArray<FName> All;Body->GetBoneNames(All);for(const FName& Name:All)BoneRest.Add(Name,Body->GetBoneTransformByName(Name,EBoneSpaces::ComponentSpace)*Calibration);
 bSkinned=true;Body->SetVisibility(true);for(UPrimitiveComponent* P:Parts)P->SetHiddenInGame(true);
 UE_LOG(LogTemp,Log,TEXT("VALOPRAC target: SK_FieldAgent fitted (%.2f cm RMS, scale %.3f)"),Rms,Scale);
}

void ATrainingTarget::PoseBody(){
 if(!bSkinned)return;
 // Delta posing: a bone driven by a part moves rigidly with it,
 // Bone(now) = Bone(rest) * Part(rest)^-1 * Part(now), all actor-local.
 TMap<FName,FTransform> Delta;for(UPrimitiveComponent* P:Parts)if(const FTransform* R=PartRest.Find(P->GetFName()))Delta.Add(P->GetFName(),R->Inverse()*PartLocal(P));
 const FTransform ToComponent=Calibration.Inverse();
 for(const auto& Entry:Delta)if(const FTransform* R=BoneRest.Find(Entry.Key))Body->SetBoneTransformByName(Entry.Key,(*R*Entry.Value)*ToComponent,EBoneSpaces::ComponentSpace);
 // Helper bones (pelvis, shoulders, elbows, hips, knees, feet) blend their two
 // neighbours; some depend on other helpers, so resolve in passes.
 TArray<const FHelper*> Pending;for(const FHelper& H:Helpers)Pending.Add(&H);
 for(int Pass=0;Pass<4&&Pending.Num();Pass++)for(int I=Pending.Num()-1;I>=0;I--){const FHelper& H=*Pending[I];const FTransform* R=BoneRest.Find(H.Bone);
  if(!R){Pending.RemoveAt(I);continue;}const FTransform* A=Delta.Find(H.Parent);const FTransform* B=Delta.Find(H.Child);if(!A||!B)continue;
  const FTransform Pa=(*R)*(*A),Pb=(*R)*(*B);FTransform Now;Now.SetLocation(FMath::Lerp(Pa.GetLocation(),Pb.GetLocation(),H.T));
  // Feet stay level with the ground (actor-local rest rotation) while the shin swings.
  Now.SetRotation(H.bLevel?R->GetRotation():FQuat::Slerp(Pa.GetRotation(),Pb.GetRotation(),H.T));Now.SetScale3D(R->GetScale3D());
  Delta.Add(H.Bone,R->Inverse()*Now);Body->SetBoneTransformByName(H.Bone,Now*ToComponent,EBoneSpaces::ComponentSpace);Pending.RemoveAt(I);}
}

void ATrainingTarget::SpawnAt(const FVector& Position,double Time,int Seed){
 ApplyRig();
 if(!bBodyTried){Upper->SetRelativeLocation(FVector::ZeroVector);Upper->SetRelativeRotation(FRotator::ZeroRotator);for(int i=0;i<2;i++){Hips[i]->SetRelativeRotation(FRotator::ZeroRotator);Knees[i]->SetRelativeRotation(FRotator::ZeroRotator);Arms[i]->SetRelativeRotation(FRotator::ZeroRotator);}SetActorRotation(FRotator::ZeroRotator);InitBody();}
 SetActorLocation(Position);SetActorRotation(FRotator(0,FacingYaw-180,0));Anchor=Previous=Position;SpawnTime=Time;Health=150;Generation++;ShotsReceived=0;Active=true;Lateral=0;Crouch=0;Random=valoprac::Random(Seed);Direction=Random.next()>.5?1:-1;NextChange=Time+Random.range(.65,1.5);ChangedAt=Behavior==TEXT("appearing")?Time:-100;ReactionRecorded=Behavior!=TEXT("appearing");SetActorHiddenInGame(false);SetActorEnableCollision(true);
 if(!HeadMaterial){HeadMaterial=ARangeGeometry::Material(this,FLinearColor(.95,.40,.33),.65);BodyMaterial=ARangeGeometry::Material(this,FLinearColor(.27,.40,.45),.65);for(UPrimitiveComponent* P:Parts)P->SetMaterial(0,P==Head?HeadMaterial:BodyMaterial);}
 Step(Time,0);
}
void ATrainingTarget::Step(double Time,double Dt){Previous=GetActorLocation();const float BaseYaw=FacingYaw-180;
 if(!Active){double Age=Time-DeadAt;SetActorRotation(FRotator(float(-FMath::Min(1.0,Age/.2)*55),BaseYaw,0));SetActorHiddenInGame(Age>.25);PoseBody();return;}SetActorRotation(FRotator(0,BaseYaw,0));
 double Desired=0;if(Behavior==TEXT("strafe"))Desired=Direction*2.1;if(Behavior==TEXT("random")||Behavior==TEXT("crouch"))Desired=Direction*2.3;if(Behavior==TEXT("stopGo"))Desired=std::sin((Time-SpawnTime)*2.3)>.15?Direction*2.4:0;if(Behavior==TEXT("peek"))Desired=Direction*1.8;
 const FVector Right=GetActorRightVector();
 if(Behavior!=TEXT("stationary")&&Behavior!=TEXT("appearing")&&(Time>=NextChange||FMath::Abs(FVector::DotProduct(GetActorLocation()-Anchor,Right))>240)){Direction*=-1;NextChange=Time+Random.range(.65,1.8);ChangedAt=Time;ReactionRecorded=false;}
 Lateral=valoprac::approach(Lateral,Desired*SpeedMultiplier,Dt*12);AddActorWorldOffset(Right*float(Lateral*100*Dt));Crouch=valoprac::approach(Crouch,Behavior==TEXT("crouch")&&std::sin(Time*1.4)>.15?1:0,Dt*4);
 double Stride=std::sin(Time*9)*std::min(.32,std::abs(Lateral)*.13);Upper->SetRelativeLocation({0,0,float(-43*Crouch+std::abs(Stride)*2.5)});Upper->SetRelativeRotation(FRotator(0,0,float(FMath::RadiansToDegrees(Stride*.04))));
 for(int i=0;i<2;i++){double S=i==0?Stride:-Stride;FVector P=Hips[i]->GetRelativeLocation();P.Z=79-20*Crouch;Hips[i]->SetRelativeLocation(P);Hips[i]->SetRelativeRotation(FRotator(float(FMath::RadiansToDegrees(S-.7*Crouch)),0,0));Knees[i]->SetRelativeRotation(FRotator(float(FMath::RadiansToDegrees(std::max(0.0,-S)+1.25*Crouch)),0,0));Arms[i]->SetRelativeRotation(FRotator(float(FMath::RadiansToDegrees(-S*.6)),0,0));}
 PoseBody();
}
bool ATrainingTarget::Hit(FName Zone,double Damage,bool HeadOnly,bool AnyHit,double Time){if(!Active)return false;ShotsReceived++;Health-=Damage;if(Zone==TEXT("head")||(!HeadOnly&&(AnyHit||Health<=0))){Active=false;DeadAt=Time;SetActorEnableCollision(false);return true;}return false;}
FVector ATrainingTarget::HeadPosition()const{return Head->GetComponentLocation();}
FVector ATrainingTarget::ChestPosition()const{return Chest->GetComponentLocation();}
