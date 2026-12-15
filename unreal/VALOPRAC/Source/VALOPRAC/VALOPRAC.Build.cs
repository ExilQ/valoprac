using UnrealBuildTool;
using System.IO;
public class VALOPRAC : ModuleRules {
 public VALOPRAC(ReadOnlyTargetRules Target):base(Target){
  PCHUsage=PCHUsageMode.UseExplicitOrSharedPCHs;CppStandard=CppStandardVersion.Cpp20;
  PublicDependencyModuleNames.AddRange(new[]{"Core","CoreUObject","Engine","InputCore","Json","JsonUtilities","ProceduralMeshComponent","Slate","SlateCore"});
  // Pixel Streaming 2 is compiled only into the VALOPRACStreaming target (browser
  // tier). The desktop installer (VALOPRAC target) ships without it.
  bool Streaming=Target.Name=="VALOPRACStreaming";
  if(Streaming)PublicDependencyModuleNames.Add("PixelStreaming2");
  PublicDefinitions.Add("VALOPRAC_WITH_STREAMING="+(Streaming?"1":"0"));
  PublicIncludePaths.Add(Path.Combine(ModuleDirectory,"Core"));
  RuntimeDependencies.Add("$(ProjectDir)/Content/Data/...",StagedFileType.UFS);
  RuntimeDependencies.Add("$(ProjectDir)/Content/Weapons/...",StagedFileType.UFS);
 }
}
