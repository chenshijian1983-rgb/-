(function () {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const assetImages = {};
  const state = {
    cells: [],
    selectedCell: null,
    selectedSoldier: null,
    hoverCell: null,
    soldiers: [],
    nextSoldierId: 1,
    towerAttackEffects: [],
    levelType: CONFIG.game.defaultLevelType,
    gameStartAt: performance.now(),
    lastRandomResult: "无",
    gold: CONFIG.economy.initialGold,
    aiGold: CONFIG.economy.initialGold,
    aiLastDecisionAt: performance.now(),
    aiDecision: "初始化",
    openingGuaranteeMessage: "",
    message: "坐标：无 | 状态：未知 | 预告：无 | 价格：无 | 是否可购买：否 | 原因：点击格子查看调试信息 | 金币：" + CONFIG.economy.initialGold + " | 蓝方金矿：0 | 金矿收入：+0" + CONFIG.economy.incomeUnitLabel + " | 总收入：+" + CONFIG.economy.cityGoldPerInterval + CONFIG.economy.incomeUnitLabel + " | 蓝方兵营：0 | 蓝方小兵：0",
    lastIncomeAt: performance.now(),
    lastUnitUpdateAt: performance.now(),
    gameOver: false,
    winner: null,
    endReason: null,
    endRemainingSeconds: null,
    maxIncome: {
      blue: CONFIG.economy.cityGoldPerInterval,
      red: CONFIG.economy.cityGoldPerInterval
    },
    totalSoldiersSpawned: {
      blue: 0,
      red: 0
    },
    settlementStats: null,
    restartButton: {
      x: 260,
      y: 915,
      width: 200,
      height: 56
    }
  };

  function init() {
    canvas.width = CONFIG.canvas.width;
    canvas.height = CONFIG.canvas.height;
    preloadAssets(CONFIG.assets);
    resetGame();
    bindEvents();
    requestAnimationFrame(tick);
  }

  function preloadAssets(source) {
    collectAssetPaths(source).forEach(function (path) {
      if (assetImages[path]) {
        return;
      }

      const image = new Image();
      image.onload = function () {
        image.isLoaded = true;
      };
      image.onerror = function () {
        image.isFailed = true;
      };
      image.src = path;
      assetImages[path] = image;
    });
  }

  function collectAssetPaths(source) {
    const paths = [];

    Object.keys(source || {}).forEach(function (key) {
      const value = source[key];

      if (typeof value === "string") {
        paths.push(value);
      } else if (value && typeof value === "object" && typeof value.width !== "number") {
        paths.push.apply(paths, collectAssetPaths(value));
      }
    });

    return paths;
  }

  function resetGame() {
    state.cells = createMapCells();
    state.selectedCell = null;
    state.selectedSoldier = null;
    state.hoverCell = null;
    state.soldiers = [];
    state.nextSoldierId = 1;
    state.towerAttackEffects = [];
    state.levelType = CONFIG.game.defaultLevelType;
    state.gameStartAt = performance.now();
    state.lastRandomResult = "无";
    state.gold = CONFIG.economy.initialGold;
    state.aiGold = CONFIG.economy.initialGold;
    state.aiLastDecisionAt = performance.now();
    state.aiDecision = "初始化";
    state.openingGuaranteeMessage = "";
    state.message = "坐标：无 | 状态：未知 | 预告：无 | 价格：无 | 是否可购买：否 | 原因：点击格子查看调试信息 | 金币：" + CONFIG.economy.initialGold;
    state.lastIncomeAt = performance.now();
    state.lastUnitUpdateAt = performance.now();
    state.gameOver = false;
    state.winner = null;
    state.endReason = null;
    state.endRemainingSeconds = null;
    state.maxIncome = {
      blue: getTotalIncomePerInterval("blue"),
      red: getTotalIncomePerInterval("red")
    };
    state.totalSoldiersSpawned = {
      blue: 0,
      red: 0
    };
    state.settlementStats = null;
    revealNeighbors(getCell(CONFIG.map.blueCity.col, CONFIG.map.blueCity.row));
    revealNeighbors(getCell(CONFIG.map.redCity.col, CONFIG.map.redCity.row));
    applyOpeningGuarantees();
  }

  function tick(now) {
    if (!state.gameOver) {
      checkTimeLimit();
    }

    if (!state.gameOver) {
      updateGold(now);
      if (state.gameOver) {
        draw();
        requestAnimationFrame(tick);
        return;
      }
      updateRedAI(now);
      if (state.gameOver) {
        draw();
        requestAnimationFrame(tick);
        return;
      }
      updateBarracks(now);
      if (state.gameOver) {
        draw();
        requestAnimationFrame(tick);
        return;
      }
      updateSoldiers(now);
      if (state.gameOver) {
        draw();
        requestAnimationFrame(tick);
        return;
      }
      updateTowers(now);
      checkGameOver();
      checkTimeLimit();
    }
    draw();
    requestAnimationFrame(tick);
  }

  function updateGold(now) {
    const elapsed = now - state.lastIncomeAt;
    const intervalMs = CONFIG.economy.incomeIntervalMs;
    updateMaxIncome();

    if (elapsed < intervalMs) {
      return;
    }

    const intervals = Math.floor(elapsed / intervalMs);
    state.gold += getTotalIncomePerInterval("blue") * intervals;
    state.aiGold += getTotalIncomePerInterval("red") * intervals;
    state.lastIncomeAt += intervals * intervalMs;
  }

  function updateMaxIncome() {
    state.maxIncome.blue = Math.max(state.maxIncome.blue, getTotalIncomePerInterval("blue"));
    state.maxIncome.red = Math.max(state.maxIncome.red, getTotalIncomePerInterval("red"));
  }

  function updateRedAI(now) {
    if (now - state.aiLastDecisionAt < 3000) {
      return;
    }

    state.aiLastDecisionAt = now;
    const target = getRedAIPurchaseTarget();

    if (!target) {
      state.aiDecision = "无可购买目标";
      return;
    }

    if (state.aiGold < target.price) {
      state.aiDecision = "等待金币";
      return;
    }

    const label = getPreviewLabel(target);
    buyRevealedCell(target, {
      canBuy: true,
      reason: "AI购买"
    }, "red");
    state.aiDecision = "购买" + label;
  }

  function getRedAIPurchaseTarget() {
    const candidates = getRedAINearestBoundaryCells()
      .sort(function (a, b) {
        const priorityDiff = getAIPurchasePriority(a.preview) - getAIPurchasePriority(b.preview);

        if (priorityDiff !== 0) {
          return priorityDiff;
        }

        if (a.price !== b.price) {
          return a.price - b.price;
        }

        return getCellDistance(getCell(CONFIG.map.redCity.col, CONFIG.map.redCity.row), a) - getCellDistance(getCell(CONFIG.map.redCity.col, CONFIG.map.redCity.row), b);
      });

    return candidates[0] || null;
  }

  function getRedAINearestBoundaryCells() {
    const distanceMap = getRedOwnedDistanceMap();
    const boundaryItems = state.cells
      .filter(function (cell) {
        return cell.status === "revealed" && !cell.owner;
      })
      .map(function (cell) {
        return {
          cell,
          distance: getNearestConnectedRedOwnedDistance(cell, distanceMap)
        };
      })
      .filter(function (item) {
        return item.distance !== null;
      });

    if (!boundaryItems.length) {
      return [];
    }

    const nearestDistance = boundaryItems.reduce(function (min, item) {
      return Math.min(min, item.distance);
    }, Infinity);

    return boundaryItems
      .filter(function (item) {
        return item.distance === nearestDistance;
      })
      .map(function (item) {
        return item.cell;
      });
  }

  function getRedOwnedDistanceMap() {
    const cityCell = getCell(CONFIG.map.redCity.col, CONFIG.map.redCity.row);
    const distances = new Map();
    const queue = [cityCell];
    distances.set(getCellKey(cityCell), 0);

    while (queue.length) {
      const current = queue.shift();
      const currentDistance = distances.get(getCellKey(current));

      getNeighborCells(current).forEach(function (neighbor) {
        const key = getCellKey(neighbor);

        if (distances.has(key) || !isConnectedRedOwnedCell(neighbor)) {
          return;
        }

        distances.set(key, currentDistance + 1);
        queue.push(neighbor);
      });
    }

    return distances;
  }

  function getNearestConnectedRedOwnedDistance(cell, distanceMap) {
    const distances = getNeighborCells(cell)
      .map(function (neighbor) {
        return distanceMap.has(getCellKey(neighbor)) ? distanceMap.get(getCellKey(neighbor)) : null;
      })
      .filter(function (distance) {
        return distance !== null;
      });

    if (!distances.length) {
      return null;
    }

    return Math.min.apply(null, distances);
  }

  function isConnectedRedOwnedCell(cell) {
    return cell && cell.status === "occupied" && cell.owner === "red";
  }

  function getAIPurchasePriority(type) {
    const order = {
      barracks3: 0,
      barracks2: 1,
      barracks1: 2,
      goldMine: 3,
      tower3: 4,
      tower2: 5,
      tower1: 6,
      reroll: 7
    };

    return Object.prototype.hasOwnProperty.call(order, type) ? order[type] : 99;
  }

  function getOwnedGoldMineCount(owner) {
    return state.cells.filter(function (cell) {
      return cell.status === "occupied" && cell.owner === owner && cell.building === "goldMine";
    }).length;
  }

  function getGoldMineIncomePerInterval(owner) {
    return getOwnedGoldMineCount(owner) * CONFIG.economy.goldMineGoldPerInterval;
  }

  function getTotalIncomePerInterval(owner) {
    return CONFIG.economy.cityGoldPerInterval + getGoldMineIncomePerInterval(owner);
  }

  function getOwnedBarracksCount(owner) {
    return state.cells.filter(function (cell) {
      return isOwnedBarracks(cell, owner);
    }).length;
  }

  function getSoldierCount(owner) {
    return state.soldiers.filter(function (soldier) {
      return soldier.owner === owner;
    }).length;
  }

  function getOwnedCellCount(owner) {
    return state.cells.filter(function (cell) {
      return cell.status === "occupied" && cell.owner === owner;
    }).length;
  }

  function getOwnedBuildingCount(owner) {
    return state.cells.filter(function (cell) {
      return cell.status === "occupied" && cell.owner === owner && hasBlockingBuilding(cell);
    }).length;
  }

  function isBlueBarracks(cell) {
    return isOwnedBarracks(cell, "blue");
  }

  function isOwnedBarracks(cell, owner) {
    return cell.status === "occupied" && cell.owner === owner && getBuildingFamily(cell.building) === "barracks";
  }

  function createMapCells() {
    const cells = [];

    for (let row = 0; row < CONFIG.map.rows; row += 1) {
      for (let col = 0; col < CONFIG.map.columns; col += 1) {
        const terrain = getTerrainType(col, row);
        const zone = getCellZone(row);
        cells.push(createCell(col, row, terrain, zone));
      }
    }

    return cells;
  }

  function createCell(col, row, terrain, zone) {
    const cell = {
      col,
      row,
      terrain,
      zone,
      status: "unknown",
      owner: null,
      preview: null,
      price: null,
      building: null,
      destroyed: false,
      hp: null,
      towerDamagePerSecond: null,
      towerAttackRange: null,
      towerLastAttackAt: 0,
      towerTargetId: null,
      barracksSpawnCount: null,
      barracksLastSpawnAt: 0,
      barracksSpawnedCount: 0,
      isCapturing: false,
      captureOwner: null,
      captureProgressMs: 0,
      capturingSoldierId: null,
      exploredByBlue: false,
      exploredByRed: false
    };

    if (terrain === "lake" || terrain === "mountain") {
      cell.status = "obstacle";
      return cell;
    }

    if (terrain === "redCity") {
      cell.status = "occupied";
      cell.owner = "red";
      cell.hp = CONFIG.mainCity.hp;
      cell.exploredByRed = true;
      return cell;
    }

    if (terrain === "blueCity") {
      cell.status = "occupied";
      cell.owner = "blue";
      cell.hp = CONFIG.mainCity.hp;
      cell.exploredByBlue = true;
    }

    return cell;
  }

  function getTerrainType(col, row) {
    if (isSameCoord(CONFIG.map.redCity, col, row)) {
      return "redCity";
    }

    if (isSameCoord(CONFIG.map.blueCity, col, row)) {
      return "blueCity";
    }

    if (hasCoord(CONFIG.map.lakes, col, row)) {
      return "lake";
    }

    if (hasCoord(CONFIG.map.mountains, col, row)) {
      return "mountain";
    }

    return "normal";
  }

  function hasCoord(list, col, row) {
    return list.some(function (coord) {
      return isSameCoord(coord, col, row);
    });
  }

  function isSameCoord(coord, col, row) {
    return coord.col === col && coord.row === row;
  }

  function getCellZone(row) {
    if (row >= CONFIG.map.zones.red.startRow && row <= CONFIG.map.zones.red.endRow) {
      return "red";
    }

    if (row >= CONFIG.map.zones.blue.startRow && row <= CONFIG.map.zones.blue.endRow) {
      return "blue";
    }

    return "contested";
  }

  function bindEvents() {
    canvas.addEventListener("mousemove", handlePointerMove);
    canvas.addEventListener("click", handleClick);
    canvas.addEventListener("mouseleave", function () {
      state.hoverCell = null;
    });
  }

  function handlePointerMove(event) {
    const point = getCanvasPoint(event);
    state.hoverCell = findCellAt(point.x, point.y);
  }

  function handleClick(event) {
    const point = getCanvasPoint(event);

    if (state.gameOver) {
      if (isPointInRestartButton(point.x, point.y)) {
        resetGame();
      }
      return;
    }

    const cell = findCellAt(point.x, point.y);
    state.selectedCell = cell;
    state.selectedSoldier = null;

    if (!cell) {
      state.message = "坐标：无 | 状态：未知 | 预告：无 | 价格：无 | 是否可购买：否 | 原因：未命中格子 | 金币：" + Math.floor(state.gold);
      return;
    }

    const check = getPurchaseCheck(cell);
    state.message = getDebugMessage(cell, check);

    if (check.canBuy) {
      buyRevealedCell(cell, check, "blue");
    }
  }

  function isPointInRestartButton(x, y) {
    const button = state.restartButton;
    return x >= button.x && x <= button.x + button.width && y >= button.y && y <= button.y + button.height;
  }

  function checkGameOver() {
    const redCity = getCell(CONFIG.map.redCity.col, CONFIG.map.redCity.row);
    const blueCity = getCell(CONFIG.map.blueCity.col, CONFIG.map.blueCity.row);

    if (redCity && redCity.hp !== null && redCity.hp <= 0) {
      endGame("blue", "mainCityDestroyed");
      return;
    }

    if (blueCity && blueCity.hp !== null && blueCity.hp <= 0) {
      endGame("red", "mainCityDestroyed");
    }
  }

  function checkTimeLimit() {
    if (getRemainingSeconds() > 0) {
      return;
    }

    const blueCount = getOwnedCellCount("blue");
    const redCount = getOwnedCellCount("red");

    if (blueCount > redCount) {
      endGame("blue", "timeLimit");
      return;
    }

    if (redCount > blueCount) {
      endGame("red", "timeLimit");
      return;
    }

    endGame("draw", "timeLimit");
  }

  function endGame(winner, reason) {
    if (state.gameOver) {
      return;
    }

    state.gameOver = true;
    state.winner = winner;
    state.endReason = reason;
    state.endRemainingSeconds = getRemainingSeconds();
    updateMaxIncome();
    state.settlementStats = createSettlementSnapshot();
    state.aiDecision = "战斗结束";
    state.message = getResultTitle();
    state.towerAttackEffects = [];

    if (window.console && typeof window.console.log === "function") {
      window.console.log("[GameSettlement]", JSON.stringify(state.settlementStats, null, 2));
    }
  }

  function createSettlementSnapshot() {
    return {
      result: getResultTitle(),
      winner: state.winner,
      endReason: state.endReason,
      durationSeconds: getElapsedSecondsForSettlement(),
      durationText: formatTime(getElapsedSecondsForSettlement()),
      blueFinalGold: Math.floor(state.gold),
      redFinalGold: Math.floor(state.aiGold),
      blueMaxIncome: state.maxIncome.blue,
      redMaxIncome: state.maxIncome.red,
      blueBuildingCount: getOwnedBuildingCount("blue"),
      redBuildingCount: getOwnedBuildingCount("red"),
      blueBarracksCount: getOwnedBarracksCount("blue"),
      redBarracksCount: getOwnedBarracksCount("red"),
      blueSoldiersSpawned: state.totalSoldiersSpawned.blue,
      redSoldiersSpawned: state.totalSoldiersSpawned.red,
      mainCityHp: {
        blue: getMainCityHpValue("blue"),
        red: getMainCityHpValue("red"),
        max: CONFIG.mainCity.hp
      },
      isTimeout: state.endReason === "timeLimit",
      remainingSeconds: getDisplayRemainingSeconds(),
      remainingTimeText: formatTime(getDisplayRemainingSeconds()),
      blueOwnedCells: getOwnedCellCount("blue"),
      redOwnedCells: getOwnedCellCount("red")
    };
  }

  function getElapsedSecondsForSettlement() {
    return CONFIG.game.durationSeconds - getDisplayRemainingSeconds();
  }

  function revealNeighbors(sourceCell) {
    if (!sourceCell || !sourceCell.owner || sourceCell.status !== "occupied") {
      return;
    }

    getNeighborCells(sourceCell).forEach(function (neighbor) {
      markCellExplored(neighbor, sourceCell.owner);

      if (neighbor.status !== "unknown" || neighbor.owner) {
        return;
      }

      const preview = getRandomRevealPreview();
      neighbor.status = "revealed";
      neighbor.preview = preview.type;
      neighbor.price = preview.price;
      state.lastRandomResult = sourceCell.owner + "揭示：" + preview.label;
    });
  }

  function markCellExplored(cell, owner) {
    if (!cell || !owner) {
      return;
    }

    if (owner === "blue") {
      cell.exploredByBlue = true;
    } else if (owner === "red") {
      cell.exploredByRed = true;
    }
  }

  function applyOpeningGuarantees() {
    const blueResult = applyOwnerOpeningGuarantee("blue", getCell(CONFIG.map.blueCity.col, CONFIG.map.blueCity.row));
    const redResult = applyOwnerOpeningGuarantee("red", getCell(CONFIG.map.redCity.col, CONFIG.map.redCity.row));
    state.openingGuaranteeMessage = [
      "蓝方保底金矿：" + formatCellCoord(blueResult.goldMine),
      "蓝方保底塔1：" + formatCellCoord(blueResult.tower1),
      "红方保底金矿：" + formatCellCoord(redResult.goldMine),
      "红方保底塔1：" + formatCellCoord(redResult.tower1)
    ].join(" | ");
    state.lastRandomResult = "开局保底完成";
    state.message = state.openingGuaranteeMessage + " | 金币：" + Math.floor(state.gold);

    if (window.console && typeof window.console.log === "function") {
      window.console.log("[开局保底]", state.openingGuaranteeMessage);
    }
  }

  function applyOwnerOpeningGuarantee(owner, cityCell) {
    const candidates = getOpeningGuaranteeCandidates(owner, cityCell);
    const picked = pickRandomCells(candidates, 2);
    const goldMineCell = picked[0] || null;
    const towerCell = picked[1] || null;

    setOpeningGuaranteePreview(goldMineCell, CONFIG.openingGuarantee.goldMineType, owner);
    setOpeningGuaranteePreview(towerCell, CONFIG.openingGuarantee.towerType, owner);

    return {
      goldMine: goldMineCell,
      tower1: towerCell
    };
  }

  function getOpeningGuaranteeCandidates(owner, cityCell) {
    const adjacentCandidates = shuffleCells(getNeighborCells(cityCell).filter(function (cell) {
      return isOpeningGuaranteeCandidate(cell, owner);
    }));

    if (adjacentCandidates.length >= 2) {
      return adjacentCandidates;
    }

    return getNearestOpeningGuaranteeCandidates(owner, cityCell);
  }

  function getNearestOpeningGuaranteeCandidates(owner, cityCell) {
    const result = [];
    const visited = new Set([getCellKey(cityCell)]);
    const queue = [cityCell];

    while (queue.length && result.length < 2) {
      const current = queue.shift();

      shuffleCells(getNeighborCells(current)).forEach(function (neighbor) {
        const key = getCellKey(neighbor);

        if (visited.has(key)) {
          return;
        }

        visited.add(key);
        queue.push(neighbor);

        if (isOpeningGuaranteeCandidate(neighbor, owner)) {
          result.push(neighbor);
        }
      });
    }

    return result;
  }

  function isOpeningGuaranteeCandidate(cell, owner) {
    if (!cell || cell.status === "obstacle" || cell.terrain === "redCity" || cell.terrain === "blueCity") {
      return false;
    }

    const enemyOwner = owner === "blue" ? "red" : "blue";
    return cell.owner !== enemyOwner;
  }

  function setOpeningGuaranteePreview(cell, type, owner) {
    if (!cell) {
      return;
    }

    markCellExplored(cell, owner);
    const preview = getBuildableConfig(type);
    cell.status = "revealed";
    cell.owner = null;
    cell.preview = preview.type;
    cell.price = preview.price;
    cell.building = null;
    cell.destroyed = false;
    cell.hp = null;
    cell.towerDamagePerSecond = null;
    cell.towerAttackRange = null;
    cell.towerLastAttackAt = 0;
    cell.towerTargetId = null;
    cell.barracksSpawnCount = null;
    cell.barracksLastSpawnAt = 0;
    cell.barracksSpawnedCount = 0;
  }

  function pickRandomCells(cells, count) {
    return shuffleCells(cells.slice()).slice(0, count);
  }

  function shuffleCells(cells) {
    for (let i = cells.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = cells[i];
      cells[i] = cells[j];
      cells[j] = temp;
    }

    return cells;
  }

  function formatCellCoord(cell) {
    return cell ? cell.col + "," + cell.row : "无";
  }

  function getPurchaseCheck(cell) {
    if (cell.status === "obstacle") {
      return {
        canBuy: false,
        reason: cell.terrain === "lake" ? "湖泊不可购买" : "山体不可购买"
      };
    }

    if (cell.owner === "red") {
      return {
        canBuy: false,
        reason: "敌方已占领格不可购买，需要先摧毁/占领"
      };
    }

    if (cell.status === "unknown") {
      return {
        canBuy: false,
        reason: "未知格需要先由相邻蓝方占领格自动揭示"
      };
    }

    if (cell.status === "occupied") {
      return {
        canBuy: false,
        reason: cell.owner === "blue" ? "蓝方已占领格不可重复购买" : "已占领格不可购买"
      };
    }

    const adjacentBlueCell = getAdjacentBlueCell(cell);

    if (!adjacentBlueCell) {
      return {
        canBuy: false,
        reason: "不与蓝方已占领格相邻"
      };
    }

    if (state.gold < cell.price) {
      return {
        canBuy: false,
        reason: "金币不足，需要" + cell.price + "金币"
      };
    }

    return {
      canBuy: true,
      reason: "与蓝方已占领格 " + adjacentBlueCell.col + "," + adjacentBlueCell.row + " 相邻"
    };
  }

  function buyRevealedCell(cell, check, owner) {
    const preview = getPreviewConfig(cell.preview);
    spendGold(owner, cell.price);
    cell.status = "occupied";
    cell.owner = owner;
    cell.price = null;
    markCellExplored(cell, owner);

    if (cell.preview === "reroll") {
      const finalResult = getRandomRerollFinalResult();
      applyBuildingStats(cell, finalResult);
      state.lastRandomResult = "再随机最终：" + finalResult.label;
      cell.preview = null;
      initBarracksIfNeeded(cell);
      revealNeighbors(cell);
      if (owner === "blue") {
        state.message = getDebugMessage(cell, {
          canBuy: false,
          reason: check.reason + "；已购买再随机，最终结果：" + finalResult.label
        });
      }
      return;
    }

    applyBuildingStats(cell, preview);
    cell.preview = null;
    initBarracksIfNeeded(cell);
    revealNeighbors(cell);
    state.lastRandomResult = owner + "购买：" + preview.label;
    if (owner === "blue") {
      state.message = getDebugMessage(cell, {
        canBuy: false,
        reason: check.reason + "；已购买：" + preview.label
      });
    }
  }

  function spendGold(owner, amount) {
    if (owner === "red") {
      state.aiGold -= amount;
      return;
    }

    state.gold -= amount;
  }

  function initBarracksIfNeeded(cell) {
    if (!isOwnedBarracks(cell, cell.owner)) {
      return;
    }

    cell.barracksLastSpawnAt = performance.now();
    cell.barracksSpawnedCount = 0;
  }

  function updateBarracks(now) {
    state.cells.forEach(function (cell) {
      if (!isOwnedBarracks(cell, cell.owner)) {
        return;
      }

      if (!cell.barracksLastSpawnAt) {
        cell.barracksLastSpawnAt = now;
      }

      while (now - cell.barracksLastSpawnAt >= CONFIG.barracks.spawnIntervalMs) {
        for (let i = 0; i < getBarracksSpawnCount(cell); i += 1) {
          spawnSoldier(cell);
          cell.barracksSpawnedCount += 1;
        }
        cell.barracksLastSpawnAt += CONFIG.barracks.spawnIntervalMs;
      }
    });
  }

  function getBarracksSpawnCount(cell) {
    return cell.barracksSpawnCount || 1;
  }

  function updateTowers(now) {
    if (state.gameOver) {
      return;
    }

    state.cells.forEach(function (cell) {
      if (state.gameOver) {
        return;
      }

      if (!isDefenseAttacker(cell)) {
        return;
      }

      if (now - cell.towerLastAttackAt < getDefenseAttackInterval(cell)) {
        return;
      }

      const target = findNearestEnemySoldierInRange(cell);
      cell.towerTargetId = target ? target.id : null;

      if (!target) {
        return;
      }

      target.hp -= getDefenseDamage(cell);
      cell.towerLastAttackAt = now;
      addTowerAttackEffect(cell, target, now);

      if (target.hp <= 0) {
        removeSoldier(target);
      }
    });

    state.towerAttackEffects = state.towerAttackEffects.filter(function (effect) {
      return now - effect.createdAt <= 220;
    });
  }

  function isOccupiedTower(cell) {
    return cell.status === "occupied" && Boolean(cell.owner) && getBuildingFamily(cell.building) === "tower";
  }

  function isMainCityCell(cell) {
    return cell && (cell.terrain === "redCity" || cell.terrain === "blueCity");
  }

  function isDefenseAttacker(cell) {
    if (!cell || cell.status !== "occupied" || !cell.owner || (cell.hp !== null && cell.hp <= 0)) {
      return false;
    }

    return isOccupiedTower(cell) || isMainCityCell(cell);
  }

  function getDefenseDamage(cell) {
    return isMainCityCell(cell) ? CONFIG.mainCity.damagePerSecond : cell.towerDamagePerSecond;
  }

  function getDefenseRange(cell) {
    return isMainCityCell(cell) ? CONFIG.mainCity.attackRange : cell.towerAttackRange;
  }

  function getDefenseAttackInterval(cell) {
    return isMainCityCell(cell) ? CONFIG.mainCity.attackIntervalMs : 1000;
  }

  function findNearestEnemySoldierInRange(towerCell) {
    const towerCenter = getHexCenter(towerCell.col, towerCell.row);
    const range = getDefenseRange(towerCell);
    const candidates = state.soldiers
      .filter(function (soldier) {
        return soldier.owner !== towerCell.owner && getCellDistance(towerCell, soldier.currentCell) <= range;
      })
      .map(function (soldier) {
        return {
          soldier,
          distance: getPointDistance(towerCenter.x, towerCenter.y, soldier.x, soldier.y)
        };
      })
      .sort(function (a, b) {
        return a.distance - b.distance;
      });

    return candidates.length ? candidates[0].soldier : null;
  }

  function addTowerAttackEffect(towerCell, target, now) {
    const towerCenter = getHexCenter(towerCell.col, towerCell.row);
    state.towerAttackEffects.push({
      fromX: towerCenter.x,
      fromY: towerCenter.y,
      toX: target.x,
      toY: target.y,
      createdAt: now
    });
  }

  function removeSoldier(target) {
    state.soldiers = state.soldiers.filter(function (soldier) {
      return soldier !== target;
    });
    clearCapturesBySoldier(target.id);

    if (state.selectedSoldier === target) {
      state.selectedSoldier = null;
      state.message = "小兵死亡并已移除";
    }
  }

  function clearCapturesBySoldier(soldierId) {
    state.cells.forEach(function (cell) {
      if (cell.capturingSoldierId === soldierId) {
        clearCellCapture(cell);
      }
    });
  }

  function getPointDistance(x1, y1, x2, y2) {
    const dx = x1 - x2;
    const dy = y1 - y2;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function spawnSoldier(barracksCell) {
    const center = getHexCenter(barracksCell.col, barracksCell.row);
    state.totalSoldiersSpawned[barracksCell.owner] += 1;
    state.soldiers.push({
      id: state.nextSoldierId,
      owner: barracksCell.owner,
      hp: CONFIG.soldier.hp,
      attack: CONFIG.soldier.attack,
      attackRange: CONFIG.soldier.attackRange,
      lastAttackAt: 0,
      lastTargetCheckAt: 0,
      lastPathRetryAt: 0,
      status: "moving",
      noPathReason: "",
      combatTargetType: null,
      combatTargetId: null,
      currentCell: barracksCell,
      moveTargetCell: null,
      enemyTargetCell: null,
      path: [],
      fromX: center.x,
      fromY: center.y,
      x: center.x,
      y: center.y,
      targetX: center.x,
      targetY: center.y,
      moveProgress: 0
    });
    state.nextSoldierId += 1;
  }

  function updateSoldiers(now) {
    if (state.gameOver) {
      return;
    }

    const deltaSeconds = Math.min((now - state.lastUnitUpdateAt) / 1000, 0.1);
    state.lastUnitUpdateAt = now;

    state.soldiers.forEach(function (soldier) {
      if (state.gameOver) {
        return;
      }

      ensureSoldierTarget(soldier, now, false);
      const combatTarget = getSoldierCombatTarget(soldier);

      if (combatTarget) {
        commitSoldierMoveTargetIfNeeded(soldier);
        soldier.status = "attacking";
        soldier.noPathReason = "";
        soldier.combatTargetType = combatTarget.type;
        soldier.combatTargetId = combatTarget.id;
        if (combatTarget.type === "building") {
          soldier.enemyTargetCell = combatTarget.target;
        }
        soldier.moveTargetCell = null;
        soldier.path = [];

        if (now - soldier.lastAttackAt >= CONFIG.soldier.attackIntervalMs) {
          soldierAttackTarget(soldier, combatTarget);
          soldier.lastAttackAt = now;
        }

        return;
      }

      soldier.combatTargetType = null;
      soldier.combatTargetId = null;

      if (updateSoldierCapture(soldier, deltaSeconds)) {
        return;
      }

      if (!ensureSoldierTarget(soldier, now, false)) {
        return;
      }

      if (!soldier.moveTargetCell) {
        moveAlongPath(soldier, now);
      }

      if (!soldier.moveTargetCell) {
        return;
      }

      soldier.moveProgress += CONFIG.soldier.moveCellsPerSecond * deltaSeconds;

      if (soldier.moveProgress >= 1) {
        soldier.currentCell = soldier.moveTargetCell;
        soldier.x = soldier.targetX;
        soldier.y = soldier.targetY;
        soldier.fromX = soldier.x;
        soldier.fromY = soldier.y;
        soldier.moveTargetCell = null;
        soldier.moveProgress = 0;
        if (updateSoldierCapture(soldier, 0)) {
          return;
        }
        moveAlongPath(soldier, now);
        return;
      }

      soldier.x = soldier.fromX + (soldier.targetX - soldier.fromX) * soldier.moveProgress;
      soldier.y = soldier.fromY + (soldier.targetY - soldier.fromY) * soldier.moveProgress;
    });
  }

  function updateSoldierCapture(soldier, deltaSeconds) {
    const cell = soldier.currentCell;

    if (!canSoldierCaptureCell(soldier, cell)) {
      if (cell && cell.capturingSoldierId === soldier.id) {
        clearCellCapture(cell);
      }
      if (soldier.status === "capturing") {
        soldier.status = "moving";
      }
      return false;
    }

    if (cell.isCapturing && cell.capturingSoldierId !== soldier.id) {
      soldier.status = "capturing";
      soldier.path = [];
      soldier.moveTargetCell = null;
      soldier.moveProgress = 0;
      return true;
    }

    cell.isCapturing = true;
    cell.captureOwner = soldier.owner;
    cell.capturingSoldierId = soldier.id;
    cell.captureProgressMs = Math.min(CONFIG.capture.durationMs, cell.captureProgressMs + deltaSeconds * 1000);
    soldier.status = "capturing";
    soldier.path = [];
    soldier.moveTargetCell = null;
    soldier.moveProgress = 0;

    if (cell.captureProgressMs >= CONFIG.capture.durationMs) {
      completeCellCapture(cell, soldier.owner);
      soldier.status = "moving";
      soldier.noPathReason = "";
      clearSoldierTarget(soldier);
      return false;
    }

    return true;
  }

  function canSoldierCaptureCell(soldier, cell) {
    return Boolean(
      cell
      && cell.status === "occupied"
      && cell.owner
      && cell.owner !== soldier.owner
      && !isMainCityCell(cell)
      && !hasBlockingBuilding(cell)
    );
  }

  function completeCellCapture(cell, owner) {
    cell.owner = owner;
    markCellExplored(cell, owner);
    clearCellCapture(cell);
    revealNeighbors(cell);
  }

  function clearCellCapture(cell) {
    cell.isCapturing = false;
    cell.captureOwner = null;
    cell.captureProgressMs = 0;
    cell.capturingSoldierId = null;
  }

  function commitSoldierMoveTargetIfNeeded(soldier) {
    if (!soldier.moveTargetCell || soldier.moveProgress < 0.45) {
      return;
    }

    soldier.currentCell = soldier.moveTargetCell;
    soldier.x = soldier.targetX;
    soldier.y = soldier.targetY;
    soldier.fromX = soldier.x;
    soldier.fromY = soldier.y;
    soldier.moveTargetCell = null;
    soldier.moveProgress = 0;
  }

  function ensureSoldierTarget(soldier, now, force) {
    const targetCheckDue = force || now - soldier.lastTargetCheckAt >= CONFIG.soldier.targetCheckIntervalMs;
    const retryDue = force || now - soldier.lastPathRetryAt >= CONFIG.soldier.pathRetryIntervalMs;

    if ((soldier.status === "waiting" || soldier.status === "noPath") && !retryDue) {
      return false;
    }

    if (!targetCheckDue && isValidEnemyTarget(soldier.enemyTargetCell, soldier.owner)) {
      return soldier.status !== "waiting" && soldier.status !== "noPath";
    }

    soldier.lastTargetCheckAt = now;
    soldier.lastPathRetryAt = soldier.status === "waiting" || soldier.status === "noPath" ? now : soldier.lastPathRetryAt;

    if (!isValidEnemyTarget(soldier.enemyTargetCell, soldier.owner)) {
      clearSoldierTarget(soldier);
    }

    if (soldier.enemyTargetCell && (isSoldierAtTargetStopCell(soldier, soldier.enemyTargetCell) || soldier.moveTargetCell || soldier.path.length)) {
      soldier.status = "moving";
      soldier.noPathReason = "";
      return true;
    }

    const excludedKeys = soldier.enemyTargetCell ? new Set([getCellKey(soldier.enemyTargetCell)]) : new Set();

    if (soldier.enemyTargetCell && !isSoldierAtTargetStopCell(soldier, soldier.enemyTargetCell)) {
      const currentPath = findPathToTargetStopCell(soldier.currentCell, soldier.enemyTargetCell, soldier.owner);

      if (currentPath.length) {
        soldier.path = currentPath;
        soldier.status = "moving";
        soldier.noPathReason = "";
        return true;
      }

      soldier.status = "noPath";
      soldier.noPathReason = "当前目标不可达：" + getCellKey(soldier.enemyTargetCell);
    }

    const nextTarget = findNearestReachableEnemyTarget(soldier, excludedKeys);

    if (nextTarget) {
      soldier.enemyTargetCell = nextTarget.cell;
      soldier.path = nextTarget.path;
      soldier.moveTargetCell = null;
      soldier.status = "moving";
      soldier.noPathReason = "";
      return true;
    }

    clearSoldierTarget(soldier);
    soldier.status = "waiting";
    soldier.noPathReason = "所有敌方建筑不可达";
    soldier.lastPathRetryAt = now;
    return false;
  }

  function clearSoldierTarget(soldier) {
    soldier.enemyTargetCell = null;
    soldier.path = [];
    soldier.moveTargetCell = null;
    soldier.moveProgress = 0;
    soldier.combatTargetType = null;
    soldier.combatTargetId = null;
  }

  function findNearestReachableEnemyTarget(soldier, excludedKeys) {
    const candidates = getEnemyTargetCells(soldier.owner)
      .filter(function (cell) {
        return !excludedKeys || !excludedKeys.has(getCellKey(cell));
      })
      .map(function (cell) {
        return {
          cell,
          distance: getCellDistance(soldier.currentCell, cell),
          priority: getEnemyBuildingPriority(cell)
        };
      })
      .sort(function (a, b) {
        if (a.distance !== b.distance) {
          return a.distance - b.distance;
        }

        return a.priority - b.priority;
      });

    for (let i = 0; i < candidates.length; i += 1) {
      const target = candidates[i].cell;

      if (isSoldierAtTargetStopCell(soldier, target)) {
        return {
          cell: target,
          path: []
        };
      }

      const path = findPathToTargetStopCell(soldier.currentCell, target, soldier.owner);

      if (path.length) {
        return {
          cell: target,
          path
        };
      }
    }

    return null;
  }

  function getEnemyTargetCells(owner) {
    const cells = getEnemyBuildingCells(owner);

    state.cells.forEach(function (cell) {
      if (isCapturableEnemyCell(cell, owner)) {
        cells.push(cell);
      }
    });

    return cells;
  }

  function isCapturableEnemyCell(cell, owner) {
    return Boolean(
      cell
      && cell.status === "occupied"
      && cell.owner
      && cell.owner !== owner
      && !isMainCityCell(cell)
      && !hasBlockingBuilding(cell)
    );
  }

  function hasBlockingBuilding(cell) {
    return Boolean(cell && cell.building && getBuildingFamily(cell.building) !== "empty");
  }

  function isValidEnemyTarget(cell, owner) {
    return isValidEnemyBuilding(cell, owner) || isCapturableEnemyCell(cell, owner);
  }

  function isSoldierAtTargetStopCell(soldier, targetCell) {
    if (isCapturableEnemyCell(targetCell, soldier.owner)) {
      return soldier.currentCell === targetCell;
    }

    return isAdjacentCell(soldier.currentCell, targetCell);
  }

  function getSoldierCombatTarget(soldier) {
    const enemySoldier = findNearestEnemySoldierInSoldierRange(soldier);

    if (enemySoldier) {
      return {
        type: "soldier",
        id: enemySoldier.id,
        target: enemySoldier
      };
    }

    const enemyBuilding = findNearestEnemyNonCityBuildingInSoldierRange(soldier);

    if (enemyBuilding) {
      return {
        type: "building",
        id: getCellKey(enemyBuilding),
        target: enemyBuilding
      };
    }

    const enemyMainCity = getEnemyMainCityCell(soldier.owner);

    if (enemyMainCity && isSoldierTargetInAttackRange(soldier, enemyMainCity)) {
      return {
        type: "building",
        id: getCellKey(enemyMainCity),
        target: enemyMainCity
      };
    }

    return null;
  }

  function findNearestEnemySoldierInSoldierRange(soldier) {
    const scanCells = getSoldierScanCells(soldier);
    const candidates = state.soldiers
      .filter(function (target) {
        return target.owner !== soldier.owner && isEnemySoldierInAttackRange(soldier, target, scanCells);
      })
      .sort(function (a, b) {
        return getPointDistance(soldier.x, soldier.y, a.x, a.y) - getPointDistance(soldier.x, soldier.y, b.x, b.y);
      });

    return candidates[0] || null;
  }

  function isEnemySoldierInAttackRange(soldier, target, scanCells) {
    const pixelRange = CONFIG.map.hexSize * 1.35;
    return isAnyCellInSoldierAttackRange(scanCells, target.currentCell, soldier.attackRange)
      || getPointDistance(soldier.x, soldier.y, target.x, target.y) <= pixelRange;
  }

  function findNearestEnemyNonCityBuildingInSoldierRange(soldier) {
    const scanCells = getSoldierScanCells(soldier);
    const candidates = getEnemyBuildingCells(soldier.owner)
      .filter(function (cell) {
        return cell.terrain !== "redCity" && cell.terrain !== "blueCity" && isAnyCellInSoldierAttackRange(scanCells, cell, soldier.attackRange);
      })
      .sort(function (a, b) {
        const distanceDiff = getCellDistance(soldier.currentCell, a) - getCellDistance(soldier.currentCell, b);

        if (distanceDiff !== 0) {
          return distanceDiff;
        }

        return getEnemyBuildingPriority(a) - getEnemyBuildingPriority(b);
      });

    return candidates[0] || null;
  }

  function isSoldierTargetInAttackRange(soldier, targetCell) {
    return isAnyCellInSoldierAttackRange(getSoldierScanCells(soldier), targetCell, soldier.attackRange);
  }

  function getSoldierScanCells(soldier) {
    const cells = [soldier.currentCell];

    if (soldier.moveTargetCell && soldier.moveProgress >= 0.45) {
      cells.push(soldier.moveTargetCell);
    }

    return cells.filter(Boolean);
  }

  function isAnyCellInSoldierAttackRange(sourceCells, targetCell, attackRange) {
    return sourceCells.some(function (sourceCell) {
      return isAdjacentCell(sourceCell, targetCell) || getCellDistance(sourceCell, targetCell) <= attackRange;
    });
  }

  function soldierAttackTarget(soldier, combatTarget) {
    if (combatTarget.type === "soldier") {
      combatTarget.target.hp -= soldier.attack;

      if (combatTarget.target.hp <= 0) {
        removeSoldier(combatTarget.target);
      }

      return;
    }

    if (combatTarget.type === "building" && combatTarget.target.hp !== null) {
      combatTarget.target.hp = Math.max(0, combatTarget.target.hp - soldier.attack);

      if (combatTarget.target.hp <= 0) {
        destroyBuilding(combatTarget.target);
        clearInvalidSoldierTargets();
        checkGameOver();
      }
    }
  }

  function destroyBuilding(cell) {
    if (!cell) {
      return;
    }

    if (cell.terrain === "redCity" || cell.terrain === "blueCity") {
      cell.hp = 0;
      cell.destroyed = true;
      cell.status = "occupied";
      return;
    }

    cell.building = "empty";
    cell.destroyed = true;
    cell.hp = null;
    cell.towerDamagePerSecond = null;
    cell.towerAttackRange = null;
    cell.towerLastAttackAt = 0;
    cell.towerTargetId = null;
    cell.barracksSpawnCount = null;
    cell.barracksLastSpawnAt = 0;
    cell.barracksSpawnedCount = 0;
  }

  function clearInvalidSoldierTargets() {
    state.soldiers.forEach(function (soldier) {
      if (!isValidEnemyTarget(soldier.enemyTargetCell, soldier.owner)) {
        clearSoldierTarget(soldier);
        soldier.status = "moving";
        soldier.noPathReason = "";
      }
    });
  }

  function getEnemyMainCityCell(owner) {
    return owner === "red"
      ? getCell(CONFIG.map.blueCity.col, CONFIG.map.blueCity.row)
      : getCell(CONFIG.map.redCity.col, CONFIG.map.redCity.row);
  }

  function moveAlongPath(soldier, now) {
    if (isSoldierAtTargetStopCell(soldier, soldier.enemyTargetCell)) {
      soldier.status = "attacking";
      soldier.noPathReason = "";
      soldier.path = [];
      soldier.moveTargetCell = null;
      return;
    }

    if (!soldier.path.length) {
      soldier.path = findPathToTargetStopCell(soldier.currentCell, soldier.enemyTargetCell, soldier.owner);
    }

    if (!soldier.path.length) {
      soldier.status = "noPath";
      soldier.noPathReason = soldier.enemyTargetCell ? "BFS无路径：" + getCellKey(soldier.enemyTargetCell) : "没有目标";
      ensureSoldierTarget(soldier, now, true);
      return;
    }

    const target = soldier.path.shift();

    if (!target || !isPassableForSoldier(target)) {
      soldier.path = [];
      soldier.status = "noPath";
      soldier.noPathReason = "路径下一格不可通过";
      ensureSoldierTarget(soldier, now, true);
      return;
    }

    soldier.status = "moving";
    soldier.noPathReason = "";
    const targetCenter = getHexCenter(target.col, target.row);
    soldier.moveTargetCell = target;
    soldier.fromX = soldier.x;
    soldier.fromY = soldier.y;
    soldier.targetX = targetCenter.x;
    soldier.targetY = targetCenter.y;
    soldier.moveProgress = 0;
  }

  function findPathToAdjacentTarget(startCell, targetCell) {
    if (!startCell || !targetCell) {
      return [];
    }

    const queue = [startCell];
    const visited = new Set([getCellKey(startCell)]);
    const cameFrom = new Map();
    let goal = null;

    while (queue.length) {
      const current = queue.shift();

      if (current !== startCell && isAdjacentCell(current, targetCell)) {
        goal = current;
        break;
      }

      getNeighborCells(current).forEach(function (neighbor) {
        const key = getCellKey(neighbor);

        if (visited.has(key) || !isPassableForSoldierToTarget(neighbor, targetCell, null)) {
          return;
        }

        visited.add(key);
        cameFrom.set(key, current);
        queue.push(neighbor);
      });
    }

    if (!goal) {
      return [];
    }

    const path = [];
    let current = goal;

    while (current && current !== startCell) {
      path.unshift(current);
      current = cameFrom.get(getCellKey(current));
    }

    return path;
  }

  function findPathToTargetStopCell(startCell, targetCell, owner) {
    if (isCapturableEnemyCell(targetCell, owner)) {
      return findPathToExactTarget(startCell, targetCell, owner);
    }

    return findPathToAdjacentTargetForOwner(startCell, targetCell, owner);
  }

  function findPathToAdjacentTargetForOwner(startCell, targetCell, owner) {
    if (!startCell || !targetCell) {
      return [];
    }

    const queue = [startCell];
    const visited = new Set([getCellKey(startCell)]);
    const cameFrom = new Map();
    let goal = null;

    while (queue.length) {
      const current = queue.shift();

      if (current !== startCell && isAdjacentCell(current, targetCell)) {
        goal = current;
        break;
      }

      getNeighborCells(current).forEach(function (neighbor) {
        const key = getCellKey(neighbor);

        if (visited.has(key) || !isPassableForSoldierToTarget(neighbor, targetCell, owner)) {
          return;
        }

        visited.add(key);
        cameFrom.set(key, current);
        queue.push(neighbor);
      });
    }

    return buildPathFromCameFrom(startCell, goal, cameFrom);
  }

  function findPathToExactTarget(startCell, targetCell, owner) {
    if (!startCell || !targetCell) {
      return [];
    }

    if (startCell === targetCell) {
      return [];
    }

    const queue = [startCell];
    const visited = new Set([getCellKey(startCell)]);
    const cameFrom = new Map();
    let goal = null;

    while (queue.length) {
      const current = queue.shift();

      if (current === targetCell) {
        goal = current;
        break;
      }

      getNeighborCells(current).forEach(function (neighbor) {
        const key = getCellKey(neighbor);

        if (visited.has(key) || !isPassableForSoldierToTarget(neighbor, targetCell, owner)) {
          return;
        }

        visited.add(key);
        cameFrom.set(key, current);
        queue.push(neighbor);
      });
    }

    return buildPathFromCameFrom(startCell, goal, cameFrom);
  }

  function buildPathFromCameFrom(startCell, goal, cameFrom) {
    if (!goal) {
      return [];
    }

    const path = [];
    let current = goal;

    while (current && current !== startCell) {
      path.unshift(current);
      current = cameFrom.get(getCellKey(current));
    }

    return path;
  }

  function isPassableForSoldier(cell) {
    return cell && cell.status !== "obstacle";
  }

  function isPassableForSoldierToTarget(cell, targetCell, owner) {
    if (!isPassableForSoldier(cell)) {
      return false;
    }

    if (!owner || cell === targetCell) {
      return true;
    }

    return !isEnemyOwnedCell(cell, owner);
  }

  function isEnemyOwnedCell(cell, owner) {
    return Boolean(cell && cell.status === "occupied" && cell.owner && cell.owner !== owner);
  }

  function isAdjacentCell(a, b) {
    return Boolean(a && b && getNeighborCells(a).some(function (neighbor) {
      return neighbor === b;
    }));
  }

  function getCellKey(cell) {
    return cell.col + "," + cell.row;
  }

  function findNearestEnemyBuilding(fromCell, owner) {
    return getEnemyBuildingCells(owner)
      .map(function (cell) {
        return {
          cell,
          distance: getCellDistance(fromCell, cell),
          priority: getEnemyBuildingPriority(cell)
        };
      })
      .sort(function (a, b) {
        if (a.distance !== b.distance) {
          return a.distance - b.distance;
        }

        return a.priority - b.priority;
      })
      .map(function (item) {
        return item.cell;
      })[0] || null;
  }

  function getEnemyBuildingCells(owner) {
    return state.cells.filter(function (cell) {
      return isValidEnemyBuilding(cell, owner);
    });
  }

  function isValidEnemyBuilding(cell, owner) {
    if (!cell || cell.status !== "occupied" || !cell.owner || cell.owner === owner) {
      return false;
    }

    if (cell.hp !== null && cell.hp <= 0) {
      return false;
    }

    const family = getBuildingFamily(cell.building);
    return cell.terrain === "redCity" || cell.terrain === "blueCity" || family === "goldMine" || family === "tower" || family === "barracks";
  }

  function getEnemyBuildingPriority(cell) {
    if (cell.terrain === "redCity" || cell.terrain === "blueCity") {
      return 0;
    }

    if (getBuildingFamily(cell.building) === "barracks") {
      return 1;
    }

    if (getBuildingFamily(cell.building) === "goldMine") {
      return 2;
    }

    if (getBuildingFamily(cell.building) === "tower") {
      return 3;
    }

    return 4;
  }

  function getCellDistance(a, b) {
    const dx = a.col - b.col;
    const dy = a.row - b.row;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function getWeightedRandom(options) {
    const totalWeight = options.reduce(function (sum, item) {
      return sum + item.weight;
    }, 0);
    let roll = Math.random() * totalWeight;

    for (let i = 0; i < options.length; i += 1) {
      if (options[i].weight <= 0) {
        continue;
      }

      roll -= options[i].weight;

      if (roll <= 0) {
        return options[i];
      }
    }

    return options[0];
  }

  function getRandomRevealPreview() {
    return getBuildableConfig(getWeightedRandomType(getActiveRevealTable().weights));
  }

  function getRandomRerollFinalResult() {
    return getBuildableConfig(getWeightedRandomType(CONFIG.rerollFinalResults));
  }

  function getWeightedRandomType(weights) {
    const entries = Object.keys(weights).map(function (type) {
      return {
        type,
        weight: weights[type]
      };
    });
    const result = getWeightedRandom(entries);
    return result.type;
  }

  function getGameElapsedSeconds() {
    return Math.floor((performance.now() - state.gameStartAt) / 1000);
  }

  function getRemainingSeconds() {
    return Math.max(0, CONFIG.game.durationSeconds - getGameElapsedSeconds());
  }

  function getDisplayRemainingSeconds() {
    return state.gameOver && state.endRemainingSeconds !== null ? state.endRemainingSeconds : getRemainingSeconds();
  }

  function formatTime(totalSeconds) {
    const seconds = Math.max(0, Math.floor(totalSeconds));
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    return String(minutes).padStart(2, "0") + ":" + String(rest).padStart(2, "0");
  }

  function getActiveRevealTable() {
    const tables = CONFIG.levelRevealTables[state.levelType];
    const elapsed = getGameElapsedSeconds();

    for (let i = 0; i < tables.length; i += 1) {
      if (elapsed >= tables[i].startTime && elapsed <= tables[i].endTime) {
        return tables[i];
      }
    }

    return tables[tables.length - 1];
  }

  function getActiveRevealTableLabel() {
    const table = getActiveRevealTable();
    return table.startTime + "-" + table.endTime + "秒";
  }

  function applyBuildingStats(cell, result) {
    cell.building = result.type;
    cell.destroyed = false;
    cell.hp = result.hp || null;
    cell.towerDamagePerSecond = result.damagePerSecond || null;
    cell.towerAttackRange = result.attackRange || null;
    cell.towerLastAttackAt = 0;
    cell.towerTargetId = null;
    cell.barracksSpawnCount = result.spawnCount || null;
  }

  function getPreviewConfig(type) {
    return getBuildableConfig(type);
  }

  function getResultConfig(type) {
    return getBuildableConfig(type);
  }

  function getBuildableConfig(type) {
    return CONFIG.buildableTypes[getBuildableTypeKey(type)] || null;
  }

  function getBuildableTypeKey(type) {
    if (type === "mine") {
      return "goldMine";
    }

    return type;
  }

  function getBuildingFamily(type) {
    const config = getResultConfig(type);
    return config ? config.family || config.type : type;
  }

  function getBuildingTier(type) {
    const config = getResultConfig(type);
    return config && config.tier ? config.tier : "无";
  }

  function getAdjacentBlueCell(cell) {
    return getAdjacentOwnedCell(cell, "blue");
  }

  function getAdjacentOwnedCell(cell, owner) {
    return getNeighborCells(cell).find(function (neighbor) {
      return neighbor.owner === owner && neighbor.status === "occupied";
    });
  }

  function getNeighborCells(cell) {
    const offsets = cell.row % 2 === 0
      ? [
        { col: 1, row: 0 },
        { col: 0, row: -1 },
        { col: -1, row: -1 },
        { col: -1, row: 0 },
        { col: -1, row: 1 },
        { col: 0, row: 1 }
      ]
      : [
        { col: 1, row: 0 },
        { col: 0, row: -1 },
        { col: -1, row: 0 },
        { col: 0, row: 1 },
        { col: 1, row: 1 },
        { col: 1, row: -1 }
      ];

    return offsets
      .map(function (offset) {
        return getCell(cell.col + offset.col, cell.row + offset.row);
      })
      .filter(Boolean);
  }

  function getCell(col, row) {
    if (col < 0 || col >= CONFIG.map.columns || row < 0 || row >= CONFIG.map.rows) {
      return null;
    }

    return state.cells[row * CONFIG.map.columns + col];
  }

  function getCanvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY
    };
  }

  function findCellAt(x, y) {
    for (let i = state.cells.length - 1; i >= 0; i -= 1) {
      const cell = state.cells[i];
      const center = getHexCenter(cell.col, cell.row);
      const points = getHexPoints(center.x, center.y);

      if (isPointInPolygon(x, y, points)) {
        return cell;
      }
    }

    return null;
  }

  function findSoldierAt(x, y) {
    for (let i = state.soldiers.length - 1; i >= 0; i -= 1) {
      const soldier = state.soldiers[i];
      const dx = x - soldier.x;
      const dy = y - soldier.y;
      const hitRadius = CONFIG.soldier.radius + 5;

      if (dx * dx + dy * dy <= hitRadius * hitRadius) {
        return soldier;
      }
    }

    return null;
  }

  function isPointInPolygon(x, y, points) {
    let inside = false;

    for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
      const xi = points[i].x;
      const yi = points[i].y;
      const xj = points[j].x;
      const yj = points[j].y;
      const intersects = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;

      if (intersects) {
        inside = !inside;
      }
    }

    return inside;
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = CONFIG.colors.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    drawHeader();
    drawMap();
    drawTowerAttackEffects();
    drawSoldiers();
    drawCoordinateHud();
    drawGameOverOverlay();
  }

  function drawGameOverOverlay() {
    if (!state.gameOver) {
      return;
    }

    const button = state.restartButton;
    const title = getResultTitle();
    const stats = getSettlementStats();

    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.62)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = CONFIG.colors.text;
    ctx.font = "bold 56px Arial, Microsoft YaHei, sans-serif";
    ctx.fillText(title, canvas.width / 2, 390);

    ctx.fillStyle = "rgba(31, 41, 55, 0.95)";
    ctx.fillRect(145, 430, 430, 430);
    ctx.strokeStyle = CONFIG.colors.highlight;
    ctx.lineWidth = 2;
    ctx.strokeRect(145, 430, 430, 430);

    ctx.textAlign = "left";
    ctx.fillStyle = CONFIG.colors.text;
    ctx.font = "16px Arial, Microsoft YaHei, sans-serif";
    stats.forEach(function (line, index) {
      ctx.fillText(line, 175, 460 + index * 27);
    });

    ctx.fillStyle = CONFIG.colors.panel;
    ctx.fillRect(button.x, button.y, button.width, button.height);
    ctx.lineWidth = 3;
    ctx.strokeStyle = CONFIG.colors.highlight;
    ctx.strokeRect(button.x, button.y, button.width, button.height);
    ctx.fillStyle = CONFIG.colors.gold;
    ctx.font = "bold 24px Arial, Microsoft YaHei, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("重新开始", button.x + button.width / 2, button.y + button.height / 2);
    ctx.restore();
  }

  function getResultTitle() {
    if (state.winner === "blue") {
      return "蓝方胜利";
    }

    if (state.winner === "red") {
      return "红方胜利";
    }

    return "平局";
  }

  function getSettlementStats() {
    const stats = state.settlementStats || createSettlementSnapshot();

    return [
      "胜负结果: " + stats.result,
      "用时: " + stats.durationText,
      "蓝方最终金币: " + stats.blueFinalGold,
      "红方最终金币: " + stats.redFinalGold,
      "蓝方最高收入: +" + stats.blueMaxIncome + CONFIG.economy.incomeUnitLabel,
      "红方最高收入: +" + stats.redMaxIncome + CONFIG.economy.incomeUnitLabel,
      "蓝方建筑数: " + stats.blueBuildingCount,
      "红方建筑数: " + stats.redBuildingCount,
      "蓝方兵营数: " + stats.blueBarracksCount,
      "红方兵营数: " + stats.redBarracksCount,
      "蓝方小兵总生成数: " + stats.blueSoldiersSpawned,
      "红方小兵总生成数: " + stats.redSoldiersSpawned,
      "主城剩余血量: 蓝 " + stats.mainCityHp.blue + "/" + stats.mainCityHp.max + " 红 " + stats.mainCityHp.red + "/" + stats.mainCityHp.max,
      "本局是否超时结束: " + (stats.isTimeout ? "是" : "否")
    ];
  }

  function drawTowerAttackEffects() {
    state.towerAttackEffects.forEach(function (effect) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(effect.fromX, effect.fromY);
      ctx.lineTo(effect.toX, effect.toY);
      ctx.lineWidth = 4;
      ctx.strokeStyle = CONFIG.colors.attackLine;
      ctx.stroke();
      ctx.restore();
    });
  }

  function drawHeader() {
    ctx.fillStyle = CONFIG.colors.panel;
    ctx.fillRect(28, 24, canvas.width - 56, 178);

    ctx.fillStyle = CONFIG.colors.text;
    ctx.font = "bold 34px Arial, Microsoft YaHei, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(CONFIG.game.title, canvas.width / 2, 62);

    ctx.fillStyle = CONFIG.colors.mutedText;
    ctx.font = "18px Arial, Microsoft YaHei, sans-serif";
    ctx.fillText(CONFIG.game.versionLabel, canvas.width / 2, 88);

    ctx.fillStyle = CONFIG.colors.gold;
    ctx.font = "bold 24px Arial, Microsoft YaHei, sans-serif";
    ctx.fillText("金币: " + Math.floor(state.gold) + "   收入: +" + getTotalIncomePerInterval("blue") + CONFIG.economy.incomeUnitLabel, canvas.width / 2, 116);
    ctx.font = "18px Arial, Microsoft YaHei, sans-serif";
    ctx.fillText("主城 +" + CONFIG.economy.cityGoldPerInterval + CONFIG.economy.incomeUnitLabel + "   金矿 +" + CONFIG.economy.goldMineGoldPerInterval + CONFIG.economy.incomeUnitLabel + "/座   金矿总计 +" + getGoldMineIncomePerInterval("blue") + CONFIG.economy.incomeUnitLabel, canvas.width / 2, 132);
    ctx.font = "15px Arial, Microsoft YaHei, sans-serif";
    ctx.fillText("兵营 " + getOwnedBarracksCount("blue") + "   小兵 " + getSoldierCount("blue") + "   出兵 " + CONFIG.barracks.spawnIntervalMs / 1000 + "秒/轮   速度 " + CONFIG.soldier.moveCellsPerSecond + "格/秒", canvas.width / 2, 152);
    ctx.fillText("红方主城血量: " + getMainCityHpText("red") + "   蓝方主城血量: " + getMainCityHpText("blue"), canvas.width / 2, 170);
    ctx.fillText("倒计时: " + formatTime(getDisplayRemainingSeconds()) + "   关卡 " + state.levelType + "   概率表 " + getActiveRevealTableLabel(), canvas.width / 2, 188);
    drawAIHud();
  }

  function getMainCityHpText(owner) {
    return getMainCityHpValue(owner) + "/" + CONFIG.mainCity.hp;
  }

  function getMainCityHpValue(owner) {
    const city = owner === "red"
      ? getCell(CONFIG.map.redCity.col, CONFIG.map.redCity.row)
      : getCell(CONFIG.map.blueCity.col, CONFIG.map.blueCity.row);
    return city && city.hp !== null ? Math.max(0, Math.ceil(city.hp)) : 0;
  }

  function drawAIHud() {
    const buildingCount = state.cells.filter(function (cell) {
      return cell.status === "occupied" && cell.owner === "red" && hasBlockingBuilding(cell);
    }).length;

    ctx.save();
    ctx.fillStyle = "rgba(31, 41, 55, 0.9)";
    ctx.fillRect(536, 188, 154, 146);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.font = "13px Arial, Microsoft YaHei, sans-serif";
    ctx.fillStyle = CONFIG.colors.text;
    ctx.fillText("AI金币 " + Math.floor(state.aiGold), 548, 210);
    ctx.fillText("AI收入 +" + getTotalIncomePerInterval("red") + CONFIG.economy.incomeUnitLabel, 548, 230);
    ctx.fillText("AI建筑 " + buildingCount, 548, 250);
    ctx.fillText("AI兵营 " + getOwnedBarracksCount("red"), 548, 270);
    ctx.fillText("AI小兵 " + getSoldierCount("red"), 548, 290);
    ctx.fillStyle = CONFIG.colors.gold;
    ctx.fillText("决策:", 548, 312);
    ctx.fillText(state.aiDecision, 548, 330);
    ctx.restore();
  }

  function drawMap() {
    drawZoneLabels();
    state.cells.forEach(drawCell);
  }

  function drawAsset(path, x, y, size) {
    const image = assetImages[path];

    if (!image || !image.isLoaded) {
      return false;
    }

    const width = size.width;
    const height = size.height;
    const offsetY = size.offsetY || 0;
    ctx.drawImage(image, x - width / 2, y - height / 2 + offsetY, width, height);
    return true;
  }

  function drawCellBaseAsset(cell, x, y) {
    if (cell.status === "unknown" || cell.status === "revealed") {
      return;
    }

    if (cell.terrain === "lake") {
      drawTerrainAsset("lake", x, y, CONFIG.assets.drawSizes.terrain);
      return;
    }

    if (cell.terrain === "mountain") {
      drawTerrainAsset("mountain", x, y, CONFIG.assets.drawSizes.terrain);
      return;
    }

    if (cell.terrain === "normal" && !cell.building && !cell.owner) {
      drawTerrainAsset("plain", x, y, CONFIG.assets.drawSizes.terrain);
      return;
    }

    drawTerrainDetail(cell, x, y);
  }

  function drawTerrainAsset(type, x, y, size) {
    const path = CONFIG.assets.terrain[type];
    return path ? drawAsset(path, x, y, size) : false;
  }

  function drawMainCityAsset(cell, x, y) {
    const owner = cell.terrain === "redCity" ? "red" : "blue";
    const path = CONFIG.assets.buildings[owner].mainCity;
    return drawAsset(path, x, y, CONFIG.assets.drawSizes.mainCity);
  }

  function drawBuildingAsset(type, owner, x, y, isPreview) {
    const key = getAssetBuildingKey(type);
    const ownerAssets = CONFIG.assets.buildings[owner] || CONFIG.assets.buildings.blue;
    const path = ownerAssets[key];
    const size = isPreview ? CONFIG.assets.drawSizes.preview : CONFIG.assets.drawSizes.building;

    if (path && drawAsset(path, x, y, size)) {
      return true;
    }

    if (type === "reroll") {
      return drawTerrainAsset("reroll", x, y, size);
    }

    if (type === "empty") {
      return drawTerrainAsset("plain", x, y, size);
    }

    return false;
  }

  function drawUnitAsset(x, y, owner) {
    const ownerAssets = CONFIG.assets.units[owner] || CONFIG.assets.units.blue;
    return drawAsset(ownerAssets.dragon, x, y, CONFIG.assets.drawSizes.unit);
  }

  function getAssetBuildingKey(type) {
    if (type === "goldMine" || type === "mine") {
      return "goldMine";
    }

    return type;
  }

  function getPreviewAssetOwner(cell) {
    if (cell.owner) {
      return cell.owner;
    }

    if (cell.row <= CONFIG.map.zones.red.endRow) {
      return "red";
    }

    if (cell.row >= CONFIG.map.zones.blue.startRow) {
      return "blue";
    }

    const redCityDistance = getCellDistance(cell, getCell(CONFIG.map.redCity.col, CONFIG.map.redCity.row));
    const blueCityDistance = getCellDistance(cell, getCell(CONFIG.map.blueCity.col, CONFIG.map.blueCity.row));
    return redCityDistance <= blueCityDistance ? "red" : "blue";
  }

  function drawSoldiers() {
    state.soldiers.forEach(function (soldier) {
      if (soldier.owner !== "blue" && !isCellVisibleToPlayer(soldier.currentCell)) {
        return;
      }

      ctx.save();
      if (!drawUnitAsset(soldier.x, soldier.y, soldier.owner)) {
        drawBabyDragon(soldier.x, soldier.y, soldier.owner);
      }

      drawSoldierLabel(soldier);
      drawSoldierHp(soldier);
      ctx.restore();
    });
  }

  function drawSoldierPath(soldier) {
    const pathCells = [];

    if (soldier.moveTargetCell) {
      pathCells.push(soldier.moveTargetCell);
    }

    pathCells.push.apply(pathCells, soldier.path);

    if (!pathCells.length) {
      return;
    }

    ctx.beginPath();
    ctx.moveTo(soldier.x, soldier.y);
    pathCells.forEach(function (cell) {
      const center = getHexCenter(cell.col, cell.row);
      ctx.lineTo(center.x, center.y);
    });
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(96, 165, 250, 0.45)";
    ctx.stroke();
  }

  function drawSoldierLabel(soldier) {
    const target = soldier.enemyTargetCell;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "10px Arial, Microsoft YaHei, sans-serif";
    ctx.fillStyle = soldier.status === "capturing" ? CONFIG.colors.gold : CONFIG.colors.text;
    ctx.fillText(getSoldierLabelText(soldier), soldier.x, soldier.y - 15);

    if (target) {
      ctx.fillStyle = CONFIG.colors.mutedText;
      ctx.fillText("->" + target.col + "," + target.row + " / " + getSoldierRemainingPathLength(soldier), soldier.x, soldier.y + 15);
    } else if (soldier.noPathReason) {
      ctx.fillStyle = CONFIG.colors.danger;
      ctx.fillText(soldier.noPathReason, soldier.x, soldier.y + 15);
    }
  }

  function drawSoldierHp(soldier) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "10px Arial, Microsoft YaHei, sans-serif";
    ctx.fillStyle = CONFIG.colors.gold;
    ctx.fillText(Math.max(0, Math.ceil(soldier.hp)) + "/" + CONFIG.soldier.hp, soldier.x, soldier.y + 27);
  }

  function getSoldierLabelText(soldier) {
    if (soldier.status === "capturing" && soldier.currentCell) {
      return "占领 " + Math.floor(getCaptureProgressRatio(soldier.currentCell) * 100) + "%";
    }

    return getSoldierCoordLabel(soldier) + " " + getSoldierStatusLabel(soldier);
  }

  function drawZoneLabels() {
    ctx.save();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = "18px Arial, Microsoft YaHei, sans-serif";

    ctx.fillStyle = CONFIG.colors.red;
    ctx.fillText("红方 9x6", 34, 302);

    ctx.fillStyle = CONFIG.colors.revealed;
    ctx.fillText("中立区", 34, 570);

    ctx.fillStyle = CONFIG.colors.blue;
    ctx.fillText("蓝方 9x6", 34, 880);
    ctx.restore();
  }

  function drawCell(cell) {
    const center = getHexCenter(cell.col, cell.row);
    const points = getHexPoints(center.x, center.y);
    const isSelected = state.selectedCell === cell;
    const isHovered = state.hoverCell === cell;
    const isVisible = isCellVisibleToPlayer(cell);

    drawHex(points, getCellFill(cell), getCellStroke(cell, isSelected, isHovered), getCellLineWidth(cell, isSelected));
    if (isVisible) {
      drawCellBaseAsset(cell, center.x, center.y);
      drawCellText(cell, center.x, center.y);
    } else {
      drawFogCell(cell, center.x, center.y);
    }
    drawCaptureProgress(cell, center.x, center.y);
  }

  function isCellVisibleToPlayer(cell) {
    return Boolean(cell && (cell.exploredByBlue || cell.owner === "blue" || cell.terrain === "blueCity"));
  }

  function drawFogCell(cell, x, y) {
    ctx.save();
    ctx.fillStyle = "rgba(8, 13, 24, 0.62)";
    ctx.beginPath();
    ctx.arc(x, y, CONFIG.map.hexSize * 0.86, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.arc(x - 9 + i * 9, y - 4 + i * 2, 10 + i * 3, Math.PI * 0.05, Math.PI * 1.1);
      ctx.stroke();
    }

    if (isUnexploredOccupiedCell(cell)) {
      drawRuinPreview(cell, x, y);
    }
    ctx.restore();
  }

  function isUnexploredOccupiedCell(cell) {
    return Boolean(
      cell
      && cell.status === "occupied"
      && cell.owner
      && cell.owner !== "blue"
      && ((cell.building && cell.building !== "empty") || cell.terrain === "redCity" || cell.terrain === "blueCity")
    );
  }

  function getCellLineWidth(cell, isSelected) {
    if (isSelected) {
      return 6;
    }

    return cell.isCapturing ? 5 : 3;
  }

  function drawCaptureProgress(cell, x, y) {
    if (!cell.isCapturing) {
      return;
    }

    const progress = getCaptureProgressRatio(cell);
    const width = 54;
    const height = 9;
    const left = x - width / 2;
    const top = y + 20;
    const ownerColor = cell.captureOwner === "red" ? CONFIG.colors.redDark : CONFIG.colors.blueDark;

    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, CONFIG.map.hexSize - 4, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = CONFIG.colors.highlight;
    ctx.stroke();

    ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
    ctx.fillRect(x - 25, y - 16, 50, 18);
    ctx.strokeStyle = ownerColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 25, y - 16, 50, 18);
    ctx.fillStyle = CONFIG.colors.gold;
    ctx.font = "bold 12px Arial, Microsoft YaHei, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("占领中", x, y - 7);

    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.fillRect(left, top, width, height);
    ctx.fillStyle = ownerColor;
    ctx.fillRect(left, top, width * progress, height);
    ctx.strokeStyle = CONFIG.colors.highlight;
    ctx.lineWidth = 2;
    ctx.strokeRect(left, top, width, height);
    ctx.fillStyle = CONFIG.colors.text;
    ctx.font = "bold 11px Arial, Microsoft YaHei, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(Math.floor(progress * 100) + "%", x, top + height / 2);
    ctx.restore();
  }

  function getCaptureProgressRatio(cell) {
    return Math.max(0, Math.min(1, cell.captureProgressMs / CONFIG.capture.durationMs));
  }

  function getCaptureRemainingSeconds(cell) {
    if (!cell.isCapturing) {
      return "无";
    }

    return Math.max(0, ((CONFIG.capture.durationMs - cell.captureProgressMs) / 1000)).toFixed(1) + "秒";
  }

  function getHexCenter(col, row) {
    const size = CONFIG.map.hexSize;
    const hexWidth = Math.sqrt(3) * size;
    const x = CONFIG.map.originX + col * hexWidth + (row % 2) * (hexWidth / 2);
    const y = CONFIG.map.originY + row * size * 1.5;

    return { x, y };
  }

  function getHexPoints(x, y) {
    const points = [];

    for (let i = 0; i < 6; i += 1) {
      const angle = (Math.PI / 180) * (60 * i - 90);
      points.push({
        x: x + CONFIG.map.hexSize * Math.cos(angle),
        y: y + CONFIG.map.hexSize * Math.sin(angle)
      });
    }

    return points;
  }

  function drawHex(points, fillStyle, strokeStyle, lineWidth) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);

    for (let i = 1; i < points.length; i += 1) {
      ctx.lineTo(points[i].x, points[i].y);
    }

    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  function getCellFill(cell) {
    if (!isCellVisibleToPlayer(cell)) {
      return "rgba(12, 18, 31, 0.96)";
    }

    if (cell.status === "unknown") {
      return CONFIG.colors.unknown;
    }

    if (cell.status === "revealed") {
      return CONFIG.colors.revealed;
    }

    if (cell.terrain === "lake") {
      return CONFIG.colors.lake;
    }

    if (cell.terrain === "mountain") {
      return CONFIG.colors.mountain;
    }

    if (cell.terrain === "redCity") {
      return CONFIG.colors.redDark;
    }

    if (cell.terrain === "blueCity") {
      return CONFIG.colors.blueDark;
    }

    if (cell.owner === "red") {
      return CONFIG.colors.red;
    }

    if (cell.owner === "blue") {
      return CONFIG.colors.blue;
    }

    return CONFIG.colors.unknown;
  }

  function getCellStroke(cell, isSelected, isHovered) {
    if (isSelected) {
      return CONFIG.colors.highlight;
    }

    if (cell.isCapturing) {
      return CONFIG.colors.highlight;
    }

    if (isHovered) {
      return CONFIG.colors.hover;
    }

    if (!isCellVisibleToPlayer(cell)) {
      return "rgba(45, 55, 72, 0.95)";
    }

    if (cell.status === "unknown") {
      return CONFIG.colors.unknownDark;
    }

    if (cell.status === "revealed") {
      return CONFIG.colors.revealedDark;
    }

    if (cell.terrain === "lake") {
      return CONFIG.colors.lakeDark;
    }

    if (cell.terrain === "mountain") {
      return CONFIG.colors.mountainDark;
    }

    if (cell.owner === "red") {
      return CONFIG.colors.redDark;
    }

    if (cell.owner === "blue") {
      return CONFIG.colors.blueDark;
    }

    return CONFIG.colors.unknownDark;
  }

  function drawCellText(cell, x, y) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = CONFIG.colors.text;

    if (cell.status === "unknown") {
      if (!drawTerrainAsset("unknown", x, y, CONFIG.assets.drawSizes.terrain)) {
        ctx.font = "bold 18px Arial, Microsoft YaHei, sans-serif";
        ctx.fillText("?", x, y - 5);
      }
    } else if (cell.status === "revealed") {
      drawPreviewText(cell, x, y);
    } else if (cell.terrain === "lake" || cell.terrain === "mountain") {
      // Terrain detail is drawn below the normal icon layer.
    } else if (cell.terrain === "redCity" || cell.terrain === "blueCity") {
      if (cell.hp !== null && cell.hp <= 0) {
        ctx.font = "bold 18px Arial, Microsoft YaHei, sans-serif";
        ctx.fillStyle = CONFIG.colors.danger;
        ctx.fillText("破", x, y - 6);
      } else {
        if (!drawMainCityAsset(cell, x, y)) {
          drawAncientDragonNest(x, y, cell.terrain);
        }
      }
    } else if (cell.building) {
      drawDragonDomainIcon(cell.building, x, y, false, cell.owner);
    } else {
      ctx.font = "bold 17px Arial, Microsoft YaHei, sans-serif";
      ctx.fillText(cell.owner === "red" ? "红" : "蓝", x, y - 6);
    }

    if (CONFIG.game.showCellCoordinates) {
      ctx.fillStyle = CONFIG.colors.mutedText;
      ctx.font = "12px Arial, Microsoft YaHei, sans-serif";
      ctx.fillText(cell.col + "," + cell.row, x, y + 14);
    }
  }

  function drawPreviewText(cell, x, y) {
    const preview = getPreviewConfig(cell.preview);

    if (!preview) {
      drawRuinPreview(cell, x, y);
      return;
    }

    drawDragonDomainIcon(preview.type, x, y - 3, true, getPreviewAssetOwner(cell));
    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.fillRect(x - 15, y + 1, 30, 13);
    ctx.strokeStyle = "rgba(250, 204, 21, 0.82)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 15, y + 1, 30, 13);
    ctx.fillStyle = CONFIG.colors.gold;
    ctx.font = "bold 11px Arial, Microsoft YaHei, sans-serif";
    ctx.fillText(String(cell.price), x, y + 7);
  }

  function drawRuinPreview(cell, x, y) {
    const value = getRuinDisplayValue(cell);

    if (drawRuinAsset(value, x, y)) {
      return;
    }

    ctx.save();
    ctx.fillStyle = "rgba(71, 85, 105, 0.82)";
    ctx.strokeStyle = "rgba(250, 204, 21, 0.72)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, y - 3, 20, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(30, 41, 59, 0.95)";
    ctx.beginPath();
    ctx.moveTo(x - 16, y + 7);
    ctx.lineTo(x - 8, y - 11);
    ctx.lineTo(x + 2, y + 5);
    ctx.lineTo(x + 9, y - 13);
    ctx.lineTo(x + 17, y + 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = CONFIG.colors.text;
    ctx.font = "bold 12px Arial, Microsoft YaHei, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("遗迹", x, y - 4);
    ctx.fillStyle = CONFIG.colors.gold;
    ctx.fillText(String(value), x, y + 14);
    ctx.restore();
  }

  function drawRuinAsset(value, x, y) {
    const path = value <= 50
      ? CONFIG.assets.terrain.ruin50
      : value <= 200
        ? CONFIG.assets.terrain.ruin200
        : CONFIG.assets.terrain.ruin500;

    return drawAsset(path, x, y, CONFIG.assets.drawSizes.terrain);
  }

  function getRuinDisplayValue(cell) {
    let value = cell.price || 50;

    if (cell.status === "occupied") {
      if (cell.terrain === "redCity" || cell.terrain === "blueCity") {
        value = 500;
      } else {
        const config = getResultConfig(cell.building);
        value = config && config.price ? config.price : 50;
      }
    }

    if (value <= 50) {
      return 50;
    }

    if (value <= 200) {
      return 200;
    }

    return 500;
  }

  function getResultIcon(type) {
    const result = getResultConfig(type);
    return result ? result.icon : "?";
  }

  function drawDragonDomainIcon(type, x, y, isPreview, owner) {
    if (drawBuildingAsset(type, owner || "blue", x, y, isPreview)) {
      return;
    }

    const scale = isPreview ? 0.86 : 1.06;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    if (type === "goldMine") {
      drawDragonCrystalMine();
    } else if (type === "barracks1") {
      drawDragonEggNest(1);
    } else if (type === "barracks2") {
      drawDragonEggNest(2);
    } else if (type === "barracks3") {
      drawDragonEggNest(3);
    } else if (type === "tower1") {
      drawDragonTower("#ef4444", 1);
    } else if (type === "tower2") {
      drawDragonTower("#3b82f6", 2);
    } else if (type === "tower3") {
      drawDragonTower("#a855f7", 3);
    } else if (type === "empty") {
      drawEmptyGroundIcon();
    } else if (type === "reroll") {
      drawRerollIcon();
    }

    ctx.restore();
  }

  function drawDragonCrystalMine() {
    ctx.save();
    const glow = ctx.createRadialGradient(0, -2, 2, 0, -2, 34);
    glow.addColorStop(0, "rgba(244, 114, 255, 0.9)");
    glow.addColorStop(0.5, "rgba(168, 85, 247, 0.32)");
    glow.addColorStop(1, "rgba(168, 85, 247, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, -2, 34, 0, Math.PI * 2);
    ctx.fill();
    drawCrystal(-17, 5, 14, "#c084fc", "#6d28d9");
    drawCrystal(0, -3, 30, "#f0abfc", "#7e22ce");
    drawCrystal(16, 6, 16, "#a78bfa", "#5b21b6");
    drawCrystal(-5, 13, 10, "#e879f9", "#9333ea");
    drawCrystal(9, 15, 8, "#ddd6fe", "#8b5cf6");
    ctx.fillStyle = "#4c1d95";
    ctx.beginPath();
    ctx.ellipse(0, 17, 28, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawCrystal(x, y, h, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(x, y - h);
    ctx.lineTo(x + 6, y);
    ctx.lineTo(x + 3, y + h);
    ctx.lineTo(x - 5, y + h - 2);
    ctx.lineTo(x - 7, y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }

  function drawDragonEggNest(tier) {
    if (tier === 3) {
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
      glow.addColorStop(0, "rgba(250, 204, 21, 0.55)");
      glow.addColorStop(1, "rgba(250, 204, 21, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 30, 0, Math.PI * 2);
      ctx.fill();
    }

    const nestWidth = tier === 3 ? 27 : tier === 2 ? 24 : 22;
    ctx.fillStyle = tier === 3 ? "#a16207" : "#92400e";
    ctx.beginPath();
    ctx.ellipse(0, 14, nestWidth, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#3f2410";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    if (tier === 1) {
      drawDragonEgg(0, 0, 18, "#fde68a");
      return;
    }

    drawDragonEgg(-9, 2, 14, "#fde68a");
    if (tier >= 2) {
      drawDragonEgg(9, 2, 14, "#fef3c7");
    }
    if (tier >= 3) {
      drawDragonEgg(0, -12, 17, "#facc15");
      drawTinyWing(-21, -1, -1, "#f59e0b");
      drawTinyWing(21, -1, 1, "#f59e0b");
    }
  }

  function drawDragonEgg(x, y, size, fill) {
    ctx.beginPath();
    ctx.ellipse(x, y, size * 0.65, size, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#92400e";
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.beginPath();
    ctx.ellipse(x - size * 0.18, y - size * 0.32, size * 0.16, size * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawDragonTower(color, tier) {
    const towerHeight = tier === 3 ? 34 : tier === 2 ? 28 : 22;
    const towerWidth = tier === 3 ? 20 : tier === 2 ? 16 : 12;
    ctx.fillStyle = tier === 3 ? "#7c3aed" : tier === 2 ? "#64748b" : "#94a3b8";
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-towerWidth, 16);
    ctx.lineTo(-towerWidth * 0.65, 16 - towerHeight);
    ctx.lineTo(towerWidth * 0.65, 16 - towerHeight);
    ctx.lineTo(towerWidth, 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = tier === 3 ? "#f0abfc" : "#cbd5e1";
    ctx.fillRect(-towerWidth + 2, 2, towerWidth * 2 - 4, 5);
    if (tier >= 2) {
      drawCrystal(-towerWidth - 4, 3, tier === 3 ? 8 : 6, "#a78bfa", "#6d28d9");
      drawCrystal(towerWidth - 2, 8, tier === 3 ? 6 : 5, "#ddd6fe", "#7e22ce");
    }
    if (tier === 3) {
      drawCrystal(towerWidth + 3, 2, 9, "#f0abfc", "#7e22ce");
    }
    drawPerchedDragon(0, 14 - towerHeight, color, tier);
  }

  function drawPerchedDragon(x, y, color, tier) {
    ctx.save();
    ctx.translate(x, y);
    const size = tier === 3 ? 1.42 : tier === 2 ? 1.12 : 0.86;
    ctx.scale(size, size);
    drawTinyWing(-10, 1, -1, color);
    drawTinyWing(10, 1, 1, color);
    ctx.beginPath();
    ctx.arc(0, 1, 8, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "#3f1d1d";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(5, -5, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawDragonHorn(2, -10, -1);
    drawDragonHorn(7, -10, 1);
    ctx.fillStyle = "#fef3c7";
    ctx.beginPath();
    ctx.arc(6, -6, 1.5, 0, Math.PI * 2);
    ctx.fill();
    if (tier === 3) {
      drawDragonCrown(3, -12);
    }
    ctx.restore();
  }

  function drawDragonCrown(x, y) {
    ctx.fillStyle = "#fde047";
    ctx.strokeStyle = "#92400e";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(x - 6, y + 4);
    ctx.lineTo(x - 4, y - 3);
    ctx.lineTo(x, y + 1);
    ctx.lineTo(x + 4, y - 4);
    ctx.lineTo(x + 6, y + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  function drawTinyWing(x, y, direction, color) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + direction * 12, y - 8);
    ctx.lineTo(x + direction * 8, y + 6);
    ctx.closePath();
    ctx.fillStyle = color || "#f59e0b";
    ctx.fill();
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function drawEmptyGroundIcon() {
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.beginPath();
    ctx.ellipse(0, 6, 15, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.32)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawTerrainDetail(cell, x, y) {
    if (cell.status === "unknown" || cell.status === "revealed") {
      return;
    }

    if (cell.terrain === "lake") {
      drawDragonSleepLake(x, y);
      return;
    }

    if (cell.terrain === "mountain") {
      drawDragonBoneMountain(x, y);
      return;
    }

    if (cell.terrain === "normal") {
      drawDragonCrystalPlain(x, y, cell);
    }
  }

  function drawDragonCrystalPlain(x, y, cell) {
    if (cell.building || cell.owner) {
      return;
    }

    const seed = cell.col * 17 + cell.row * 31;
    ctx.save();
    ctx.strokeStyle = "rgba(134, 239, 172, 0.35)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i += 1) {
      const gx = x - 14 + ((seed + i * 11) % 28);
      const gy = y - 8 + ((seed + i * 7) % 17);
      ctx.beginPath();
      ctx.moveTo(gx, gy + 4);
      ctx.quadraticCurveTo(gx + 2, gy - 2, gx + 6, gy - 4);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(216, 180, 254, 0.55)";
    ctx.beginPath();
    ctx.moveTo(x + 13, y + 3);
    ctx.lineTo(x + 17, y + 8);
    ctx.lineTo(x + 13, y + 12);
    ctx.lineTo(x + 9, y + 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawDragonSleepLake(x, y) {
    ctx.save();
    ctx.strokeStyle = "rgba(186, 230, 253, 0.8)";
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.arc(x, y + 2 + i * 3, 10 + i * 5, Math.PI * 0.08, Math.PI * 0.92);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ctx.beginPath();
    ctx.ellipse(x - 7, y - 6, 8, 3, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawDragonBoneMountain(x, y) {
    ctx.save();
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - 16, y + 7);
    ctx.quadraticCurveTo(x - 4, y - 10, x + 17, y - 5);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 4; i += 1) {
      const bx = x - 8 + i * 8;
      ctx.beginPath();
      ctx.moveTo(bx, y + 1);
      ctx.lineTo(bx + 4, y + 11);
      ctx.stroke();
    }
    ctx.fillStyle = "#e5e7eb";
    ctx.beginPath();
    ctx.ellipse(x + 15, y - 6, 7, 5, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 12, y - 10);
    ctx.lineTo(x + 6, y - 16);
    ctx.moveTo(x + 18, y - 10);
    ctx.lineTo(x + 24, y - 16);
    ctx.stroke();
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(x + 13, y - 7, 1.4, 0, Math.PI * 2);
    ctx.arc(x + 18, y - 6, 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawRerollIcon() {
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0.4, Math.PI * 1.65);
    ctx.stroke();
    ctx.fillStyle = "#fde047";
    ctx.beginPath();
    ctx.moveTo(9, -11);
    ctx.lineTo(18, -10);
    ctx.lineTo(13, -2);
    ctx.closePath();
    ctx.fill();
    drawDragonEgg(0, 3, 7, "#fef3c7");
  }

  function drawBabyDragon(x, y, owner) {
    const color = owner === "red" ? "#f87171" : "#60a5fa";
    const stroke = owner === "red" ? "#7f1d1d" : "#1e3a8a";
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1.28, 1.28);
    drawTinyWing(-10, 2, -1, color);
    drawTinyWing(10, 2, 1, color);
    ctx.beginPath();
    ctx.arc(0, 3, 10.5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = stroke;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(7, -6, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawDragonHorn(4, -12, -1);
    drawDragonHorn(10, -12, 1);
    ctx.fillStyle = "#fff7ed";
    ctx.beginPath();
    ctx.arc(9, -8, 1.8, 0, Math.PI * 2);
    ctx.arc(5, -8, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-2, 11);
    ctx.quadraticCurveTo(-11, 16, -16, 9);
    ctx.stroke();
    ctx.restore();
  }

  function drawDragonHorn(x, y, direction) {
    ctx.fillStyle = "#fef3c7";
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + direction * 3, y - 7);
    ctx.lineTo(x + direction * 6, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  function drawCityIcon(x, y, type) {
    ctx.save();
    ctx.fillStyle = CONFIG.colors.cityGold;
    ctx.strokeStyle = CONFIG.colors.cityShadow;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - 15, y + 4);
    ctx.lineTo(x - 15, y - 10);
    ctx.lineTo(x - 7, y - 10);
    ctx.lineTo(x - 7, y - 18);
    ctx.lineTo(x + 7, y - 18);
    ctx.lineTo(x + 7, y - 10);
    ctx.lineTo(x + 15, y - 10);
    ctx.lineTo(x + 15, y + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = type === "redCity" ? CONFIG.colors.redDark : CONFIG.colors.blueDark;
    ctx.font = "bold 14px Arial, Microsoft YaHei, sans-serif";
    ctx.fillText("城", x, y - 4);
    ctx.restore();
  }

  function drawAncientDragonNest(x, y, type) {
    ctx.save();
    ctx.translate(x, y - 8);
    ctx.scale(1.95, 1.95);

    const ownerColor = type === "redCity" ? "#f87171" : "#60a5fa";
    const dark = type === "redCity" ? "#7f1d1d" : "#1e3a8a";
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 36);
    glow.addColorStop(0, "rgba(253, 224, 71, 0.95)");
    glow.addColorStop(0.65, "rgba(251, 191, 36, 0.28)");
    glow.addColorStop(1, "rgba(251, 191, 36, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 36, 0, Math.PI * 2);
    ctx.fill();

    drawGiantDragonWing(-14, 1, -1, ownerColor, dark);
    drawGiantDragonWing(14, 1, 1, ownerColor, dark);

    ctx.fillStyle = "#92400e";
    ctx.beginPath();
    ctx.ellipse(0, 15, 24, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#451a03";
    ctx.lineWidth = 2;
    ctx.stroke();

    drawCrystal(-10, 17, 6, "#fde68a", "#b45309");
    drawCrystal(10, 17, 6, "#fde68a", "#b45309");
    drawDragonEgg(0, -2, 23, "#fef3c7");

    ctx.fillStyle = dark;
    ctx.strokeStyle = "#451a03";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-15, 11);
    ctx.lineTo(-22, 22);
    ctx.lineTo(-9, 17);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(15, 11);
    ctx.lineTo(22, 22);
    ctx.lineTo(9, 17);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    drawCrystal(18, -8, 9, "#f0abfc", "#7e22ce");
    drawCrystal(-18, -6, 8, "#a78bfa", "#5b21b6");
    drawDragonHorn(-7, -25, -1);
    drawDragonHorn(7, -25, 1);
    ctx.restore();
  }

  function drawGiantDragonWing(x, y, direction, color, stroke) {
    ctx.fillStyle = color;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y + 3);
    ctx.lineTo(x + direction * 22, y - 17);
    ctx.lineTo(x + direction * 27, y + 8);
    ctx.lineTo(x + direction * 11, y + 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  function drawCoordinateHud() {
    const hoverLabel = state.hoverCell
      ? "当前格子: " + state.hoverCell.col + ", " + state.hoverCell.row + " / " + getCellStatusName(state.hoverCell)
      : "当前格子: 无";
    const selectedLabel = getSelectedLabel();
    const debugParts = state.message.split(" | ");

    ctx.fillStyle = CONFIG.colors.panel;
    ctx.fillRect(40, 1088, canvas.width - 80, 180);

    ctx.fillStyle = CONFIG.colors.text;
    ctx.font = "18px Arial, Microsoft YaHei, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(hoverLabel, 68, 1116);

    ctx.fillStyle = CONFIG.colors.mutedText;
    ctx.font = "16px Arial, Microsoft YaHei, sans-serif";
    ctx.fillText(selectedLabel, 68, 1138);

    ctx.fillStyle = state.message.indexOf("不足") >= 0 ? CONFIG.colors.danger : CONFIG.colors.gold;
    ctx.font = "12px Arial, Microsoft YaHei, sans-serif";
    debugParts.forEach(function (part, index) {
      ctx.fillText(part, 52 + (index % 4) * 155, 1160 + Math.floor(index / 4) * 16);
    });
  }

  function getSelectedLabel() {
    if (state.selectedCell) {
      return "选中: " + state.selectedCell.col + ", " + state.selectedCell.row + " / " + getCellStatusName(state.selectedCell);
    }

    return "选中: 无";
  }

  function getDebugMessage(cell, check) {
    if (!isCellVisibleToPlayer(cell)) {
      return [
        "坐标：" + cell.col + "," + cell.row,
        "state：unexplored",
        "owner：unknown",
        "buildingType：遗迹",
        "buildingHp：unknown",
        "previewType：hidden",
        "price：价值" + getRuinDisplayValue(cell),
        "是否可购买：否",
        "原因：未探索区域",
        "当前金币：" + Math.floor(state.gold)
      ].join(" | ");
    }

    const captureDebug = getCaptureDebug(cell, "blue");

    return [
      "关卡：" + state.levelType,
      "时间：" + getGameElapsedSeconds() + "秒",
      "概率表：" + getActiveRevealTableLabel(),
      "开局保底：" + state.openingGuaranteeMessage,
      "坐标：" + cell.col + "," + cell.row,
      "state：" + getCellDebugState(cell),
      "owner：" + getCellOwnerKey(cell),
      "buildingType：" + getCellDebugBuildingType(cell),
      "buildingHp：" + getCellDebugBuildingHp(cell),
      "previewType：" + (cell.preview || "none"),
      "price：" + (cell.price || "none"),
      "状态：" + getCellStatusName(cell),
      "当前归属：" + getCellOwnerKey(cell),
      "建筑类型：" + getBuildingDebugType(cell),
      "建筑血量：" + getBuildingDebugHp(cell),
      "是否可占领：" + (captureDebug.canCapture ? "是" : "否"),
      "不可占领原因：" + captureDebug.reason,
      "正在被占领：" + (cell.isCapturing ? "是" : "否"),
      "占领方：" + getCellOwnerName({ owner: cell.captureOwner }),
      "占领进度：" + Math.floor(getCaptureProgressRatio(cell) * 100) + "%",
      "剩余时间：" + getCaptureRemainingSeconds(cell),
      "预告：" + getPreviewLabel(cell),
      "价格：" + (cell.price || "无"),
      "类型：" + getBuildingDebugType(cell),
      "档位：" + getBuildingDebugTier(cell),
      "血量：" + getBuildingDebugHp(cell),
      "是否已死亡：" + getBuildingDeadDebug(cell),
      "逻辑层删除：" + getBuildingDeletedDebug(cell),
      "产兵/伤害：" + getBuildingDebugPower(cell),
      "塔等级：" + getTowerDebugTier(cell),
      "塔范围：" + getTowerDebugRange(cell),
      "塔目标：" + getTowerDebugTarget(cell),
      "是否可购买：" + (check.canBuy ? "是" : "否"),
      "原因：" + check.reason,
      "本次随机：" + state.lastRandomResult,
      "金币：" + Math.floor(state.gold),
      "蓝方金矿：" + getOwnedGoldMineCount("blue"),
      "金矿收入：+" + getGoldMineIncomePerInterval("blue") + CONFIG.economy.incomeUnitLabel,
      "总收入：+" + getTotalIncomePerInterval("blue") + CONFIG.economy.incomeUnitLabel,
      "蓝方兵营：" + getOwnedBarracksCount("blue"),
      "蓝方小兵：" + getSoldierCount("blue"),
      "兵营坐标：" + getBarracksDebugCoord(cell),
      "正在出兵：" + (isBlueBarracks(cell) ? "是" : "否"),
      "已生成小兵：" + (isBlueBarracks(cell) ? cell.barracksSpawnedCount : "无")
    ].join(" | ");
  }

  function getBuildingDebugType(cell) {
    if (cell.status === "revealed") {
      return getPreviewLabel(cell);
    }

    if (!cell.building) {
      return cell.terrain === "redCity" || cell.terrain === "blueCity" ? "主城" : "无";
    }

    const config = getResultConfig(cell.building);
    return config ? config.label : cell.building;
  }

  function getBuildingDebugTier(cell) {
    if (cell.status === "revealed") {
      return getBuildingTier(cell.preview);
    }

    if (!cell.building) {
      return "无";
    }

    return getBuildingTier(cell.building);
  }

  function getBuildingDebugHp(cell) {
    if (cell.status === "revealed") {
      const preview = getPreviewConfig(cell.preview);
      return preview && preview.hp ? preview.hp : "无";
    }

    return cell.hp !== null ? cell.hp : "无";
  }

  function getBuildingDeadDebug(cell) {
    if (cell.terrain === "redCity" || cell.terrain === "blueCity") {
      return cell.hp !== null && cell.hp <= 0 ? "是" : "否";
    }

    if (!cell.building) {
      return "无建筑";
    }

    return cell.hp !== null && cell.hp <= 0 ? "是" : "否";
  }

  function getBuildingDeletedDebug(cell) {
    if (cell.terrain === "redCity" || cell.terrain === "blueCity") {
      return cell.hp !== null && cell.hp <= 0 ? "主城已破" : "否";
    }

    return cell.destroyed ? "是" : "否";
  }

  function getBuildingDebugPower(cell) {
    const config = cell.status === "revealed" ? getPreviewConfig(cell.preview) : getResultConfig(cell.building);

    if (!config) {
      return "无";
    }

    if (config.family === "barracks") {
      return "每轮" + config.spawnCount + "兵";
    }

    if (config.family === "tower") {
      return config.damagePerSecond + "伤害/秒";
    }

    if (config.family === "goldMine") {
      return "+" + CONFIG.economy.goldMineGoldPerInterval + "金币" + CONFIG.economy.incomeUnitLabel;
    }

    return "无";
  }

  function getTowerDebugTier(cell) {
    if (getBuildingFamily(cell.status === "revealed" ? cell.preview : cell.building) !== "tower") {
      return "无";
    }

    return getBuildingDebugTier(cell);
  }

  function getTowerDebugRange(cell) {
    const config = cell.status === "revealed" ? getPreviewConfig(cell.preview) : getResultConfig(cell.building);

    if (!config || config.family !== "tower") {
      return "无";
    }

    return config.attackRange + "格";
  }

  function getTowerDebugTarget(cell) {
    if (!isOccupiedTower(cell)) {
      return "无";
    }

    const target = state.soldiers.find(function (soldier) {
      return soldier.id === cell.towerTargetId;
    });

    return target ? "小兵" + target.id : "无";
  }

  function getSoldierDebugMessage(soldier) {
    const target = soldier.enemyTargetCell;

    return [
      "小兵ID：" + soldier.id,
      "状态：" + getSoldierStatusLabel(soldier),
      "当前坐标：" + getSoldierCoordLabel(soldier),
      "当前目标建筑：" + getEnemyBuildingName(target),
      "攻击目标：" + getSoldierCombatTargetLabel(soldier),
      "目标ID：" + getSoldierTargetId(soldier),
      "目标类型：" + getSoldierTargetType(soldier),
      "目标坐标：" + (target ? target.col + "," + target.row : "无"),
      "目标血量：" + getSoldierTargetHp(soldier),
      "当前距离：" + (target ? getCellDistance(soldier.currentCell, target).toFixed(2) : "无"),
      "剩余路径长度：" + getSoldierRemainingPathLength(soldier),
      "noPath原因：" + (soldier.noPathReason || "无"),
      "蓝方小兵：" + getSoldierCount("blue"),
      "红方小兵：" + getSoldierCount("red")
    ].join(" | ");
  }

  function getSoldierStatusLabel(soldier) {
    return soldier.status || "moving";
  }

  function getSoldierCombatTargetLabel(soldier) {
    if (!soldier.combatTargetType) {
      return "无";
    }

    if (soldier.combatTargetType === "soldier") {
      return "敌方小兵" + soldier.combatTargetId;
    }

    if (soldier.combatTargetType === "building") {
      return "敌方建筑" + soldier.combatTargetId;
    }

    return "无";
  }

  function getSoldierTargetId(soldier) {
    if (soldier.combatTargetId) {
      return soldier.combatTargetId;
    }

    return soldier.enemyTargetCell ? getCellKey(soldier.enemyTargetCell) : "无";
  }

  function getSoldierTargetType(soldier) {
    if (soldier.combatTargetType === "soldier") {
      return "小兵";
    }

    const target = soldier.enemyTargetCell;

    if (!target) {
      return "无";
    }

    if (target.terrain === "redCity" || target.terrain === "blueCity") {
      return "主城";
    }

    return getBuildingDebugType(target);
  }

  function getSoldierTargetHp(soldier) {
    if (soldier.combatTargetType === "soldier") {
      const targetSoldier = state.soldiers.find(function (target) {
        return target.id === soldier.combatTargetId;
      });

      return targetSoldier ? Math.max(0, Math.ceil(targetSoldier.hp)) : "无";
    }

    const target = soldier.enemyTargetCell;

    if (!target) {
      return "无";
    }

    return target.hp !== null ? Math.max(0, Math.ceil(target.hp)) : "无";
  }

  function getSoldierRemainingPathLength(soldier) {
    return soldier.path.length + (soldier.moveTargetCell ? 1 : 0);
  }

  function getSoldierCoordLabel(soldier) {
    const approxCol = soldier.currentCell ? soldier.currentCell.col : "?";
    const approxRow = soldier.currentCell ? soldier.currentCell.row : "?";
    return approxCol + "," + approxRow;
  }

  function getEnemyBuildingName(cell) {
    if (!cell) {
      return "无";
    }

    if (cell.terrain === "redCity" || cell.terrain === "blueCity") {
      return "主城";
    }

    if (getBuildingFamily(cell.building) === "barracks") {
      return getBuildingDebugType(cell);
    }

    if (getBuildingFamily(cell.building) === "goldMine") {
      return "金矿";
    }

    if (getBuildingFamily(cell.building) === "tower") {
      return getBuildingDebugType(cell);
    }

    return "建筑";
  }

  function getBarracksDebugCoord(cell) {
    if (!isBlueBarracks(cell)) {
      return "无";
    }

    return cell.col + "," + cell.row;
  }

  function getCellStatusName(cell) {
    if (cell.status === "obstacle") {
      return "障碍";
    }

    if (cell.status === "revealed") {
      return "已揭示";
    }

    if (cell.status === "occupied") {
      return "已占领";
    }

    return "未知";
  }

  function getCellOwnerName(cell) {
    if (!cell || !cell.owner) {
      return "无";
    }

    return cell.owner === "red" ? "红方" : "蓝方";
  }

  function getCellOwnerKey(cell) {
    if (!cell || !cell.owner) {
      return "neutral";
    }

    return cell.owner;
  }

  function getCellDebugState(cell) {
    if (!cell) {
      return "none";
    }

    if (cell.status === "obstacle") {
      return "obstacle";
    }

    if (cell.status === "unknown") {
      return "unknown";
    }

    if (cell.status === "revealed") {
      return "revealed";
    }

    if (cell.destroyed) {
      return "destroyed";
    }

    if (cell.status === "occupied") {
      return "owned";
    }

    return cell.status || "none";
  }

  function getCellDebugBuildingType(cell) {
    if (!cell) {
      return "none";
    }

    if (cell.status === "revealed") {
      return "preview:" + (cell.preview || "none");
    }

    if (cell.terrain === "redCity" || cell.terrain === "blueCity") {
      return "mainCity";
    }

    return cell.building || "none";
  }

  function getCellDebugBuildingHp(cell) {
    if (!cell) {
      return "none";
    }

    if (cell.status === "revealed") {
      const preview = getPreviewConfig(cell.preview);
      return preview && preview.hp ? String(preview.hp) : "none";
    }

    return cell.hp !== null ? String(cell.hp) : "none";
  }

  function getCaptureDebug(cell, owner) {
    if (!cell) {
      return {
        canCapture: false,
        reason: "其它：未命中格子"
      };
    }

    if (cell.status === "obstacle") {
      return {
        canCapture: false,
        reason: "其它：障碍格不可占领"
      };
    }

    if (cell.status !== "occupied") {
      return {
        canCapture: false,
        reason: "其它：不是已占领格"
      };
    }

    if (!cell.owner) {
      return {
        canCapture: false,
        reason: "敌方归属未清除：当前为中立"
      };
    }

    if (cell.owner === owner) {
      return {
        canCapture: false,
        reason: "其它：已经属于己方"
      };
    }

    if (isMainCityCell(cell)) {
      return {
        canCapture: false,
        reason: "其它：主城不可占领，需要摧毁判胜"
      };
    }

    if (hasBlockingBuilding(cell)) {
      return {
        canCapture: false,
        reason: "建筑未摧毁：" + getBuildingDebugType(cell) + " HP " + getBuildingDebugHp(cell)
      };
    }

    if (cell.isCapturing && cell.captureOwner !== owner) {
      return {
        canCapture: false,
        reason: "已有占领者：" + getCellOwnerName({ owner: cell.captureOwner })
      };
    }

    if (cell.isCapturing && cell.captureOwner === owner && !cell.capturingSoldierId) {
      return {
        canCapture: false,
        reason: "占领状态异常：缺少占领小兵"
      };
    }

    return {
      canCapture: true,
      reason: cell.isCapturing ? "正在占领" : "可占领：敌方真空地"
    };
  }

  function getPreviewLabel(cell) {
    if (cell.status !== "revealed") {
      return "无";
    }

    const preview = getPreviewConfig(cell.preview);
    return preview ? preview.label : "无";
  }

  init();
})();
