using UnrealBuildTool;

public class GTA7DublinTarget : TargetRules
{
	public GTA7DublinTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Game;
		DefaultBuildSettings = BuildSettingsVersion.V8;
		IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_9;
		ExtraModuleNames.Add("GTA7Dublin");
	}
}
