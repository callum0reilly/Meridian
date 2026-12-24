// GTA: Dublin, Unreal edition. DublinSim decides what happens; the classes in
// here draw it, light it and read the keyboard.
#pragma once
#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "GameFramework/Pawn.h"
#include "DublinSim.h"
#include "DublinGame.generated.h"

class UCameraComponent;
class UInstancedStaticMeshComponent;
class UMaterialInstanceDynamic;
class UMaterialInterface;
class UPointLightComponent;
class USpotLightComponent;
class UStaticMesh;
class UStaticMeshComponent;
class ADirectionalLight;

constexpr float Unit = 8.5f;          // centimetres per city.js unit

/** One vehicle's components. */
USTRUCT()
struct FCarRig
{
	GENERATED_BODY()
	UPROPERTY() TObjectPtr<USceneComponent> Root;
	UPROPERTY() TObjectPtr<USceneComponent> Chassis;
	UPROPERTY() TArray<TObjectPtr<UStaticMeshComponent>> Meshes;
	UPROPERTY() TArray<TObjectPtr<USceneComponent>> Wheels;     // fl fr rl rr
	UPROPERTY() TArray<TObjectPtr<UStaticMeshComponent>> Bars;  // blue, red
	int32 TailSlot = -1;
	Dublin::EKind Kind = Dublin::EKind::Civ;
	double Roll = 0, Steer = 0, Lean = 0, Pitch = 0, Z = 0, LastYaw = 0, LastSpeed = 0;
	bool bNew = true, bHusk = false, bBraking = false;
};

/** One person's components, jointed at head, shoulders, elbows, hips and knees. */
USTRUCT()
struct FPersonRig
{
	GENERATED_BODY()
	UPROPERTY() TObjectPtr<USceneComponent> Root;
	UPROPERTY() TMap<FName, TObjectPtr<USceneComponent>> Joints;
	UPROPERTY() TObjectPtr<UStaticMeshComponent> Gun;
	double Phase = 0, Speed = 0, X = 0, Y = 0, Z = 0, Fall = 0, AimUntil = 0;
	bool bNew = true;
};

UCLASS()
class ADublinPawn : public APawn
{
	GENERATED_BODY()
public:
	ADublinPawn();
	virtual void BeginPlay() override;
	virtual void Tick(float Dt) override;

	TUniquePtr<Dublin::Sim> Sim;
	FString Place, Notice;
	double PlaceAt = -100, NoticeAt = -100;

private:
	struct FPose { double X, Y, Yaw; };
	struct FPuff { FVector P, V; FLinearColor C; float Size, Grow, Life, Age, Gravity; };

	void ReadInput();
	void DrawCars(float Dt);
	void DrawPeople(float Dt);
	void DrawFx(float Dt);
	void DrawSky(float Dt);
	void MoveCamera(float Dt);
	void SelfTest();

	FCarRig MakeCar(const Dublin::Car& C);
	void DropCar(FCarRig& R);
	FPersonRig MakePerson(int32 Look, bool bPlayer);
	void PosePerson(FPersonRig& R, const FPose& At, bool bDead, float Dt);
	void Puff(bool bFire, FVector P, FVector V, FLinearColor C, float Size, float Grow, float Life, float Gravity = 0);
	void Boom(double X, double Y);

	USceneComponent* Joint(USceneComponent* Parent, FVector At);
	UStaticMeshComponent* Part(const TCHAR* Folder, const FString& Name, USceneComponent* Parent, FVector Offset);
	void Paint(UStaticMeshComponent* C, FName Slot, FLinearColor Tint);
	UMaterialInterface* Mat(const FString& Name);
	FPose Lerped(int32 Key, double X, double Y, double Yaw) const;
	void Remember();

	UPROPERTY() TObjectPtr<UCameraComponent> Camera;
	UPROPERTY() TMap<int32, FCarRig> Cars;
	UPROPERTY() TArray<FPersonRig> People;           // [0] is the player
	UPROPERTY() TMap<FString, TObjectPtr<UObject>> Loaded;
	UPROPERTY() TMap<FString, TObjectPtr<UMaterialInstanceDynamic>> Tints;
	UPROPERTY() TArray<TObjectPtr<UStaticMeshComponent>> Markers;
	UPROPERTY() TObjectPtr<UStaticMeshComponent> Beacon;
	UPROPERTY() TArray<TObjectPtr<UPointLightComponent>> LampLights;
	UPROPERTY() TArray<TObjectPtr<USpotLightComponent>> HeadLights;
	UPROPERTY() TObjectPtr<UPointLightComponent> Flash;
	UPROPERTY() TObjectPtr<UPointLightComponent> Strobe;
	UPROPERTY() TObjectPtr<UInstancedStaticMeshComponent> FireMesh;
	UPROPERTY() TObjectPtr<UInstancedStaticMeshComponent> SmokeMesh;
	UPROPERTY() TObjectPtr<UInstancedStaticMeshComponent> SkidMesh;
	UPROPERTY() TObjectPtr<ADirectionalLight> Sun;

	TArray<FPuff> Fires, Smokes;
	TArray<FVector> Lamps;
	TMap<int32, FPose> Prev;
	FPose Me{0, 0, 0};
	double Acc = 0, Alpha = 0, Now = 0, Night = 0, DayStart = 0.12;
	double CamYaw = PI / 2, CamArm = 150, Shake = 0, FlashPower = 0;
	FVector CamPos = FVector::ZeroVector, CamLook = FVector::ZeroVector;
	bool bCamReady = false, bInCar = false;
	int32 SkidCount = 0, LogSeen = 0;

	FString ShotDir;                                 // -DublinTest=<dir>
	int32 TestStep = 0;
	double TestAt = 0;
	int32 TestFrames = 0;
	double TestFrom = 0;
};

UCLASS()
class ADublinHUD : public AHUD
{
	GENERATED_BODY()
public:
	virtual void DrawHUD() override;
private:
	void Label(const FString& T, float X, float Y, int32 Size, FLinearColor C, float AlignX = 0, const TCHAR* Face = TEXT("Bold"));
};

UCLASS()
class ADublinGameMode : public AGameModeBase
{
	GENERATED_BODY()
public:
	ADublinGameMode();
};
