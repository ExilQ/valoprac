#include "ValopracHUD.h"
#include "ValopracPawn.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"
// Status: written against UE 5.7 APIs, NOT compiled in the authoring environment.
// Text is ASCII except map titles (maps.json is Korean); without a CJK fallback
// font those titles can show as boxes, so the map id is always printed too.
void AValopracHUD::Line(const FString& Text,float X,float& Y,const FLinearColor& Color,float Scale){
 UFont* Font=GEngine?GEngine->GetMediumFont():nullptr;if(!Font||!Canvas)return;
 FCanvasTextItem Item(FVector2D(X,Y),FText::FromString(Text),Font,Color);Item.Scale=FVector2D(Scale,Scale);Item.EnableShadow(FLinearColor(0,0,0,.8f));Canvas->DrawItem(Item);
 Y+=Font->GetMaxCharHeight()*Scale*1.25f;
}
void AValopracHUD::DrawHUD(){Super::DrawHUD();
 auto* P=Cast<AValopracPawn>(GetOwningPawn());if(!P||!Canvas||P->Weapons.empty())return;
 const float W=Canvas->ClipX,H=Canvas->ClipY,Cx=W*.5f,Cy=H*.5f,Ui=FMath::Max(1.f,H/1080.f);
 const auto& Wp=P->Weapons[P->WeaponId];
 if(!P->Paused){
  // Crosshair: four arms and a centre dot, hidden while scoped.
  const bool Scoped=!P->KnifeOut&&Wp.ads&&Wp.p.adsZoom>2.5;
  if(!Scoped){const FLinearColor C(0,1,.75f,.95f);const float Gap=4*Ui,Len=7*Ui,T=2*Ui;
   DrawRect(C,Cx-T*.5f,Cy-Gap-Len,T,Len);DrawRect(C,Cx-T*.5f,Cy+Gap,T,Len);DrawRect(C,Cx-Gap-Len,Cy-T*.5f,Len,T);DrawRect(C,Cx+Gap,Cy-T*.5f,Len,T);DrawRect(C,Cx-T*.5f,Cy-T*.5f,T,T);}
  // Hit marker for 0.18 s after a hit (red for the head).
  const double Since=P->Time-P->LastHitAt;if(Since>=0&&Since<.18){const FLinearColor C=P->LastHitZone==TEXT("head")?FLinearColor(1,.25f,.2f):FLinearColor::White;const float A=10*Ui,B=16*Ui;
   DrawLine(Cx-B,Cy-B,Cx-A,Cy-A,C,2*Ui);DrawLine(Cx+B,Cy-B,Cx+A,Cy-A,C,2*Ui);DrawLine(Cx-B,Cy+B,Cx-A,Cy+A,C,2*Ui);DrawLine(Cx+B,Cy+B,Cx+A,Cy+A,C,2*Ui);}
 }
 // Bottom right: weapon and ammunition.
 float Y=H-110*Ui;const TCHAR* Names[]={TEXT("Rifle A"),TEXT("Rifle B"),TEXT("Sheriff")};
 Line(P->KnifeOut?FString(TEXT("Knife   LMB slash / RMB stab")):FString(Names[P->WeaponId]),W-420*Ui,Y,FLinearColor(.8f,.9f,.95f),1.2f*Ui);
 if(!P->KnifeOut)Line(FString::Printf(TEXT("%d / %s%s"),Wp.ammo,Wp.infinite?TEXT("inf"):*FString::FromInt(Wp.reserve),Wp.reloadUntil>=0?TEXT("   reloading"):TEXT("")),W-420*Ui,Y,FLinearColor::White,1.6f*Ui);
 // Top left: map and session statistics.
 const auto& A=P->Analysis;const double Hits=double(A.heads+A.bodies+A.limbs);
 Y=24*Ui;Line(FString::Printf(TEXT("%s  %s"),*P->MapId,*P->MapTitle),24*Ui,Y,FLinearColor(.7f,.85f,.9f),1.1f*Ui);
 Line(FString::Printf(TEXT("Time %.0fs   Kills %d   Shots %d   Hits %.0f   Heads %d   Accuracy %.0f%%"),P->Time,int(A.eliminations),int(A.shots),Hits,int(A.heads),A.shots?Hits*100/double(A.shots):0.0),24*Ui,Y,FLinearColor::White,Ui);
 Line(FString::Printf(TEXT("Speed %.2f m/s %s"),P->Movement.speed,P->Movement.accurate()?TEXT("(accurate)"):TEXT("")),24*Ui,Y,P->Movement.accurate()?FLinearColor(.5f,1,.6f):FLinearColor(1,.7f,.4f),Ui);
 if(!P->Paused||!P->Desktop)return;
 // Pause menu.
 DrawRect(FLinearColor(0,0,0,.6f),0,0,W,H);const float X=Cx-360*Ui;Y=Cy-300*Ui;
 Line(TEXT("VALOPRAC"),X,Y,FLinearColor(0,1,.75f),2.4f*Ui);
 Line(P->Finished?TEXT("Session finished"):TEXT("Paused"),X,Y,FLinearColor(.8f,.8f,.8f),1.2f*Ui);Y+=10*Ui;
 const int N=P->MapIds.Num();
 for(int D=-2;D<=2&&N;D++){const int I=(P->MenuMap+D+N*4)%N;Line(FString::Printf(TEXT("%s %s  %s"),D==0?TEXT(">"):TEXT(" "),*P->MapIds[I],*P->MapTitles[I]),X,Y,D==0?FLinearColor(1,.85f,.3f):FLinearColor(.6f,.6f,.6f),(D==0?1.3f:1.f)*Ui);}
 Y+=10*Ui;
 Line(FString::Printf(TEXT("Primary  %s        Sensitivity  %.2f        FOV  %.0f        Graphics  %s"),P->Primary?TEXT("Rifle B"):TEXT("Rifle A"),P->Sensitivity,P->Fov,*P->Quality),X,Y,FLinearColor::White,Ui);Y+=10*Ui;
 Line(TEXT("Up/Down map   Left/Right primary   -/= sensitivity   [/] FOV   G graphics"),X,Y,FLinearColor(.75f,.75f,.75f),Ui);
 Line(TEXT("R reset stats   Enter or Esc play   Q save and quit"),X,Y,FLinearColor(.75f,.75f,.75f),Ui);
 Line(TEXT("In game: WASD move  Shift walk  Ctrl crouch  Space jump  1 primary  2 sheriff  3 knife  R reload  Esc menu"),X,Y,FLinearColor(.6f,.6f,.6f),Ui);
}
