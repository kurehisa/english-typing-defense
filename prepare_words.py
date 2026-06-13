"""
単語データ前処理スクリプト（翻訳クリーン版）
実行方法: python prepare_words.py
生成物: js/words_data.js
"""
import json, os, re

SRC = "/mnt/c/Users/wushu/Desktop/AI/yuya/english words/english_words.json"
DST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "js", "words_data.js")

with open(SRC, encoding="utf-8") as f:
    raw = json.load(f)

# ゲームに適さない品詞スキップ（機能語）
SKIP_POS = {'pronoun', 'preposition', 'conjunction', 'interjection', 'numeral', 'proper noun'}

# 全角ラテン文字を含む（訳でなくてアルファベット表記のもの）
_fullwidth_re = re.compile(r'[Ａ-Ｚａ-ｚ]')

def best_ja(word_data):
    """最も信頼できる日本語訳を返す"""
    def_ja = (word_data.get('def_ja') or '').strip()
    if len(def_ja) >= 2:
        return def_ja
    # def_jaが短すぎる場合はmeanings_jaから探す
    for m in word_data.get('meanings_ja', []):
        m = m.strip()
        if (len(m) >= 2
                and not _fullwidth_re.search(m)
                and not re.match(r'^[A-Za-z]', m)):
            return m
    return def_ja or ''

def make_sentence_blank(sentence, word):
    """例文の中の単語をアンダースコアに置換"""
    if not sentence:
        return ''
    blank = '_' * len(word)
    # 単語境界で置換（大文字小文字問わず）
    result = re.sub(r'\b' + re.escape(word) + r'\b', blank, sentence, flags=re.IGNORECASE)
    return result if result != sentence else sentence  # 置換できなければそのまま

cleaned = []
for w in raw:
    word = (w.get('word') or '').strip().lower()

    # 記号・数字含む単語は除外
    if not word or not re.match(r'^[a-z][a-z\-]*$', word):
        continue

    pos = w.get('pos', '') or ''

    # 機能語スキップ
    if pos in SKIP_POS:
        continue

    # 日本語訳を取得
    ja = best_ja(w)

    # 日本語訳が1文字以下はスキップ（意味のある訳なし）
    if len(ja) < 2:
        continue

    # 例文でアンダースコア置換
    example_raw  = (w.get('example') or '').strip()
    example_blank = make_sentence_blank(example_raw, word)

    cleaned.append({
        "word":    word,
        "pos":     pos,
        "eiken":   w.get('eiken', ''),
        "def_ja":  ja,
        "phonetic": (w.get('phonetic') or '').strip(),
        "example": example_blank,   # アンダースコア入り例文
        "example_full": example_raw,  # 完全版（ヒント表示用）
    })

os.makedirs(os.path.dirname(DST), exist_ok=True)
with open(DST, "w", encoding="utf-8") as f:
    f.write(f"window.WORDS_DATA = {json.dumps(cleaned, ensure_ascii=False, separators=(',', ':'))};\n")

from collections import Counter
counts = Counter(w["eiken"] for w in cleaned)
print(f"生成完了: {len(cleaned)}語 → {DST}")
for k in ['eiken5','eiken4','eiken3','pre_eiken2','eiken2','pre_eiken1','eiken1']:
    print(f"  {k}: {counts.get(k,0)}語")
