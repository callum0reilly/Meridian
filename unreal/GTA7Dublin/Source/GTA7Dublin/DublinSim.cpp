#include "DublinSim.h"
#include <algorithm>
#include <cmath>
#include <cstring>

namespace Dublin {
namespace {

constexpr double Pi = 3.14159265358979323846;
constexpr double FootSpeed = 170.0 / TickHz, SprintSpeed = 265.0 / TickHz;
constexpr double PedWalk = 2.6, PedFlee = 5.5;
constexpr double Accel = 0.55, Brake = 1.4, Drag = 0.985, MaxFwd = 26, MaxRev = -10, Turn = 0.075, GardaTop = 27.5;
constexpr double RunoverSpeed = 8, BoomRadius = 90, BoomDmg = 60;
constexpr double BulletRange = 380, BulletCarDmg = 15;
constexpr double GardaFireRange = 300, GardaDmg = 8;
constexpr double HeatDecay = 0.4, HeatPed = 70, HeatJack = 30, HeatGardaJack = 50, HeatGardaDown = 60;
constexpr int PedCount = 14, TrafficCount = 8, CarModels = 6, MinCivCars = 14;

double Clamp(double V, double A, double B) { return std::max(A, std::min(B, V)); }
double AngleDiff(double From, double To) { return std::atan2(std::sin(To - From), std::cos(To - From)); }
template <class A, class B> bool Within(const A& P, const B& Q, double D) {
  return (P.x - Q.x) * (P.x - Q.x) + (P.y - Q.y) * (P.y - Q.y) < D * D;
}
template <class T> City::Pt At(const T& E) { return {E.X, E.Y}; }

bool In(const City::Rect& R, double X, double Y, double Pad) {
  return X > R.x - Pad && X < R.x + R.w + Pad && Y > R.y - Pad && Y < R.y + R.h + Pad;
}

const std::vector<City::Rect>& Solids() {
  static const std::vector<City::Rect> S = [] {
    std::vector<City::Rect> V;
    for (const auto& B : City::Blocks) if (std::strcmp(B.kind, "park") != 0) V.push_back(B.r);
    for (const auto& W : City::Water) V.push_back(W);
    for (const auto& T : City::Trees) V.push_back({T.x - 7, T.y - 7, 14, 14});
    V.push_back({City::Spire.x - 8, City::Spire.y - 8, 16, 16});
    return V;
  }();
  return S;
}

}  // namespace

/* ============================== the map ============================== */

bool Fits(double X, double Y, double R) {
  if (X < R || Y < R || X > City::W - R || Y > City::H - R) return false;
  for (const auto& S : Solids()) if (In(S, X, Y, R)) return false;
  return true;
}

bool BulletBlocked(double X, double Y) {
  for (const auto& B : City::Blocks) if (std::strcmp(B.kind, "park") != 0 && In(B.r, X, Y, 0)) return true;
  return false;
}

bool HasLOS(double X1, double Y1, double X2, double Y2) {
  const int Steps = static_cast<int>(std::ceil(std::hypot(X2 - X1, Y2 - Y1) / 14));
  for (int I = 1; I < Steps; I++) {
    const double T = static_cast<double>(I) / Steps;
    if (BulletBlocked(X1 + (X2 - X1) * T, Y1 + (Y2 - Y1) * T)) return false;
  }
  return true;
}

bool OnRoad(double X, double Y) {
  for (const auto& R : City::Roads) if (!R.ped && In(R.r, X, Y, 0)) return true;
  for (const auto& B : City::Bridges) if (!B.ped && In(B.r, X, Y, 0)) return true;
  return false;
}

const char* PlaceName(double X, double Y) {
  static const std::pair<const char*, const char*> Streets[] = {
      {"parnell", "Parnell Street"}, {"northquay", "Bachelors Walk"}, {"southquay", "Aston Quay"}, {"capel", "Capel Street"},
      {"parliament", "Parliament Street"}, {"oconnell", "O'Connell Street"}, {"westmoreland", "Westmoreland Street"},
      {"henry", "Henry Street"}, {"marlborough", "Marlborough Street"}, {"dame", "Dame Street"},
      {"georges", "South Great George's Street"}, {"grafton", "Grafton Street"}, {"nassau", "Nassau Street"},
      {"dawson", "Dawson Street"}, {"southrd", "Kevin Street"}};
  for (const auto& B : City::Bridges) if (In(B.r, X, Y, 0)) return B.id;
  if (X > 800 && X < 1400 && Y > 1090 && Y < 1300) return "Temple Bar";
  for (const auto& B : City::Blocks) if (*B.name && In(B.r, X, Y, 34)) return B.name;
  for (const auto& R : City::Roads)
    if (In(R.r, X, Y, 14))
      for (const auto& S : Streets) if (!std::strcmp(S.first, R.id)) return S.second;
  return "";
}

/* ============================== driving ============================== */

double StepCarPhysics(Car& C, double Steer, double Throttle) {
  C.Yaw += Steer * Turn * Clamp(C.Speed / 12, -1, 1);
  if (Throttle > 0) C.Speed += Throttle * (C.Speed < 0 ? Brake : Accel);
  else if (Throttle < 0) C.Speed += Throttle * (C.Speed > 0 ? Brake : Accel * 0.6);
  C.Speed *= Drag;
  if (Throttle == 0 && std::abs(C.Speed) < 0.25) C.Speed = 0;
  C.Speed = Clamp(C.Speed, MaxRev, C.Kind == EKind::Garda ? GardaTop : MaxFwd);

  const double Nx = C.X + std::cos(C.Yaw) * C.Speed, Ny = C.Y + std::sin(C.Yaw) * C.Speed;
  if (Fits(Nx, Ny, CarR)) { C.X = Nx; C.Y = Ny; return 0; }
  const double Impact = std::abs(C.Speed);
  if (Fits(Nx, C.Y, CarR)) { C.X = Nx; C.Speed *= 0.72; return Impact * 0.4; }
  if (Fits(C.X, Ny, CarR)) { C.Y = Ny; C.Speed *= 0.72; return Impact * 0.4; }
  C.Speed *= -0.35;
  return Impact;
}

/* ============================== setup ============================== */

Sim::Sim(unsigned Seed) : Rng(Seed) {
  P.X = 1706; P.Y = 681; P.Yaw = Pi / 2;
  for (const auto& S : City::Parked) AddCar(EKind::Civ, S.x, S.y, S.yaw, EDriver::None);
  for (int I = 0; I < TrafficCount; I++) {
    const int L = I % static_cast<int>(City::Loops.size());
    const int N = static_cast<int>(City::Loops[L].size());
    const City::Pt W = City::Loops[L][I % N];
    Car& C = AddCar(EKind::Civ, W.x + (I % 2 ? 20 : -20), W.y, 0, EDriver::AI);
    C.Loop = L; C.Wp = (I % N + 1) % N;
  }
  for (int I = 0; I < PedCount; I++) Peds.push_back(MakePed(I + 3));
}

Car& Sim::AddCar(EKind K, double X, double Y, double Yaw, EDriver D) {
  Car C;
  C.Id = NextId++; C.Model = static_cast<int>(Rand() * CarModels) % CarModels;
  C.Kind = K; C.X = X; C.Y = Y; C.Yaw = Yaw; C.Driver = D;
  Cars.push_back(C);
  return Cars.back();
}

Ped Sim::MakePed(int Look) {
  Ped D;
  D.Look = Look; D.X = City::Spire.x + 115; D.Y = City::Spire.y;
  for (int I = 0; I < 200; I++) {
    const double X = 40 + Rand() * 2520, Y = 40 + Rand() * 1920;
    if (Fits(X, Y, PedR)) { D.X = X; D.Y = Y; break; }
  }
  D.Yaw = Rand() * Pi * 2;
  D.TurnAt = Tick + Secs(1 + Rand() * 4);
  return D;
}

Car* Sim::Find(int Id) {
  for (auto& C : Cars) if (C.Id == Id) return &C;
  return nullptr;
}

/* ============================== stepping ============================== */

void Sim::Step() {
  Tick++;
  if (P.FireCd > 0) P.FireCd--;
  if (P.HurtCd > 0) P.HurtCd--;
  P.Heat = std::max(0.0, P.Heat - HeatDecay);

  if (!P.Alive) {
    if (Tick >= P.RespawnAt) {
      for (int I = 0; I < 12; I++) {
        const double X = City::HospitalSpawn.x + (I % 4) * 28 - 42, Y = City::HospitalSpawn.y + (I / 4) * 28;
        if (Fits(X, Y, PlayerR)) { P.X = X; P.Y = Y; break; }
      }
      P.Alive = true; P.Hp = 100; P.Heat = 0; P.Yaw = Pi / 2;
    }
  } else if (P.CarId < 0) {
    const double Sp = P.Sprint ? SprintSpeed : FootSpeed, Dx = P.Ix * Sp, Dy = P.Iy * Sp;
    if (Dx != 0 || Dy != 0) {
      P.Yaw = std::atan2(Dy, Dx);
      if (Fits(P.X + Dx, P.Y + Dy, PlayerR)) { P.X += Dx; P.Y += Dy; }
      else if (Dx != 0 && Fits(P.X + Dx, P.Y, PlayerR)) P.X += Dx;
      else if (Dy != 0 && Fits(P.X, P.Y + Dy, PlayerR)) P.Y += Dy;
    }
  }

  StepCars();
  StepGardai();
  // Unlike the browser rules this runs after the cars, so the body is never a tick behind.
  if (Car* C = P.CarId >= 0 ? Find(P.CarId) : nullptr) { P.X = C->X; P.Y = C->Y; P.Yaw = C->Yaw; }
  StepPeds();
  StepMission();

  Cars.erase(std::remove_if(Cars.begin(), Cars.end(), [&](const Car& C) { return C.Dead && Tick >= C.RustAt; }), Cars.end());
  if (Tick % Secs(10) == 0) {
    auto Live = std::count_if(Cars.begin(), Cars.end(), [](const Car& C) { return C.Kind == EKind::Civ && !C.Dead; });
    for (const auto& S : City::Parked) {
      if (Live >= MinCivCars) break;
      if (std::any_of(Cars.begin(), Cars.end(), [&](const Car& C) { return Within(At(C), S, 60); })) continue;
      AddCar(EKind::Civ, S.x, S.y, S.yaw, EDriver::None);
      Live++;
    }
  }
}

void Sim::StepCars() {
  // Nothing in here adds or removes cars, so the references stay good.
  for (auto& C : Cars) {
    if (C.Dead) { C.Speed = 0; continue; }
    if (C.Driver == EDriver::Player) {
      const double Impact = StepCarPhysics(C, P.Steer, P.Throttle);
      if (Impact > 6) Damage(C, (Impact - 6) * 3, true);
      RunOver(C, true);
    } else if (C.Driver == EDriver::AI) {
      DriveAI(C);
      RunOver(C, false);
    } else {
      C.Speed *= 0.9;
      if (std::abs(C.Speed) > 0.3) StepCarPhysics(C, 0, 0);
    }
  }
  for (size_t I = 0; I < Cars.size(); I++) for (size_t J = I + 1; J < Cars.size(); J++) {
    Car &A = Cars[I], &B = Cars[J];
    if (A.Dead && B.Dead) continue;
    const double Dx = B.X - A.X, Dy = B.Y - A.Y, D = std::hypot(Dx, Dy);
    if (D >= CarR * 2 || D == 0) continue;
    const double Push = (CarR * 2 - D) / 2, Ux = Dx / D * Push, Uy = Dy / D * Push;
    if (Fits(A.X - Ux, A.Y - Uy, CarR)) { A.X -= Ux; A.Y -= Uy; }
    if (Fits(B.X + Ux, B.Y + Uy, CarR)) { B.X += Ux; B.Y += Uy; }
    const double Rel = std::abs(A.Speed) + std::abs(B.Speed);
    if (Rel > 6) {
      Car& Hitter = std::abs(A.Speed) > std::abs(B.Speed) ? A : B;
      Car& Victim = &Hitter == &A ? B : A;
      const bool Mine = Hitter.Driver == EDriver::Player;
      Damage(Victim, Rel * 1.5, Mine);
      Damage(Hitter, Rel * 0.7, Mine);
    }
    A.Speed *= 0.6; B.Speed *= 0.6;
  }
}

void Sim::RunOver(Car& C, bool ByPlayer) {
  if (std::abs(C.Speed) < RunoverSpeed) return;
  for (auto& D : Peds) {
    if (D.Dead || !Within(At(C), At(D), 24)) continue;
    KillPed(D);
    if (ByPlayer) P.Heat += HeatPed;
  }
  if (!ByPlayer && P.Alive && P.CarId < 0 && P.HurtCd <= 0 && Within(At(C), At(P), 26)) {
    P.HurtCd = Secs(0.6);
    Hurt(34);
  }
}

void Sim::DriveAI(Car& C) {
  double Tx, Ty, Throttle;
  if (C.Kind == EKind::Garda) {
    if (!C.Chasing || !P.Alive || P.Wanted() == 0) return;      // StepGardai drives it home
    Tx = P.X; Ty = P.Y;
    const double D = std::hypot(Tx - C.X, Ty - C.Y);
    Throttle = D > 130 ? 1 : std::abs(C.Speed) > 6 ? -0.4 : 0.3;
    if (D < GardaFireRange && C.FireCd <= 0 && HasLOS(C.X, C.Y, Tx, Ty)) {
      C.FireCd = Secs(1.2);
      Shots.push_back({C.X, C.Y, Tx, Ty, false});
      if (Car* Mine = P.CarId >= 0 ? Find(P.CarId) : nullptr) Damage(*Mine, GardaDmg, false);
      else Hurt(GardaDmg);
    }
    if (C.FireCd > 0) C.FireCd--;
  } else if (C.Loop >= 0) {
    const auto& L = City::Loops[C.Loop];
    Tx = L[C.Wp].x; Ty = L[C.Wp].y;
    if (std::hypot(Tx - C.X, Ty - C.Y) < (C.Kind == EKind::Target ? 80 : 60)) C.Wp = (C.Wp + 1) % static_cast<int>(L.size());
    Throttle = C.Kind == EKind::Target ? 1 : 0.5;
  } else return;

  const double Diff = AngleDiff(C.Yaw, std::atan2(Ty - C.Y, Tx - C.X));
  const double Impact = StepCarPhysics(C, Clamp(Diff * 3, -1, 1), std::abs(Diff) > 2.4 ? -0.5 : Throttle);
  if (Impact > 6 && C.Kind != EKind::Garda) Damage(C, (Impact - 6) * 2, false);
}

void Sim::StepGardai() {
  const int Want = P.Alive ? P.Wanted() : 0;
  int Force = 0;
  for (auto& C : Cars) if (C.Kind == EKind::Garda && !C.Dead) Force++;
  if (Want > 0) {
    for (auto& C : Cars) if (C.Kind == EKind::Garda && !C.Dead) { C.LeaveAt = 0; C.Chasing = true; }
    if (Force < Want && Tick % Secs(2) == 0)
      AddCar(EKind::Garda, City::GardaSpawn.x + (Rand() - 0.5) * 40, City::GardaSpawn.y, Pi, EDriver::AI).Chasing = true;
    return;
  }
  for (size_t I = 0; I < Cars.size();) {
    Car& C = Cars[I];
    if (C.Kind != EKind::Garda || C.Dead) { I++; continue; }
    C.Chasing = false;
    if (!C.LeaveAt) C.LeaveAt = Tick + Secs(8);
    StepCarPhysics(C, Clamp(AngleDiff(C.Yaw, std::atan2(City::GardaSpawn.y - C.Y, City::GardaSpawn.x - C.X)) * 3, -1, 1), 0.8);
    if (Within(At(C), City::GardaSpawn, 120) || Tick >= C.LeaveAt) Cars.erase(Cars.begin() + static_cast<long>(I));
    else I++;
  }
}

void Sim::StepPeds() {
  for (auto& D : Peds) {
    if (D.Dead) { if (Tick >= D.RespawnAt) D = MakePed(D.Look); continue; }
    const bool Fleeing = Tick < D.FleeUntil;
    const double Yaw = Fleeing ? D.FleeYaw : D.Yaw, Sp = Fleeing ? PedFlee : PedWalk;
    const double Nx = D.X + std::cos(Yaw) * Sp, Ny = D.Y + std::sin(Yaw) * Sp;
    if (Fits(Nx, Ny, PedR)) { D.X = Nx; D.Y = Ny; D.Yaw = Yaw; }
    else { D.Yaw = Rand() * Pi * 2; D.FleeUntil = 0; }
    if (!Fleeing && Tick >= D.TurnAt) { D.Yaw = Rand() * Pi * 2; D.TurnAt = Tick + Secs(1 + Rand() * 4); }
  }
}

void Sim::KillPed(Ped& D) { D.Dead = true; D.RespawnAt = Tick + Secs(9); }

/* ============================== guns and damage ============================== */

bool Sim::Fire() {
  if (!P.Alive || P.FireCd > 0) return false;
  P.FireCd = Secs(0.45);
  double Ox = P.X, Oy = P.Y;
  const double Dx = std::cos(P.Yaw), Dy = std::sin(P.Yaw);
  if (P.CarId >= 0) { Ox += Dx * 40; Oy += Dy * 40; }

  double Hx = Ox + Dx * BulletRange, Hy = Oy + Dy * BulletRange;
  Ped* HitPed = nullptr;
  Car* HitCar = nullptr;
  for (double D = 10; D <= BulletRange && !HitPed && !HitCar; D += 10) {
    const City::Pt B{Ox + Dx * D, Oy + Dy * D};
    if (BulletBlocked(B.x, B.y)) { Hx = B.x; Hy = B.y; break; }
    for (auto& Q : Peds) if (!Q.Dead && Within(At(Q), B, PedR + 3)) { HitPed = &Q; break; }
    if (!HitPed) for (auto& C : Cars) if (!C.Dead && C.Id != P.CarId && Within(At(C), B, CarR + 6)) { HitCar = &C; break; }
    if (HitPed || HitCar) { Hx = B.x; Hy = B.y; }
  }
  Shots.push_back({Ox, Oy, Hx, Hy, true});
  for (auto& Q : Peds) if (!Q.Dead && Within(At(Q), City::Pt{Ox, Oy}, 260)) {
    Q.FleeYaw = std::atan2(Q.Y - Oy, Q.X - Ox);
    Q.FleeUntil = Tick + Secs(4);
  }
  if (HitPed) { KillPed(*HitPed); P.Heat += HeatPed; }
  else if (HitCar) Damage(*HitCar, BulletCarDmg, true);
  return true;
}

void Sim::Hurt(double Dmg) {
  P.Hp -= Dmg;
  if (P.Hp <= 0) Kill();
}

void Sim::Kill() {
  if (!P.Alive) return;
  P.Alive = false; P.Hp = 0; P.Deaths++;
  P.RespawnAt = Tick + Secs(5);
  P.Money -= P.Money / 10;
  P.Ix = P.Iy = P.Steer = P.Throttle = 0;
  if (Car* C = P.CarId >= 0 ? Find(P.CarId) : nullptr) if (C->Driver == EDriver::Player) C->Driver = EDriver::None;
  P.CarId = -1;
  Log.push_back("You were wasted.");
}

void Sim::Damage(Car& C, double Dmg, bool ByPlayer) {
  if (C.Dead) return;
  C.Hp -= Dmg;
  if (C.Hp > 0) return;
  C.Hp = 0; C.Dead = true; C.Speed = 0; C.RustAt = Tick + Secs(30);
  Booms.push_back(At(C));
  if (C.Kind == EKind::Garda && ByPlayer) P.Heat += HeatGardaDown;
  if (C.Mission && Job.Def >= 0) Win();
  if (C.Driver == EDriver::Player) Kill();
  C.Driver = EDriver::None;
  if (P.Alive && P.CarId != C.Id && Within(At(P), At(C), BoomRadius)) Hurt(BoomDmg);
  for (auto& D : Peds) if (!D.Dead && Within(At(D), At(C), BoomRadius)) KillPed(D);
}

/* ============================== E ============================== */

Car* Sim::CarInReach() {
  if (!P.Alive || P.CarId >= 0) return nullptr;
  Car* Best = nullptr;
  double Bd = EnterRange * EnterRange;
  for (auto& C : Cars) {
    if (C.Dead || C.Kind == EKind::Target) continue;
    const double D = (C.X - P.X) * (C.X - P.X) + (C.Y - P.Y) * (C.Y - P.Y);
    if (D < Bd) { Best = &C; Bd = D; }
  }
  return Best;
}

int Sim::MarkerInReach() const {
  if (!P.Alive || Job.Def >= 0 || P.CarId >= 0) return -1;
  for (size_t I = 0; I < City::Jobs.size(); I++) if (Within(At(P), City::Jobs[I].marker, MarkerRange)) return static_cast<int>(I);
  return -1;
}

void Sim::Use() {
  if (!P.Alive) return;
  if (P.CarId >= 0) {
    Car* C = Find(P.CarId);
    if (!C) { P.CarId = -1; return; }
    const double S = C->Yaw + Pi / 2;
    const City::Pt Spots[] = {{C->X + std::cos(S) * 36, C->Y + std::sin(S) * 36},
                              {C->X - std::cos(S) * 36, C->Y - std::sin(S) * 36},
                              {C->X - std::cos(C->Yaw) * 50, C->Y - std::sin(C->Yaw) * 50}};
    for (const auto& Q : Spots) {
      if (!Fits(Q.x, Q.y, PlayerR)) continue;
      C->Driver = EDriver::None;
      P.CarId = -1; P.X = Q.x; P.Y = Q.y;
      return;
    }
    return;
  }
  const int M = MarkerInReach();
  if (M >= 0) { StartMission(M); return; }
  Car* C = CarInReach();
  if (!C) return;
  if (C->Driver == EDriver::AI) P.Heat += C->Kind == EKind::Garda ? HeatGardaJack : HeatJack;
  C->Driver = EDriver::Player;
  C->Loop = -1;
  if (C->Kind == EKind::Garda) C->Kind = EKind::Civ;
  P.CarId = C->Id;
  P.Steer = P.Throttle = 0;
}

/* ============================== missions ============================== */

void Sim::StartMission(int Idx) {
  const auto& D = City::Jobs[Idx];
  Job = Mission();
  Job.Def = Idx;
  Job.EndsAt = Tick + Secs(D.secs);
  if (!std::strcmp(D.kind, "fetch")) {
    Job.Targets = City::FetchPoints;
    std::shuffle(Job.Targets.begin(), Job.Targets.end(), Rng);
    Job.Targets.resize(D.count);
  } else if (!std::strcmp(D.kind, "chase")) {
    Car& C = AddCar(EKind::Target, D.spawn.x, D.spawn.y, -Pi / 2, EDriver::AI);
    C.Loop = 2; C.Wp = 3; C.Mission = true;
    Job.CarId = C.Id;
  }
  Log.push_back(D.brief);
}

bool Sim::Objective(City::Pt& Out) {
  if (Job.Def < 0) return false;
  const auto& D = City::Jobs[Job.Def];
  if (!std::strcmp(D.kind, "delivery")) { Out = D.drop; return true; }
  if (Car* C = Find(Job.CarId)) { Out = At(*C); return true; }
  double Bd = 1e18;
  for (const auto& T : Job.Targets) {
    const double Q = (T.x - P.X) * (T.x - P.X) + (T.y - P.Y) * (T.y - P.Y);
    if (Q < Bd) { Bd = Q; Out = T; }
  }
  return Bd < 1e18;
}

void Sim::StepMission() {
  if (Job.Def < 0) return;
  const auto& D = City::Jobs[Job.Def];
  if (Tick >= Job.EndsAt) {
    Log.push_back(std::string("You blew the ") + D.name + " job.");
    EndMission();
    return;
  }
  if (!P.Alive) return;
  if (!std::strcmp(D.kind, "delivery")) { if (Within(At(P), D.drop, 55)) Win(); }
  else if (!std::strcmp(D.kind, "fetch")) {
    auto& T = Job.Targets;
    T.erase(std::remove_if(T.begin(), T.end(), [&](const City::Pt& Q) { return Within(At(P), Q, 45); }), T.end());
    if (T.empty()) Win();
  }
}

void Sim::Win() {
  const auto& D = City::Jobs[Job.Def];
  P.Money += D.reward;
  Log.push_back(std::string("Finished ") + D.name + ": $" + std::to_string(D.reward) + ".");
  EndMission();
}

void Sim::EndMission() {
  // Called from Damage() mid-loop when the target dies, so a dead car stays
  // put to rust; only a live one (the job timed out) is taken off the road.
  const int Id = Job.CarId;
  Job = Mission();
  if (Id >= 0) Cars.erase(std::remove_if(Cars.begin(), Cars.end(), [&](const Car& C) { return C.Id == Id && !C.Dead; }), Cars.end());
}

}  // namespace Dublin
