// Generated from js/games/gta/city.js by tools/gta/export-cpp.mjs. Do not edit.
#pragma once
#include <vector>

namespace City {
struct Rect { double x, y, w, h; };
struct Named { Rect r; const char* id; bool ped; };
struct Block { Rect r; const char* kind; const char* name; };
struct Pt { double x, y; };
struct Spot { double x, y, yaw; };
struct Job { const char* name; const char* kind; const char* brief; Pt marker, drop, spawn; int secs, reward, count; };

inline constexpr double W = 2600.0, H = 2000.0;
inline constexpr Rect River = {0.0, 880.0, 2600.0, 120.0};
inline constexpr Pt Spire = {1540.0, 660.0}, GardaSpawn = {2280.0, 840.0}, HospitalSpawn = {2380.0, 420.0};
inline const std::vector<Named> Bridges = {
  {{380.0, 880.0, 90.0, 120.0}, "Grattan Bridge", false},
  {{780.0, 880.0, 80.0, 120.0}, "Ha'penny Bridge", true},
  {{1440.0, 880.0, 200.0, 120.0}, "O'Connell Bridge", false},
};

inline const std::vector<Rect> Water = {
  {0.0, 880.0, 380.0, 120.0},
  {470.0, 880.0, 310.0, 120.0},
  {860.0, 880.0, 580.0, 120.0},
  {1640.0, 880.0, 960.0, 120.0},
};

inline const std::vector<Named> Roads = {
  {{340.0, 100.0, 1360.0, 70.0}, "parnell", false},
  {{40.0, 800.0, 2520.0, 80.0}, "northquay", false},
  {{40.0, 1000.0, 2520.0, 80.0}, "southquay", false},
  {{380.0, 100.0, 90.0, 700.0}, "capel", false},
  {{380.0, 1000.0, 90.0, 380.0}, "parliament", false},
  {{1440.0, 100.0, 200.0, 700.0}, "oconnell", false},
  {{1440.0, 1080.0, 120.0, 220.0}, "westmoreland", false},
  {{600.0, 400.0, 840.0, 60.0}, "henry", true},
  {{1720.0, 170.0, 70.0, 630.0}, "marlborough", false},
  {{200.0, 1300.0, 1500.0, 80.0}, "dame", false},
  {{700.0, 1380.0, 80.0, 400.0}, "georges", false},
  {{1560.0, 1380.0, 70.0, 370.0}, "grafton", true},
  {{1630.0, 1440.0, 770.0, 70.0}, "nassau", false},
  {{1950.0, 1510.0, 80.0, 270.0}, "dawson", false},
  {{80.0, 1720.0, 1870.0, 60.0}, "southrd", false},
};

inline const std::vector<Block> Blocks = {
  {{80.0, 190.0, 260.0, 190.0}, "block", ""},
  {{500.0, 190.0, 920.0, 190.0}, "block", ""},
  {{1810.0, 190.0, 450.0, 190.0}, "block", ""},
  {{2300.0, 200.0, 160.0, 160.0}, "hospital", "The Mater"},
  {{80.0, 470.0, 260.0, 310.0}, "block", ""},
  {{500.0, 470.0, 800.0, 310.0}, "block", ""},
  {{1330.0, 560.0, 110.0, 200.0}, "gpo", "The GPO"},
  {{1810.0, 470.0, 450.0, 150.0}, "block", ""},
  {{1810.0, 640.0, 330.0, 140.0}, "custom", "Custom House"},
  {{2200.0, 640.0, 160.0, 140.0}, "garda", "Garda Station"},
  {{2420.0, 470.0, 140.0, 310.0}, "block", ""},
  {{80.0, 1120.0, 300.0, 180.0}, "block", ""},
  {{500.0, 1120.0, 260.0, 180.0}, "block", ""},
  {{820.0, 1120.0, 110.0, 70.0}, "pub", ""},
  {{960.0, 1120.0, 120.0, 70.0}, "pub", ""},
  {{1120.0, 1120.0, 100.0, 70.0}, "pub", ""},
  {{1260.0, 1120.0, 120.0, 70.0}, "pub", ""},
  {{820.0, 1230.0, 110.0, 70.0}, "pub", ""},
  {{980.0, 1230.0, 140.0, 70.0}, "templebar", "The Temple Bar"},
  {{1160.0, 1230.0, 90.0, 70.0}, "pub", ""},
  {{1290.0, 1230.0, 90.0, 70.0}, "pub", ""},
  {{1560.0, 1120.0, 140.0, 180.0}, "bank", "Bank of Ireland"},
  {{1700.0, 1060.0, 700.0, 380.0}, "trinity", "Trinity College"},
  {{80.0, 1420.0, 120.0, 260.0}, "block", ""},
  {{240.0, 1420.0, 180.0, 180.0}, "christ", "Christ Church"},
  {{460.0, 1420.0, 220.0, 260.0}, "block", ""},
  {{800.0, 1420.0, 640.0, 260.0}, "block", ""},
  {{1660.0, 1530.0, 270.0, 170.0}, "block", ""},
  {{2050.0, 1530.0, 450.0, 370.0}, "block", ""},
  {{1450.0, 1800.0, 500.0, 180.0}, "park", "St Stephen's Green"},
  {{80.0, 1780.0, 280.0, 160.0}, "guinness", "St James's Gate"},
  {{460.0, 1800.0, 400.0, 150.0}, "block", ""},
  {{920.0, 1800.0, 480.0, 150.0}, "block", ""},
};

inline const std::vector<Pt> Trees = {
  {1540.0, 260.0},
  {1540.0, 360.0},
  {1540.0, 460.0},
  {1540.0, 560.0},
  {1540.0, 760.0},
  {1500.0, 1850.0},
  {1560.0, 1920.0},
  {1650.0, 1830.0},
  {1720.0, 1900.0},
  {1800.0, 1840.0},
  {1880.0, 1910.0},
  {1900.0, 1830.0},
  {1600.0, 1860.0},
};

inline const std::vector<std::vector<Pt>> Loops = {
  {{1490.0, 840.0}, {1490.0, 135.0}, {425.0, 135.0}, {425.0, 840.0}},
  {{1500.0, 1040.0}, {1500.0, 1340.0}, {425.0, 1340.0}, {425.0, 1040.0}},
  {{1500.0, 170.0}, {1500.0, 1340.0}, {425.0, 1340.0}, {425.0, 170.0}},
};

inline const std::vector<Spot> Parked = {
  {240.0, 820.0, 0.0},
  {1755.0, 300.0, 1.5707963267948966},
  {1900.0, 820.0, 0.0},
  {2200.0, 820.0, 0.0},
  {180.0, 1040.0, 3.141592653589793},
  {2450.0, 1040.0, 3.141592653589793},
  {2000.0, 1040.0, 3.141592653589793},
  {1456.0, 300.0, 1.5707963267948966},
  {1610.0, 500.0, -1.5707963267948966},
  {300.0, 1340.0, 0.0},
  {1750.0, 1475.0, 0.0},
  {2380.0, 440.0, 1.5707963267948966},
  {740.0, 1500.0, 1.5707963267948966},
  {1990.0, 1600.0, 1.5707963267948966},
};

inline const std::vector<Pt> FetchPoints = {
  {1500.0, 760.0},
  {2380.0, 420.0},
  {300.0, 1340.0},
  {740.0, 1500.0},
  {1000.0, 820.0},
  {620.0, 430.0},
  {1750.0, 1475.0},
  {425.0, 1050.0},
};

inline const std::vector<Job> Jobs = {
  {"Post Run", "delivery", "The GPO mail van died. Get the sacks to Trinity front gate — grab a car.", {1460.0, 660.0}, {1620.0, 1340.0}, {0.0, 0.0}, 50, 300, 0},
  {"Joyrider", "chase", "Some chancer robbed a publican's car. Wreck it before he's gone.", {1100.0, 1210.0}, {0.0, 0.0}, {425.0, 300.0}, 75, 400, 0},
  {"Green Errands", "fetch", "Five parcels left around town. Collect the lot before the clock runs out.", {1700.0, 1750.0}, {0.0, 0.0}, {0.0, 0.0}, 90, 350, 5},
};

}
