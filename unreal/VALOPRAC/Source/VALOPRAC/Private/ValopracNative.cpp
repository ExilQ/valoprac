#include "ValopracNative.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Misc/CommandLine.h"
#include "Misc/FileHelper.h"
#include "Misc/Parse.h"
#include "Misc/Paths.h"
#include "HAL/IConsoleManager.h"
#include "Scalability.h"

namespace {
	TSharedPtr<FJsonObject> ReadJson(const FString& Path) {
		FString Text;
		if (!FFileHelper::LoadFileToString(Text, *Path)) return nullptr;
		TSharedPtr<FJsonObject> Root;
		const TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(Text);
		return FJsonSerializer::Deserialize(Reader, Root) ? Root : nullptr;
	}
	FVector ReadVec3(const TArray<TSharedPtr<FJsonValue>>& A) {
		return A.Num() == 3 ? FVector(A[0]->AsNumber(), A[1]->AsNumber(), A[2]->AsNumber()) : FVector::ZeroVector;
	}
	void SetCVar(const TCHAR* Name, int32 Value) {
		if (IConsoleVariable* V = IConsoleManager::Get().FindConsoleVariable(Name)) V->Set(Value, ECVF_SetByGameSetting);
	}
}

FVector ValopracNative::ToUnreal(double X, double Y, double Z) {
	return FVector(-Z * 100., X * 100., Y * 100.);
}

// -profile=<path> reads and saves that file; otherwise Saved/valoprac-profile.json.
static FString ProfilePath() {
	FString Path;
	if (!FParse::Value(FCommandLine::Get(), TEXT("-profile="), Path))
		Path = FPaths::Combine(FPaths::ProjectSavedDir(), TEXT("valoprac-profile.json"));
	return Path;
}

FValopracProfile ValopracNative::LoadProfile() {
	FValopracProfile P;
	const FString Path = ProfilePath();
	const TSharedPtr<FJsonObject> Root = ReadJson(Path);
	if (Root.IsValid() && Root->GetIntegerField(TEXT("schema")) == 1) {
		Root->TryGetStringField(TEXT("map"), P.Map);
		Root->TryGetStringField(TEXT("weapon"), P.Weapon);
		Root->TryGetStringField(TEXT("quality"), P.Quality);
		Root->TryGetNumberField(TEXT("sensitivity"), P.Sensitivity);
		Root->TryGetNumberField(TEXT("adsSensitivity"), P.AdsSensitivity);
		Root->TryGetNumberField(TEXT("fieldOfView"), P.FieldOfView);
		Root->TryGetNumberField(TEXT("frameRateLimit"), P.FrameRateLimit);
		P.bLoaded = true;
	}
	// Explicit command-line values win over the file (useful for testing).
	FParse::Value(FCommandLine::Get(), TEXT("-map="), P.Map);
	FParse::Value(FCommandLine::Get(), TEXT("-quality="), P.Quality);
	P.Sensitivity = FMath::Clamp(P.Sensitivity, .01, 5.);
	P.AdsSensitivity = FMath::Clamp(P.AdsSensitivity, .1, 2.);
	P.FieldOfView = FMath::Clamp(P.FieldOfView, 80., 110.);
	P.FrameRateLimit = FMath::Clamp(P.FrameRateLimit, 0, 1000);
	if (P.Quality != TEXT("ultra")) P.Quality = TEXT("high");
	return P;
}

bool ValopracNative::LoadMap(const FString& Id, FValopracMap& Out, FString& Error) {
	Out = FValopracMap();
	const TSharedPtr<FJsonObject> Root = ReadJson(FPaths::Combine(FPaths::ProjectContentDir(), TEXT("Data/maps.json")));
	if (!Root.IsValid()) { Error = TEXT("Content/Data/maps.json is missing or invalid"); return false; }
	const TSharedPtr<FJsonObject>* Maps = nullptr;
	const TSharedPtr<FJsonObject>* Map = nullptr;
	if (!Root->TryGetObjectField(TEXT("maps"), Maps) || !(*Maps)->TryGetObjectField(Id, Map)) { Error = FString::Printf(TEXT("Unknown map %s"), *Id); return false; }
	Out.Id = Id;
	(*Map)->TryGetStringField(TEXT("title"), Out.Title);
	const TSharedPtr<FJsonObject>* Spawn = nullptr;
	if ((*Map)->TryGetObjectField(TEXT("spawn"), Spawn))
		Out.Spawn = ToUnreal((*Spawn)->GetNumberField(TEXT("x")), (*Spawn)->GetNumberField(TEXT("y")), (*Spawn)->GetNumberField(TEXT("z")));
	double EntryYaw = 0.;
	// Browser yaw 0 looks down -Z (Unreal +X); browser yaw grows to the left.
	if ((*Map)->TryGetNumberField(TEXT("entryYaw"), EntryYaw)) Out.SpawnYaw = -FMath::RadiansToDegrees(float(EntryYaw));
	for (const TSharedPtr<FJsonValue>& Value : (*Map)->GetArrayField(TEXT("obstacles"))) {
		const TSharedPtr<FJsonObject> O = Value->AsObject();
		const FVector Min = ReadVec3(O->GetArrayField(TEXT("min"))), Max = ReadVec3(O->GetArrayField(TEXT("max")));
		const FVector A = ToUnreal(Min.X, Min.Y, Min.Z), B = ToUnreal(Max.X, Max.Y, Max.Z);
		FValopracMapBox Box;
		Box.Center = (A + B) * .5;
		Box.Size = (A - B).GetAbs();
		O->TryGetStringField(TEXT("kind"), Box.Kind);
		O->TryGetStringField(TEXT("surface"), Box.Surface);
		double Color = 0.;
		if (O->TryGetNumberField(TEXT("color"), Color)) {
			const uint32 C = uint32(Color);
			Box.Color = FLinearColor(FColor((C >> 16) & 255, (C >> 8) & 255, C & 255));
		}
		Out.Boxes.Add(Box);
	}
	const TArray<TSharedPtr<FJsonValue>>* Angles = nullptr;
	if ((*Map)->TryGetArrayField(TEXT("angles"), Angles))
		for (const TSharedPtr<FJsonValue>& Value : *Angles) {
			const TSharedPtr<FJsonObject>* A = nullptr;
			const TSharedPtr<FJsonObject>* Position = nullptr;
			if (!Value->TryGetObject(A) || !(*A)->TryGetObjectField(TEXT("position"), Position)) continue;
			Out.Angles.Add(ToUnreal((*Position)->GetNumberField(TEXT("x")), (*Position)->GetNumberField(TEXT("y")), (*Position)->GetNumberField(TEXT("z"))));
			double Facing = 0.;
			(*A)->TryGetNumberField(TEXT("facingYaw"), Facing);
			// Browser facing f points along (sin f, cos f) in x/z, which is Unreal yaw 180 - f.
			Out.AngleYaws.Add(180.f - FMath::RadiansToDegrees(float(Facing)));
		}
	// The browser floor is implicit at y = 0 and drawn as a 15 cm slab over
	// bounds = [minX, minZ, width, depth] (RangeRenderer.ts); default 48 m square.
	double F[4] = {-24., -24., 48., 48.};
	const TArray<TSharedPtr<FJsonValue>>* Bounds = nullptr;
	if ((*Map)->TryGetArrayField(TEXT("bounds"), Bounds) && Bounds->Num() == 4)
		for (int32 I = 0; I < 4; ++I) F[I] = (*Bounds)[I]->AsNumber();
	FValopracMapBox Floor;
	Floor.Center = ToUnreal(F[0] + F[2] * .5, -.075, F[1] + F[3] * .5);
	Floor.Size = FVector(F[3] * 100., F[2] * 100., 15.);
	Floor.Kind = TEXT("floor");
	Floor.Color = FLinearColor(FColor(0x4a, 0x55, 0x5c));
	Out.Boxes.Add(Floor);
	return Out.Boxes.Num() > 1;
}

bool ValopracNative::SaveProfile(const FValopracProfile& Profile) {
	// Update the profile in place so fields this build does not edit (from a browser export) are kept.
	const FString Path = ProfilePath();
	TSharedPtr<FJsonObject> Existing = ReadJson(Path);
	const TSharedRef<FJsonObject> Root = Existing.IsValid() ? Existing.ToSharedRef() : MakeShared<FJsonObject>();
	Root->SetNumberField(TEXT("schema"), 1);
	Root->SetStringField(TEXT("map"), Profile.Map);
	Root->SetStringField(TEXT("weapon"), Profile.Weapon);
	Root->SetStringField(TEXT("quality"), Profile.Quality);
	Root->SetNumberField(TEXT("sensitivity"), Profile.Sensitivity);
	Root->SetNumberField(TEXT("adsSensitivity"), Profile.AdsSensitivity);
	Root->SetNumberField(TEXT("fieldOfView"), Profile.FieldOfView);
	Root->SetNumberField(TEXT("frameRateLimit"), Profile.FrameRateLimit);
	FString Text;
	FJsonSerializer::Serialize(Root, TJsonWriterFactory<>::Create(&Text));
	return FFileHelper::SaveStringToFile(Text, *Path);
}

void ValopracNative::ListMaps(TArray<FString>& Ids, TArray<FString>& Titles) {
	Ids.Reset();
	Titles.Reset();
	Ids.Add(TEXT("range"));
	Titles.Add(TEXT("Range"));
	const TSharedPtr<FJsonObject> Root = ReadJson(FPaths::Combine(FPaths::ProjectContentDir(), TEXT("Data/maps.json")));
	const TSharedPtr<FJsonObject>* Maps = nullptr;
	if (!Root.IsValid() || !Root->TryGetObjectField(TEXT("maps"), Maps)) return;
	for (const auto& Entry : (*Maps)->Values) {
		const TSharedPtr<FJsonObject>* Map = nullptr;
		FString Title = Entry.Key;
		if (Entry.Value.IsValid() && Entry.Value->TryGetObject(Map)) (*Map)->TryGetStringField(TEXT("title"), Title);
		if (Entry.Key == TEXT("range")) { Titles[0] = Title; continue; }
		Ids.Add(Entry.Key);
		Titles.Add(Title);
	}
}

void ValopracNative::ApplyQuality(const FValopracProfile& Profile) {
	// High: Epic shadows/textures with TSR, no ray-traced or Lumen GI — stable
	// frame times first. Ultra: adds Lumen GI/reflections and virtual shadow
	// maps for high-end GPUs. Motion blur, DOF and auto exposure stay off.
	Scalability::FQualityLevels Levels = Scalability::GetQualityLevels();
	Levels.SetFromSingleQualityLevel(Profile.Quality == TEXT("ultra") ? 4 : 3);
	Scalability::SetQualityLevels(Levels);
	const bool bUltra = Profile.Quality == TEXT("ultra");
	SetCVar(TEXT("r.AntiAliasingMethod"), 4); // TSR
	SetCVar(TEXT("r.DynamicGlobalIlluminationMethod"), bUltra ? 1 : 0);
	SetCVar(TEXT("r.ReflectionMethod"), bUltra ? 1 : 2);
	SetCVar(TEXT("r.Shadow.Virtual.Enable"), bUltra ? 1 : 0);
	SetCVar(TEXT("r.MotionBlurQuality"), 0);
	SetCVar(TEXT("r.DepthOfFieldQuality"), 0);
	SetCVar(TEXT("t.MaxFPS"), Profile.FrameRateLimit);
}
