#include "ValopracGameMode.h"
#include "ValopracPawn.h"
#include "ValopracHUD.h"
#include "RangeGeometry.h"
#include "ValopracNative.h"
#include "Engine/World.h"
AValopracGameMode::AValopracGameMode(){DefaultPawnClass=AValopracPawn::StaticClass();HUDClass=AValopracHUD::StaticClass();}
void AValopracGameMode::BeginPlay(){Super::BeginPlay();
 // Native client: the profile chooses the rendering tier and map; without a
 // profile (streaming worker) the legacy range is built as before.
 const FValopracProfile Profile=ValopracNative::LoadProfile();if(Profile.bLoaded)ValopracNative::ApplyQuality(Profile);
 FValopracMap Map;
 if(!EnsureMap(Profile.bLoaded?Profile.Map:TEXT("range"),Map))EnsureMap(TEXT("range"),Map);
}
bool AValopracGameMode::SwitchMap(const FString& Id,FValopracMap& Map){
 FString Error;const bool bMap=Id!=TEXT("range")&&ValopracNative::LoadMap(Id,Map,Error);
 if(Id!=TEXT("range")&&!bMap){UE_LOG(LogTemp,Warning,TEXT("VALOPRAC map %s not loaded: %s"),*Id,*Error);return false;}
 if(IsValid(Geometry))Geometry->Destroy();Geometry=nullptr;
 FActorSpawnParameters Params;Params.bDeferConstruction=true;Geometry=GetWorld()->SpawnActor<ARangeGeometry>(ARangeGeometry::StaticClass(),FTransform::Identity,Params);
 if(Geometry){if(bMap)Geometry->BuildMap(Map);Geometry->FinishSpawning(FTransform::Identity);}
 CurrentMap=bMap?Id:TEXT("range");
 // Range spawn matches valoprac::Movement's default (browser x=0, z=5).
 if(!bMap){Map=FValopracMap();Map.Id=TEXT("range");Map.Title=TEXT("Range");Map.Spawn=FVector(-500,0,0);Map.SpawnYaw=0.f;}
 Current=Map;return true;
}
bool AValopracGameMode::EnsureMap(const FString& Id,FValopracMap& Out){
 if(IsValid(Geometry)&&Current.Id==Id){Out=Current;return true;}
 return SwitchMap(Id,Out);
}
