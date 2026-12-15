#pragma once
// Native client (12.50): loads a browser-exported training profile and map so
// the Windows build trains on the same geometry and settings as the browser.
// Status: written against UE 5.7 APIs, NOT yet compiled with UnrealBuildTool.
#include "CoreMinimal.h"

/** One browser obstacle converted to Unreal space (centimetres, Z up, X forward). */
struct FValopracMapBox {
	FVector Center = FVector::ZeroVector;
	FVector Size = FVector::ZeroVector;
	FLinearColor Color = FLinearColor::Gray;
	FString Kind;
	FString Surface;
};

struct FValopracMap {
	FString Id;
	FString Title;
	FVector Spawn = FVector::ZeroVector;
	float SpawnYaw = 0.f;
	TArray<FValopracMapBox> Boxes;
	/** Defender angles (desktop client places training targets on them). Unreal cm / yaw degrees. */
	TArray<FVector> Angles;
	TArray<float> AngleYaws;
};

/** Values the browser writes to valoprac-profile.json (schema 1). */
struct FValopracProfile {
	FString Map = TEXT("range");
	FString Weapon = TEXT("rifleA");
	FString Quality = TEXT("high"); // "high" | "ultra"
	double Sensitivity = .35;
	double AdsSensitivity = 1.;
	double FieldOfView = 103.;
	int32 FrameRateLimit = 0; // 0 = uncapped
	bool bLoaded = false;
};

namespace ValopracNative {
	/** Browser metres (+Y up, -Z forward) to Unreal centimetres (+Z up, +X forward). */
	VALOPRAC_API FVector ToUnreal(double X, double Y, double Z);
	/** -profile=<path> on the command line, else Saved/valoprac-profile.json, else defaults. */
	VALOPRAC_API FValopracProfile LoadProfile();
	/** Reads Content/Data/maps.json. Returns false (and leaves Out empty) when the id is unknown. */
	VALOPRAC_API bool LoadMap(const FString& Id, FValopracMap& Out, FString& Error);
	/** Desktop client: writes the profile back to Saved/valoprac-profile.json (schema 1). */
	VALOPRAC_API bool SaveProfile(const FValopracProfile& Profile);
	/** Desktop client: map ids and titles from Content/Data/maps.json, "range" first. */
	VALOPRAC_API void ListMaps(TArray<FString>& Ids, TArray<FString>& Titles);
	/** Applies the High/Ultra rendering tier and frame-rate cap. */
	VALOPRAC_API void ApplyQuality(const FValopracProfile& Profile);
}
