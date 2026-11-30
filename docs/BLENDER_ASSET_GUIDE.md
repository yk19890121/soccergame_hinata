# Blender アセット連携ガイド（Phase 2 ビジュアル作り込み用）

このプロジェクトは、Phase 1 の簡易 3D 表現から **Blender で制作した `.glb` モデルへ無停止で差し替えられる構成** になっています。

## 1. 共通ルール（Blender エクスポート設定）

- **フォーマット**: glTF Binary (`.glb`)
- **単位系**: `1 Blender Unit = 1.0 メートル`
- **軸設定**: glTF 標準の `+Y Up`（Blender デフォルトの glTF 2.0 Exporter で「+Y Up」ON）
- **原点 (Pivot)**:
  - 選手・キーパー: 足元の中央 `(0, 0, 0)`
  - ボール: 球の中心 `(0, 0, 0)`
  - スタジアム: ピッチ中央 `(0, 0, 0)`（芝生表面が `Y = 0`）
- **キャラクターの正面方向**: ローカル `+Z` 方向（コード側で進行方向へ自動回転します。`-Z` で書き出した場合は `src/assets/AssetManifest.ts` の `rotationY: Math.PI` を指定してください）
- **マテリアル**: Principled BSDF（ベイク済みテクスチャまたは単色シェーディング）。PBR 出力に対応しています。

## 2. 配置パスとサイズ目安

書き出した `.glb` を `public/models/` に配置し、`src/assets/AssetManifest.ts` の該当アセットで `enabled: true` に変更するだけで自動読み込みされます。

| アセットキー | ファイルパス | 推奨サイズ | アニメーションクリップ名 (Action / NLA) |
| --- | --- | --- | --- |
| `player` | `public/models/player.glb` | 全高 約 `1.75m` | `Idle`, `Run`, `Kick`, `Celebrate` |
| `enemy` | `public/models/enemy.glb` | 全高 約 `1.75m` | `Idle`, `Run`, `Kick` |
| `goalkeeper` | `public/models/goalkeeper.glb` | 全高 約 `1.80m` | `Idle`, `Run`, `Dive` |
| `ball` | `public/models/ball.glb` | 直径 `0.84m`（半径 `0.42m`） | なし（コード側で物理回転） |
| `stadium` | `public/models/stadium.glb` | 下記ハーフコート寸法に準拠 | なし（任意で観客アニメーション追加可） |

## 3. ハーフコート 3D 空間の厳密な座標仕様 (`src/game/types.ts`)

当たり判定と Blender スタジアムモデルのズレを防ぐため、以下の座標系を厳守してください（`Y = 0` が芝生面）。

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
- **看板・スタンド**: ゴール裏 `Z <= -28.1m` 以降に配置（看板表記はすべてひらがな・カタカナ推奨）

## 4. 差し替え手順

1. Blender でモデルを作成し、`public/models/<name>.glb` として書き出す。
2. `src/assets/AssetManifest.ts` を開き、対象キーの `enabled: true` を設定する。
3. `npm run dev` で即時確認（読み込み失敗時は自動的に Phase 1 簡易モデルへフォールバックします）。
