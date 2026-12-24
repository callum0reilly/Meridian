// Mirrors test/gta.test.mjs for the C++ port. Run: unreal/test/run.sh
#include <cmath>
#include <cstdio>
#include "DublinSim.h"
using namespace Dublin;

static int Fails = 0, Ran = 0;
#define CHECK(X) do { Ran++; if (!(X)) { Fails++; std::printf("FAIL %s:%d  %s\n", __FILE__, __LINE__, #X); } } while (0)

static void Put(Sim& G, double X, double Y, double Yaw = 0) { G.P.X = X; G.P.Y = Y; G.P.Yaw = Yaw; }
static void Run(Sim& G, int N) { while (N--) G.Step(); }
static void ClearPeds(Sim& G) { for (auto& D : G.Peds) { D.Dead = true; D.RespawnAt = 1 << 30; } }
static Car* Kerb(Sim& G) { for (auto& C : G.Cars) if (C.X == 2380 && C.Y == 440) return &C; return nullptr; }

int main() {
  CHECK(Fits(1655, 660, PlayerR)); CHECK(!Fits(200, 280, PlayerR)); CHECK(!Fits(1000, 940, PlayerR)); CHECK(Fits(1540, 940, CarR));
  CHECK(!HasLOS(1300, 660, 1460, 660)); CHECK(HasLOS(150, 60, 300, 60));
  { Sim G(42); CHECK(G.Cars.size() == City::Parked.size() + 8); CHECK(G.Peds.size() == 14); CHECK(Fits(G.P.X, G.P.Y, PlayerR)); }
  { Sim G(1); Put(G, 150, 60); G.P.Ix = 1; Run(G, 10); const double W = G.P.X - 150; CHECK(W > 50);
    Put(G, 150, 60); G.P.Sprint = true; Run(G, 10); CHECK(G.P.X - 150 > W); }
  { Car C; C.X = 2200; C.Y = 1040; double Top = 0; for (int I = 0; I < 60; I++) { StepCarPhysics(C, 0, 1); Top = std::fmax(Top, std::abs(C.Speed)); } CHECK(Top <= 26.01); }
  { Sim G(3); Put(G, 2380, 480); G.Use(); Car* C = Kerb(G); CHECK(C && G.P.CarId == C->Id); G.P.Throttle = 1; Run(G, 20);
    C = G.Find(G.P.CarId); CHECK(C && C->Y > 520); G.Use(); CHECK(G.P.CarId == -1); }
  { Sim G(4); for (auto& C : G.Cars) if (C.Driver == EDriver::AI) { Put(G, C.X, C.Y - 40); break; } G.Use(); CHECK(G.P.Heat >= 30); }
  { Sim G(5); ClearPeds(G); G.Peds[0] = Ped(); G.Peds[0].X = 220; G.Peds[0].Y = 60; Put(G, 150, 60); G.Fire(); CHECK(G.Peds[0].Dead); CHECK(G.P.Wanted() == 1); CHECK(G.Shots.size() == 1); }
  { Sim G(6); Put(G, 150, 60); G.P.Heat = 200; Run(G, Secs(5)); int N = 0; for (auto& C : G.Cars) N += C.Kind == EKind::Garda; CHECK(N >= 1 && N <= 5); }
  { Sim G(7); const auto& J = City::Jobs[0]; Put(G, J.marker.x, J.marker.y); G.Use(); CHECK(G.Job.Def == 0); Put(G, J.drop.x, J.drop.y); G.Step(); CHECK(G.P.Money == J.reward); }
  { Sim G(8); const auto& J = City::Jobs[0]; Put(G, J.marker.x, J.marker.y); G.Use(); Put(G, 150, 60); Run(G, Secs(J.secs) + 2); CHECK(G.Job.Def == -1); CHECK(G.P.Money == 0); }
  { Sim G(9); const auto& J = City::Jobs[1]; Put(G, J.marker.x, J.marker.y); G.Use(); Car* C = G.Find(G.Job.CarId); CHECK(C != nullptr);
    if (C) G.Damage(*C, 999, true); CHECK(G.Job.Def == -1); CHECK(G.P.Money == J.reward); CHECK(G.Booms.size() == 1); }
  { Sim G(10); const auto& J = City::Jobs[1]; Put(G, J.marker.x, J.marker.y); G.Use(); const int Id = G.Job.CarId; Put(G, 150, 60); Run(G, Secs(J.secs) + 2); CHECK(!G.Find(Id) || G.Find(Id)->Dead); }
  { Sim G(11); const auto& J = City::Jobs[2]; Put(G, J.marker.x, J.marker.y); G.Use(); CHECK((int)G.Job.Targets.size() == J.count);
    for (int I = 0; I < 10 && G.Job.Def >= 0; I++) { Put(G, G.Job.Targets[0].x, G.Job.Targets[0].y); G.Step(); } CHECK(G.P.Money == J.reward); }
  { Sim G(12); Car* C = Kerb(G); const int Id = C->Id; G.Damage(*C, 999, false); Run(G, Secs(31)); CHECK(!G.Find(Id)); }
  { Sim G(13); Put(G, 2380, 480); G.Use(); G.Damage(*G.Find(G.P.CarId), 999, false); CHECK(!G.P.Alive); Run(G, Secs(6)); CHECK(G.P.Alive); CHECK(std::hypot(G.P.X - City::HospitalSpawn.x, G.P.Y - City::HospitalSpawn.y) < 200); }
  // Ten in-game minutes of mayhem, under the sanitizers.
  { Sim G(14); for (int T = 0; T < Secs(600); T++) { G.P.Ix = std::cos(T * .01); G.P.Iy = std::sin(T * .013); G.P.Throttle = 1; G.P.Steer = std::sin(T * .05);
      if (T % 9 == 0) G.Fire(); if (T % 70 == 0) G.Use(); G.Step(); G.Shots.clear(); G.Booms.clear(); }
    CHECK(G.Cars.size() < 60); CHECK(std::isfinite(G.P.X)); CHECK(G.P.Deaths > 0); }
  std::printf("%d checks, %d failed\n", Ran, Fails);
  return Fails ? 1 : 0;
}
