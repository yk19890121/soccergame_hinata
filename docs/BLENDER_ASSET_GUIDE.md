# Blender アセット連携ガイド（Phase 2 完成版）

このプロジェクトでは、Blender 4.0（`bpy` スクリプト）で制作した編集可能な `.blend` 原本（`blender/scenes/*.blend`）から `.glb` モデル（`public/models/*.glb`）を書き出し、Three.js シーンへ読み込んでいます。

## 1. 共通ルール（Blender エクスポート設定）

- **フォーマット**: glTF Binary (`.glb`)
- **単位系**: `1 Blender Unit = 1.0 メートル`
- **軸設定**: glTF 標準の `+Y Up`（Blender glTF 2.0 Exporter で `+Y Up` ON）
- **原点 (Pivot)**:
  - 選手・キーパー: 足元の中央 `(0, 0, 0)`
  - ボール: 球の中心 `(0, 0, 0)`
  - スタジアム: ピッチ中央 `(0, 0, 0)`（芝生表面が `Y = 0`）
- **キャラクターの正面方向**: ローカル `+Z` 方向（コード側で進行方向へ自動回転します）
- **マテリアル**: Principled BSDF（プロシージャル／ベイク済みテクスチャ）。芝生テクスチャには縦ストライプと `BUDDY` ペイントを焼き込み済みです。

## 2. 配置パスと実装済みアセット

`src/assets/AssetManifest.ts` ですべての 5 アセットが `enabled: true`（相対パス `./models/*.glb`）で有効化されています。

| アセットキー | 編集用原本 (`.blend`) | ゲーム用モデル (`.glb`) | スケール | アニメーションクリップ名 (Action / NLA) |
| --- | --- | --- | --- | --- |
| `player` | `blender/scenes/chibi_player.blend` | `public/models/player.glb` | `1.0` | `Idle`, `Run`, `Kick`, `Celebrate`, `Sad`, `Dive`, `DiveLeft`, `DiveRight` |
| `enemy` | `blender/scenes/chibi_enemy.blend` | `public/models/enemy.glb` | `1.0` | （同上） |
| `goalkeeper` | `blender/scenes/chibi_goalkeeper.blend` | `public/models/goalkeeper.glb` | `1.0` | （同上） |
| `ball` | `blender/scenes/ball.blend` | `public/models/ball.glb` | `1.12` | なし（コード側で物理回転） |
| `stadium` | `blender/scenes/stadium.blend` | `public/models/stadium.glb` | `1.0` | なし（ネット揺れは Three.js 側で連動） |

### キャラクター 3 体（ぷにぷに人形）

`player`（青）・`enemy`（赤）・`goalkeeper`（黄）は **同じ人物モデル＋色違いの服**で、`blender/scripts/build_chibi_characters.py` 1 本から生成します。
参照のターンアラウンド画像（正面・横・背面・斜め）から寸法を実測し、顔幅を 1.0 とした単位で作っています（スクリプト冒頭のキット表 `KITS` に、キットごとの顔の縦横比・目の位置・髪の厚み・色を持たせています）。

- 浮いた頭・胴・拳・靴（脚なし）。ボーンは `Root / Body / Head / Arm.L / Arm.R / Foot.L / Foot.R` の 7 本
- 服の色は頂点カラー、陰（AO）も頂点カラーに焼き込み。髪は専用マテリアル＋毛の層（`HairFur`、アルファマスク）
- 読み込み時の見た目補正（明るさ・影の持ち上げ）は `src/assets/characterLook.ts` で調整できます
- 確認用ページ: `npm run dev` のあと `/character-lab.html`（`?kits=enemy&anim=Run&t=0.3&tm=neutral` などで絞り込み）

## 3. ハーフコート 3D 空間の厳密な座標仕様 (`src/game/types.ts`)

当たり判定と Blender スタジアムモデルのズレを防ぐため、以下の座標系を厳守しています（`Y = 0` が芝生面）。

- **タッチライン（横幅 42m）**: `X = -21.0m` 〜 `X = +21.0m`
- **ゴールライン（上端）**: `Z = -24.0m`
- **ハーフウェイライン（下端）**: `Z = +24.0m`（縦 48m）
- **センタースポット**: `(0, 0, +24.0m)`（センターサークル半径 `6.5m`）
- **ペナルティエリア**: `X = -12.5m 〜 +12.5m`、`Z = -24.0m 〜 -12.5m`（幅 25m × 奥行 11.5m）
- **ゴールエリア**: `X = -8.0m 〜 +8.0m`、`Z = -24.0m 〜 -19.2m`（幅 16m × 奥行 4.8m）
- **ゴール枠**:
  - 左ポスト: `(-6.2m, 0〜3.4m, -24.0m)`
  - 右ポスト: `(+6.2m, 0〜3.4m, -24.0m)`
  - クロスバー高さ: `Y = 3.4m`
  - ゴール奥行: `Z = -24.0m 〜 -27.0m`（`3.0m`）
- **看板・スタンド**: ゴール裏 `Z <= -28.1m` 以降および両サイドに配置（コーナー部は安全ネットフェンス＋公園樹木）。看板表記はすべてひらがな・カタカナ（`がんばれ` 等）。

## 4. 再生成・再エクスポート手順

各 `.blend` を Blender GUI で直接編集して再エクスポートするか、`blender/scripts/build_*.py` を実行して再生成できます。

```bash
blender --background --python blender/scripts/build_stadium.py
blender --background --python blender/scripts/build_chibi_characters.py   # 3 体まとめて（個別: -- enemy）
npm run build
```

Blender が無い環境では `pip install bpy`（Blender 5.x を Python モジュールとして導入）でも同じスクリプトを実行できます。
