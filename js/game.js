// ============================================================
//  英単語タイピングディフェンス  v2
// ============================================================
const GW = 960, GH = 560, GROUND_Y = 380;
const PLAYER_BASE_X = 75, ENEMY_BASE_X = 885;
const BASE_HP = 100;
const CHAR_SPEED_ALLY = 65, CHAR_SPEED_ENEMY = 50;
const CHAR_HP = 35, CHAR_ATK = 10, ATK_RANGE = 42, ATK_COOLDOWN = 1100;

const LEVELS      = ['eiken5','eiken4','eiken3','pre_eiken2','eiken2','pre_eiken1','eiken1'];
const LEVEL_LABELS = ['英検５級','英検４級','英検３級','英検準２級','英検２級','英検準１級','英検１級'];

// ============================================================
//  UserProgress  ─  localStorage 永続
// ============================================================
class UserProgress {
  static KEY = 'TypingDefense_v2';

  constructor() {
    const saved = JSON.parse(localStorage.getItem(UserProgress.KEY) || 'null');
    this.levelIdx      = saved?.levelIdx ?? 0;
    this.weakWords     = saved?.weakWords ?? {};   // word -> miss count
    this.totalAnswered = saved?.totalAnswered ?? 0;
    this.totalCorrect  = saved?.totalCorrect  ?? 0;
    this.recentHistory = saved?.recentHistory ?? []; // true/false, last 20
  }

  save() {
    localStorage.setItem(UserProgress.KEY, JSON.stringify({
      levelIdx: this.levelIdx,
      weakWords: this.weakWords,
      totalAnswered: this.totalAnswered,
      totalCorrect: this.totalCorrect,
      recentHistory: this.recentHistory.slice(-20),
    }));
  }

  // 正解(ヒントなし1発) → mastered=true, それ以外 false
  record(word, mastered) {
    this.totalAnswered++;
    if (mastered) this.totalCorrect++;

    this.recentHistory.push(mastered);
    if (this.recentHistory.length > 20) this.recentHistory.shift();

    if (!mastered) {
      this.weakWords[word] = (this.weakWords[word] || 0) + 1;
    } else {
      // 連続正解で弱語リストの重みを下げる
      if (this.weakWords[word]) {
        this.weakWords[word] = Math.max(0, this.weakWords[word] - 1);
        if (this.weakWords[word] === 0) delete this.weakWords[word];
      }
    }

    this.save();
    return this._adjustLevel(); // levelUP/DOWN/null
  }

  _adjustLevel() {
    if (this.recentHistory.length < 10) return null;
    const recent = this.recentHistory.slice(-10);
    const rate = recent.filter(Boolean).length / 10;
    if (rate >= 0.80 && this.levelIdx < LEVELS.length - 1) {
      this.levelIdx++;
      this.recentHistory = [];
      this.save();
      return 'up';
    }
    if (rate <= 0.40 && this.levelIdx > 0) {
      this.levelIdx--;
      this.recentHistory = [];
      this.save();
      return 'down';
    }
    return null;
  }

  get currentLevel()   { return LEVELS[this.levelIdx]; }
  get currentLabel()   { return LEVEL_LABELS[this.levelIdx]; }
  get correctRate()    {
    return this.totalAnswered ? Math.round(this.totalCorrect / this.totalAnswered * 100) : 0;
  }

  reset() {
    localStorage.removeItem(UserProgress.KEY);
    Object.assign(this, new UserProgress());
  }
}

// ============================================================
//  ModeScene  ─  最初の画面（モード選択）
// ============================================================
class ModeScene extends Phaser.Scene {
  constructor() { super('ModeScene'); }

  create() {
    this.progress = new UserProgress();
    this._drawBG();

    // タイトル
    this.add.text(GW/2, 65, '英単語タイピングディフェンス', {
      fontSize:'28px', fill:'#FFD700', fontFamily:'Arial', stroke:'#000', strokeThickness:5,
    }).setOrigin(0.5);
    this.add.text(GW/2, 104, 'English Word Typing Defense', {
      fontSize:'14px', fill:'#aaa', fontFamily:'Arial',
    }).setOrigin(0.5);

    // 現在のレベル・進捗
    const prog = this.progress;
    this.add.text(GW/2, 148, [
      `現在のレベル: ${prog.currentLabel}`,
      `正解率: ${prog.correctRate}%  (${prog.totalCorrect}/${prog.totalAnswered})`,
      `苦手単語: ${Object.keys(prog.weakWords).length}語`,
    ].join('   '), {
      fontSize:'13px', fill:'#88ccff', fontFamily:'Arial',
    }).setOrigin(0.5);

    // ── モード選択ボタン ──────────────────────────────────
    this._mkModeBtn(GW/2 - 155, 270, '📝  単語モード',
      '日本語の意味から英単語を入力\nヒントキー (Tab) で英単語を表示',
      0x1565C0, () => this._start('word'));

    this._mkModeBtn(GW/2 + 155, 270, '📖  文章モード',
      '例文の空欄に入る英単語を入力\n文章と日本語訳を最初から表示',
      0x4A148C, () => this._start('sentence'));

    // リセットボタン（小）
    const rst = this.add.text(GW/2, 430, '⟳  データリセット', {
      fontSize:'12px', fill:'#555', fontFamily:'Arial',
    }).setOrigin(0.5).setInteractive({ useHandCursor:true });
    rst.on('pointerover', () => rst.setFill('#f88'));
    rst.on('pointerout',  () => rst.setFill('#555'));
    rst.on('pointerdown', () => {
      if (confirm('学習データをリセットしますか？')) {
        this.progress.reset();
        this.scene.restart();
      }
    });

    // 操作説明
    this.add.text(GW/2, 475, [
      'Tab: ヒント表示（苦手フラグ）  |  Backspace: 1文字削除  |  Enter: 送信',
    ].join('\n'), {
      fontSize:'12px', fill:'#666', fontFamily:'Arial', align:'center',
    }).setOrigin(0.5);
  }

  _mkModeBtn(x, y, title, desc, color, cb) {
    const btn = this.add.rectangle(x, y, 280, 120, color)
      .setInteractive({ useHandCursor:true })
      .setStrokeStyle(2, 0xffffff, 0.25);
    this.add.text(x, y - 28, title, {
      fontSize:'20px', fill:'#fff', fontFamily:'Arial',
    }).setOrigin(0.5);
    this.add.text(x, y + 14, desc, {
      fontSize:'11px', fill:'#ccc', fontFamily:'Arial', align:'center',
    }).setOrigin(0.5);
    btn.on('pointerover', () => btn.setAlpha(0.75));
    btn.on('pointerout',  () => btn.setAlpha(1));
    btn.on('pointerdown', cb);
  }

  _start(mode) {
    this.scene.start('GameScene', { mode, progress: this.progress });
  }

  _drawBG() {
    const g = this.add.graphics();
    g.fillGradientStyle(0x0d0d2e, 0x0d0d2e, 0x1a1a4e, 0x1a1a4e, 1);
    g.fillRect(0, 0, GW, GH);
    for (let i = 0; i < 80; i++) {
      g.fillStyle(0xffffff, Math.random()*0.5+0.1);
      g.fillCircle(Math.random()*GW, Math.random()*GH*0.65, Math.random()*1.5+0.3);
    }
  }
}

// ============================================================
//  GameScene
// ============================================================
class GameScene extends Phaser.Scene {
  constructor() { super('GameScene'); }

  init(data) {
    this.mode     = data.mode || 'word';
    this.progress = data.progress || new UserProgress();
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
    this.hintUsed    = false;   // 現在の単語でヒントを使ったか
    this.wrongUsed   = false;   // 現在の単語で不正解したか
    this.showingAnswer = false; // 答え表示中

    this._buildWordPool();
    this._createScene();
    this._createUI();
    this._bindKeys();
    this._nextWord();

    this.enemyInterval = 4200;
    this.enemyTimer = this.time.addEvent({
      delay: this.enemyInterval, callback: this._spawnEnemy,
      callbackScope: this, loop: true,
    });
  }

  // ── Word pool (adaptive) ─────────────────────────────────
  _buildWordPool() {
    const level = this.progress.currentLevel;
    const words = window.WORDS_DATA || [];

    // 文章モードはアンダースコアを含む例文がある単語のみ
    const sentenceOk = w => this.mode !== 'sentence' || (w.example && w.example.includes('_'));

    let pool = words.filter(w => w.eiken === level && sentenceOk(w));

    // 弱語（全レベル対象）を追加
    const weakPool = words.filter(w => {
      const cnt = this.progress.weakWords[w.word];
      return cnt && sentenceOk(w);
    });

    // 弱語はcountに応じた重みで追加
    const weightedWeak = [];
    for (const w of weakPool) {
      const cnt = Math.min(this.progress.weakWords[w.word], 4);
      for (let i = 0; i < cnt; i++) weightedWeak.push(w);
    }

    const combined = [...weightedWeak, ...pool];
    for (let i = combined.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [combined[i], combined[j]] = [combined[j], combined[i]];
    }
    this.wordPool = combined.length ? combined
      : [{ word:'hello', pos:'interjection', eiken:'eiken5', def_ja:'こんにちは', phonetic:'/həˈloʊ/', example:'Say _____!', example_full:'Say hello!' }];
  }

  _nextWord() {
    if (this.wordIdx >= this.wordPool.length) {
      this._buildWordPool();
      this.wordIdx = 0;
    }
    this.currentWord   = this.wordPool[this.wordIdx++];
    this.typedText     = '';
    this.hintUsed      = false;
    this.wrongUsed     = false;
    this.showingAnswer = false;

    // UIリセット（ヒント/不正解パスでも必ず戻す）
    this.cursorBlink?.setVisible(true);
    this.hintLabel?.setText('[Tab: ヒント]').setFill('#446');
    this.feedbackText?.setText('');
    this.comboText?.setText(this.combo >= 3 ? `🔥 ${this.combo} COMBO` : '');

    this._renderWordPrompt();
    this._updateInputDisplay();
  }

  // ── Scene layout ─────────────────────────────────────────
  _createScene() {
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x87CEEB, 0x87CEEB, 0x4a9ecf, 0x4a9ecf, 1);
    bg.fillRect(0, 0, GW, GROUND_Y);

    bg.fillStyle(0x6a7f8a, 0.45);
    [[100,GROUND_Y-80,160],[320,GROUND_Y-110,200],[560,GROUND_Y-90,180],[780,GROUND_Y-70,150]]
      .forEach(([x,y,w]) => bg.fillTriangle(x-w/2,y, x,y-80, x+w/2,y));

    bg.fillStyle(0x3a5c2e); bg.fillRect(0, GROUND_Y, GW, GH - GROUND_Y - 130);
    bg.fillStyle(0x2e4a24); bg.fillRect(0, GROUND_Y, GW, 8);
    bg.fillStyle(0x8B7355); bg.fillRect(0, GROUND_Y+18, GW, 38);

    bg.fillStyle(0x0a0a18, 0.80); bg.fillRect(0, GH-130, GW, 130);
    bg.fillStyle(0x111b28, 0.90); bg.fillRect(0, GH-128, GW, 126);

    this._drawBase(PLAYER_BASE_X, true);
    this._drawBase(ENEMY_BASE_X, false);

    this.hpGfx   = this.add.graphics();
    this.charHPGfx = this.add.graphics();
    this._redrawBaseHP();
  }

  _drawBase(cx, isPlayer) {
    const g = this.add.graphics();
    const mc = isPlayer ? 0x1565C0 : 0xB71C1C;
    const dc = isPlayer ? 0x0D47A1 : 0x7F0000;
    const bx = cx-38, by = GROUND_Y-95, bw = 76, bh = 115;
    g.fillStyle(0x000000,0.3); g.fillRect(bx+4,by+4,bw,bh);
    g.fillStyle(mc);            g.fillRect(bx,by,bw,bh);
    g.fillStyle(dc,0.35);
    for(let r=0;r<6;r++) { g.fillRect(bx,by+r*18,bw,2); }
    g.fillStyle(dc);
    for(let i=0;i<5;i++) { if(i%2===0) g.fillRect(bx+i*16,by-20,14,22); }
    const gx = isPlayer ? cx+4 : cx-24;
    g.fillStyle(0x080808); g.fillRect(gx,by+bh-45,20,45);
    g.fillStyle(0xFFEB3B,0.8);
    [[bx+8,by+15],[bx+bw-22,by+15],[bx+8,by+42],[bx+bw-22,by+42]]
      .forEach(([wx,wy]) => g.fillRect(wx,wy,14,14));
    g.fillStyle(0xffffff); g.fillRect(cx-1,by-45,2,28);
    g.fillTriangle(cx+1,by-45, cx+1+(isPlayer?18:-18),by-34, cx+1,by-23);
  }

  _redrawBaseHP() {
    const g = this.hpGfx; g.clear();
    const py = GROUND_Y - 108;
    const draw = (bx, hp) => {
      const r = Math.max(0, hp/BASE_HP);
      g.fillStyle(0x222222); g.fillRect(bx-52,py,104,14);
      g.fillStyle(r>0.5?0x4CAF50:r>0.25?0xFFEB3B:0xF44336);
      g.fillRect(bx-52,py,Math.round(104*r),14);
      g.lineStyle(1,0xffffff,0.25); g.strokeRect(bx-52,py,104,14);
    };
    draw(PLAYER_BASE_X, this.playerHP);
    draw(ENEMY_BASE_X,  this.enemyHP);
    this.pHPLabel?.setText(`HP ${this.playerHP}`);
    this.eHPLabel?.setText(`HP ${this.enemyHP}`);
  }

  // ── UI ───────────────────────────────────────────────────
  _createUI() {
    const topG = this.add.graphics();
    topG.fillStyle(0x000000,0.65); topG.fillRect(0,0,GW,36);

    this.levelBadge = this.add.text(12, 8, `Lv: ${this.progress.currentLabel}`, {
      fontSize:'13px', fill:'#FFD700', fontFamily:'Arial',
    });
    this.scoreText = this.add.text(GW/2, 8, 'Score: 0', {
      fontSize:'15px', fill:'#fff', fontFamily:'Arial',
    }).setOrigin(0.5, 0);
    this.waveText = this.add.text(GW-12, 8, 'Wave 1', {
      fontSize:'13px', fill:'#FF9800', fontFamily:'Arial',
    }).setOrigin(1, 0);

    this.pHPLabel = this.add.text(PLAYER_BASE_X, GROUND_Y-120, 'HP 100', {
      fontSize:'11px', fill:'#fff', fontFamily:'Arial',
    }).setOrigin(0.5);
    this.eHPLabel = this.add.text(ENEMY_BASE_X, GROUND_Y-120, 'HP 100', {
      fontSize:'11px', fill:'#fff', fontFamily:'Arial',
    }).setOrigin(0.5);

    const P = GH - 130; // panel top

    // ── 文章モード: 例文テキスト
    this.sentenceText = this.add.text(GW/2, P+8, '', {
      fontSize:'14px', fill:'#88ddff', fontFamily:'"Courier New", monospace',
      align:'center', wordWrap:{ width: GW - 40 },
    }).setOrigin(0.5, 0);

    // ── 単語モード: 日本語
    this.wordJaText = this.add.text(GW/2, P+8, '', {
      fontSize:'24px', fill:'#FFD700', fontFamily:'Arial',
      stroke:'#000', strokeThickness:3,
    }).setOrigin(0.5, 0);
    this.phoneticText = this.add.text(GW/2, P+44, '', {
      fontSize:'13px', fill:'#88aacc', fontFamily:'Arial',
    }).setOrigin(0.5, 0);

    // 答え表示エリア（ヒント/不正解時）
    this.answerRevealText = this.add.text(GW/2, P+64, '', {
      fontSize:'18px', fill:'#ffaa00', fontFamily:'"Courier New", monospace',
      stroke:'#000', strokeThickness:3,
    }).setOrigin(0.5, 0);

    // 入力欄
    this.inputBg = this.add.rectangle(GW/2, GH-35, 340, 38, 0x050d14)
      .setStrokeStyle(2, 0x4CAF50);
    this.inputText = this.add.text(GW/2, GH-35, '', {
      fontSize:'22px', fill:'#fff', fontFamily:'"Courier New", monospace',
    }).setOrigin(0.5);
    this.cursorBlink = this.add.text(0, GH-35, '|', {
      fontSize:'22px', fill:'#4CAF50', fontFamily:'monospace',
    }).setOrigin(0, 0.5);
    this.time.addEvent({ delay:500, callback:() => this.cursorBlink.setVisible(!this.cursorBlink.visible), loop:true });

    // ヒントボタン表示
    this.hintLabel = this.add.text(GW/2+182, GH-35, '[Tab: ヒント]', {
      fontSize:'11px', fill:'#446', fontFamily:'Arial',
    }).setOrigin(0, 0.5);

    // フィードバック・コンボ
    this.feedbackText = this.add.text(GW/2, GH-80, '', {
      fontSize:'18px', fill:'#4CAF50', fontFamily:'Arial', stroke:'#000', strokeThickness:3,
    }).setOrigin(0.5);
    this.comboText = this.add.text(GW-14, GH-130, '', {
      fontSize:'15px', fill:'#FF6B35', fontFamily:'Arial', stroke:'#000', strokeThickness:3,
    }).setOrigin(1, 0);

    // 現在のレベルインジケーター（画面中央下）
    this.levelIndicator = this.add.text(GW/2, GROUND_Y+5, '', {
      fontSize:'11px', fill:'#aaa', fontFamily:'Arial',
    }).setOrigin(0.5, 0);
    this._updateLevelIndicator();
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

    if (this.mode === 'sentence' && w.example) {
      // 文章モード
      this.wordJaText.setText('');
      this.phoneticText.setText('');
      this.sentenceText.setText(`"${w.example}"\n🇯🇵 ${w.def_ja}  ${posStr}  ${w.phonetic||''}`);
    } else {
      // 単語モード
      this.sentenceText.setText('');
      this.wordJaText.setText(`${w.def_ja}　${posStr}`);
      this.phoneticText.setText(w.phonetic || '');
    }
    this.answerRevealText.setText('');
  }

  // ── キーバインド ─────────────────────────────────────────
  _bindKeys() {
    this.input.keyboard.on('keydown', (e) => {
      if (this.gameOver) return;
      if (this.showingAnswer) {
        // 答え表示中はどのキーでも次の問題へ
        if (e.key !== 'Tab') { this._nextWord(); }
        e.preventDefault();
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        this._useHint();
      } else if (e.key === 'Backspace') {
        this.typedText = this.typedText.slice(0, -1);
        this._updateInputDisplay();
      } else if (e.key === 'Enter') {
        this._submitAnswer();
      } else if (e.key.length === 1 && /[a-zA-Z\-]/.test(e.key)) {
        this.typedText += e.key.toLowerCase();
        this._updateInputDisplay();
        if (this.typedText.length >= this.currentWord.word.length) {
          this._submitAnswer();
        }
      }
    });
  }

  // ── ヒント ───────────────────────────────────────────────
  _useHint() {
    if (!this.currentWord) return;
    this.hintUsed = true;
    this._revealAnswer('ヒント');
    this.hintLabel.setFill('#aa4444');
  }

  // ── 答え表示 ─────────────────────────────────────────────
  _revealAnswer(reason) {
    if (!this.currentWord) return;
    const word = this.currentWord.word;
    this.showingAnswer = true;

    let displayText = `→ ${word}`;
    if (this.mode === 'sentence' && this.currentWord.example_full) {
      displayText += `\n"${this.currentWord.example_full}"`;
    }
    this.answerRevealText.setText(displayText).setFill(reason === 'ヒント' ? '#ffaa00' : '#ff6666');

    this.feedbackText.setText(reason === 'ヒント' ? '💡 ヒント表示（苦手登録）' : '✗  不正解（苦手登録）')
      .setFill(reason === 'ヒント' ? '#ffaa00' : '#F44336');

    this.inputText.setText(word).setFill('#888888');
    this.cursorBlink.setVisible(false);
    this.hintLabel.setText('[任意キーで次へ]').setFill('#aaa');

    // 苦手フラグ記録
    const levelChange = this.progress.record(this.currentWord.word, false);
    this._handleLevelChange(levelChange);
  }

  // ── 回答 ─────────────────────────────────────────────────
  _submitAnswer() {
    if (!this.currentWord || this.showingAnswer) return;
    const target = this.currentWord.word.toLowerCase();
    if (this.typedText === target) {
      this._onCorrect();
    } else if (this.typedText.length > 0) {
      this.wrongUsed = true;
      this._revealAnswer('不正解');
    }
  }

  _onCorrect() {
    const mastered = !this.hintUsed && !this.wrongUsed;
    this.combo = mastered ? this.combo + 1 : 0;
    this.score += 10 + (mastered ? Math.floor(this.combo/3)*5 : 0);
    this.scoreText.setText(`Score: ${this.score}`);

    this.feedbackText.setText('✓  正解！').setFill('#4CAF50');
    this.time.delayedCall(500, () => this.feedbackText.setText(''));
    if (this.combo >= 3) this.comboText.setText(`🔥 ${this.combo} COMBO`);
    else this.comboText.setText('');

    this.cameras.main.flash(80, 50, 255, 80, false);
    this._spawnAlly();

    const levelChange = this.progress.record(this.currentWord.word, mastered);
    this._handleLevelChange(levelChange);

    // 次の問題へ（_nextWord内でUIリセット済み）
    this._nextWord();
  }

  _handleLevelChange(change) {
    if (!change) return;
    const isUp = change === 'up';
    const msg = isUp ? `⬆ LEVEL UP!\n${this.progress.currentLabel}` : `⬇ レベル調整\n${this.progress.currentLabel}`;
    const col = isUp ? '#FFD700' : '#88aaff';

    const banner = this.add.text(GW/2, GH/2, msg, {
      fontSize:'38px', fill:col, fontFamily:'Arial',
      stroke:'#000', strokeThickness:7, align:'center',
    }).setOrigin(0.5).setAlpha(0);

    this.tweens.add({
      targets:banner, alpha:1, y:GH/2-30,
      duration:400, yoyo:true, hold:900,
      onComplete:() => banner.destroy(),
    });

    this._updateLevelIndicator();
    this._buildWordPool(); // プールを再生成
    this.wordIdx = 0;
  }

  _updateInputDisplay() {
    if (!this.currentWord) return;
    const target = this.currentWord.word.toLowerCase();
    const typed  = this.typedText;
    const ok = target.startsWith(typed);

    this.inputText.setText(typed).setFill(ok ? '#ffffff' : '#ff4444');
    this.inputBg.setStrokeStyle(2, ok ? 0x4CAF50 : 0xF44336);

    const tw = this.inputText.width;
    this.cursorBlink.setPosition(GW/2 + tw/2 + 2, GH-35);
  }

  // ── Characters ───────────────────────────────────────────
  _spawnAlly()  { this.allies.push(this._createChar(PLAYER_BASE_X+50, true));  }
  _spawnEnemy() { if (!this.gameOver) this.enemies.push(this._createChar(ENEMY_BASE_X-50, false)); }

  _createChar(x, isAlly) {
    const mc = isAlly ? 0x1E88E5 : 0xE53935;
    const dc = isAlly ? 0x1565C0 : 0xB71C1C;
    const y  = GROUND_Y + 22;
    const g  = this.add.graphics();

    g.fillStyle(0x000000,0.2); g.fillEllipse(0,4,22,6);
    g.fillStyle(dc);            g.fillRect(-8,-22,16,22);
    g.fillStyle(mc);            g.fillRect(-7,-21,14,20);
    g.fillStyle(0xffffff,0.15); g.fillRect(-7,-21,6,8);
    g.fillStyle(0xFFCC80);      g.fillCircle(0,-28,8);
    g.fillStyle(dc);            g.fillRect(-8,-36,16,8);
    g.fillStyle(0x222222);      g.fillCircle(isAlly?-3:3,-29,2);
    g.fillStyle(0xCCCCCC);
    if (isAlly) { g.fillRect(8,-20,18,3); g.fillRect(22,-24,4,10); }
    else        { g.fillRect(-26,-20,18,3); g.fillRect(-26,-24,4,10); }

    g.setPosition(x, y);
    g.setScale(0.1);
    this.tweens.add({ targets:g, scale:1, duration:180, ease:'Back.Out' });

    return { g, x, y, hp:CHAR_HP, maxHp:CHAR_HP, isAlly, lastAtk:0, dead:false };
  }

  _updateChar(char, delta, opponents) {
    if (char.dead) return;
    const now = this.time.now;
    const dir   = char.isAlly ? 1 : -1;
    const speed = char.isAlly ? CHAR_SPEED_ALLY : CHAR_SPEED_ENEMY;

    let nearest=null, nearDist=Infinity;
    for (const opp of opponents) {
      if (opp.dead) continue;
      const d = Math.abs(char.x - opp.x);
      if (d < nearDist) { nearDist=d; nearest=opp; }
    }

    if (nearest && nearDist <= ATK_RANGE) {
      if (now - char.lastAtk >= ATK_COOLDOWN) {
        char.lastAtk = now;
        nearest.hp -= CHAR_ATK;
        this.tweens.add({ targets:nearest.g, alpha:0.2, yoyo:true, duration:80 });
        if (nearest.hp <= 0) this._killChar(nearest);
      }
      const lean = dir * 3 * Math.sin(now/120);
      char.g.setPosition(char.x+lean, char.y+Math.sin(now/200));
    } else {
      char.x += dir * speed * (delta/1000);
      char.g.setPosition(char.x, char.y + Math.sin(now/160 + char.x*0.05)*2);

      if (char.isAlly && char.x >= ENEMY_BASE_X-55) {
        this.enemyHP = Math.max(0, this.enemyHP-15);
        this._redrawBaseHP();
        this.cameras.main.flash(200,255,50,50,false);
        this._killChar(char);
      } else if (!char.isAlly && char.x <= PLAYER_BASE_X+55) {
        this.playerHP = Math.max(0, this.playerHP-15);
        this._redrawBaseHP();
        this.cameras.main.shake(200,0.006);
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
      g.fillStyle(0x222222); g.fillRect(ch.x-13, ch.y-46, 26, 4);
      g.fillStyle(r>0.5?0x4CAF50:r>0.25?0xFFEB3B:0xF44336);
      g.fillRect(ch.x-13, ch.y-46, Math.round(26*r), 4);
    }
  }

  // ── Update loop ──────────────────────────────────────────
  update(_, delta) {
    if (this.gameOver) return;

    this.waveElapsed += delta;
    if (this.waveElapsed >= 22000) {
      this.waveElapsed = 0;
      this.wave++;
      this.waveText.setText(`Wave ${this.wave}`);
      this.enemyInterval = Math.max(1400, this.enemyInterval-400);
      this.enemyTimer.reset({
        delay:this.enemyInterval, callback:this._spawnEnemy,
        callbackScope:this, loop:true,
      });
      const wb = this.add.text(GW/2, GH/2-60, `⚠ Wave ${this.wave}`, {
        fontSize:'34px', fill:'#FF9800', fontFamily:'Arial', stroke:'#000', strokeThickness:5,
      }).setOrigin(0.5).setAlpha(0);
      this.tweens.add({ targets:wb, alpha:1, y:GH/2-90, duration:400, yoyo:true, hold:600,
        onComplete:()=>wb.destroy() });
    }

    for (let i=this.allies.length-1; i>=0; i--) {
      if (this.allies[i].dead) { this.allies.splice(i,1); continue; }
      this._updateChar(this.allies[i], delta, this.enemies);
    }
    for (let i=this.enemies.length-1; i>=0; i--) {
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
    this.enemyTimer.remove();
    this.input.keyboard.removeAllListeners();
    this.time.delayedCall(600, () => {
      this.scene.start('ResultScene', {
        won, score:this.score, wave:this.wave,
        mode:this.mode, progress:this.progress,
      });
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

  create() {
    const g = this.add.graphics();
    g.fillGradientStyle(0x0d0d2e,0x0d0d2e,0x1a1a4e,0x1a1a4e,1);
    g.fillRect(0,0,GW,GH);

    this.add.text(GW/2, 110, this.won ? '🏆  VICTORY !' : '💀  DEFEAT ...', {
      fontSize:'52px', fill:this.won?'#FFD700':'#FF4444', fontFamily:'Arial',
      stroke:'#000', strokeThickness:8,
    }).setOrigin(0.5);

    const prog = this.progress;
    const rank = this.score>=200?'S':this.score>=120?'A':this.score>=70?'B':'C';
    const rankCol = {S:'#FFD700',A:'#4CAF50',B:'#2196F3',C:'#aaa'}[rank];

    this.add.text(GW/2, 215, [
      `RANK  ${rank}`,
    ], { fontSize:'32px', fill:rankCol, fontFamily:'Arial', stroke:'#000', strokeThickness:5 }).setOrigin(0.5);

    this.add.text(GW/2, 295, [
      `スコア: ${this.score}　  到達Wave: ${this.wave}`,
      `現在のレベル: ${prog.currentLabel}  (正解率: ${prog.correctRate}%)`,
      `苦手単語: ${Object.keys(prog.weakWords).length}語  総回答: ${prog.totalAnswered}語`,
    ].join('\n'), {
      fontSize:'16px', fill:'#fff', fontFamily:'Arial',
      align:'center', lineSpacing:10,
    }).setOrigin(0.5);

    // ボタン
    this._mkBtn(GW/2-140, 415, '🔄  もう一度', 0x2E7D32, () => {
      this.scene.start('GameScene', { mode:this.mode, progress:this.progress });
    });
    this._mkBtn(GW/2+140, 415, '🏠  メニューへ', 0x1565C0, () => {
      this.scene.start('ModeScene');
    });

    // 苦手単語ベスト5
    const weakList = Object.entries(prog.weakWords)
      .sort((a,b) => b[1]-a[1]).slice(0,5);
    if (weakList.length) {
      this.add.text(GW/2, 460, '苦手単語 Top5: ' + weakList.map(([w,c])=>`${w}(${c})`).join('  '), {
        fontSize:'12px', fill:'#ff9966', fontFamily:'Arial',
      }).setOrigin(0.5);
    }
  }

  _mkBtn(x, y, label, color, cb) {
    const btn = this.add.rectangle(x, y, 230, 52, color)
      .setInteractive({ useHandCursor:true }).setStrokeStyle(2,0xffffff,0.35);
    this.add.text(x, y, label, {
      fontSize:'18px', fill:'#fff', fontFamily:'Arial',
    }).setOrigin(0.5);
    btn.on('pointerover',()=>btn.setAlpha(0.75));
    btn.on('pointerout', ()=>btn.setAlpha(1));
    btn.on('pointerdown', cb);
  }
}

// ============================================================
//  Phaser config
// ============================================================
window.addEventListener('load', () => {
  new Phaser.Game({
    type: Phaser.AUTO,
    width: GW, height: GH,
    backgroundColor: '#0d0d1a',
    scene: [ModeScene, GameScene, ResultScene],
    parent: document.body,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  });
});
