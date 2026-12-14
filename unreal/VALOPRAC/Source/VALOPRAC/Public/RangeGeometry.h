#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "RangeGeometry.generated.h"
class UMaterialInstanceDynamic;struct FValopracMap;
UCLASS()
class VALOPRAC_API ARangeGeometry: public AActor {
 GENERATED_BODY()
public:
 ARangeGeometry();virtual void BeginPlay() override;virtual void EndPlay(const EEndPlayReason::Type Reason) override;
 static UMaterialInstanceDynamic* Material(UObject* Owner,const FLinearColor& Color,float Roughness=.6f,float Metallic=0.f,const FLinearColor& Emissive=FLinearColor::Black);
 UPROPERTY() TArray<TObjectPtr<UMaterialInstanceDynamic>> Materials;
 void Box(const FVector& Position,const FVector& Size,UMaterialInterface* Mat,bool Collision=true);
 /** Native client (12.50): build a browser-exported map instead of the legacy range. */
 void BuildMap(const FValopracMap& Map);
 bool bUseMapData=false;
 /** Lights and post-process spawned in BeginPlay; destroyed with this actor so the desktop menu can rebuild maps. */
 UPROPERTY() TArray<TObjectPtr<AActor>> Spawned;
};
