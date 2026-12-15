using UnrealBuildTool;
using System.Collections.Generic;
// Browser tier (Pixel Streaming 2 staging worker). Same game module with the
// streaming bridge compiled in; see docs/unreal/NATIVE_TIER_12.50.md.
public class VALOPRACStreamingTarget : TargetRules {
 public VALOPRACStreamingTarget(TargetInfo Target):base(Target){Type=TargetType.Game;DefaultBuildSettings=BuildSettingsVersion.V6;IncludeOrderVersion=EngineIncludeOrderVersion.Unreal5_7;ExtraModuleNames.Add("VALOPRAC");EnablePlugins.Add("PixelStreaming2");}
}
