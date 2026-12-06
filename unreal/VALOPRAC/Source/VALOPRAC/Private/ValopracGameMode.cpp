#include "ValopracGameMode.h"
#include "ValopracPawn.h"
#include "RangeGeometry.h"
#include "ValopracNative.h"
#include "Engine/World.h"
AValopracGameMode::AValopracGameMode(){DefaultPawnClass=AValopracPawn::StaticClass();}
void AValopracGameMode::BeginPlay(){Super::BeginPlay();
 // Native client: the profile chooses the rendering tier and map; without a
 // profile (streaming worker) the legacy range is built as before.
 const FValopracProfile Profile=ValopracNative::LoadProfile();if(Profile.bLoaded)ValopracNative::ApplyQuality(Profile);
 FValopracMap Map;FString Error;const bool bMap=Profile.bLoaded&&Profile.Map!=TEXT("range")&&ValopracNative::LoadMap(Profile.Map,Map,Error);
 if(!bMap&&!Error.IsEmpty())UE_LOG(LogTemp,Warning,TEXT("VALOPRAC map fallback to range: %s"),*Error);
 FActorSpawnParameters Params;Params.bDeferConstruction=true;auto* Geometry=GetWorld()->SpawnActor<ARangeGeometry>(ARangeGeometry::StaticClass(),FTransform::Identity,Params);
 if(Geometry){if(bMap)Geometry->BuildMap(Map);Geometry->FinishSpawning(FTransform::Identity);}
}
