using UnrealBuildTool;
using System.Collections.Generic;
// Desktop installer build: no Pixel Streaming, starts straight into the range.
public class VALOPRACTarget : TargetRules {
 public VALOPRACTarget(TargetInfo Target):base(Target){Type=TargetType.Game;DefaultBuildSettings=BuildSettingsVersion.V6;IncludeOrderVersion=EngineIncludeOrderVersion.Unreal5_7;ExtraModuleNames.Add("VALOPRAC");}
}
