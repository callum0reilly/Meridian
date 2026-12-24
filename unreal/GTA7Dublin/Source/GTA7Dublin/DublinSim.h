// GTA: Dublin's rules in plain C++: a single-player port of
// js/games/gta/rules.js. No Unreal in here, so unreal/test/run.sh can compile
// and check it in a second. Same units, same 20Hz tick, same constants — if
// you tune one edition, tune the other.
#pragma once
#include <random>
#include <string>
#include <vector>
#include "CityData.h"

namespace Dublin {

constexpr int TickHz = 20;
constexpr double PlayerR = 12, PedR = 11, CarR = 16;
constexpr double EnterRange = 75, MarkerRange = 55;
constexpr int Secs(double S) { return static_cast<int>(S * TickHz + 0.5); }

bool Fits(double X, double Y, double R);
bool BulletBlocked(double X, double Y);
bool HasLOS(double X1, double Y1, double X2, double Y2);
bool OnRoad(double X, double Y);            // carriageway: no kerb under you
const char* PlaceName(double X, double Y);  // "" when nowhere in particular

enum class EKind { Civ, Garda, Target };
enum class EDriver { None, AI, Player };

struct Car {
  int Id = 0, Model = 0;
  double X = 0, Y = 0, Yaw = 0, Speed = 0, Hp = 100;
  EKind Kind = EKind::Civ;
  EDriver Driver = EDriver::None;
  bool Dead = false, Mission = false, Chasing = false;
  int Loop = -1, Wp = 0, FireCd = 0, LeaveAt = 0, RustAt = 0;
};

struct Ped {
  int Look = 0;
  double X = 0, Y = 0, Yaw = 0, FleeYaw = 0;
  int TurnAt = 0, RespawnAt = 0, FleeUntil = 0;
  bool Dead = false;
};

struct Player {
  double X = 0, Y = 0, Yaw = 0, Hp = 100, Heat = 0;
  double Ix = 0, Iy = 0, Steer = 0, Throttle = 0;
  bool Alive = true, Sprint = false;
  int RespawnAt = 0, Money = 0, Deaths = 0, HurtCd = 0, FireCd = 0, CarId = -1;
  int Wanted() const { int S = static_cast<int>(Heat / 70); return S > 5 ? 5 : S; }
};

struct Shot { double X1, Y1, X2, Y2; bool ByPlayer; };

struct Mission { int Def = -1, EndsAt = 0, CarId = -1; std::vector<City::Pt> Targets; };

double StepCarPhysics(Car& C, double Steer, double Throttle);   // returns impact speed

class Sim {
public:
  explicit Sim(unsigned Seed);
  void Step();
  bool Fire();
  void Use();

  Car* Find(int Id);
  Car* CarInReach();
  int MarkerInReach() const;                // job index, or -1
  bool Objective(City::Pt& Out);            // where the current job points
  void Damage(Car& C, double Dmg, bool ByPlayer);

  int Tick = 0;
  Player P;
  Mission Job;
  std::vector<Car> Cars;
  std::vector<Ped> Peds;
  // Pile up until whoever draws them clears them.
  std::vector<Shot> Shots;
  std::vector<City::Pt> Booms;
  std::vector<std::string> Log;

private:
  double Rand() { return Uni(Rng); }
  Car& AddCar(EKind K, double X, double Y, double Yaw, EDriver D);
  Ped MakePed(int Look);
  void StepCars();
  void StepGardai();
  void StepPeds();
  void StepMission();
  void DriveAI(Car& C);
  void RunOver(Car& C, bool ByPlayer);
  void Hurt(double Dmg);
  void Kill();
  void KillPed(Ped& D);
  void StartMission(int Idx);
  void EndMission();
  void Win();

  std::mt19937 Rng;
  std::uniform_real_distribution<double> Uni{0.0, 1.0};
  int NextId = 1;
};

}  // namespace Dublin
