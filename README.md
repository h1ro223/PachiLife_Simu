# パチライフ ～ホール クロード～

3Dのパチンコホール「クロード」を歩き回って、台を選び、設定を見抜いて稼ぐ、ブラウザで遊べるパチンコ屋シミュレーターです。

- 公開ページ：https://h1ro223.github.io/PachiLife_Simu/
- made by hiro/ヒロ　https://github.com/h1ro223

※このゲームは非公式のファンメイド作品です。株式会社北電子とは関係ありません。ジャグラー・JUGGLERは株式会社北電子の登録商標です。ゲーム内のお金は架空で、本物のお金は一切かかりません。

## 中身

| 場所 | 内容 |
|---|---|
| `index.html` `style.css` `script.js` | 店の本体（歩く・設定の配分・お客さん・換金・1日の流れ・バイト） |
| `machines/juggler/` | ジャグラーシミュレーターのコピー（`script.js` は元のまま。店とのつなぎは `bridge.js`） |
| `machines/ryukou/` | e 龍哮 のコピー（変更は窓口の追加と収支計算の2か所だけ。つなぎは `bridge.js`） |
| `machines/pre.js` | 台のセーブを店のセーブへつなぐ共通部分 |
| `assets/` | 3Dの店内・人・絵・精肉店の絵・フォント。`manifest.json` は先読みリスト |
| `tools/` | 素材を作った時のプログラム（ゲームの動作には不要） |
| `version.json` | 更新ボタン用。`script.js` の `APP_VERSION` と一緒に上げる |

素材（`assets/` や台の音・絵）を変えた時は、`python3 tools/pack.py x` で `assets/manifest.json` を作り直してください。

## 使っているもの

- Three.js r170（店内）／ r159（龍哮）… CDNから読み込み
- 人の形：MakeHuman の素体（CC0）
- フォント：Dela Gothic One・Oswald・DSEG7（いずれも SIL OFL 1.1）　
