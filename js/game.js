// ============================================================
//  英単語タイピングウォーズ  v3
// ============================================================
'use strict';

const GW = 960, GH = 560, GROUND_Y = 390;
const PLAYER_BASE_X = 75, ENEMY_BASE_X = 885;
const BASE_HP = 100;
const ATK_COOLDOWN = 1000;
const AUTO_START_KEY = 'TypingWars_autoStartMode';

// 兵士タイプ定義（剣士・弓兵・盾兵）
const SOLDIER = [
  { name:'剣士', icon:'⚔', color:0x1565C0, dark:0x0D47A1, accent:0x42A5F5, hp:35, atk:12, speed:65, range:45  },
  { name:'弓兵', icon:'🏹', color:0x2E7D32, dark:0x1B5E20, accent:0x66BB6A, hp:20, atk:8,  speed:85, range:110 },
  { name:'盾兵', icon:'🛡', color:0xE65100, dark:0xBF360C, accent:0xFFB74D, hp:60, atk:7,  speed:40, range:40  },
];
// 相性倍率 [攻撃側type][防御側type]
// 弓兵→剣士→盾兵→弓兵 の順で有利
const TYPE_ADV = [
  [1.0,  0.67, 1.5 ],  // 剣士: 盾兵◎ 弓兵▲
  [1.5,  1.0,  0.67],  // 弓兵: 剣士◎ 盾兵▲
  [0.67, 1.5,  1.0 ],  // 盾兵: 弓兵◎ 剣士▲
];

const LEVELS = ['eiken5','eiken4','eiken3','pre_eiken2','eiken2','pre_eiken1','eiken1'];
const LEVEL_LABELS = ['英検５級','英検４級','英検３級','英検準２級','英検２級','英検準１級','英検１級'];

// ============================================================
//  UserProgress
// ============================================================
class UserProgress {
  static KEY = 'TypingWars_v3';

  constructor() {
    const s = JSON.parse(localStorage.getItem(UserProgress.KEY) || 'null');
    this.levelIdx      = s?.levelIdx      ?? 0;
    this.weakWords     = s?.weakWords     ?? {};
    this.totalAnswered = s?.totalAnswered ?? 0;
    this.totalCorrect  = s?.totalCorrect  ?? 0;
    this.recentHistory = s?.recentHistory ?? [];
  }

  save() {
    localStorage.setItem(UserProgress.KEY, JSON.stringify({
      levelIdx: this.levelIdx, weakWords: this.weakWords,
      totalAnswered: this.totalAnswered, totalCorrect: this.totalCorrect,
      recentHistory: this.recentHistory.slice(-20),
    }));
  }

  record(word, mastered) {
    this.totalAnswered++;
    if (mastered) this.totalCorrect++;
    this.recentHistory.push(mastered);
    if (this.recentHistory.length > 20) this.recentHistory.shift();
    if (!mastered) {
      this.weakWords[word] = (this.weakWords[word] || 0) + 1;
    } else if (this.weakWords[word]) {
      this.weakWords[word] = Math.max(0, this.weakWords[word] - 1);
      if (this.weakWords[word] === 0) delete this.weakWords[word];
    }
    this.save();
    return this._adjustLevel();
  }

  _adjustLevel() {
    if (this.recentHistory.length < 10) return null;
    const r = this.recentHistory.slice(-10).filter(Boolean).length / 10;
    if (r >= 0.80 && this.levelIdx < LEVELS.length - 1) {
      this.levelIdx++; this.recentHistory = []; this.save(); return 'up';
    }
    if (r <= 0.40 && this.levelIdx > 0) {
      this.levelIdx--; this.recentHistory = []; this.save(); return 'down';
    }
    return null;
  }

  get currentLevel() { return LEVELS[this.levelIdx]; }
  get currentLabel() { return LEVEL_LABELS[this.levelIdx]; }
  get correctRate()  { return this.totalAnswered ? Math.round(this.totalCorrect / this.totalAnswered * 100) : 0; }

  reset() { localStorage.removeItem(UserProgress.KEY); Object.assign(this, new UserProgress()); }
}

// ============================================================
//  共通ユーティリティ
// ============================================================
function mkZoneBtn(scene, x, y, w, h, onOver, onOut, onDown) {
  const zone = scene.add.zone(x, y, w, h).setInteractive({ useHandCursor: true });
  if (onOver) zone.on('pointerover',  onOver);
  if (onOut)  zone.on('pointerout',   onOut);
  if (onDown) zone.on('pointerup',    () => window.setTimeout(onDown, 0));
  return zone;
}

// ============================================================
//  ModeScene
// ============================================================
class ModeScene extends Phaser.Scene {
  constructor() { super('ModeScene'); }

  create() {
    this.progress = new UserProgress();
    this._drawBG();

    // タイトル
    this.add.text(GW/2, 55, '英単語タイピングウォーズ', {
      fontSize:'30px', fill:'#FFD700', fontFamily:'Arial',
      stroke:'#000', strokeThickness:6,
    }).setOrigin(0.5);
    this.add.text(GW/2, 93, 'English Word Typing Wars', {
      fontSize:'14px', fill:'#aaa', fontFamily:'Arial',
    }).setOrigin(0.5);

    // 進捗情報
    const p = this.progress;
    this.add.text(GW/2, 128, `レベル: ${p.currentLabel}　正解率: ${p.correctRate}%（${p.totalCorrect}/${p.totalAnswered}）　苦手単語: ${Object.keys(p.weakWords).length}語`, {
      fontSize:'13px', fill:'#88ccff', fontFamily:'Arial',
    }).setOrigin(0.5);

    // モードボタン（2列×2行）
    const modes = [
      { x: GW/2-155, y: 255, title:'📝  単語モード',   desc:'日本語の意味から\n英単語を入力',     color:0x1565C0, mode:'word'     },
      { x: GW/2+155, y: 255, title:'📖  文章モード',   desc:'例文の空欄に\n英単語を入力',         color:0x4A148C, mode:'sentence' },
      { x: GW/2-155, y: 370, title:'🈷  日本語モード', desc:'英単語を見て\n日本語の意味を入力',   color:0x006064, mode:'japanese' },
      { x: GW/2+155, y: 370, title:'❓  ルール説明',   desc:'ゲームの遊び方を\n確認する',          color:0x37474F, mode:'howto'   },
    ];

    for (const m of modes) {
      const bg = this.add.rectangle(m.x, m.y, 280, 95, m.color)
        .setStrokeStyle(2, 0xffffff, 0.2);
      this.add.text(m.x, m.y - 22, m.title, {
        fontSize:'18px', fill:'#fff', fontFamily:'Arial',
      }).setOrigin(0.5);
      this.add.text(m.x, m.y + 18, m.desc, {
        fontSize:'11px', fill:'#ccc', fontFamily:'Arial', align:'center',
      }).setOrigin(0.5);
      mkZoneBtn(this, m.x, m.y, 280, 95,
        () => bg.setAlpha(0.7),
        () => bg.setAlpha(1),
        () => {
          if (m.mode === 'howto') {
            this.scene.start('HowToPlayScene');
          } else {
            this.scene.start('GameScene', { mode: m.mode, progress: this.progress });
          }
        }
      );
    }

    // Shiftキー説明
    this.add.text(GW/2, 450, '⚔ 剣士  🏹 弓兵  🛡 盾兵 ── ゲーム中 [Shift] で兵士を切り替え', {
      fontSize:'13px', fill:'#FF9800', fontFamily:'Arial',
    }).setOrigin(0.5);

    // 操作説明
    this.add.text(GW/2, 490, 'Backspace: 削除  |  Enter: 送信  |  Esc: ギブアップ', {
      fontSize:'12px', fill:'#555', fontFamily:'Arial',
    }).setOrigin(0.5);

    // リセットボタン
    const rst = this.add.text(GW/2, 525, '⟳  データリセット', {
      fontSize:'12px', fill:'#444', fontFamily:'Arial',
    }).setOrigin(0.5);
    mkZoneBtn(this, GW/2, 525, 160, 22,
      () => rst.setFill('#f88'),
      () => rst.setFill('#444'),
      () => { if (confirm('学習データをリセットしますか？')) { this.progress.reset(); this.scene.restart(); } }
    );
  }

  _drawBG() {
    const g = this.add.graphics();
    g.fillGradientStyle(0x0d0d2e, 0x0d0d2e, 0x1a1a4e, 0x1a1a4e, 1);
    g.fillRect(0, 0, GW, GH);
    // 星
    for (let i = 0; i < 100; i++) {
      g.fillStyle(0xffffff, Math.random() * 0.6 + 0.1);
      g.fillCircle(Math.random()*GW, Math.random()*GH*0.55, Math.random()*1.5+0.3);
    }
    // 地面ライン
    g.fillStyle(0x3a5c2e); g.fillRect(0, GH*0.7, GW, GH*0.3);
    g.fillStyle(0x2e4a24); g.fillRect(0, GH*0.7, GW, 8);
  }
}

// ============================================================
//  HowToPlayScene（ルール説明）
// ============================================================
class HowToPlayScene extends Phaser.Scene {
  constructor() { super('HowToPlayScene'); }

  create() {
    const g = this.add.graphics();
    g.fillGradientStyle(0x0d0d2e, 0x0d0d2e, 0x111130, 0x111130, 1);
    g.fillRect(0, 0, GW, GH);

    this.add.text(GW/2, 32, '❓  ルール説明', {
      fontSize:'26px', fill:'#FFD700', fontFamily:'Arial', stroke:'#000', strokeThickness:5,
    }).setOrigin(0.5);

    const lines = [
      ['🎯 目的', '相手の砦HP(100)を0にすれば勝利！英単語を正確に入力して味方を召喚しよう。'],
      ['⌨ 操作',
        '英字キー … 入力 / Enter … 送信 / Backspace … 削除\n' +
        'Shift … 兵士切替 / Esc … ギブアップ'],
      ['⚔ 兵士の種類',
        '剣士 ⚔   HP:35  ATK:12  速:65  ── バランス型\n' +
        '弓兵 🏹   HP:20  ATK: 8  速:85  射程:110  ── 速攻型\n' +
        '盾兵 🛡   HP:60  ATK: 7  速:40  ── 防御型'],
      ['🔺 相性',
        '弓兵 → 剣士 → 盾兵 → 弓兵（ループ）\n' +
        '有利な相性で 1.5× ダメージ！ Shiftで最適な兵士を選ぼう。'],
      ['🌊 Wave',
        '22秒ごとに次のWaveへ進む。Waveが増えるほど敵の出現が早くなる。'],
      ['📈 レベル自動調整',
        '直近10問の正解率 80%以上 → レベルUP\n' +
        '直近10問の正解率 40%以下 → レベルDOWN'],
      ['📝 モード',
        '単語モード   : 日本語の意味 → 英単語を入力\n' +
        '文章モード   : 例文の空欄 → 英単語を入力\n' +
        '日本語モード : 英単語 → 日本語の意味を入力（IME対応）'],
    ];

    let cy = 85;
    for (const [head, body] of lines) {
      this.add.text(28, cy, head, {
        fontSize:'14px', fill:'#FFD700', fontFamily:'Arial',
      });
      this.add.text(28, cy + 18, body, {
        fontSize:'12px', fill:'#ddd', fontFamily:'Arial', lineSpacing:4,
      });
      cy += 18 + body.split('\n').length * 16 + 12;
    }

    // 戻るボタン
    const bgBtn = this.add.rectangle(GW/2, GH - 34, 220, 44, 0x1565C0)
      .setStrokeStyle(2, 0xffffff, 0.4);
    this.add.text(GW/2, GH - 34, '◀  モード選択に戻る', {
      fontSize:'16px', fill:'#fff', fontFamily:'Arial',
    }).setOrigin(0.5);
    mkZoneBtn(this, GW/2, GH - 34, 220, 44,
      () => bgBtn.setAlpha(0.7),
      () => bgBtn.setAlpha(1),
      () => this.scene.start('ModeScene')
    );
  }
}

// ============================================================
//  GameScene
// ============================================================
class GameScene extends Phaser.Scene {
  constructor() { super('GameScene'); }

  init(data) {
    this.mode       = data.mode || 'word';
    this.progress   = data.progress || new UserProgress();
  }

  // ── create ───────────────────────────────────────────────
  create() {
    this.playerHP    = BASE_HP;
    this.enemyHP     = BASE_HP;
    this.score       = 0;
    this.wave        = 1;
    this.combo       = 0;
    this.allies      = [];
    this.enemies     = [];
    this.gameOver    = false;
    this.typedText   = '';
    this.currentWord = null;
    this.wordPool    = [];
    this.wordIdx     = 0;
    this.waveElapsed = 0;
    this.hintUsed    = false;
    this.wrongUsed   = false;
    this.showingAnswer = false;
    this.soldierType = 0;   // 0=剣士 1=弓兵 2=盾兵

    this._buildWordPool();
    this._createScene();
    this._createUI();

    if (this.mode === 'japanese') {
      this._setupJaInput();
    } else {
      this._bindKeys();
    }

    this._nextWord();

    this.enemyInterval = 4200;
    this.enemyTimer = this.time.addEvent({
      delay: this.enemyInterval, callback: this._spawnEnemy,
      callbackScope: this, loop: true,
    });

    this.events.once('shutdown', this._onShutdown, this);
  }

  _onShutdown() {
    this._cleanupJaInput();
  }

  // ── Word pool ────────────────────────────────────────────
  _buildWordPool() {
    const level = this.progress.currentLevel;
    const words = window.WORDS_DATA || [];
    const ok = w => {
      if (this.mode === 'sentence') return w.example && w.example.includes('_');
      if (this.mode === 'japanese') return w.def_ja && w.def_ja.length >= 2;
      return true;
    };
    let pool = words.filter(w => w.eiken === level && ok(w));
    const weakPool = [];
    for (const w of words) {
      const cnt = this.progress.weakWords[w.word];
      if (cnt && ok(w)) {
        for (let i = 0; i < Math.min(cnt, 4); i++) weakPool.push(w);
      }
    }
    const combined = [...weakPool, ...pool];
    for (let i = combined.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [combined[i], combined[j]] = [combined[j], combined[i]];
    }
    this.wordPool = combined.length ? combined
      : [{ word:'hello', pos:'interjection', eiken:'eiken5', def_ja:'こんにちは', phonetic:'/həˈloʊ/', example:'Say _____!', example_full:'Say hello!' }];
  }

  _nextWord() {
    if (this.wordIdx >= this.wordPool.length) { this._buildWordPool(); this.wordIdx = 0; }
    this.currentWord   = this.wordPool[this.wordIdx++];
    this.typedText     = '';
    this.hintUsed      = false;
    this.wrongUsed     = false;
    this.showingAnswer = false;

    if (this.mode === 'japanese') {
      const el = document.getElementById('ja-input');
      if (el) { el.value = ''; el.readOnly = false; el.style.borderColor = '#4CAF50'; el.style.color = '#fff'; el.focus(); }
    }

    this.cursorBlink?.setVisible(this.mode !== 'japanese');
    this.hintLabel?.setText('').setFill('#446');
    this.feedbackText?.setText('');
    this.comboText?.setText(this.combo >= 3 ? `🔥 ${this.combo} COMBO` : '');
    this._renderWordPrompt();
    this._updateInputDisplay();
  }

  // ── Scene layout ─────────────────────────────────────────
  _createScene() {
    const bg = this.add.graphics();
    // 空
    bg.fillGradientStyle(0x87CEEB, 0x87CEEB, 0x4a9ecf, 0x4a9ecf, 1);
    bg.fillRect(0, 0, GW, GROUND_Y);
    // 雲
    [[120,60],[280,45],[500,70],[720,50],[870,65]].forEach(([x,y]) => {
      bg.fillStyle(0xffffff, 0.7);
      bg.fillEllipse(x, y, 80, 30);
      bg.fillEllipse(x+20, y-12, 60, 28);
      bg.fillEllipse(x-18, y-8, 50, 24);
    });
    // 山
    bg.fillStyle(0x6a7f8a, 0.45);
    [[100,GROUND_Y-80,160],[320,GROUND_Y-110,200],[560,GROUND_Y-90,180],[780,GROUND_Y-70,150]]
      .forEach(([x,y,w]) => bg.fillTriangle(x-w/2,y, x,y-80, x+w/2,y));
    // 地面
    bg.fillStyle(0x3a5c2e); bg.fillRect(0, GROUND_Y, GW, GH - GROUND_Y - 140);
    bg.fillStyle(0x2e4a24); bg.fillRect(0, GROUND_Y, GW, 8);
    // 地面の道
    bg.fillStyle(0x8B7355); bg.fillRect(0, GROUND_Y+10, GW, 32);
    bg.fillStyle(0x7a6344); bg.fillRect(0, GROUND_Y+22, GW, 4);
    // 入力パネル
    bg.fillStyle(0x0a0a18, 0.85); bg.fillRect(0, GH-140, GW, 140);
    bg.fillStyle(0x111b28, 0.92); bg.fillRect(0, GH-138, GW, 136);
    // パネル上縁ライン
    bg.lineStyle(2, 0x334466, 1); bg.strokeRect(0, GH-140, GW, 140);

    this._drawBase(PLAYER_BASE_X, true);
    this._drawBase(ENEMY_BASE_X, false);

    this.hpGfx    = this.add.graphics();
    this.charHPGfx = this.add.graphics();
    this._redrawBaseHP();
  }

  _drawBase(cx, isPlayer) {
    const g  = this.add.graphics();
    const bx = cx-42, by = GROUND_Y-108, bw = 84, bh = 128;

    // 石壁（3段階の濃淡で立体感）
    g.fillStyle(0x000000, 0.28); g.fillRect(bx+6, by+6, bw, bh);
    g.fillStyle(0x7a7a7a);       g.fillRect(bx, by, bw, bh);
    g.fillStyle(0x9e9e9e);       g.fillRect(bx, by, bw-8, bh-8);
    g.fillStyle(0x555555);       g.fillRect(bx, by, 5, bh);
    g.fillStyle(0x444444);       g.fillRect(bx, by+bh-5, bw, 5);
    // 石目地（モルタルライン）
    g.fillStyle(0x555555, 0.55);
    for (let r = 0; r < 8; r++) g.fillRect(bx, by+r*16, bw, 2);
    for (let c = 1; c < 5; c++) g.fillRect(bx+c*18, by, 2, bh);
    // 胸壁（城壁の凸凹）
    for (let i = 0; i < 5; i++) {
      if (i % 2 === 0) {
        g.fillStyle(0x9e9e9e); g.fillRect(bx+i*18, by-28, 16, 30);
        g.fillStyle(0x555555); g.fillRect(bx+i*18, by-28, 3,  30);
        g.fillStyle(0x444444); g.fillRect(bx+i*18, by-28, 16, 2);
      }
    }
    // 城門
    const gx = cx - 10;
    g.fillStyle(0x1a1a1a); g.fillRect(gx, by+bh-58, 20, 58);
    g.fillStyle(0x2a2a2a); g.fillRect(gx+2, by+bh-56, 16, 56);
    g.fillStyle(0x1a1a1a); g.fillEllipse(gx+10, by+bh-58, 20, 16);
    // 扉（木目）
    g.fillStyle(0x5D4037); g.fillRect(gx+2, by+bh-46, 7, 46);
    g.fillStyle(0x4E342E); g.fillRect(gx+2, by+bh-38, 7, 2);
    g.fillStyle(0x4E342E); g.fillRect(gx+2, by+bh-24, 7, 2);
    g.fillStyle(0x5D4037); g.fillRect(gx+11, by+bh-46, 7, 46);
    g.fillStyle(0x4E342E); g.fillRect(gx+11, by+bh-38, 7, 2);
    g.fillStyle(0x4E342E); g.fillRect(gx+11, by+bh-24, 7, 2);
    // 窓（黄色く光る）
    g.fillStyle(0xFFEB3B, 0.85);
    [[bx+9,by+18],[bx+bw-23,by+18],[bx+9,by+50],[bx+bw-23,by+50]]
      .forEach(([wx,wy]) => g.fillRect(wx, wy, 14, 14));
    g.fillStyle(0x000000, 0.2);
    [[bx+9,by+18],[bx+bw-23,by+18],[bx+9,by+50],[bx+bw-23,by+50]]
      .forEach(([wx,wy]) => g.fillRect(wx+3, wy, 2, 14));

    // 城の上のゴーストキャラ（王様）
    this._drawGhost(g, cx, by - 32, isPlayer ? 0x1E88E5 : 0xE53935, true);
  }

  // ── ゴースト共通描画 ─────────────────────────────────────
  // cx,cy = 足元座標、crownColor、isBig=城の王様か否か
  _drawGhost(g, cx, cy, crownColor, isBig) {
    const s  = isBig ? 1.45 : 1;  // 城の王様は1.45倍サイズ
    const bw = 28*s, bh = 30*s, bump = 9*s;

    // 影
    g.fillStyle(0x000000, 0.18); g.fillEllipse(cx, cy+2*s, bw+4, 8*s);
    // ゴースト本体
    g.fillStyle(0xFFFFFF, 0.95);
    g.fillEllipse(cx, cy-16*s, bw, bh);
    g.fillCircle(cx-bump, cy-4*s, bump);
    g.fillCircle(cx,       cy-4*s, bump);
    g.fillCircle(cx+bump,  cy-4*s, bump);
    // 目
    g.fillStyle(0x222222);
    g.fillCircle(cx-4*s, cy-19*s, 3*s);
    g.fillCircle(cx+4*s, cy-19*s, 3*s);

    // 王冠
    g.fillStyle(crownColor);
    g.fillRect(cx-9*s, cy-35*s, 18*s, 7*s);
    g.fillRect(cx-8*s, cy-43*s, 5*s,  9*s);
    g.fillRect(cx-2*s, cy-41*s, 4*s,  7*s);
    g.fillRect(cx+3*s, cy-43*s, 5*s,  9*s);
    g.fillStyle(0xFFD700); g.fillCircle(cx, cy-32*s, 3*s);

    // 旗竿+旗（大きい方は右、小さい方は左に持つ）
    const fp = isBig ? cx+13*s : cx-13*s;
    g.fillStyle(0x888888); g.fillRect(fp, cy-50*s, 2*s, 32*s);
    g.fillStyle(crownColor);
    if (isBig) {
      g.fillTriangle(fp+2*s,cy-50*s, fp+14*s,cy-43*s, fp+2*s,cy-36*s);
    } else {
      g.fillTriangle(fp,cy-50*s, fp-12*s,cy-43*s, fp,cy-36*s);
    }
  }

  _redrawBaseHP() {
    const g = this.hpGfx; g.clear();
    const py = GROUND_Y - 115;
    const draw = (bx, hp) => {
      const r = Math.max(0, hp/BASE_HP);
      g.fillStyle(0x222222); g.fillRect(bx-54, py, 108, 14);
      g.fillStyle(r>0.5?0x4CAF50:r>0.25?0xFFEB3B:0xF44336);
      g.fillRect(bx-54, py, Math.round(108*r), 14);
      g.lineStyle(1, 0xffffff, 0.3); g.strokeRect(bx-54, py, 108, 14);
    };
    draw(PLAYER_BASE_X, this.playerHP);
    draw(ENEMY_BASE_X,  this.enemyHP);
    this.pHPLabel?.setText(`HP ${this.playerHP}`);
    this.eHPLabel?.setText(`HP ${this.enemyHP}`);
  }

  // ── UI ───────────────────────────────────────────────────
  _createUI() {
    // トップバー
    const topG = this.add.graphics();
    topG.fillStyle(0x000000, 0.7); topG.fillRect(0, 0, GW, 36);

    this.levelBadge = this.add.text(12, 8, `Lv: ${this.progress.currentLabel}`, {
      fontSize:'13px', fill:'#FFD700', fontFamily:'Arial',
    });
    this.scoreText = this.add.text(GW/2, 8, 'Score: 0', {
      fontSize:'15px', fill:'#fff', fontFamily:'Arial',
    }).setOrigin(0.5, 0);
    this.waveText = this.add.text(GW-12, 8, 'Wave 1', {
      fontSize:'13px', fill:'#FF9800', fontFamily:'Arial',
    }).setOrigin(1, 0);

    this.pHPLabel = this.add.text(PLAYER_BASE_X, GROUND_Y-128, 'HP 100', {
      fontSize:'11px', fill:'#fff', fontFamily:'Arial',
    }).setOrigin(0.5);
    this.eHPLabel = this.add.text(ENEMY_BASE_X, GROUND_Y-128, 'HP 100', {
      fontSize:'11px', fill:'#fff', fontFamily:'Arial',
    }).setOrigin(0.5);

    const P = GH - 140;
    const WY = 185;  // 問題パネル中心Y

    // ── 問題表示パネル（中央オーバーレイ）──────────────────
    const wpBg = this.add.graphics();
    wpBg.fillStyle(0x000000, 0.52);
    wpBg.fillRoundedRect(GW/2 - 340, WY - 68, 680, 130, 10);
    wpBg.lineStyle(1, 0x4488cc, 0.4);
    wpBg.strokeRoundedRect(GW/2 - 340, WY - 68, 680, 130, 10);
    this.wordPanel = wpBg;

    // 文章モード例文
    this.sentenceText = this.add.text(GW/2, WY - 62, '', {
      fontSize:'14px', fill:'#88ddff', fontFamily:'"Courier New", monospace',
      align:'center', wordWrap:{ width: 640 },
    }).setOrigin(0.5, 0);

    // 単語モード 日本語
    this.wordJaText = this.add.text(GW/2, WY - 58, '', {
      fontSize:'28px', fill:'#FFD700', fontFamily:'Arial',
      stroke:'#000', strokeThickness:3,
    }).setOrigin(0.5, 0);
    this.phoneticText = this.add.text(GW/2, WY - 16, '', {
      fontSize:'13px', fill:'#88aacc', fontFamily:'Arial',
    }).setOrigin(0.5, 0);

    // 日本語モード 英語表示
    this.engWordText = this.add.text(GW/2, WY - 62, '', {
      fontSize:'34px', fill:'#00E5FF', fontFamily:'"Courier New", monospace',
      stroke:'#000', strokeThickness:4,
    }).setOrigin(0.5, 0);
    this.engHintText = this.add.text(GW/2, WY - 14, '', {
      fontSize:'13px', fill:'#668899', fontFamily:'Arial',
    }).setOrigin(0.5, 0);

    // 答え表示
    this.answerRevealText = this.add.text(GW/2, WY + 12, '', {
      fontSize:'17px', fill:'#ffaa00', fontFamily:'"Courier New", monospace',
      stroke:'#000', strokeThickness:3,
    }).setOrigin(0.5, 0);

    // 兵士タイプ選択UI（左）
    this.soldierIcons = [];
    for (let i = 0; i < 3; i++) {
      const sx = 60 + i * 56;
      const bg = this.add.rectangle(sx, P + 22, 48, 38, SOLDIER[i].dark)
        .setStrokeStyle(2, 0xffffff, 0.2);
      const ic = this.add.text(sx, P + 14, SOLDIER[i].icon, {
        fontSize:'14px', fontFamily:'Arial',
      }).setOrigin(0.5);
      const nm = this.add.text(sx, P + 30, SOLDIER[i].name, {
        fontSize:'10px', fill:'#ccc', fontFamily:'Arial',
      }).setOrigin(0.5);
      this.soldierIcons.push({ bg, ic, nm });
    }
    this.add.text(100, P + 50, '[Shift: 切替]', {
      fontSize:'10px', fill:'#556', fontFamily:'Arial',
    }).setOrigin(0.5);

    // 入力欄（英語モード用）
    this.inputBg = this.add.rectangle(GW/2, GH - 36, 340, 38, 0x050d14)
      .setStrokeStyle(2, 0x4CAF50);
    this.inputText = this.add.text(GW/2, GH - 36, '', {
      fontSize:'22px', fill:'#fff', fontFamily:'"Courier New", monospace',
    }).setOrigin(0.5);
    this.cursorBlink = this.add.text(0, GH - 36, '|', {
      fontSize:'22px', fill:'#4CAF50', fontFamily:'monospace',
    }).setOrigin(0, 0.5);
    this.time.addEvent({
      delay:500, loop:true,
      callback:() => { if (this.cursorBlink) this.cursorBlink.setVisible(!this.cursorBlink.visible); },
    });

    // ヒントラベル
    this.hintLabel = this.add.text(GW/2 + 186, GH - 36, '', {
      fontSize:'11px', fill:'#446', fontFamily:'Arial',
    }).setOrigin(0, 0.5);
    this.hintLabel.setVisible(false);

    // ギブアップラベル
    this.add.text(GW/2 - 186, GH - 36, '[G: ギブアップ]', {
      fontSize:'11px', fill:'#664444', fontFamily:'Arial',
    }).setOrigin(1, 0.5);

    // フィードバック
    this.add.rectangle(GW/2 - 186, GH - 36, 110, 18, 0x0d0d1a)
      .setOrigin(1, 0.5);
    this.add.text(GW/2 - 186, GH - 36, '[Esc: ギブアップ]', {
      fontSize:'11px', fill:'#664444', fontFamily:'Arial',
    }).setOrigin(1, 0.5);

    this.feedbackText = this.add.text(GW/2, GH - 80, '', {
      fontSize:'17px', fill:'#4CAF50', fontFamily:'Arial', stroke:'#000', strokeThickness:3,
    }).setOrigin(0.5);
    this.comboText = this.add.text(GW - 14, GH - 140, '', {
      fontSize:'15px', fill:'#FF6B35', fontFamily:'Arial', stroke:'#000', strokeThickness:3,
    }).setOrigin(1, 0);

    // レベルインジケーター
    this.levelIndicator = this.add.text(GW/2, GROUND_Y + 6, '', {
      fontSize:'11px', fill:'#aaa', fontFamily:'Arial',
    }).setOrigin(0.5, 0);

    this._updateSoldierUI();
    this._updateLevelIndicator();

    // 日本語モードの場合は英語入力UIを非表示に
    if (this.mode === 'japanese') {
      this.inputBg.setVisible(false);
      this.inputText.setVisible(false);
      this.cursorBlink.setVisible(false);
      this.hintLabel.setVisible(false);
    }
  }

  _updateSoldierUI() {
    if (!this.soldierIcons) return;
    for (let i = 0; i < 3; i++) {
      const sel = i === this.soldierType;
      this.soldierIcons[i].bg.setStrokeStyle(sel ? 3 : 1, sel ? 0xFFD700 : 0xffffff, sel ? 1 : 0.2);
      this.soldierIcons[i].bg.setFillStyle(sel ? SOLDIER[i].color : SOLDIER[i].dark);
      this.soldierIcons[i].nm.setFill(sel ? '#FFD700' : '#ccc');
    }
  }

  _updateLevelIndicator() {
    const idx = this.progress.levelIdx;
    const labels = LEVEL_LABELS.map((l, i) => i === idx ? `[${l}]` : l);
    this.levelIndicator?.setText(labels.join(' > '));
    this.levelBadge?.setText(`Lv: ${this.progress.currentLabel}`);
  }

  _renderWordPrompt() {
    if (!this.currentWord) return;
    const w = this.currentWord;
    const posStr = w.pos ? `【${w.pos}】` : '';

    this.sentenceText.setText('');
    this.wordJaText.setText('');
    this.phoneticText.setText('');
    this.engWordText.setText('');
    this.engHintText.setText('');
    this.answerRevealText.setText('');

    if (this.mode === 'sentence' && w.example) {
      this.sentenceText.setText(`"${w.example}"\n🇯🇵 ${w.def_ja}  ${posStr}  ${w.phonetic||''}`);
    } else if (this.mode === 'japanese') {
      this.engWordText.setText(w.word);
      this.engHintText.setText(`${w.phonetic||''}　${posStr}`);
    } else {
      this.wordJaText.setText(`${w.def_ja}　${posStr}`);
      this.phoneticText.setText(w.phonetic || '');
    }
  }

  // ── キーバインド（英語モード） ────────────────────────────
  _bindKeys() {
    this.input.keyboard.on('keydown', (e) => {
      if (this.gameOver) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        this._endGame(false);
        return;
      }
      if (this.showingAnswer) {
        if (e.key !== 'Tab') { e.preventDefault(); this._nextWord(); }
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
      } else if (e.key === 'Shift') {
        this._cycleSoldierType();
      } else if (e.key === 'Backspace') {
        this.typedText = this.typedText.slice(0, -1);
        this._updateInputDisplay();
      } else if (e.key === 'Enter') {
        this._submitAnswer();
      } else if (e.key.length === 1 && /[a-zA-Z\-]/.test(e.key)) {
        this._typeEnglishChar(e.key.toLowerCase());
      }
    });
  }

  _typeEnglishChar(ch) {
    if (!this.currentWord) return;
    const target = this.currentWord.word.toLowerCase();
    const expected = target[this.typedText.length];
    if (ch !== expected) {
      this.wrongUsed = true;
      this.answerRevealText?.setText(target).setFill('#777');
      this.feedbackText?.setText('正しい文字を入力してください').setFill('#ffaa00');
      this.inputBg?.setStrokeStyle(2, 0xF44336);
      return;
    }

    this.typedText += ch;
    this.feedbackText?.setText('');
    this._updateInputDisplay();
    if (this.typedText.length >= target.length) this._submitAnswer();
  }

  _cycleSoldierType() {
    this.soldierType = (this.soldierType + 1) % 3;
    this._updateSoldierUI();
    // 切替フラッシュ
    const s = SOLDIER[this.soldierType];
    const flash = this.add.text(GW/2, GH/2 - 40,
      `${s.icon} ${s.name}`, {
        fontSize:'32px', fill:`#${s.color.toString(16).padStart(6,'0')}`,
        fontFamily:'Arial', stroke:'#000', strokeThickness:6,
      }).setOrigin(0.5).setAlpha(0);
    this.tweens.add({ targets:flash, alpha:1, y:GH/2-70,
      duration:300, yoyo:true, hold:400, onComplete:()=>flash.destroy() });
  }

  // ── 日本語モード HTML入力 ────────────────────────────────
  _setupJaInput() {
    const el = document.getElementById('ja-input');
    if (!el) return;

    const rect = this.game.canvas.getBoundingClientRect();
    const sx = rect.width / GW, sy = rect.height / GH;

    el.style.display    = 'block';
    el.style.left       = (rect.left + (GW/2 - 170) * sx) + 'px';
    el.style.top        = (rect.top  + (GH - 54)    * sy) + 'px';
    el.style.width      = (340 * sx) + 'px';
    el.style.height     = (38  * sy) + 'px';
    el.style.fontSize   = Math.round(22 * sy) + 'px';
    el.value = '';

    this._jaInput = (e) => {
      if (this.showingAnswer) { return; }
      const val = el.value;
      // IMEの変換中(composing)は更新のみ
      this.typedText = val;
      this._updateJaDisplay(val);
    };
    this._jaKey = (e) => {
      if (e.key === 'Shift') { this._cycleSoldierType(); return; }
      if (e.key === 'Escape') {
        e.preventDefault();
        this._endGame(false);
        return;
      }
      if (this.showingAnswer) {
        if (e.key !== 'Tab' && e.key !== 'Shift') {
          e.preventDefault();
          el.value = '';
          this._nextWord();
        }
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
      } else if (e.key === 'Enter') {
        e.preventDefault(); this._submitAnswer();
      }
    };

    el.addEventListener('input',   this._jaInput);
    el.addEventListener('keydown', this._jaKey);
    el.focus();
  }

  _updateJaDisplay(text) {
    // 日本語モードは HTML input が表示を担当するため Phaser 側は更新しない
    this.typedText = text || '';
  }

  _cleanupJaInput() {
    const el = document.getElementById('ja-input');
    if (!el) return;
    el.style.display = 'none';
    if (this._jaInput) { el.removeEventListener('input',   this._jaInput); this._jaInput = null; }
    if (this._jaKey)   { el.removeEventListener('keydown', this._jaKey);   this._jaKey   = null; }
  }

  _revealAnswer(reason) {
    if (!this.currentWord) return;
    const w = this.currentWord;
    this.showingAnswer = true;

    const isHint = reason === 'hint';
    let display = '';
    if (this.mode === 'japanese') {
      display = `→ ${w.def_ja}`;
    } else {
      display = `→ ${w.word}`;
      if (this.mode === 'sentence' && w.example_full) display += `\n"${w.example_full}"`;
    }

    this.answerRevealText.setText(display).setFill(isHint ? '#ffaa00' : '#ff6666');
    this.feedbackText.setText(isHint ? '答えを表示（苦手登録）' : '✗  不正解（苦手登録）')
      .setFill(isHint ? '#ffaa00' : '#F44336');
    this.hintLabel?.setText('[任意キーで次へ]').setFill('#aaa');

    if (this.mode === 'japanese') {
      const el = document.getElementById('ja-input');
      if (el) { el.value = w.def_ja; el.readOnly = true; el.style.borderColor = isHint ? '#ffaa00' : '#ff6666'; el.style.color = isHint ? '#ffaa00' : '#ff8888'; }
      this.inputText?.setVisible(false);
    } else {
      this.inputText?.setText(w.word).setFill('#888');
      this.cursorBlink?.setVisible(false);
    }

    const change = this.progress.record(w.word, false);
    this._handleLevelChange(change);
  }

  // ── 回答 ─────────────────────────────────────────────────
  _submitAnswer() {
    if (!this.currentWord || this.showingAnswer) return;
    const target = this.currentWord.word.toLowerCase();

    if (this.mode === 'japanese') {
      const inp = (this.typedText || '').trim();
      if (!inp) return;
      if (this._matchJapanese(inp, this.currentWord.def_ja)) {
        this._onCorrect();
      } else {
        this.wrongUsed = true;
        this._revealAnswer('wrong');
      }
    } else {
      if (this.typedText === target) {
        this._onCorrect();
      } else if (this.typedText.length > 0) {
        this.wrongUsed = true;
        this._revealAnswer('wrong');
      }
    }
  }

  _matchJapanese(input, defJa) {
    const norm = s => s.trim().replace(/\s+/g,'').replace(/[　]/g,'');
    const inp = norm(input);
    // 「、」「・」「/」「（」で区切られた各候補と比較
    const parts = defJa.split(/[、・\/（(]/).map(p => norm(p.replace(/[）)].*/,'')));
    return parts.some(p => p && inp === p);
  }

  _onCorrect() {
    const mastered = !this.hintUsed && !this.wrongUsed;
    this.combo = mastered ? this.combo + 1 : 0;
    this.score += 10 + (mastered ? Math.floor(this.combo/3)*5 : 0);
    this.scoreText?.setText(`Score: ${this.score}`);

    this.feedbackText?.setText('✓  正解！').setFill('#4CAF50');
    this.time.delayedCall(500, () => this.feedbackText?.setText(''));
    if (this.combo >= 3) this.comboText?.setText(`🔥 ${this.combo} COMBO`);
    else this.comboText?.setText('');

    this.cameras.main.flash(80, 50, 255, 80, false);
    this._spawnAlly();

    const change = this.progress.record(this.currentWord.word, mastered);
    this._handleLevelChange(change);
    this._nextWord();
  }

  _handleLevelChange(change) {
    if (!change) return;
    const isUp = change === 'up';
    const msg = isUp ? `⬆ LEVEL UP!\n${this.progress.currentLabel}` : `⬇ レベル調整\n${this.progress.currentLabel}`;
    const banner = this.add.text(GW/2, GH/2, msg, {
      fontSize:'38px', fill: isUp ? '#FFD700' : '#88aaff',
      fontFamily:'Arial', stroke:'#000', strokeThickness:7, align:'center',
    }).setOrigin(0.5).setAlpha(0);
    this.tweens.add({ targets:banner, alpha:1, y:GH/2-30,
      duration:400, yoyo:true, hold:900, onComplete:()=>banner.destroy() });
    this._updateLevelIndicator();
    this._buildWordPool(); this.wordIdx = 0;
  }

  _updateInputDisplay() {
    if (!this.currentWord) return;
    const target = this.currentWord.word.toLowerCase();
    const typed  = this.typedText;
    const ok = target.startsWith(typed);
    this.inputText?.setText(typed).setFill(ok ? '#ffffff' : '#ff4444');
    this.inputBg?.setStrokeStyle(2, ok ? 0x4CAF50 : 0xF44336);
    const tw = this.inputText?.width || 0;
    this.cursorBlink?.setPosition(GW/2 + tw/2 + 2, GH-36);
  }

  // ── キャラクター ─────────────────────────────────────────
  _spawnAlly()  { this.allies.push(this._createChar(PLAYER_BASE_X+55, true,  this.soldierType)); }
  _spawnEnemy() {
    if (this.gameOver) return;
    const type = Math.floor(Math.random() * 3);
    this.enemies.push(this._createChar(ENEMY_BASE_X-55, false, type));
  }

  _createChar(x, isAlly, type) {
    const y = GROUND_Y + 20;
    const g = this.add.graphics();
    this._drawChar(g, type, isAlly);
    g.setPosition(x, y).setScale(0.1);
    this.tweens.add({ targets:g, scale:1, duration:180, ease:'Back.Out' });
    return { g, x, y, hp:SOLDIER[type].hp, maxHp:SOLDIER[type].hp, isAlly, type, lastAtk:0, dead:false };
  }

  _drawChar(g, type, isAlly) {
    // 王冠色: 青=剣士 / 緑=弓兵 / 橙=盾兵
    const CROWN_C = [0x1E88E5, 0x43A047, 0xFB8C00];
    const cc  = CROWN_C[type];
    const fc  = isAlly ? 0x1E88E5 : 0xE53935;  // 旗: 自軍=青 敵軍=赤
    const dir = isAlly ? 1 : -1;

    // 影
    g.fillStyle(0x000000, 0.18); g.fillEllipse(0, 2, 26, 8);

    // ゴースト本体（白）
    g.fillStyle(0xFFFFFF, 0.95);
    g.fillEllipse(0, -16, 28, 30);
    // 裾（ウェーブ3つ）
    g.fillCircle(-9, -4, 9);
    g.fillCircle( 0, -4, 9);
    g.fillCircle( 9, -4, 9);

    // 目（進行方向を向く）
    g.fillStyle(0x222222);
    g.fillCircle(dir*4,  -19, 3);
    g.fillCircle(dir*-2, -19, 3);

    // 王冠
    g.fillStyle(cc);
    g.fillRect(-9, -35, 18, 7);   // バンド
    g.fillRect(-8, -43, 5,  9);   // 左スパイク
    g.fillRect(-2, -41, 4,  7);   // 中スパイク
    g.fillRect( 3, -43, 5,  9);   // 右スパイク
    g.fillStyle(0xFFD700); g.fillCircle(0, -32, 2.5);  // 宝石

    // 旗（背面側）
    const fpx = dir * -13;
    g.fillStyle(0x888888); g.fillRect(fpx-1, -38, 2, 20);
    g.fillStyle(fc);
    if (isAlly) { g.fillTriangle(fpx-1,-38, fpx-12,-32, fpx-1,-26); }
    else         { g.fillTriangle(fpx+1,-38, fpx+12,-32, fpx+1,-26); }

    // 武器・小道具（前面側）
    if (type === 0) {
      // 剣士: ミニ剣
      const sx = isAlly ? 12 : -15;
      g.fillStyle(0xDDDDDD); g.fillRect(sx, -30, 3, 20);
      g.fillStyle(0xFFEB3B); g.fillRect(sx-4, -14, 11, 3);
      g.fillStyle(0x8B6914); g.fillRect(sx, -11, 3,  7);
    } else if (type === 1) {
      // 弓兵: ミニ弓 + 矢
      g.lineStyle(2, 0x8B4513, 1);
      g.beginPath();
      if (isAlly) { g.arc(14, -18, 9, -Math.PI/2, Math.PI/2, false); }
      else        { g.arc(-14, -18, 9, Math.PI/2, 3*Math.PI/2, false); }
      g.strokePath();
      g.fillStyle(0x8B4513);
      if (isAlly) { g.fillRect(5, -19, 10, 2); }
      else         { g.fillRect(-15, -19, 10, 2); }
      g.fillStyle(0xCCCCCC);
      if (isAlly) { g.fillTriangle(15,-21, 20,-18, 15,-15); }
      else         { g.fillTriangle(-15,-21, -20,-18, -15,-15); }
    } else {
      // 盾兵: ミニ盾（前面、王冠と同色）
      const shx = isAlly ? -20 : 6;
      g.fillStyle(cc); g.fillEllipse(shx+6, -18, 16, 22);
      g.fillStyle(0x333333, 0.5); g.fillEllipse(shx+6, -18, 11, 16);
      g.fillStyle(0xFFD700); g.fillCircle(shx+6, -18, 3);
    }
  }

  _updateChar(char, delta, opponents) {
    if (char.dead) return;
    const now  = this.time.now;
    const dir  = char.isAlly ? 1 : -1;
    const st   = SOLDIER[char.type];

    let nearest = null, nearDist = Infinity;
    for (const opp of opponents) {
      if (opp.dead) continue;
      const d = Math.abs(char.x - opp.x);
      if (d < nearDist) { nearDist = d; nearest = opp; }
    }

    if (nearest && nearDist <= st.range) {
      if (now - char.lastAtk >= ATK_COOLDOWN) {
        char.lastAtk = now;
        const mult = TYPE_ADV[char.type][nearest.type];
        const dmg  = Math.round(st.atk * mult);
        nearest.hp -= dmg;
        this.tweens.add({ targets:nearest.g, alpha:0.2, yoyo:true, duration:80 });
        // 相性表示
        if (mult > 1) {
          const eff = this.add.text(nearest.g.x, nearest.g.y - 40, `◎ ${dmg}`, {
            fontSize:'12px', fill:'#FFD700', fontFamily:'Arial', stroke:'#000', strokeThickness:3,
          }).setOrigin(0.5);
          this.tweens.add({ targets:eff, y:eff.y-20, alpha:0, duration:600, onComplete:()=>eff.destroy() });
        }
        if (nearest.hp <= 0) this._killChar(nearest);
      }
      const lean = dir * 3 * Math.sin(now/120);
      char.g.setPosition(char.x+lean, char.y + Math.sin(now/200));
    } else {
      char.x += dir * st.speed * (delta/1000);
      char.g.setPosition(char.x, char.y + Math.sin(now/160 + char.x*0.05)*2);

      if (char.isAlly && char.x >= ENEMY_BASE_X - 55) {
        this.enemyHP = Math.max(0, this.enemyHP - 15);
        this._redrawBaseHP();
        this.cameras.main.flash(200, 255, 50, 50, false);
        this._killChar(char);
      } else if (!char.isAlly && char.x <= PLAYER_BASE_X + 55) {
        this.playerHP = Math.max(0, this.playerHP - 15);
        this._redrawBaseHP();
        this.cameras.main.shake(200, 0.006);
        this._killChar(char);
      }
    }
  }

  _killChar(char) {
    if (char.dead) return;
    char.dead = true;
    this.tweens.add({
      targets:char.g, alpha:0, scaleX:1.8, scaleY:0, y:char.g.y+15,
      duration:250, onComplete:() => char.g.destroy(),
    });
  }

  _drawCharHP() {
    const g = this.charHPGfx; g.clear();
    for (const ch of [...this.allies, ...this.enemies]) {
      if (ch.dead) continue;
      const r = Math.max(0, ch.hp/ch.maxHp);
      g.fillStyle(0x222222); g.fillRect(ch.x-13, ch.y-50, 26, 4);
      g.fillStyle(r>0.5?0x4CAF50:r>0.25?0xFFEB3B:0xF44336);
      g.fillRect(ch.x-13, ch.y-50, Math.round(26*r), 4);
    }
  }

  // ── Update loop ──────────────────────────────────────────
  update(_, delta) {
    if (this.gameOver) return;

    this.waveElapsed += delta;
    if (this.waveElapsed >= 22000) {
      this.waveElapsed = 0;
      this.wave++;
      this.waveText?.setText(`Wave ${this.wave}`);
      this.enemyInterval = Math.max(1400, this.enemyInterval - 400);
      this.enemyTimer.reset({
        delay:this.enemyInterval, callback:this._spawnEnemy, callbackScope:this, loop:true,
      });
      const wb = this.add.text(GW/2, GH/2-60, `⚠ Wave ${this.wave}`, {
        fontSize:'34px', fill:'#FF9800', fontFamily:'Arial', stroke:'#000', strokeThickness:5,
      }).setOrigin(0.5).setAlpha(0);
      this.tweens.add({ targets:wb, alpha:1, y:GH/2-90, duration:400,
        yoyo:true, hold:600, onComplete:()=>wb.destroy() });
    }

    for (let i = this.allies.length-1; i >= 0; i--) {
      if (this.allies[i].dead) { this.allies.splice(i,1); continue; }
      this._updateChar(this.allies[i], delta, this.enemies);
    }
    for (let i = this.enemies.length-1; i >= 0; i--) {
      if (this.enemies[i].dead) { this.enemies.splice(i,1); continue; }
      this._updateChar(this.enemies[i], delta, this.allies);
    }

    this._drawCharHP();

    if      (this.playerHP <= 0) this._endGame(false);
    else if (this.enemyHP  <= 0) this._endGame(true);
  }

  _endGame(won) {
    if (this.gameOver) return;
    this.gameOver = true;
    this.enemyTimer?.remove(false);
    this._cleanupJaInput();
    this.time.delayedCall(700, () => {
      this.scene.start('ResultScene', {
        won,
        score: this.score,
        wave: this.wave,
        mode: this.mode,
        progress: this.progress,
      });
    });
  }

  _showResultOverlay(won) {
    const prog = this.progress;
    const rank = this.score>=200?'S':this.score>=120?'A':this.score>=70?'B':'C';
    const rCol = {S:'#FFD700', A:'#4CAF50', B:'#2196F3', C:'#aaa'}[rank];

    const ov = this.add.graphics();
    ov.fillStyle(0x000818, 0.88);
    ov.fillRect(0, 0, GW, GH);

    this.add.text(GW/2, 105, won ? '🏆  VICTORY !' : '💀  DEFEAT ...', {
      fontSize:'52px', fill: won ? '#FFD700' : '#FF4444',
      fontFamily:'Arial', stroke:'#000', strokeThickness:8,
    }).setOrigin(0.5);

    this.add.text(GW/2, 205, `RANK  ${rank}`, {
      fontSize:'34px', fill: rCol,
      fontFamily:'Arial', stroke:'#000', strokeThickness:6,
    }).setOrigin(0.5);

    this.add.text(GW/2, 288, [
      `スコア: ${this.score}　  到達Wave: ${this.wave}`,
      `現在のレベル: ${prog.currentLabel}  (正解率: ${prog.correctRate}%)`,
      `苦手単語: ${Object.keys(prog.weakWords).length}語  総回答: ${prog.totalAnswered}語`,
    ].join('\n'), {
      fontSize:'16px', fill:'#fff', fontFamily:'Arial',
      align:'center', lineSpacing:10,
    }).setOrigin(0.5);

    const weakList = Object.entries(prog.weakWords).sort((a,b)=>b[1]-a[1]).slice(0,5);
    if (weakList.length) {
      this.add.text(GW/2, 358, '苦手単語 Top5: ' + weakList.map(([w,c])=>`${w}(${c})`).join('  '), {
        fontSize:'12px', fill:'#ff9966', fontFamily:'Arial',
      }).setOrigin(0.5);
    }

    const BW = 240, BH = 54, BY = 425;
    const bg1 = this.add.rectangle(GW/2 - 145, BY, BW, BH, 0x2E7D32)
      .setStrokeStyle(2, 0xffffff, 0.4);
    this.add.text(GW/2 - 145, BY, '🔄  もう一度  [R]', {
      fontSize:'17px', fill:'#fff', fontFamily:'Arial',
    }).setOrigin(0.5);
    mkZoneBtn(this, GW/2 - 145, BY, BW, BH,
      () => bg1.setAlpha(0.7),
      () => bg1.setAlpha(1),
      () => this.scene.restart({ mode: this.mode, progress: this.progress })
    );

    const bg2 = this.add.rectangle(GW/2 + 145, BY, BW, BH, 0x1565C0)
      .setStrokeStyle(2, 0xffffff, 0.4);
    this.add.text(GW/2 + 145, BY, '🏠  メニューへ  [E]', {
      fontSize:'17px', fill:'#fff', fontFamily:'Arial',
    }).setOrigin(0.5);
    mkZoneBtn(this, GW/2 + 145, BY, BW, BH,
      () => bg2.setAlpha(0.7),
      () => bg2.setAlpha(1),
      () => this.scene.start('ModeScene')
    );

    this.input.keyboard.on('keydown', (e) => {
      if (e.key === 'r' || e.key === 'R') this.scene.restart({ mode: this.mode, progress: this.progress });
      if (e.key === 'e' || e.key === 'E') this.scene.start('ModeScene');
    });
  }
}

// ============================================================
//  ResultScene
// ============================================================
class ResultScene extends Phaser.Scene {
  constructor() { super('ResultScene'); }

  init(data) {
    this.won      = data.won;
    this.score    = data.score;
    this.wave     = data.wave;
    this.mode     = data.mode;
    this.progress = data.progress || new UserProgress();
  }

  _createHtmlButton(x, y, w, h, label, onClick, onOver, onOut) {
    const rect = this.game.canvas.getBoundingClientRect();
    const sx = rect.width / GW;
    const sy = rect.height / GH;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('aria-label', label);
    Object.assign(btn.style, {
      position: 'fixed',
      left: `${rect.left + (x - w / 2) * sx}px`,
      top: `${rect.top + (y - h / 2) * sy}px`,
      width: `${w * sx}px`,
      height: `${h * sy}px`,
      padding: '0',
      margin: '0',
      border: '0',
      background: 'transparent',
      cursor: 'pointer',
      zIndex: '150',
    });
    btn.addEventListener('mouseenter', onOver);
    btn.addEventListener('mouseleave', onOut);
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    });
    document.body.appendChild(btn);
    this._htmlButtons.push(btn);
  }

  _cleanupHtmlButtons() {
    for (const btn of this._htmlButtons || []) btn.remove();
    this._htmlButtons = [];
  }

  create() {
    this._htmlButtons = [];
    this.events.once('shutdown', this._cleanupHtmlButtons, this);

    const g = this.add.graphics();
    g.fillGradientStyle(0x0d0d2e, 0x0d0d2e, 0x1a1a4e, 0x1a1a4e, 1);
    g.fillRect(0, 0, GW, GH);
    for (let i = 0; i < 80; i++) {
      g.fillStyle(0xffffff, Math.random()*0.5+0.1);
      g.fillCircle(Math.random()*GW, Math.random()*GH, Math.random()*1.5+0.3);
    }

    this.add.text(GW/2, 105, this.won ? '🏆  VICTORY !' : '💀  DEFEAT ...', {
      fontSize:'52px', fill:this.won?'#FFD700':'#FF4444',
      fontFamily:'Arial', stroke:'#000', strokeThickness:8,
    }).setOrigin(0.5);

    const prog = this.progress;
    const rank = this.score>=200?'S':this.score>=120?'A':this.score>=70?'B':'C';
    const rCol = {S:'#FFD700',A:'#4CAF50',B:'#2196F3',C:'#aaa'}[rank];

    this.add.text(GW/2, 205, `RANK  ${rank}`, {
      fontSize:'34px', fill:rCol, fontFamily:'Arial', stroke:'#000', strokeThickness:6,
    }).setOrigin(0.5);

    this.add.text(GW/2, 288, [
      `スコア: ${this.score}　  到達Wave: ${this.wave}`,
      `現在のレベル: ${prog.currentLabel}  (正解率: ${prog.correctRate}%)`,
      `苦手単語: ${Object.keys(prog.weakWords).length}語  総回答: ${prog.totalAnswered}語`,
    ].join('\n'), {
      fontSize:'16px', fill:'#fff', fontFamily:'Arial',
      align:'center', lineSpacing:10,
    }).setOrigin(0.5);

    const weakList = Object.entries(prog.weakWords).sort((a,b)=>b[1]-a[1]).slice(0,5);
    if (weakList.length) {
      this.add.text(GW/2, 358, '苦手単語 Top5: ' + weakList.map(([w,c])=>`${w}(${c})`).join('  '), {
        fontSize:'12px', fill:'#ff9966', fontFamily:'Arial',
      }).setOrigin(0.5);
    }

    // ── ボタン ──────────────────────────────────────────────
    const BW = 240, BH = 54, BY = 425;

    const bg1 = this.add.rectangle(GW/2 - 145, BY, BW, BH, 0x2E7D32)
      .setStrokeStyle(2, 0xffffff, 0.4);
    this.add.text(GW/2 - 145, BY, '🔄  もう一度  [R]', {
      fontSize:'17px', fill:'#fff', fontFamily:'Arial',
    }).setOrigin(0.5);
    this._createHtmlButton(GW/2 - 145, BY, BW, BH, 'もう一度',
      () => {
        this._cleanupHtmlButtons();
        sessionStorage.setItem(AUTO_START_KEY, this.mode || 'word');
        window.location.reload();
      },
      () => bg1.setAlpha(0.7),
      () => bg1.setAlpha(1)
    );

    const bg2 = this.add.rectangle(GW/2 + 145, BY, BW, BH, 0x1565C0)
      .setStrokeStyle(2, 0xffffff, 0.4);
    this.add.text(GW/2 + 145, BY, '🏠  メニューへ  [E]', {
      fontSize:'17px', fill:'#fff', fontFamily:'Arial',
    }).setOrigin(0.5);
    this._createHtmlButton(GW/2 + 145, BY, BW, BH, 'メニューへ',
      () => {
        this._cleanupHtmlButtons();
        sessionStorage.removeItem(AUTO_START_KEY);
        window.location.reload();
      },
      () => bg2.setAlpha(0.7),
      () => bg2.setAlpha(1)
    );

    this.input.keyboard.on('keydown', (e) => {
      if (e.key === 'r' || e.key === 'R') {
        this._cleanupHtmlButtons();
        sessionStorage.setItem(AUTO_START_KEY, this.mode || 'word');
        window.location.reload();
      }
      if (e.key === 'e' || e.key === 'E') {
        this._cleanupHtmlButtons();
        sessionStorage.removeItem(AUTO_START_KEY);
        window.location.reload();
      }
    });
  }
}

// ============================================================
//  Phaser 起動
// ============================================================
window.addEventListener('load', () => {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    width: GW, height: GH,
    backgroundColor: '#0d0d1a',
    scene: [ModeScene, HowToPlayScene, GameScene, ResultScene],
    parent: document.body,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
  });
  window.TypingWarsGame = game;

  const autoMode = sessionStorage.getItem(AUTO_START_KEY);
  if (autoMode) {
    sessionStorage.removeItem(AUTO_START_KEY);
    window.setTimeout(() => {
      game.scene.stop('ModeScene');
      game.scene.start('GameScene', {
        mode: autoMode,
        progress: new UserProgress(),
      });
    }, 0);
  }
});
