<p align="center">
  <img src="packages/ui-theme/assets/orbit-mark.svg" width="72" height="72" alt="Orbit ロゴ" />
</p>

<h1 align="center">Orbit</h1>

<p align="center">すべてがあなたの周りを周回するブラウザ。</p>

Orbit は Electron と Chromium で作られたデスクトップブラウザです。従来の
ブラウザ UI を **オービット** と呼ばれる色分けされたワークスペースに置き換え、
タブ・履歴・ブックマークをそれぞれのリングにまとめます。インターフェースは
Material Design 3 に従い、軌道をテーマにしたパレットを生成します。表示言語は
英語・フランス語・日本語です。

> **状態：マイルストーン 1 — ブラウザシェル。** タブ、オムニボックス、履歴、
> ブックマーク、設定、ワークスペース、テーマ、Orbit のビジュアルが揃いました。
> Rust 製の検索・広告ブロックバックエンドと Orbit Search のインデックスは次の
> マイルストーンなので、`orbit://search` は現時点では正直なプレースホルダーです。

## 特長

- **Chromium エンジン、Orbit の UI。** 各タブは本物の `WebContentsView` です。
  Orbit 独自のレンダリングエンジンはありません。
- **オービット（ワークスペース）。** 6 種類のプリセットアクセント、レールの
  リング、`Ctrl+1…6` での切り替え、オービットごとの分離セッション。
- **高速オムニボックス。** URL・ファイル・検索の正規化と、履歴・ブックマーク・
  開いているタブのあいまい検索をネットワークなしで実行します。
- **ジャンプパレット。** `Ctrl+Space` でタブ・ブックマーク・URL を検索。
- **Material Design 3。** UI にハードコードされた色はなく、すべて生成された
  M3 ロールです。ライト・ダーク・純黒の **エクリプス** テーマを用意。
- **ローカルデータ。** 履歴、ブックマーク、ワークスペース、設定、セッションは
  ローカルの SQLite（sql.js）に保存され、外部には送信しません。
- **厳格な IPC。** サンドボックス化されたレンダラー、コンテキスト分離、
  チャンネルの許可リスト、すべてのペイロードに対する Zod 検証。

## 必要環境

- Node.js **22 以上**（開発は Node 24）
- pnpm **10**（`corepack enable && corepack prepare pnpm@10.15.0 --activate`）
- デスクトップセッションのある Windows / macOS / Linux

## クイックスタート

```bash
pnpm install          # ワークスペースと Electron をインストール
pnpm dev              # electron-vite 開発サーバー + Electron ウィンドウ
```

本番ビルドとプレビュー：

```bash
pnpm build            # main / preload / renderer をバンドル
pnpm start            # ビルド済みアプリを起動
```

品質チェック：

```bash
pnpm typecheck        # 各パッケージとアプリの tsc
pnpm test             # ユニットテスト（shared・IPC 契約・テーマ）
pnpm e2e              # Playwright で実際の Electron を操作
pnpm format           # Prettier
pnpm icons            # SVG/PNG のブランド素材を再生成
```

Electron のバイナリが未取得の場合は `node node_modules/electron/install.js`
を実行してから再試行してください。

## キーボードショートカット

| ショートカット                           | 動作                           |
| ---------------------------------------- | ------------------------------ |
| `Ctrl/Cmd+Space`                         | ジャンプを開く                 |
| `Ctrl/Cmd+L`, `F6`                       | オムニボックスにフォーカス     |
| `Ctrl/Cmd+T` / `Ctrl/Cmd+W`              | 新しいタブ / タブを閉じる      |
| `Ctrl/Cmd+R` / `Ctrl/Cmd+Shift+R`        | 再読み込み / スーパーリロード  |
| `Ctrl/Cmd+H`                             | 履歴                           |
| `Ctrl/Cmd+Shift+O`                       | ブックマーク                   |
| `Ctrl/Cmd+,`                             | 設定                           |
| `Ctrl/Cmd+Tab` / `Ctrl/Cmd+Shift+Tab`    | 次のタブ / 前のタブ            |
| `Ctrl/Cmd+1…6`                           | オービットを切り替え           |
| `Ctrl/Cmd++`, `Ctrl/Cmd+-`, `Ctrl/Cmd+0` | ズームイン / アウト / リセット |
| `Alt+←`, `Alt+→`                         | 戻る / 進む                    |
| `Enter` / `Ctrl/Cmd+Enter`               | 現在のタブ / 新しいタブで開く  |
| `F12`, `Ctrl/Cmd+Shift+I/J`              | 開発者ツール                   |

ショートカットは共有マップで定義され、UI にフォーカスがあるときはレンダラー、
Web ビューにあるときはメインプロセスが処理します。

## リポジトリ構成

```
apps/browser            Electron アプリ（main・preload・React UI）
  src/main              ウィンドウ、TabManager、SQLite、検証済み IPC
  src/renderer          Orbit UI（React 19 + zustand）
  tests/e2e             ビルド済みエントリーに対する Playwright
packages/shared         URL/オムニボックス/i18n/コマンド、共有型
packages/ipc-contract   Zod スキーマ + 型付き preload ブリッジ
packages/ui-theme       M3 トークン、テーマ、フォント、ロゴ、プリミティブ
scripts/generate-icons  依存なしの SVG/PNG 生成スクリプト
docs/design.md          デザイン・アーキテクチャ・セキュリティ
BENCHMARKS.md           実測値
```

`apps/search-web`、`crates/*`、`services/*`、`eval/`、`deploy/`、`tests/*` は
検索・広告ブロックのマイルストーン用に予約されています。

## マイルストーン 1 で動作するもの

- フレームなしウィンドウ、独自タイトルバーとウィンドウ操作。
- タブストリップ（縦・横）、ピン留め、閉じる、作成。
- オムニボックス：実ナビゲーション、内部ページ、検索、候補表示。
- オービットレール：アクセントリング、作成ダイアログ、ショートカット切替。
- キーボード操作対応のジャンプパレット。
- `orbit://home`、`orbit://history`、`orbit://bookmarks`、`orbit://settings`、
  `orbit://search`（プレースホルダー）。
- 履歴の検索・削除・消去、ブックマークの切替・検索・削除、よく見るサイト。
- テーマ（システム/ライト/ダーク/エクリプス）、6 アクセント、3 言語、
  モーション低減、主要ロールの WCAG AA コントラスト。
- `orbit.db` への永続化、遅延書き込み、セッション復元。
- Shield ポップオーバー（サイト別ステータスの枠。フィルタはバックエンド実装後）。
- ユニットテスト 37 件、E2E テスト 7 件、型チェックと本番ビルド。

## マイルストーン 1 に含まれないもの

- Rust 製検索エンジン、インデックス、広告ブロック（`crates/*`）、実際の
  Orbit Search 結果ページ。
- インストーラーと署名（electron-builder）、自動更新、クラッシュレポート。
- 拡張機能、同期、オービット以外のプロファイル、タブグループ、ダウンロード UI。
- サイトごとの権限プロンプト（現在はすべて拒否）。

## セキュリティ

- `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`、
  最小限の型付きブリッジだけを公開する preload。
- UI レンダラーには厳格な CSP。Web コンテンツは専用ビュー内でのみ動作。
- すべての `invoke` は Zod スキーマと送信元ウィンドウで検証され、汎用の
  `ipcMain.on` は存在しません。
- Web タブは `persist:orbit-<id>` パーティションを使用し、ナビゲーションは
  `http(s)`（内部は `orbit:`）に限定、権限リクエストは拒否されます。

詳細は [docs/design.md](docs/design.md)、実測値は
[BENCHMARKS.md](BENCHMARKS.md) を参照してください。

## ライセンス

MIT。
