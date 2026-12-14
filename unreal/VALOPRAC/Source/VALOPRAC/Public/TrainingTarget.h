#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "SimulationCore.h"
#include "TrainingTarget.generated.h"
class UMaterialInstanceDynamic;class UPoseableMeshComponent;
/** Training target. Hit detection uses the browser's 11-part rig (character-rig.json);
 *  the visible body is the browser's field-agent skinned mesh (SK_FieldAgent) posed
 *  from those parts. Without the mesh asset the parts are drawn as boxes instead. */
UCLASS()
class VALOPRAC_API ATrainingTarget:public AActor {
 GENERATED_BODY()
public:
 ATrainingTarget();void Step(double Time,double Dt);void SpawnAt(const FVector& Position,double Time,int Seed);bool Hit(FName Zone,double Damage,bool HeadOnly,bool AnyHit,double Time);FVector HeadPosition()const;
 /** Centre of the chest part (knife cone checks and back-stab test). */
 FVector ChestPosition()const;
 UPROPERTY()TObjectPtr<USceneComponent> Upper;UPROPERTY()TArray<TObjectPtr<USceneComponent>> Hips;UPROPERTY()TArray<TObjectPtr<USceneComponent>> Knees;UPROPERTY()TArray<TObjectPtr<USceneComponent>> Arms;
 UPROPERTY()TArray<TObjectPtr<UPrimitiveComponent>> Parts;
 UPROPERTY()TObjectPtr<UPrimitiveComponent> Head;UPROPERTY()TObjectPtr<UPrimitiveComponent> Chest;
 UPROPERTY()TObjectPtr<UPoseableMeshComponent> Body;
 UPROPERTY()TObjectPtr<UMaterialInstanceDynamic> HeadMaterial;UPROPERTY()TObjectPtr<UMaterialInstanceDynamic> BodyMaterial;
 FString Behavior=TEXT("stationary");double SpawnTime=0,DeadAt=-100,NextChange=0,ChangedAt=-100,Crouch=0,SpeedMultiplier=1,Health=150;bool Active=true,Enabled=true,ReactionRecorded=true;int Generation=0,ShotsReceived=0;
 /** Unreal yaw (degrees) of the direction the target faces; 180 faces -X (toward the range spawn). */
 float FacingYaw=180.f;
 FVector Anchor,Previous;double Lateral=0;int Direction=1;valoprac::Random Random;
private:
 UPrimitiveComponent* Part(USceneComponent* Parent,const TCHAR* Name,FName Zone,const FVector& P,const FVector& Size,bool Sphere=false);
 void ApplyRig();void InitBody();void PoseBody();FTransform PartLocal(const UPrimitiveComponent* P)const;
 bool bRigApplied=false,bBodyTried=false,bSkinned=false;
 FTransform Calibration;
 TMap<FName,TObjectPtr<UPrimitiveComponent>> PartsByName;
 TMap<FName,FTransform> PartRest,BoneRest; // actor-local, unit scale
 struct FHelper{FName Bone,Parent,Child;float T=.5f;bool bLevel=false;};TArray<FHelper> Helpers;
};
