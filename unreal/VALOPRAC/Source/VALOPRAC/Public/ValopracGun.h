#pragma once
#include "CoreMinimal.h"
#include "Components/SceneComponent.h"
#include "GunMotion.h"
#include "ValopracGun.generated.h"
class UProceduralMeshComponent;class UMaterialInstanceDynamic;class UPointLightComponent;class FJsonObject;

/**
 * 13.14: a gun built from Content/Weapons/<id>.vgun (scripts/export-unreal-weapons.mjs): the HD model's
 * parts with their finish maps, worn edges and occlusion, grouped by what moves. It animates the
 * magazine change, the slide, pump, bolt or revolver hammer and cylinder, the recoil springs, the
 * muzzle flash with its light, and barrel heat (see GunMotion.h for the timings).
 */
UCLASS()
class VALOPRAC_API UValopracGun:public USceneComponent {
 GENERATED_BODY()
public:
 /** Builds the gun; false, with nothing shown, when its file is missing or damaged. */
 bool Load(const FString& Id);
 void Clear();
 bool IsLoaded()const{return Loaded;}
 /** A shot at simulation time `Time`; `Strength` is 1 for a rifle. */
 void Shot(double Time,double Strength);
 /** Poses everything for simulation time `Time`; `Reload` runs 0..1 through a reload and is 0 otherwise. */
 void Animate(double Time,double Reload);
 /** Recoil to add to the gun's pose, in the gun's frame. */
 FVector RecoilOffset()const;
 FRotator RecoilRotation()const;
private:
 UPROPERTY()TArray<TObjectPtr<USceneComponent>> Groups;
 UPROPERTY()TArray<TObjectPtr<UProceduralMeshComponent>> Meshes;
 UPROPERTY()TArray<TObjectPtr<UMaterialInstanceDynamic>> HeatMaterials;
 UPROPERTY()TObjectPtr<UProceduralMeshComponent> Flash;
 UPROPERTY()TObjectPtr<UMaterialInstanceDynamic> FlashMaterial;
 UPROPERTY()TObjectPtr<UPointLightComponent> FlashLight;
 TArray<FString> Roles;TArray<FVector> Pivots;TMap<FString,TArray<uint8>> Files;
 FVector Muzzle=FVector::ZeroVector,ActionTravel=FVector::ZeroVector;double ActionRoll=0;
 valoprac::gun::Action Kind=valoprac::gun::Action::None;valoprac::gun::Recoil Recoil;valoprac::gun::Heat Heat;
 bool Loaded=false;double LastShot=-1e9,LastStep=0;uint32 Shots=0;
 UMaterialInstanceDynamic* Surface(const TSharedPtr<FJsonObject>& Entry);
 void BuildFlash(double Scale);
};
