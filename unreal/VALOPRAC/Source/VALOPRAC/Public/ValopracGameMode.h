#pragma once
#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "ValopracNative.h"
#include "ValopracGameMode.generated.h"
class ARangeGeometry;
UCLASS()
class VALOPRAC_API AValopracGameMode:public AGameModeBase {
 GENERATED_BODY()
public:AValopracGameMode();virtual void BeginPlay()override;
 /** Desktop client: replaces the current geometry with map Id ("range" = legacy range).
  *  Out receives the spawn foot position (cm), yaw (degrees, Unreal convention), title and angles. */
 bool SwitchMap(const FString& Id,FValopracMap& Out);
 /** SwitchMap, but reuses the geometry when Id is already built (BeginPlay order is not fixed). */
 bool EnsureMap(const FString& Id,FValopracMap& Out);
 FString CurrentMap=TEXT("range");
private:UPROPERTY()TObjectPtr<ARangeGeometry> Geometry;FValopracMap Current;
};
