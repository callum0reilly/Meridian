using UnrealBuildTool;

public class GTA7DublinEditorTarget : TargetRules
{
	public GTA7DublinEditorTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Editor;
		DefaultBuildSettings = BuildSettingsVersion.V8;
		IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_9;
		ExtraModuleNames.Add("GTA7Dublin");
	}
}
