#include "DublinGame.h"
#include "Camera/CameraComponent.h"
#include "CanvasItem.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/SpotLightComponent.h"
#include "Engine/Canvas.h"
#include "Engine/DirectionalLight.h"
#include "Engine/Engine.h"
#include "Engine/StaticMesh.h"
#include "EngineUtils.h"
#include "GameFramework/PlayerController.h"
#include "HighResScreenshot.h"
#include "Kismet/KismetMaterialLibrary.h"
#include "Kismet/KismetSystemLibrary.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Materials/MaterialParameterCollection.h"
#include "Misc/CommandLine.h"
#include "Misc/FileHelper.h"
#include "Styling/CoreStyle.h"
#include "UnrealClient.h"

using namespace Dublin;

namespace
{
constexpr double Tick20 = 1.0 / TickHz;
constexpr double DaySeconds = 600;
constexpr float Kerb = 1.2f, WheelR = 3.7f;
constexpr int32 PlayerKey = -1, PedKey = -100, MaxSkids = 600;

const TCHAR* CivNames[] = {TEXT("hatch"), TEXT("saloon"), TEXT("suv"), TEXT("van"), TEXT("taxi"), TEXT("sports")};
const TCHAR* Bodies[] = {TEXT("jacket"), TEXT("coat"), TEXT("suit"), TEXT("beanie"), TEXT("dress"), TEXT("cap")};
const TCHAR* Paints[] = {TEXT("a3161a"), TEXT("1c4b9c"), TEXT("1d5a3a"), TEXT("c4c8cc"), TEXT("d9d6cc"), TEXT("4a2a78"), TEXT("16181c"), TEXT("8f9499"), TEXT("b5651d")};
const TCHAR* Tops[] = {TEXT("39424e"), TEXT("6a3b32"), TEXT("2f4a3c"), TEXT("7a6a4f"), TEXT("54304f"), TEXT("23303f"), TEXT("8a8478"), TEXT("1f1f24"), TEXT("9a5a2c")};
const TCHAR* Trousers[] = {TEXT("1c2433"), TEXT("2b2b2e"), TEXT("3a3228"), TEXT("1b1c20"), TEXT("45484d")};
const TCHAR* Skins[] = {TEXT("e3b391"), TEXT("d19a76"), TEXT("a8714b"), TEXT("7a4a2e"), TEXT("55331f"), TEXT("efc7a8")};
const TCHAR* Hairs[] = {TEXT("1a110b"), TEXT("3d2413"), TEXT("7a3a16"), TEXT("b08a4c"), TEXT("0d0c0c"), TEXT("77726c")};

FLinearColor Hex(const TCHAR* H) { return FLinearColor(FColor::FromHex(H)); }
template <int32 N> FLinearColor Pick(const TCHAR* (&A)[N], int32 I) { return Hex(A[FMath::Abs(I) % N]); }
double Ease(double Dt, double Rate) { return 1 - FMath::Exp(-Dt * Rate); }
double Shortest(double A, double B) { return FMath::Atan2(FMath::Sin(B - A), FMath::Cos(B - A)); }
double Smooth(double A, double B, double V) { const double T = FMath::Clamp((V - A) / (B - A), 0.0, 1.0); return T * T * (3 - 2 * T); }
FVector World(double X, double Y, double Z) { return FVector(X, Y, Z) * Unit; }
double Ground(double X, double Y) { return OnRoad(X, Y) ? 0 : Kerb; }
FRotator Pitch(double Rad) { return FRotator(FMath::RadiansToDegrees(Rad), 0, 0); }
}

ADublinGameMode::ADublinGameMode()
{
	DefaultPawnClass = ADublinPawn::StaticClass();
	HUDClass = ADublinHUD::StaticClass();
}

/* ============================== building ============================== */

ADublinPawn::ADublinPawn()
{
	PrimaryActorTick.bCanEverTick = true;
	RootComponent = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
	Camera = CreateDefaultSubobject<UCameraComponent>(TEXT("Camera"));
	Camera->SetupAttachment(RootComponent);
	Camera->SetUsingAbsoluteLocation(true);
	Camera->SetUsingAbsoluteRotation(true);
	Camera->SetFieldOfView(78);
}

USceneComponent* ADublinPawn::Joint(USceneComponent* Parent, FVector At)
{
	USceneComponent* C = NewObject<USceneComponent>(this);
	C->SetupAttachment(Parent);
	C->SetRelativeLocation(At);
	C->RegisterComponent();
	return C;
}

/** Meshes keep the position they were modelled at, so a part hung on a joint is shifted back by it. */
UStaticMeshComponent* ADublinPawn::Part(const TCHAR* Folder, const FString& Name, USceneComponent* Parent, FVector Offset)
{
	const FString Path = FString::Printf(TEXT("/Game/Art/%s/StaticMeshes/%s.%s"), Folder, *Name, *Name);
	TObjectPtr<UObject>& Slot = Loaded.FindOrAdd(Path);
	if (!Slot) Slot = LoadObject<UStaticMesh>(nullptr, *Path);
	UStaticMeshComponent* C = NewObject<UStaticMeshComponent>(this);
	C->SetStaticMesh(Cast<UStaticMesh>(Slot));
	C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	C->SetupAttachment(Parent);
	C->SetRelativeLocation(Offset);
	C->SetRelativeScale3D(FVector(Unit / 100));
	C->RegisterComponent();
	return C;
}

UMaterialInterface* ADublinPawn::Mat(const FString& Name)
{
	const FString Path = FString::Printf(TEXT("/Game/Art/M/%s.%s"), *Name, *Name);
	TObjectPtr<UObject>& Slot = Loaded.FindOrAdd(Path);
	if (!Slot) Slot = LoadObject<UMaterialInterface>(nullptr, *Path);
	return Cast<UMaterialInterface>(Slot);
}

void ADublinPawn::Paint(UStaticMeshComponent* C, FName Slot, FLinearColor Tint)
{
	const int32 I = C->GetMaterialIndex(Slot);
	if (I == INDEX_NONE) return;
	const FString Key = Slot.ToString() + Tint.ToString();
	TObjectPtr<UMaterialInstanceDynamic>& M = Tints.FindOrAdd(Key);
	if (!M)
	{
		M = UMaterialInstanceDynamic::Create(Mat(Slot.ToString()), this);
		M->SetVectorParameterValue(TEXT("Tint"), Tint);
	}
	C->SetMaterial(I, M);
}

FCarRig ADublinPawn::MakeCar(const Dublin::Car& C)
{
	const FString N = C.Kind == EKind::Garda ? TEXT("garda") : C.Kind == EKind::Target ? TEXT("sports") : CivNames[C.Model % 6];
	const FLinearColor Tint = C.Kind == EKind::Garda ? Hex(TEXT("e9ecee")) : C.Kind == EKind::Target ? Hex(TEXT("ff5a00")) : Pick(Paints, C.Id * 7 + C.Model);
	FCarRig R;
	R.Kind = C.Kind;
	R.Root = Joint(nullptr, FVector::ZeroVector);
	R.Chassis = Joint(R.Root, FVector::ZeroVector);
	UStaticMeshComponent* Body = Part(TEXT("cars"), N + TEXT("__body"), R.Chassis, FVector::ZeroVector);
	Paint(Body, TEXT("carpaint"), Tint);
	R.TailSlot = Body->GetMaterialIndex(TEXT("taillight"));
	R.Meshes.Add(Body);
	for (const TCHAR* W : {TEXT("fl"), TEXT("fr"), TEXT("rl"), TEXT("rr")})
	{
		USceneComponent* J = Joint(R.Root, FVector::ZeroVector);
		UStaticMeshComponent* M = Part(TEXT("cars"), N + TEXT("__wheel_") + W, J, FVector::ZeroVector);
		const FVector Axle = M->GetStaticMesh() ? M->GetStaticMesh()->GetBoundingBox().GetCenter() * (Unit / 100) : FVector::ZeroVector;
		J->SetRelativeLocation(Axle);
		M->SetRelativeLocation(-Axle);
		R.Wheels.Add(J);
		R.Meshes.Add(M);
	}
	if (C.Kind == EKind::Garda)
	{
		for (const TCHAR* B : {TEXT("__bar_blue"), TEXT("__bar_red")})
		{
			R.Bars.Add(Part(TEXT("cars"), N + B, R.Chassis, FVector::ZeroVector));
			R.Meshes.Add(R.Bars.Last());
		}
	}
	return R;
}

void ADublinPawn::DropCar(FCarRig& R)
{
	for (UStaticMeshComponent* M : R.Meshes) M->DestroyComponent();
	for (USceneComponent* W : R.Wheels) W->DestroyComponent();
	R.Chassis->DestroyComponent();
	R.Root->DestroyComponent();
}

FPersonRig ADublinPawn::MakePerson(int32 Look, bool bPlayer)
{
	const FString N = Bodies[Look % 6];
	FPersonRig R;
	R.Phase = Look;
	R.Root = Joint(nullptr, FVector::ZeroVector);
	const TTuple<const TCHAR*, const TCHAR*, double> Plan[] = {
		{TEXT("torso"), nullptr, 0.0}, {TEXT("head"), nullptr, 18.8},
		{TEXT("arm_l"), nullptr, 17.0}, {TEXT("arm_r"), nullptr, 17.0}, {TEXT("fore_l"), TEXT("arm_l"), 13.3}, {TEXT("fore_r"), TEXT("arm_r"), 13.3},
		{TEXT("thigh_l"), nullptr, 10.8}, {TEXT("thigh_r"), nullptr, 10.8}, {TEXT("shin_l"), TEXT("thigh_l"), 5.6}, {TEXT("shin_r"), TEXT("thigh_r"), 5.6}};
	TMap<FName, double> Height;
	for (const auto& [Name, Parent, Z] : Plan)
	{
		// Every joint only ever pitches, so its height is the only offset that matters.
		USceneComponent* Up = Parent ? R.Joints[Parent].Get() : R.Root.Get();
		const double Base = Parent ? Height[Parent] : 0;
		USceneComponent* J = Joint(Up, FVector(0, 0, (Z - Base) * Unit));
		Height.Add(Name, Z);
		R.Joints.Add(Name, J);
		UStaticMeshComponent* M = Part(TEXT("people"), N + TEXT("__") + Name, J, FVector(0, 0, -Z * Unit));
		Paint(M, TEXT("top"), bPlayer ? Hex(TEXT("c2272d")) : Pick(Tops, Look * 5));
		Paint(M, TEXT("legs"), Pick(Trousers, Look * 3));
		Paint(M, TEXT("skin"), Pick(Skins, Look * 7));
		Paint(M, TEXT("hair"), Pick(Hairs, Look * 11));
		Paint(M, TEXT("accent"), Pick(Tops, Look * 13));
	}
	R.Gun = Part(TEXT("people"), TEXT("pistol"), R.Joints[TEXT("fore_r")], FVector(.2, 3.5, -3.9) * Unit);
	R.Gun->SetRelativeRotation(FRotator(-90, 0, 0));
	R.Gun->SetVisibility(false);
	return R;
}

void ADublinPawn::BeginPlay()
{
	Super::BeginPlay();
	Sim = MakeUnique<Dublin::Sim>(static_cast<unsigned>(FDateTime::Now().GetTicks()));
	FParse::Value(FCommandLine::Get(), TEXT("DublinTest="), ShotDir);
	FParse::Value(FCommandLine::Get(), TEXT("DublinHour="), DayStart);
	Me = {Sim->P.X, Sim->P.Y, Sim->P.Yaw};

	if (TActorIterator<ADirectionalLight> It(GetWorld()); It) Sun = *It;

	People.Add(MakePerson(0, true));
	for (const Ped& D : Sim->Peds) People.Add(MakePerson(D.Look, false));

	auto Tube = [&](double R, double H) {
		UStaticMeshComponent* M = NewObject<UStaticMeshComponent>(this);
		M->SetStaticMesh(LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cylinder.Cylinder")));
		M->SetMaterial(0, Mat(TEXT("marker")));
		M->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		M->SetCastShadow(false);
		M->SetUsingAbsoluteLocation(true);
		M->SetRelativeScale3D(FVector(R * 2, R * 2, H) * Unit / 100);
		M->RegisterComponent();
		return M;
	};
	for (const auto& J : City::Jobs)
	{
		Markers.Add(Tube(22, 26));
		Markers.Last()->SetWorldLocation(World(J.marker.x, J.marker.y, 13));
	}
	Beacon = Tube(10, 520);

	auto Puffs = [&](const TCHAR* M, const TCHAR* Shape, int32 Data) {
		UInstancedStaticMeshComponent* C = NewObject<UInstancedStaticMeshComponent>(this);
		C->SetStaticMesh(LoadObject<UStaticMesh>(nullptr, Shape));
		C->SetMaterial(0, Mat(M));
		C->SetNumCustomDataFloats(Data);
		C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		C->SetCastShadow(false);
		C->SetUsingAbsoluteLocation(true);
		C->RegisterComponent();
		return C;
	};
	FireMesh = Puffs(TEXT("fire"), TEXT("/Engine/BasicShapes/Sphere.Sphere"), 4);
	SmokeMesh = Puffs(TEXT("smoke"), TEXT("/Engine/BasicShapes/Sphere.Sphere"), 4);
	SkidMesh = Puffs(TEXT("skid"), TEXT("/Engine/BasicShapes/Plane.Plane"), 0);

	auto Bulb = [&](FLinearColor C, float Radius) {
		UPointLightComponent* L = NewObject<UPointLightComponent>(this);
		L->SetUsingAbsoluteLocation(true);
		L->SetLightColor(C);
		L->SetAttenuationRadius(Radius);
		L->SetCastShadows(false);
		L->SetIntensity(0);
		L->RegisterComponent();
		return L;
	};
	for (int32 I = 0; I < 14; I++) LampLights.Add(Bulb(FLinearColor(1, .62f, .3f), 1500));
	Flash = Bulb(FLinearColor(1, .5f, .18f), 5000);
	Strobe = Bulb(FLinearColor(.05f, .2f, 1), 2600);
	for (int32 I = 0; I < 2; I++)
	{
		USpotLightComponent* L = NewObject<USpotLightComponent>(this);
		L->SetUsingAbsoluteLocation(true);
		L->SetUsingAbsoluteRotation(true);
		L->SetLightColor(FLinearColor(1, .9f, .74f));
		L->SetAttenuationRadius(5200);
		L->SetOuterConeAngle(26);
		L->SetInnerConeAngle(9);
		L->SetCastShadows(I == 0);
		L->SetIntensity(0);
		L->RegisterComponent();
		HeadLights.Add(L);
	}

	// Lamp positions are written next to the models by Blender and staged with the game.
	FString Text;
	if (FFileHelper::LoadFileToString(Text, *(FPaths::ProjectContentDir() / TEXT("Data/lamps.csv"))))
	{
		TArray<FString> Lines;
		Text.ParseIntoArrayLines(Lines);
		for (const FString& L : Lines)
		{
			TArray<FString> F;
			if (L.ParseIntoArray(F, TEXT(",")) == 3) Lamps.Add(FVector(FCString::Atod(*F[0]), FCString::Atod(*F[1]), FCString::Atod(*F[2])));
		}
	}
	Remember();
	if (APlayerController* PC = Cast<APlayerController>(GetController())) PC->SetInputMode(FInputModeGameOnly());
}

/* ============================== ticking ============================== */

void ADublinPawn::Remember()
{
	Prev.Reset();
	Prev.Add(PlayerKey, {Sim->P.X, Sim->P.Y, Sim->P.Yaw});
	for (const auto& C : Sim->Cars) Prev.Add(C.Id, {C.X, C.Y, C.Yaw});
	for (size_t I = 0; I < Sim->Peds.size(); I++) Prev.Add(PedKey - static_cast<int32>(I), {Sim->Peds[I].X, Sim->Peds[I].Y, Sim->Peds[I].Yaw});
}

/** Between two 20Hz ticks. Teleports (respawns, getting in) don't slide. */
ADublinPawn::FPose ADublinPawn::Lerped(int32 Key, double X, double Y, double Yaw) const
{
	const FPose* A = Prev.Find(Key);
	if (!A || FMath::Square(A->X - X) + FMath::Square(A->Y - Y) > 70 * 70) return {X, Y, Yaw};
	return {FMath::Lerp(A->X, X, Alpha), FMath::Lerp(A->Y, Y, Alpha), A->Yaw + Shortest(A->Yaw, Yaw) * Alpha};
}

void ADublinPawn::Tick(float Dt)
{
	Super::Tick(Dt);
	Dt = FMath::Min(Dt, 0.15f);
	Now += Dt;
	ReadInput();
	if (!ShotDir.IsEmpty()) SelfTest();
	for (Acc += Dt; Acc >= Tick20; Acc -= Tick20) { Remember(); Sim->Step(); }
	Alpha = Acc / Tick20;
	bInCar = Sim->P.CarId >= 0;
	Me = Lerped(bInCar ? Sim->P.CarId : PlayerKey, Sim->P.X, Sim->P.Y, Sim->P.Yaw);

	DrawSky(Dt);
	DrawCars(Dt);
	DrawPeople(Dt);
	DrawFx(Dt);
	MoveCamera(Dt);

	const FString Here = UTF8_TO_TCHAR(PlaceName(Me.X, Me.Y));
	if (!Here.IsEmpty() && Here != Place) { Place = Here; PlaceAt = Now; }
	if (static_cast<int32>(Sim->Log.size()) > LogSeen) { LogSeen = Sim->Log.size(); Notice = UTF8_TO_TCHAR(Sim->Log.back().c_str()); NoticeAt = Now; }
}

void ADublinPawn::ReadInput()
{
	APlayerController* PC = Cast<APlayerController>(GetController());
	if (!PC || !ShotDir.IsEmpty()) return;
	auto Down = [&](FKey A, FKey B) { return PC->IsInputKeyDown(A) || PC->IsInputKeyDown(B) ? 1.0 : 0.0; };
	auto Stick = [&](FKey K) { const float V = PC->GetInputAnalogKeyState(K); return FMath::Abs(V) > 0.18f ? static_cast<double>(V) : 0.0; };
	const double Trigger = PC->GetInputAnalogKeyState(EKeys::Gamepad_RightTriggerAxis) - PC->GetInputAnalogKeyState(EKeys::Gamepad_LeftTriggerAxis);
	const double Fwd = Down(EKeys::W, EKeys::Up) - Down(EKeys::S, EKeys::Down);
	const double Side = FMath::Clamp(Down(EKeys::D, EKeys::Right) - Down(EKeys::A, EKeys::Left) + Stick(EKeys::Gamepad_LeftX), -1.0, 1.0);

	Player& P = Sim->P;
	P.Ix = P.Iy = P.Steer = P.Throttle = 0;
	if (P.CarId >= 0)
	{
		P.Steer = Side;
		P.Throttle = FMath::Clamp(Fwd + Trigger, -1.0, 1.0);
	}
	else
	{
		// Camera-relative: W walks away from the camera, D walks screen-right.
		const double F = FMath::Clamp(Fwd + Stick(EKeys::Gamepad_LeftY), -1.0, 1.0);
		const double X = F * FMath::Cos(CamYaw) - Side * FMath::Sin(CamYaw), Y = F * FMath::Sin(CamYaw) + Side * FMath::Cos(CamYaw);
		const double L = FMath::Max(1.0, FMath::Sqrt(X * X + Y * Y));
		P.Ix = X / L; P.Iy = Y / L;
		P.Sprint = Down(EKeys::LeftShift, EKeys::Gamepad_FaceButton_Bottom) > 0;
	}
	if (Down(EKeys::SpaceBar, EKeys::Gamepad_RightShoulder) > 0 || PC->IsInputKeyDown(EKeys::LeftMouseButton)) if (Sim->Fire() && !bInCar) People[0].AimUntil = Now + 1.5;
	if (PC->WasInputKeyJustPressed(EKeys::E) || PC->WasInputKeyJustPressed(EKeys::Gamepad_FaceButton_Top)) Sim->Use();
	if (PC->WasInputKeyJustPressed(EKeys::Escape)) UKismetSystemLibrary::QuitGame(this, PC, EQuitPreference::Quit, false);
}

/* ============================== cars ============================== */

void ADublinPawn::DrawCars(float Dt)
{
	double Nearest = 1e18;
	Strobe->SetIntensity(0);
	TSet<int32> Seen;
	for (const auto& C : Sim->Cars)
	{
		Seen.Add(C.Id);
		FCarRig* Found = Cars.Find(C.Id);
		if (Found && Found->Kind != C.Kind) { DropCar(*Found); Cars.Remove(C.Id); Found = nullptr; }
		FCarRig& R = Found ? *Found : Cars.Add(C.Id, MakeCar(C));
		const FPose At = Lerped(C.Id, C.X, C.Y, C.Yaw);
		const double G = Ground(At.X, At.Y), K = Ease(Dt, 12);
		if (R.bNew) { R.bNew = false; R.Z = G; R.LastYaw = At.Yaw; R.LastSpeed = C.Speed; }
		R.Z = FMath::Lerp(R.Z, G, K);
		R.Root->SetWorldLocationAndRotation(World(At.X, At.Y, R.Z), FRotator(0, FMath::RadiansToDegrees(At.Yaw), 0));

		if (C.Dead)
		{
			if (!R.bHusk)
			{
				R.bHusk = true;
				for (UStaticMeshComponent* M : R.Meshes) for (int32 I = 0; I < M->GetNumMaterials(); I++) M->SetMaterial(I, Mat(TEXT("husk")));
				R.Chassis->SetRelativeLocationAndRotation(FVector(0, 0, -1.3) * Unit, FRotator(-2, 0, 3));
			}
			if (FMath::FRand() < Dt * 16) Puff(false, World(At.X, At.Y, 12), FVector(0, 0, 230), FLinearColor(.012f, .012f, .012f, .5f), 150, 330, 2.6f);
			if (FMath::FRand() < Dt * 14) Puff(true, World(At.X + FMath::FRandRange(-10., 10.), At.Y + FMath::FRandRange(-7., 7.), 10), FVector(0, 0, 200), FLinearColor(9, 2.6f, .35f, .8f), 95, -40, .45f);
			continue;
		}

		const double Rate = Shortest(R.LastYaw, At.Yaw) / FMath::Max(Dt, .001f), Accel = (C.Speed - R.LastSpeed);
		R.LastYaw = At.Yaw;
		R.LastSpeed = FMath::Lerp(R.LastSpeed, C.Speed, Ease(Dt, 10));
		R.Steer = FMath::Lerp(R.Steer, FMath::Clamp(Rate * 9 / FMath::Max(6., FMath::Abs(C.Speed)) * (C.Speed < 0 ? -1 : 1), -.55, .55), K);
		R.Lean = FMath::Lerp(R.Lean, FMath::Clamp(Rate * C.Speed * .0016, -.075, .075), K);
		R.Pitch = FMath::Lerp(R.Pitch, FMath::Clamp(Accel * .012, -.045, .04), K);
		R.Roll = FMath::Fmod(R.Roll + C.Speed * TickHz * Dt / WheelR, 2 * PI);
		R.Chassis->SetRelativeRotation(FRotator(FMath::RadiansToDegrees(R.Pitch), 0, -FMath::RadiansToDegrees(R.Lean)));
		for (int32 I = 0; I < R.Wheels.Num(); I++)
			R.Wheels[I]->SetRelativeRotation(FRotator(-FMath::RadiansToDegrees(R.Roll), I < 2 ? FMath::RadiansToDegrees(R.Steer) : 0, 0));

		const bool bDriven = C.Driver != EDriver::None;
		const bool bBrake = bDriven && Accel < -.6 && C.Speed > 1;
		if (bBrake != R.bBraking && R.TailSlot >= 0) { R.bBraking = bBrake; R.Meshes[0]->SetMaterial(R.TailSlot, Mat(bBrake ? TEXT("brakelight") : TEXT("taillight"))); }

		if (R.Bars.Num() == 2)
		{
			const bool bBlue = FMath::Fmod(Now, .3) < .15;
			R.Bars[0]->SetVisibility(!bDriven || bBlue);
			R.Bars[1]->SetVisibility(!bDriven || !bBlue);
			const double D = FMath::Square(At.X - Me.X) + FMath::Square(At.Y - Me.Y);
			if (bDriven && D < Nearest)
			{
				Nearest = D;
				Strobe->SetWorldLocation(World(At.X, At.Y, 32));
				Strobe->SetLightColor(bBlue ? FLinearColor(.05f, .2f, 1) : FLinearColor(1, .05f, .03f));
				Strobe->SetIntensity(FMath::Lerp(3000., 16000., Night));
			}
		}

		const double Cs = FMath::Cos(At.Yaw), Sn = FMath::Sin(At.Yaw);
		if (FMath::Abs(C.Speed) > 9 && (FMath::Abs(Rate * C.Speed) > 24 || (bBrake && C.Speed > 12)))
		{
			for (double S : {-8.4, 8.4})
			{
				const FVector W = World(At.X - Cs * 14 - Sn * S, At.Y - Sn * 14 + Cs * S, R.Z + .35);
				const FTransform T(FRotator(0, FMath::RadiansToDegrees(At.Yaw), 0), W, FVector(13, 1.7, 1) * Unit / 100);
				if (SkidMesh->GetInstanceCount() < MaxSkids) SkidMesh->AddInstance(T, true);
				else SkidMesh->UpdateInstanceTransform(SkidCount % MaxSkids, T, true, true);
				SkidCount++;
				if (FMath::FRand() < Dt * 18) Puff(false, W, FVector(0, 0, 60), FLinearColor(.5f, .5f, .5f, .2f), 45, 150, .8f);
			}
		}
		if (C.Hp < 55 && FMath::FRand() < Dt * (C.Hp < 25 ? 26 : 11))
		{
			const FVector N = World(At.X + Cs * 17, At.Y + Sn * 17, 12);
			const float L = C.Hp < 25 ? .02f : .35f;
			Puff(false, N, FVector(0, 0, 210), FLinearColor(L, L, L, .4f), 55, 190, 1.3f);
			if (C.Hp < 25) Puff(true, N, FVector(0, 0, 150), FLinearColor(9, 2.6f, .35f, .8f), 55, -30, .32f);
		}
	}
	for (auto It = Cars.CreateIterator(); It; ++It) if (!Seen.Contains(It.Key())) { DropCar(It.Value()); It.RemoveCurrent(); }
}

/* ============================== people ============================== */

void ADublinPawn::PosePerson(FPersonRig& R, const FPose& At, bool bDead, float Dt)
{
	const double G = Ground(At.X, At.Y);
	if (R.bNew) { R.bNew = false; R.X = At.X; R.Y = At.Y; R.Z = G; }
	const double Step = FMath::Sqrt(FMath::Square(At.X - R.X) + FMath::Square(At.Y - R.Y));
	R.X = At.X; R.Y = At.Y;
	if (Step < 60) R.Speed = FMath::Lerp(R.Speed, Step / FMath::Max(Dt, .001f), Ease(Dt, 14));
	R.Z = FMath::Lerp(R.Z, G, Ease(Dt, 20));
	R.Fall = bDead ? FMath::Min(1., R.Fall + Dt / .38) : 0;

	const double V = R.Speed, F = R.Fall * R.Fall, Go = Smooth(6, 40, V), Amp = Go * FMath::Min(.32 + V * .0026, .95), Run = Smooth(150, 250, V);
	R.Phase += Dt * FMath::Min(4 + V * .055, 17.);
	const double Sn = FMath::Sin(R.Phase), Cs = FMath::Cos(R.Phase);
	R.Root->SetWorldLocationAndRotation(World(At.X, At.Y, R.Z + F * 2.2 + Go * FMath::Abs(Cs) * .5), FRotator(F * 90, FMath::RadiansToDegrees(At.Yaw), 0));
	auto Set = [&](const TCHAR* J, double A) { R.Joints[J]->SetRelativeRotation(Pitch(A)); };
	Set(TEXT("thigh_l"), Sn * Amp);
	Set(TEXT("thigh_r"), -Sn * Amp);
	Set(TEXT("shin_l"), -FMath::Max(0., Cs) * Amp * 1.5 - Run * .2);
	Set(TEXT("shin_r"), -FMath::Max(0., -Cs) * Amp * 1.5 - Run * .2);
	Set(TEXT("torso"), -Run * .1);
	Set(TEXT("head"), Run * .05 + FMath::Sin(Now * .8 + R.Phase * .01) * .03);
	Set(TEXT("arm_l"), -Sn * Amp * .8 - F * 1.5);
	Set(TEXT("fore_l"), .16 + Amp * .5 + Run * .8);
	const bool bAim = Now < R.AimUntil && !bDead;
	R.Gun->SetVisibility(bAim && R.Root->IsVisible());
	Set(TEXT("arm_r"), bAim ? PI / 2 : Sn * Amp * .8 + F * 1.2);
	Set(TEXT("fore_r"), bAim ? 0 : .16 + Amp * .5 + Run * .8);
}

void ADublinPawn::DrawPeople(float Dt)
{
	People[0].Root->SetVisibility(!bInCar, true);
	PosePerson(People[0], Me, !Sim->P.Alive, Dt);
	for (size_t I = 0; I < Sim->Peds.size(); I++)
	{
		const Ped& D = Sim->Peds[I];
		PosePerson(People[I + 1], Lerped(PedKey - static_cast<int32>(I), D.X, D.Y, D.Yaw), D.Dead, Dt);
	}
}

/* ============================== effects ============================== */

void ADublinPawn::Puff(bool bFire, FVector P, FVector V, FLinearColor C, float Size, float Grow, float Life, float Gravity)
{
	TArray<FPuff>& A = bFire ? Fires : Smokes;
	if (A.Num() < 300) A.Add({P, V, C, Size, Grow, Life, 0, Gravity});
}

void ADublinPawn::Boom(double X, double Y)
{
	const FVector At = World(X, Y, 14);
	auto R = [](float S) { return FVector(FMath::FRandRange(-S, S), FMath::FRandRange(-S, S), FMath::FRandRange(0.f, S)); };
	for (int32 I = 0; I < 38; I++) Puff(true, At + R(110), R(640) + FVector(0, 0, 220), FLinearColor(14, 4.2f, .5f, .85f), FMath::FRandRange(170.f, 340.f), -90, FMath::FRandRange(.4f, .9f));
	for (int32 I = 0; I < 26; I++) Puff(true, At, R(1500), FLinearColor(30, 13, 3, 1), 13, 0, 1.2f, 1900);
	for (int32 I = 0; I < 24; I++) Puff(false, At + R(150), R(290) + FVector(0, 0, 260), FLinearColor(.012f, .012f, .013f, .6f), 220, 540, FMath::FRandRange(1.8f, 3.6f));
	Flash->SetWorldLocation(World(X, Y, 36));
	FlashPower = 400000;
	Shake = FMath::Max(Shake, 85 * FMath::Exp(-FVector2D(X - Me.X, Y - Me.Y).Size() / 330));
}

void ADublinPawn::DrawFx(float Dt)
{
	for (const Shot& S : Sim->Shots)
	{
		const FVector A = World(S.X1, S.Y1, 14.5), B = World(S.X2, S.Y2, 13), D = (B - A).GetSafeNormal();
		const double L = (B - A).Size();
		for (double T = 90; T < L; T += 45) Puff(true, A + D * T, FVector::ZeroVector, FLinearColor(7, 4.6f, 1.8f, .7f), 7, -5, .07f);
		Puff(true, A + D * 95, FVector::ZeroVector, FLinearColor(16, 8, 2, 1), 60, -20, .07f);
		for (int32 I = 0; I < 5; I++) Puff(true, B, FVector(FMath::FRandRange(-1., 1.), FMath::FRandRange(-1., 1.), FMath::FRand()) * 420, FLinearColor(16, 7, 1.6f, 1), 9, 0, .3f, 1300);
		Puff(false, B, FVector(0, 0, 60), FLinearColor(.4f, .38f, .35f, .35f), 28, 90, .5f);
		Flash->SetWorldLocation(A + D * 120);
		FlashPower = FMath::Max(FlashPower, 14000);
	}
	Sim->Shots.clear();
	for (const auto& B : Sim->Booms) Boom(B.x, B.y);
	Sim->Booms.clear();

	auto Draw = [&](TArray<FPuff>& A, UInstancedStaticMeshComponent* M) {
		for (int32 I = A.Num() - 1; I >= 0; I--) if ((A[I].Age += Dt) >= A[I].Life) A.RemoveAtSwap(I);
		while (M->GetInstanceCount() < A.Num()) M->AddInstance(FTransform(FRotator::ZeroRotator, FVector::ZeroVector, FVector::ZeroVector), true);
		const int32 N = M->GetInstanceCount();
		for (int32 I = 0; I < N; I++)
		{
			// Spare instances are parked at zero size rather than destroyed.
			if (I >= A.Num()) { M->UpdateInstanceTransform(I, FTransform(FRotator::ZeroRotator, FVector(0, 0, -9000), FVector(.001)), true, false, true); continue; }
			FPuff& P = A[I];
			P.V.Z -= P.Gravity * Dt;
			P.V *= 1 - FMath::Min(.9f, Dt * 1.4f);
			P.P += P.V * Dt;
			P.P.Z = FMath::Max(P.P.Z, 4.);
			const float K = P.Age / P.Life;
			M->UpdateInstanceTransform(I, FTransform(FRotator::ZeroRotator, P.P, FVector(FMath::Max(1.f, P.Size + P.Grow * K) / 100)), true, false, true);
			const float Dim = &A == &Smokes ? FMath::Lerp(1.f, .25f, static_cast<float>(Night)) : 1.f;
			M->SetCustomData(I, {P.C.R * Dim, P.C.G * Dim, P.C.B * Dim, P.C.A * (1 - K) * FMath::Min(1.f, K * 9 + .25f)}, false);
		}
		M->MarkRenderStateDirty();
	};
	Draw(Fires, FireMesh);
	Draw(Smokes, SmokeMesh);

	Flash->SetIntensity(FlashPower);
	FlashPower = FlashPower < 50 ? 0 : FlashPower * FMath::Exp(-Dt * 11);

	City::Pt T;
	const bool bJob = Sim->Objective(T);
	for (UStaticMeshComponent* M : Markers) M->SetVisibility(!bJob);
	Beacon->SetVisibility(bJob);
	if (bJob) Beacon->SetWorldLocation(World(T.x, T.y, 260));
}

/* ============================== sky, lamps, camera ============================== */

void ADublinPawn::DrawSky(float Dt)
{
	// Same clock as the browser edition: ten-minute days, longer than the nights.
	const double A = (DayStart + Now / DaySeconds) * 2 * PI, E = FMath::Sin(A) * .62 + .2;
	Night = 1 - Smooth(-.06, .16, E);
	const bool bMoon = E < -.03;
	if (Sun)
	{
		const double El = bMoon ? 38 : FMath::Clamp(E * 72, 2., 60.);
		Sun->SetActorRotation(FRotator(-El, bMoon ? 130 : 25 + FMath::Cos(A) * 70, 0));
		ULightComponent* L = Sun->GetLightComponent();
		L->SetIntensity((bMoon ? .12 : 8.) * FMath::Clamp(FMath::Abs(E + .03) * 14, 0., 1.));
		L->SetLightColor(bMoon ? FLinearColor(.5f, .65f, 1) : FLinearColor(1, .96f, .9f));
	}
	if (!Loaded.Contains(TEXT("MPC"))) Loaded.Add(TEXT("MPC"), LoadObject<UMaterialParameterCollection>(nullptr, TEXT("/Game/Art/MPC_Dublin.MPC_Dublin")));
	if (UMaterialParameterCollection* C = Cast<UMaterialParameterCollection>(Loaded[TEXT("MPC")])) UKismetMaterialLibrary::SetScalarParameterValue(this, C, TEXT("Night"), Night);

	// Real light on the lamps nearest you; the rest just glow.
	if (Night > .03)
	{
		const FVector Here(Me.X, Me.Y, 0);
		Lamps.Sort([&](const FVector& P, const FVector& Q) { return FVector::DistSquared2D(P, Here) < FVector::DistSquared2D(Q, Here); });
	}
	for (int32 I = 0; I < LampLights.Num(); I++)
	{
		if (Night <= .03 || !Lamps.IsValidIndex(I)) { LampLights[I]->SetIntensity(0); continue; }
		const double D = FVector2D(Lamps[I].X - Me.X, Lamps[I].Y - Me.Y).Size();
		LampLights[I]->SetWorldLocation(World(Lamps[I].X, Lamps[I].Y, Lamps[I].Z));
		LampLights[I]->SetIntensity(Night * 5200 * (1 - Smooth(300, 480, D)));
	}
	const double Cs = FMath::Cos(Me.Yaw), Sn = FMath::Sin(Me.Yaw);
	for (int32 I = 0; I < 2; I++)
	{
		const double S = I ? 6.5 : -6.5;
		HeadLights[I]->SetWorldLocationAndRotation(World(Me.X + Cs * 25 - Sn * S, Me.Y + Sn * 25 + Cs * S, 8), FRotator(-3, FMath::RadiansToDegrees(Me.Yaw), 0));
		HeadLights[I]->SetIntensity(bInCar ? Night * 26000 : 0);
	}
}

void ADublinPawn::MoveCamera(float Dt)
{
	const Car* C = bInCar ? Sim->Find(Sim->P.CarId) : nullptr;
	const double Fast = C ? FMath::Clamp(FMath::Abs(C->Speed) / 26, 0., 1.) : 0;
	CamYaw += Shortest(CamYaw, Me.Yaw) * Ease(Dt, C ? 4.2 : 3);
	const double Dx = FMath::Cos(CamYaw), Dy = FMath::Sin(CamYaw), Want = C ? 128 + Fast * 26 : 82;
	double Arm = Want;
	for (double D = 12; D <= Want + 8; D += 6) if (BulletBlocked(Me.X - Dx * D, Me.Y - Dy * D)) { Arm = FMath::Max(26., D - 14); break; }
	CamArm = FMath::Lerp(CamArm, Arm, Ease(Dt, Arm < CamArm ? 20 : 4));
	const double Up = (C ? 50 : 37) + (1 - CamArm / Want) * 34, Ahead = C ? 46 : 26;
	const FVector Pos = World(Me.X - Dx * CamArm, Me.Y - Dy * CamArm, Up), Look = World(Me.X + Dx * Ahead, Me.Y + Dy * Ahead, C ? 14 : 19);
	CamPos = bCamReady ? FMath::Lerp(CamPos, Pos, Ease(Dt, 14)) : Pos;
	CamLook = bCamReady ? FMath::Lerp(CamLook, Look, Ease(Dt, 22)) : Look;
	bCamReady = true;
	const FVector Jolt = Shake > .5 ? FMath::VRand() * Shake : FVector::ZeroVector;
	Shake *= FMath::Exp(-Dt * 6);
	Camera->SetWorldLocationAndRotation(CamPos + Jolt, (CamLook - CamPos).Rotation());
	Camera->SetFieldOfView(FMath::Lerp(Camera->FieldOfView, 82 + Fast * 14, Ease(Dt, 4)));
}

/* ============================== self-test ============================== */

/** -DublinTest=<dir>: plays a short script, saves screenshots and a report, quits. */
void ADublinPawn::SelfTest()
{
	TestFrames++;
	Player& P = Sim->P;
	auto Snap = [&](const TCHAR* N) { FScreenshotRequest::RequestScreenshot(ShotDir / N, true, false); };
	auto Next = [&](double Wait) { TestStep++; TestAt = Now + Wait; };
	if (Now < TestAt) return;
	switch (TestStep)
	{
	case 0: Next(5); break;                                      // let shaders and streaming settle
	case 1: Snap(TEXT("1_spawn.png")); P.Ix = 0; P.Iy = 1; Next(.8); break;
	case 2: Snap(TEXT("2_walk.png")); P.Iy = 0; P.X = 1655; P.Y = 600; P.Yaw = PI / 2; Next(.6); break;
	case 3: Sim->Fire(); People[0].AimUntil = Now + 1.5; Next(.05); break;
	case 4: Snap(TEXT("3_shoot.png")); Next(.4); break;
	case 5: P.X = 2380; P.Y = 480; Sim->Use(); Next(.3); break;
	case 6:
		if (Car* C = Sim->Find(P.CarId)) { C->X = 420; C->Y = 1040; C->Yaw = 0; C->Speed = 0; }
		bCamReady = false; CamYaw = 0; P.Throttle = 1; TestFrames = 0; TestFrom = FPlatformTime::Seconds(); Next(2.2); break;
	case 7: Snap(TEXT("4_drive.png")); Next(.8); break;
	case 8:
	{
		const double Fps = TestFrames / (FPlatformTime::Seconds() - TestFrom);
		const Car* C = Sim->Find(P.CarId);
		FFileHelper::SaveStringToFile(FString::Printf(TEXT("fps %.1f\nin car %d, x %.0f, speed %.1f\ncars %d people %d lamps %d sun %d\n"),
			Fps, P.CarId >= 0, P.X, C ? C->Speed : 0., Cars.Num(), People.Num(), Lamps.Num(), Sun != nullptr), *(ShotDir / TEXT("report.txt")));
		P.Throttle = -1; Next(1); break;
	}
	case 9: P.Throttle = 0; Sim->Booms.push_back({P.X + FMath::Cos(P.Yaw) * 110, P.Y + FMath::Sin(P.Yaw) * 110}); Next(.22); break;
	case 10: Snap(TEXT("5_boom.png")); Next(.6); break;
	case 11: if (P.CarId >= 0) Sim->Use(); P.X = 860; P.Y = 1210; P.Yaw = 0; CamYaw = 0; bCamReady = false; P.Heat = 220; Next(1.2); break;
	case 12: Snap(TEXT("6_templebar.png")); Next(.5); break;
	default: FPlatformMisc::RequestExit(false); Next(100);
	}
}

/* ============================== HUD ============================== */

void ADublinHUD::Label(const FString& T, float X, float Y, int32 Size, FLinearColor C, float AlignX, const TCHAR* Face)
{
	const float S = Canvas->SizeY / 720.f;
	const FSlateFontInfo Font = FCoreStyle::GetDefaultFontStyle(Face, FMath::Max(6, FMath::RoundToInt(Size * S * .75f)));
	FCanvasTextItem Item(FVector2D(X, Y), FText::FromString(T), Font, C);
	Item.EnableShadow(FLinearColor(0, 0, 0, C.A * .8f), FVector2D(1.5f * S, 1.5f * S));
	Item.BlendMode = SE_BLEND_Translucent;
	if (AlignX > 0)
	{
		// Slate fonts are measured by drawing them; do it off-screen first.
		FCanvasTextItem Probe(FVector2D(-9000, -9000), FText::FromString(T), Font, C);
		Canvas->DrawItem(Probe);
		Item.Position.X -= Probe.DrawnSize.X * AlignX;
	}
	Canvas->DrawItem(Item);
}

void ADublinHUD::DrawHUD()
{
	Super::DrawHUD();
	const ADublinPawn* Pawn = Cast<ADublinPawn>(GetOwningPawn());
	if (!Canvas || !Pawn || !Pawn->Sim) return;
	Dublin::Sim& G = *Pawn->Sim;
	const Player& P = G.P;
	const double Now = GetWorld()->GetTimeSeconds();
	const float S = Canvas->SizeY / 720.f, W = Canvas->SizeX, H = Canvas->SizeY, Pad = 14 * S;
	const FLinearColor White(.94f, .95f, .97f), Gold(1, .77f, .24f), Glass(.03f, .045f, .08f, .78f);

	/* minimap */
	const float K = 210 * S / City::W, Mx = Pad, My = Pad;
	auto Box = [&](const City::Rect& R, FLinearColor C) { DrawRect(C, Mx + R.x * K, My + R.y * K, R.w * K, R.h * K); };
	DrawRect(FLinearColor(.02f, .024f, .03f, .9f), Mx - 2 * S, My - 2 * S, City::W * K + 4 * S, City::H * K + 4 * S);
	for (const auto& R : City::Roads) Box(R.r, FLinearColor(.075f, .085f, .1f));
	for (const auto& R : City::Water) Box(R, FLinearColor(.02f, .11f, .24f));
	for (const auto& R : City::Bridges) Box(R.r, FLinearColor(.075f, .085f, .1f));
	for (const auto& B : City::Blocks) { const FString N(B.kind); Box(B.r, N == TEXT("park") || N == TEXT("trinity") ? FLinearColor(.03f, .11f, .055f) : FLinearColor(.03f, .037f, .048f)); }
	auto Dot = [&](double X, double Y, FLinearColor C, float R) { DrawRect(C, Mx + X * K - R * S, My + Y * K - R * S, 2 * R * S, 2 * R * S); };
	City::Pt T;
	if (G.Objective(T)) Dot(T.x, T.y, Gold, 4);
	else for (const auto& J : City::Jobs) Dot(J.marker.x, J.marker.y, Gold, 2.6f);
	for (const auto& C : G.Cars) if (C.Kind == EKind::Garda && !C.Dead) Dot(C.X, C.Y, FMath::Fmod(Now, .5) < .25 ? FLinearColor(.1f, .3f, 1) : FLinearColor(1, .08f, .08f), 3);
	const FVector2D At(Mx + P.X * K, My + P.Y * K), F(FMath::Cos(P.Yaw), FMath::Sin(P.Yaw)), R(-F.Y, F.X);
	FCanvasTriangleItem Arrow(At + F * 7 * S, At - F * 5 * S + R * 4.5 * S, At - F * 5 * S - R * 4.5 * S, GWhiteTexture);
	Arrow.SetColor(FLinearColor::White);
	Canvas->DrawItem(Arrow);

	/* money, stars, health */
	Label(FString::Printf(TEXT("$%s"), *FText::AsNumber(P.Money).ToString()), W - Pad, Pad, 26, FLinearColor(.45f, .9f, .55f), 1);
	for (int32 I = 0; I < 5; I++) Label(TEXT("*"), W - Pad - (4 - I) * 20 * S, Pad + 32 * S, 34, I < P.Wanted() ? Gold : FLinearColor(.1f, .12f, .15f, .6f), 1);
	DrawRect(FLinearColor(.02f, .03f, .04f, .6f), W - Pad - 150 * S, Pad + 66 * S, 150 * S, 8 * S);
	DrawRect(P.Hp > 30 ? FLinearColor(.05f, .55f, .2f) : FLinearColor(.8f, .06f, .06f), W - Pad - 150 * S, Pad + 66 * S, 150 * S * FMath::Clamp(P.Hp / 100, 0., 1.), 8 * S);

	if (G.Job.Def >= 0)
	{
		const auto& J = City::Jobs[G.Job.Def];
		const FString Kind(J.kind);
		const float Bx = W - Pad - 250 * S, By = Pad + 86 * S;
		DrawRect(Glass, Bx, By, 250 * S, 72 * S);
		DrawRect(Gold, Bx, By, 3 * S, 72 * S);
		Label(J.name, W - Pad - 10 * S, By + 7 * S, 15, FLinearColor(1, .88f, .6f), 1);
		Label(Kind == TEXT("delivery") ? TEXT("Deliver to Trinity front gate") : Kind == TEXT("fetch") ? FString::Printf(TEXT("Parcels left: %d"), static_cast<int32>(G.Job.Targets.size())) : TEXT("Wreck the joyrider's car"),
			W - Pad - 10 * S, By + 27 * S, 13, White, 1, TEXT("Regular"));
		Label(FString::Printf(TEXT("%ds"), FMath::Max(0, (G.Job.EndsAt - G.Tick) / TickHz)), W - Pad - 10 * S, By + 46 * S, 17, Gold, 1);
	}

	/* what E does */
	FString Prompt;
	const int M = G.MarkerInReach();
	if (P.CarId >= 0) Prompt = TEXT("E   Get out");
	else if (M >= 0) Prompt = FString(TEXT("E   Job: ")) + City::Jobs[M].name;
	else if (const Car* C = G.CarInReach()) Prompt = C->Driver == EDriver::AI ? TEXT("E   Carjack") : TEXT("E   Steal car");
	if (!Prompt.IsEmpty() && P.Alive)
	{
		DrawRect(Glass, W / 2 - 100 * S, H - 50 * S, 200 * S, 32 * S);
		Label(Prompt, W / 2, H - 45 * S, 16, FLinearColor(1, .9f, .66f), .5f);
	}

	const double Age = Now - Pawn->PlaceAt;
	if (Age < 4.2) Label(Pawn->Place, W - Pad, H - 66 * S, 28, FLinearColor(.95f, .92f, .84f, FMath::Clamp(FMath::Min(Age * 2.4, (4.2 - Age) * .9), 0., 1.)), 1, TEXT("BoldCondensed"));
	Label(TEXT("WASD move  Shift sprint  E car/job  Space shoot  Esc quit"), W - Pad, H - 26 * S, 11, FLinearColor(.8f, .84f, .9f, .6f), 1, TEXT("Regular"));
	if (Now - Pawn->NoticeAt < 6) Label(Pawn->Notice, Pad, H - 40 * S, 14, White, 0, TEXT("Regular"));

	if (!P.Alive)
	{
		DrawRect(FLinearColor(.03f, .008f, .012f, .55f), 0, 0, W, H);
		Label(TEXT("WASTED"), W / 2, H / 2 - 60 * S, 78, FLinearColor(.8f, .06f, .07f), .5f, TEXT("Black"));
		Label(TEXT("Waking up at the Mater..."), W / 2, H / 2 + 40 * S, 16, White, .5f, TEXT("Regular"));
	}
}
