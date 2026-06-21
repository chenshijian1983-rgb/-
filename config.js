const CONFIG = {
  canvas: {
    width: 720,
    height: 1280
  },
  game: {
    title: "占城大师",
    versionLabel: "经济节奏调整 V2",
    defaultLevelType: "low",
    durationSeconds: 180,
    showCellCoordinates: false
  },
  map: {
    columns: 9,
    rows: 16,
    hexSize: 31,
    originX: 108,
    originY: 162,
    zones: {
      red: {
        startRow: 0,
        endRow: 5
      },
      contested: {
        startRow: 6,
        endRow: 9
      },
      blue: {
        startRow: 10,
        endRow: 15
      }
    },
    redCity: {
      col: 4,
      row: 3
    },
    blueCity: {
      col: 4,
      row: 11
    },
    lakes: [
      { col: 3, row: 6 },
      { col: 4, row: 7 },
      { col: 5, row: 8 },
      { col: 4, row: 8 }
    ],
    mountains: [
      { col: 6, row: 6 },
      { col: 2, row: 7 },
      { col: 3, row: 9 },
      { col: 6, row: 9 }
    ]
  },
  economy: {
    initialGold: 50,
    incomeIntervalMs: 2000,
    incomeUnitLabel: "/2秒",
    cityGoldPerInterval: 5,
    goldMineGoldPerInterval: 2
  },
  openingGuarantee: {
    goldMineType: "goldMine",
    towerType: "tower1"
  },
  mainCity: {
    hp: 1000,
    damagePerSecond: 10,
    attackRange: 2,
    attackIntervalMs: 1000
  },
  capture: {
    durationMs: 3000
  },
  barracks: {
    spawnIntervalMs: 5000
  },
  soldier: {
    hp: 50,
    attack: 10,
    attackRange: 1,
    attackIntervalMs: 1000,
    targetCheckIntervalMs: 1000,
    pathRetryIntervalMs: 2000,
    moveCellsPerSecond: 0.5,
    radius: 7
  },
  assets: {
    buildings: {
      blue: {
        mainCity: "资源/buildings/blue/main_city.png",
        goldMine: "资源/buildings/blue/gold_mine.png",
        barracks1: "资源/buildings/blue/barracks_1.png",
        barracks2: "资源/buildings/blue/barracks_2.png",
        barracks3: "资源/buildings/blue/barracks_3.png",
        tower1: "资源/buildings/blue/tower_1.png",
        tower2: "资源/buildings/blue/tower_2.png",
        tower3: "资源/buildings/blue/tower_3.png"
      },
      red: {
        mainCity: "资源/buildings/red/main_city.png",
        goldMine: "资源/buildings/red/gold_mine.png",
        barracks1: "资源/buildings/red/barracks_1.png",
        barracks2: "资源/buildings/red/barracks_2.png",
        barracks3: "资源/buildings/red/barracks_3.png",
        tower1: "资源/buildings/red/tower_1.png",
        tower2: "资源/buildings/red/tower_2.png",
        tower3: "资源/buildings/red/tower_3.png"
      }
    },
    units: {
      blue: {
        dragon: "资源/units/blue/dragon.png"
      },
      red: {
        dragon: "资源/units/red/dragon.png"
      }
    },
    terrain: {
      plain: "资源/terrain/plain.png",
      lake: "资源/terrain/lake.png",
      mountain: "资源/terrain/mountain.png",
      unknown: "资源/terrain/unknown.png",
      reroll: "资源/terrain/reroll.png",
      ruin50: "资源/terrain/ruin_50.png",
      ruin200: "资源/terrain/ruin_200.png",
      ruin500: "资源/terrain/ruin_500.png"
    },
    ui: {
      currencyCrystal: "资源/ui/currency_crystal.png",
      income: "资源/ui/income.png",
      timer: "资源/ui/timer.png",
      victory: "资源/ui/victory.png",
      defeat: "资源/ui/defeat.png"
    },
    effects: {
      capture: "资源/effects/capture.png",
      dragonFireAttack: "资源/effects/dragon_fire_attack.png",
      buildingDestroyed: "资源/effects/building_destroyed.png",
      dragonSpawn: "资源/effects/dragon_spawn.png"
    },
    drawSizes: {
      mainCity: { width: 78, height: 82, offsetY: -5 },
      building: { width: 64, height: 66, offsetY: -3 },
      preview: { width: 64, height: 66, offsetY: -3 },
      terrain: { width: 68, height: 64, offsetY: 0 },
      unit: { width: 32, height: 34, offsetY: -6 }
    }
  },
  buildableTypes: {
    reroll: { type: "reroll", family: "reroll", label: "再随机格", icon: "随机", price: 25 },
    empty: { type: "empty", family: "empty", label: "真空地", icon: "空" },
    goldMine: { type: "goldMine", family: "goldMine", label: "金矿", icon: "矿", price: 50, hp: 200, goldPerInterval: 2 },
    tower1: { type: "tower1", family: "tower", tier: 1, label: "塔1", icon: "塔1", price: 50, hp: 300, damagePerSecond: 10, attackRange: 2 },
    tower2: { type: "tower2", family: "tower", tier: 2, label: "塔2", icon: "塔2", price: 200, hp: 500, damagePerSecond: 20, attackRange: 2.5 },
    tower3: { type: "tower3", family: "tower", tier: 3, label: "塔3", icon: "塔3", price: 500, hp: 800, damagePerSecond: 40, attackRange: 3 },
    barracks1: { type: "barracks1", family: "barracks", tier: 1, label: "营1", icon: "营1", price: 50, hp: 400, spawnCount: 1 },
    barracks2: { type: "barracks2", family: "barracks", tier: 2, label: "营2", icon: "营2", price: 200, hp: 600, spawnCount: 2 },
    barracks3: { type: "barracks3", family: "barracks", tier: 3, label: "营3", icon: "营3", price: 500, hp: 900, spawnCount: 3 }
  },
  levelRevealTables: {
    low: [
      {
        startTime: 0,
        endTime: 119,
        weights: {
          reroll: 28,
          mine: 13,
          tower1: 20,
          tower2: 5,
          tower3: 0,
          barracks1: 26,
          barracks2: 8,
          barracks3: 0
        }
      },
      {
        startTime: 120,
        endTime: 180,
        weights: {
          reroll: 18,
          mine: 13,
          tower1: 15,
          tower2: 10,
          tower3: 5,
          barracks1: 21,
          barracks2: 13,
          barracks3: 5
        }
      }
    ]
  },
  rerollFinalResults: {
    empty: 50,
    mine: 3,
    tower1: 10,
    tower2: 7,
    tower3: 3,
    barracks1: 17,
    barracks2: 7,
    barracks3: 3
  },
  colors: {
    background: "#10151f",
    panel: "#1f2937",
    red: "#b94742",
    redDark: "#7f1d1d",
    blue: "#2f68c8",
    blueDark: "#1e3a8a",
    soldierBlue: "#60a5fa",
    soldierRed: "#f87171",
    attackLine: "#fde047",
    unknown: "#202938",
    unknownDark: "#111827",
    revealed: "#6b7280",
    revealedDark: "#eab308",
    lake: "#06a3c7",
    lakeDark: "#075985",
    mountain: "#8b7d6b",
    mountainDark: "#4b4035",
    cityGold: "#f8c84e",
    cityShadow: "#5b3410",
    gold: "#facc15",
    highlight: "#fde047",
    hover: "#ffffff",
    text: "#f8fafc",
    mutedText: "#cbd5e1",
    danger: "#fca5a5"
  }
};
