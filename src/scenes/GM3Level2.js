import * as XLSX from "xlsx";
import BaseGM3Scene, { ELEMENT_NAMES } from "./BaseGM3Scene";
import { fetchBank } from "../questions/api";
import { questionsToEffectRows } from "../questions/convert";
import { orderByRecency, markSeen } from "../gameobjects/QuestionHistory";

// Two variants of the Effect of Transactions game share this scene:
// - withNetIncome: true  -> A = L + SE | Net Income   (scene "GM3Level2", leaderboard "game3-2")
// - withNetIncome: false -> A = L + SE                (scene "GM3Effects", leaderboard "game3-4")
export default class GM3Level2 extends BaseGM3Scene {
  constructor(key = "GM3Level2", { withNetIncome = true } = {}) {
    super(key, { title: "", level: 2, timeLimit: 90 });
    this.withNetIncome = withNetIncome;
    this.modeName = withNetIncome ? "GM3-Level2" : "GM3-Effects";
    this.answerKeys = withNetIncome
      ? ["Asset", "Liability", "SE", "NI"]
      : ["Asset", "Liability", "SE"];
    this.currentIndex = 0;
    this.questions = [];
    this._uiNodes = [];
    this.selectors = [];
    // Default all selections to "No Effect"
    this.selections = this._blankSelections();
    this.score = 0; // show as POINTS: 0000
  }

  _blankSelections() {
    return Object.fromEntries(this.answerKeys.map(k => [k, "No Effect"]));
  }

  onTimeUp() { this._finishToGameOver("timeup"); }

  _finishToGameOver(reason = "completed") {
    if (this.timerEvent) this.timerEvent.remove(false);

    // record which questions were actually shown this playthrough, so a
    // replay biases toward fresh ones instead of cycling the same handful
    if (this.apiBase && this.questions.length) {
      markSeen(this.apiBase, "medium", this.questions.slice(0, this.currentIndex + 1));
    }

    this._endToGameOver({ score: this.score, mode: this.modeName, reason,
      timeSpentPlaying: Math.floor((this.time.now - this.startTime) / 1000),
     });
  }

  async buildLevel() {
    this.sound.play("game3", { loop: true, volume: this.game.sfxVolume ?? 1 });
    const apiRows = await fetchBank("effects-medium");
    let rows = apiRows ? questionsToEffectRows(apiRows, { withNetIncome: this.withNetIncome }) : null;
    const buf = this.cache.binary.get("excelData");
    if (!rows && !buf) return this._failAndBack("Excel file not found.");

    try {
      if (!rows) {
        const wb = XLSX.read(buf, { type: "array", cellStyles: true, cellHTML: true });
        const sheetName = wb.SheetNames.find(n => n.trim().toLowerCase() === "a=l+se - medium".toLowerCase());
        if (!sheetName) return this._failAndBack("Sheet 'A=L+SE - Medium' not found.");
        const sh = wb.Sheets[sheetName];

        // Normalize any cell into "+", "-", or "No Effect"
        const normalizeSign = (cell) => {
          const raw = this._getCellText(cell);
          const t = (raw ?? "").toString().trim().toUpperCase();
          if (/[+\uFF0B]/.test(t) || t.includes("PLUS") || t.includes("POSITIVE") || t === "U" || t === "UP" || t.includes("INCREASE")) return "+";
          if (/[-\u2212\u2012\u2013\u2014\u2015]/.test(t) || t.includes("MINUS") || t.includes("NEGATIVE") || t === "O" || t.includes("OPPOSITE") || t.includes("DECREASE")) return "-";
          // Treat blanks and "NE"/"NO EFFECT"/"NONE" as "No Effect"
          return "No Effect";
        };

        rows = [];
        let emptyStreak = 0;
        const MAX_SCAN_ROWS = 2000;

        for (let r = 4; r <= MAX_SCAN_ROWS; r++) {
          const qCell = sh[`G${r}`];
          const q = this._getCellText(qCell);

          const asset = normalizeSign(sh[`C${r}`]);
          const liab  = normalizeSign(sh[`D${r}`]);
          const se    = normalizeSign(sh[`E${r}`]);
          const ni    = normalizeSign(sh[`F${r}`]);

          const rowAllBlank = (!q && asset === "No Effect" && liab === "No Effect" && se === "No Effect" && ni === "No Effect");
          if (rowAllBlank) { emptyStreak++; if (emptyStreak >= 10) break; else continue; }
          else emptyStreak = 0;

          if (!q) continue;

          const correct = this.withNetIncome
            ? { Asset: asset, Liability: liab, SE: se, NI: ni }
            : { Asset: asset, Liability: liab, SE: se };
          rows.push({ question: q, correct });
        }

        if (!rows.length) return this._failAndBack("No valid questions found in the sheet.");
      }

      const isLocal = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
      this.apiBase = isLocal ? "http://localhost:8000" : "https://accounting-game.cse.eng.auburn.edu/api";
      this.questions = await orderByRecency(rows, this.apiBase, "medium");
    } catch (e) {
      console.error("GM3Level2 excel parse error:", e);
      return this._failAndBack("Unable to read questions from the sheet.");
    }

    const { width, height } = this.scale;

    // Background
    this.add.image(width / 2, height / 2, "gm3_level1_bg")
      .setOrigin(0.5).setDisplaySize(width, height).setDepth(0);

    // --- HUD: SCORE top-left, TIMER top-right (match Level 1 y=2) ---
    if (!this.scoreText) {
      this.scoreText = this.add.text(20, 2, "", {
        fontSize: "40px",
        color: "#dcc89f",
        fontFamily: '"Jersey 10", sans-serif',
      }).setDepth(6).setOrigin(0, 0).setStroke("#7f1a02", 3);
    } else {
      this.scoreText.setPosition(20, 2).setOrigin(0, 0)
        .setFontFamily('"Jersey 10", sans-serif').setFontSize(40)
        .setColor("#dcc89f").setStroke("#7f1a02", 3).setDepth(6);
    }
    this._updateScoreUI();

    if (!this.timerText) {
      this.timerText = this.add.text(width - 20, 2, "", {
        fontSize: "40px",
        color: "#dcc89f",
        fontFamily: '"Jersey 10", sans-serif',
      }).setDepth(6).setOrigin(1, 0).setStroke("#7f1a02", 3);
    } else {
      this.timerText.setPosition(width - 20, 2).setOrigin(1, 0)
        .setFontFamily('"Jersey 10", sans-serif').setFontSize(40)
        .setColor("#dcc89f").setStroke("#7f1a02", 3).setDepth(6);
    }
    if (typeof this.timeLeft !== "number") this.timeLeft = 90;
    this._updateTimerUI();

    // QUESTION
    const qWrapW = Math.min(560, Math.floor(width * 0.6));
    this.qText = this.add.text(width / 2, height * 0.26, "", {
      fontSize: "30px",
      color: "#7f1a02",
      fontFamily: '"Jersey 10", sans-serif',
      wordWrap: { width: qWrapW, useAdvanced: true },
      align: "center",
    }).setOrigin(0.5).setDepth(6);

    // Floating +200
    this.plusTextAnchor = { x: width / 2, y: height * 0.51 };
    this.plusText = this.add.text(this.plusTextAnchor.x, this.plusTextAnchor.y, "+200", {
      fontSize: "48px",
      color: "#dcc89f",
      fontFamily: '"Jersey 10", sans-serif',
    }).setOrigin(0.5).setDepth(15).setStroke("#7f1a02", 3).setAlpha(0);

    // Colors
    const brown = 0x7f1a02;
    const beige = 0xdcc89f;

    // Layout
    const leftX = width * 0.08;
    const EQ_Y = height * 0.57;
    const selY = Math.max(EQ_Y + 90, height * 0.72);

    const labelStyle = {
      fontFamily: '"Jersey 10", sans-serif',
      fontSize: "42px",
      color: "#dcc89f",
      stroke: "#7f1a02",
      strokeThickness: 4,
    };
    const symbolStyle = {
      fontFamily: '"Jersey 10", sans-serif',
      fontSize: "42px",
      color: "#dcc89f",
      stroke: "#7f1a02",
      strokeThickness: 3,
    };

    const lblAsset = this.add.text(leftX, EQ_Y, "Asset", labelStyle).setOrigin(0, 0.5).setDepth(6);
    const eq      = this.add.text(lblAsset.x + lblAsset.width + 20, EQ_Y, "=", symbolStyle).setOrigin(0, 0.5).setDepth(6);
    const lblLiab = this.add.text(eq.x + 26, EQ_Y, "Liability", labelStyle).setOrigin(0, 0.5).setDepth(6);
    const plus    = this.add.text(lblLiab.x + lblLiab.width + 14, EQ_Y, "+", symbolStyle).setOrigin(0, 0.5).setDepth(6);

    // equation labels, and the label each selector sits under (by answer key)
    const lblSE = this.add.text(plus.x + 20, EQ_Y, "Stockholders Equity", labelStyle).setOrigin(0, 0.5).setDepth(6);
    const eqNodes = [lblAsset, eq, lblLiab, plus, lblSE];
    const answerLabels = { Asset: lblAsset, Liability: lblLiab, SE: lblSE };

    if (this.withNetIncome) {
      const pipe  = this.add.text(lblSE.x + lblSE.width + 36, EQ_Y, "|", symbolStyle).setOrigin(0, 0.5).setDepth(6);
      const lblNI = this.add.text(pipe.x + 22, EQ_Y, "Net Income", labelStyle).setOrigin(0, 0.5).setDepth(6);
      eqNodes.push(pipe, lblNI);
      answerLabels.NI = lblNI;
    } else {
      // no Net Income column, so the equation is narrower - center it
      const shift = (width - (lblSE.x + lblSE.width - leftX)) / 2 - leftX;
      eqNodes.forEach(n => { n.x += shift; });
    }

    // Selector geometry
    const boxW = 150, boxH = 52;
    const centerOf = (lbl) => lbl.x + lbl.width / 2;

    const arrowBase = 42, arrowHeight = 28, ARROW_V_OFFSET = 14;
    const makeArrowPolygon = (base, heightPx, direction) => {
      const half = base / 2;
      return direction === "up"
        ? [-half, 0, half, 0, 0, -heightPx]
        : [-half, 0, half, 0, 0,  heightPx];
    };
    // Cycle order with "No Effect"
    const cycleValues = ["No Effect", "+", "-"];
const displayValues = {
    "No Effect": "No Effect",
    "+": "Increase",
    "-": "Decrease"
};

    const makeSelector = (centerX, key) => {
      const container = this.add.container(centerX, selY).setDepth(6);
      const rect = this.add.rectangle(0, 0, boxW, boxH, beige, 1)
        .setStrokeStyle(3, brown)
        .setInteractive({ useHandCursor: true });
      container.add(rect);

     const valueText = this.add.text(0, 0, displayValues[this.selections[key]], {
        fontFamily: '"Jersey 10", sans-serif',
        fontSize: "30px",
        color: "#7f1a02",
        align: "center",
      }).setOrigin(0.5).setDepth(7);
      container.add(valueText);

      const upPts = makeArrowPolygon(arrowBase, arrowHeight, "up");
      const dnPts = makeArrowPolygon(arrowBase, arrowHeight, "down");

      const upPoly = this.add
        .polygon(20, -boxH / 2 - 5 + ARROW_V_OFFSET, upPts, beige)
        .setStrokeStyle(3, brown)
        .setDepth(7)
        .setInteractive(new Phaser.Geom.Polygon(upPts), Phaser.Geom.Polygon.Contains);
      container.add(upPoly);

      const downPoly = this.add
        .polygon(20, boxH / 2 + 5 + ARROW_V_OFFSET, dnPts, beige)
        .setStrokeStyle(3, brown)
        .setDepth(7)
        .setInteractive(new Phaser.Geom.Polygon(dnPts), Phaser.Geom.Polygon.Contains);
      container.add(downPoly);

      upPoly.on("pointerover", () => upPoly.setFillStyle(0xefdcbc, 1));
      upPoly.on("pointerout",  () => upPoly.setFillStyle(beige, 1));
      downPoly.on("pointerover", () => downPoly.setFillStyle(0xefdcbc, 1));
      downPoly.on("pointerout",  () => downPoly.setFillStyle(beige, 1));

      const cycleForward = () => {
        const cur = this.selections[key];
        const idx = cycleValues.indexOf(cur);
        const next = cycleValues[(idx + 1) % cycleValues.length];
this.selections[key] = next; valueText.setText(displayValues[next]);        this.sound?.play?.("ui_click");
      };
      const cycleBackward = () => {
        const cur = this.selections[key];
        const idx = cycleValues.indexOf(cur);
        const next = cycleValues[(idx - 1 + cycleValues.length) % cycleValues.length];
this.selections[key] = next; valueText.setText(displayValues[next]);
          this.sound?.play?.("ui_click");
      };

      rect.on("pointerover", () => rect.setFillStyle(0xefdcbc));
      rect.on("pointerout",  () => rect.setFillStyle(beige));
      rect.on("pointerdown", cycleForward);
      upPoly.on("pointerdown", cycleForward);
      downPoly.on("pointerdown", cycleBackward);

      return { container, rect, valueText, upPoly, downPoly, key };
    };

    // Build selectors
    this.selectors = this.answerKeys.map(key => makeSelector(centerOf(answerLabels[key]), key));

    // Submit button
    const nextY = selY + 100;
    const nextBtn = this.add.rectangle(width / 2, nextY, 180, 50, beige)
      .setStrokeStyle(4, brown)
      .setOrigin(0.5)
      .setDepth(9)
      .setInteractive({ useHandCursor: true });

    const nextTxt = this.add.text(width / 2, nextY, "Submit", {
      fontFamily: '"Jersey 10", sans-serif',
      fontSize: "36px",
      color: "#7f1a02",
    }).setOrigin(0.5).setDepth(10);

    nextBtn
      .on("pointerover", () => nextBtn.setFillStyle(0xefdcbc))
      .on("pointerout",  () => nextBtn.setFillStyle(beige))
      .on("pointerdown", () => this._onSubmit());

    // Hide gameplay UI until start
    this._uiNodes = [
      this.qText,
      this.timerText,
      this.scoreText,
      this.questionCounterText,
      ...eqNodes,
      ...this.selectors.map(s => s.container),
      nextBtn, nextTxt,
    ];
    this._setGameplayUIVisible(false);

    // Kickoff
    this.currentIndex = 0;
    this._showCurrent(false);

    // Persistent start card
    this._showPreStartCard();
  }

  // --- Pre-start beige card ---
  _showPreStartCard() {
    if (this.timerEvent) { this.timerEvent.remove(false); this.timerEvent = null; }
    this._uiNodes?.forEach(n => n && n.setVisible(false));
    this.input.enabled = true;

    const { width, height } = this.scale;

    // Block background clicks
    const overlay = this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.25)
      .setDepth(998)
      .setInteractive()
      .setScrollFactor(0);

    // Card (no scale)
    const card = this.add.container(width / 2, height / 2)
      .setDepth(999)
      .setAlpha(0)
      .setScrollFactor(0);

    const panelW = Math.min(800, Math.floor(width * 0.88));
    const panelH = 280;
    const BEIGE = 0xF5DEB3, BROWN = 0x7f1a02, ACCENT = 0xdcc89f;

    const g = this.add.graphics();
    g.lineStyle(6, BROWN, 1);
    g.fillStyle(BEIGE, 1);
    g.strokeRoundedRect(-panelW / 2, -panelH / 2, panelW, panelH, 18);
    g.fillRoundedRect(-panelW / 2, -panelH / 2, panelW, panelH, 18);
    card.add(g);

    const message = this.withNetIncome
      ? "What is the effect on the financial statement elements (Assets, Liabilities, Stockholders Equity, Revenues, and Expenses)?\nRevenues minus Expenses equals Net Income.\nClick on the up and down arrows or element boxes to indicate change."
      : "What is the effect on the Balance Sheet Elements (Assets, Liabilities, and Stockholders Equity)?\nClick on the up and down arrows or element boxes to indicate change.";
    const title = this.add.text(0, -40, message, {
      fontSize: "34px",
      color: "#7f1a02",
      fontFamily: '"Jersey 10", sans-serif',
      align: "center",
      lineSpacing: 6,
      wordWrap: { width: panelW - 48, useAdvanced: true },
    }).setOrigin(0.5);
    // shrink long instructions so they stay above the Start button
    for (let size = 34; title.height > 150 && size > 20; size--) title.setFontSize(size);
    card.add(title);

    // Start button
    const btnW = 240, btnH = 72, btnY = 70;

    const btnRect = this.add.rectangle(0, btnY, btnW, btnH, BROWN)
      .setOrigin(0.5)
      .setStrokeStyle(4, ACCENT)
      .setDepth(1)
      .setInteractive({ useHandCursor: true });

    const btnTxt = this.add.text(0, btnY, "Start", {
      fontSize: "38px",
      color: "#dcc89f",
      fontFamily: '"Jersey 10", sans-serif',
    }).setOrigin(0.5).setDepth(2);

    card.add([btnRect, btnTxt]);

    const hoverIn = () => {
      this.tweens.add({ targets: [btnRect, btnTxt], scale: 1.08, duration: 120, ease: "Quad.easeOut" });
      btnRect.setFillStyle(0x9b2d05);
      this.input.setDefaultCursor("pointer");
    };
    const hoverOut = () => {
      this.tweens.add({ targets: [btnRect, btnTxt], scale: 1.0, duration: 120, ease: "Quad.easeOut" });
      btnRect.setFillStyle(BROWN);
      this.input.setDefaultCursor("default");
    };
    const startNow = () => {
      btnRect.disableInteractive();
      this.tweens.add({
        targets: [card, overlay],
        alpha: 0,
        duration: 200,
        ease: "Quad.easeOut",
        onComplete: () => {
          card.destroy();
          overlay.destroy();
          this.input.enabled = true;
          this._startCountdown();
        },
      });
    };

    btnRect.on("pointerover", hoverIn);
    btnRect.on("pointerout", hoverOut);
    btnRect.on("pointerdown", startNow);
    this.input.keyboard?.once?.("keydown-ENTER", startNow);

    this.tweens.add({ targets: card, alpha: 1, duration: 220, ease: "Quad.easeOut" });
  }

  _showCurrent(show = true) {
    if (this.currentIndex >= this.questions.length) return this._finishToGameOver("completed");
    const item = this.questions[this.currentIndex];
    const q = typeof item === "string" ? item : (item?.question ?? "");
    this.qText.setText(q);

    // Reset selectors to "No Effect" each question
    this.selections = this._blankSelections();
    this.selectors.forEach(s => s.valueText.setText(
      this.selections[s.key] === "+" ? "Increase" :
      this.selections[s.key] === "-" ? "Decrease" :
      "No Effect"
    ));
    this._resetSelectorOutlines();

    if (show) this._setGameplayUIVisible(true);
  }

  _onSubmit() {
    const item = this.questions[this.currentIndex];
    if (!item) return;

    const sel = this.selections;
    const cor = item.correct ?? this._blankSelections();

    const allMatch = this.answerKeys.every(k => sel[k] === cor[k]);
    this.recordAnswer(allMatch);

    const nextBtn = this._uiNodes.find(n => n && n.type === "Rectangle" && n.width === 180 && n.height === 50);

    if (allMatch) {
      this.onScored(200);
      this._updateScoreUI();
      this._showResult(true, 200);
      this._flashScreen(0x2e7d32, 0.35);
      if (nextBtn) nextBtn.setFillStyle(0x2e7d32);
    } else {
      this._showResult(false);
      this._flashScreen(0x8b0000, 0.35);
      if (nextBtn) nextBtn.setFillStyle(0x8b0000);

      const labelOf = v => v === "+" ? "Increase" : v === "-" ? "Decrease" : "No Effect";
      this._revealCorrect(sel, cor, labelOf);
      this._recordMiss(item.question ?? String(item), this.answerKeys.map(k => ({
        label: ELEMENT_NAMES[k], correct: labelOf(cor[k]), yours: labelOf(sel[k]),
      })));
    }

    if (nextBtn) this.time.delayedCall(350, () => nextBtn.setFillStyle(0xdcc89f));

    this.input.enabled = false;
    // a miss stays up longer so the correct answers can be read
    this.time.delayedCall(allMatch ? 1200 : 2000, () => {
      this.currentIndex++;
      this._showCurrent(true);
      this.input.enabled = true;
    });
  }

  _flashScreen(colorHex, maxAlpha = 0.35) {
    const { width, height } = this.scale;
    const overlay = this.add.rectangle(width / 2, height / 2, width, height, colorHex, 0).setDepth(50);
    this.tweens.add({
      targets: overlay,
      alpha: maxAlpha,
      duration: 600, // in and back out: 1.2s of feedback
      yoyo: true,
      ease: "Quad.easeOut",
      onComplete: () => overlay.destroy(),
    });
  }

  _startCountdown() {
    this.input.enabled = false;
    if (this.timerEvent) { this.timerEvent.remove(false); this.timerEvent = null; }
    this._uiNodes.forEach(n => n && n.setVisible(false));

    const { width, height } = this.scale;
    const txt = this.add.text(width / 2, height / 2, "3", {
      fontSize: "120px",
      color: "#dcc89f",
      fontFamily: '"Jersey 10", sans-serif',
    }).setOrigin(0.5).setDepth(10);

    const pulse = () => this.tweens.add({ targets: txt, scale: 1.2, duration: 200, yoyo: true });
    const showNum = (n, d) => this.time.delayedCall(d, () => { txt.setText(String(n)); pulse(); });
    showNum(3, 0); showNum(2, 800); showNum(1, 1600);

    this.time.delayedCall(2400, () => {
      txt.destroy();

      //time tracking for analytics - store the timestamp of when the level actually starts (after countdown)
      //this.game.levelStartTime = Date.now();
      this.registry.set('levelStartTime', Date.now());
      console.log("Registry Start Time Set:", this.registry.get('levelStartTime'));

      
      this._setGameplayUIVisible(true, true);

      this.timerEvent = this.time.addEvent({
        delay: 1000,
        loop: true,
        callback: () => {
          this.timeLeft--;
          this._updateTimerUI();
          if (this.timeLeft <= 0) this.onTimeUp();
        },
      });

      this._updateTimerUI();
      this._updateScoreUI();
      this.input.enabled = true;
    });
  }

  _setGameplayUIVisible(visible, fade = false) {
    if (!this._uiNodes?.length) return;
    if (!fade) return this._uiNodes.forEach(n => n && n.setVisible(visible));
    if (visible) this._uiNodes.forEach(n => n && (n.setVisible(true), n.setAlpha(0),
      this.tweens.add({ targets: n, alpha: 1, duration: 350 })));
  }

  // --- UI helpers (same style as Level 1) ---
  _formatScore(n) { 
  return String(Math.max(0, n | 0)).padStart(4, "0"); // 4 digits -> "0000"
}
  _updateScoreUI() {
    if (this.scoreText)
      this.scoreText.setText(`POINTS: ${this._formatScore(this.score)}`);
  }
  _updateTimerUI() {
    if (this.timerText)
      this.timerText.setText(`Time: ${this.timeLeft | 0}s`);
  }
  // "Correct! +200" or "Incorrect"
  _showResult(correct, amount = 200) {
    if (this.plusText) this._popResult(this.plusText, correct, correct ? `Correct! +${amount}` : "Incorrect");
  }

  _failAndBack(msg) {
    const { width, height } = this.scale;
    this.add.text(width / 2, height / 2, msg, {
      fontSize: "18px", color: "#ffffff", align: "center", wordWrap: { width: width * 0.9 },
    }).setOrigin(0.5).setDepth(20);
    this.time.delayedCall(2200, () => this.scene.start("MainMenuScene"));
  }

  _getCellText(c) { if (!c) return ""; const v = typeof c?.w === "string" ? c.w : c?.v; return (v ?? "").toString().trim(); }
}
