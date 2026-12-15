#pragma once
#include "CoreMinimal.h"
#include "GameFramework/HUD.h"
#include "ValopracHUD.generated.h"
/** Desktop client HUD: crosshair, ammo, session stats, hit marker and the pause menu.
 *  Drawn with UCanvas so the installer needs no UMG assets. */
UCLASS()
class VALOPRAC_API AValopracHUD:public AHUD {
 GENERATED_BODY()
public:virtual void DrawHUD()override;
private:void Line(const FString& Text,float X,float& Y,const FLinearColor& Color=FLinearColor::White,float Scale=1.f);
};
