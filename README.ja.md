<p align="center">
  <img src="packages/ui-theme/assets/orbit-mark.svg" width="72" height="72" alt="Orbit ロゴ" />
</p>

<h1 align="center">Orbit</h1>

<p align="center">すべてがあなたの周りを巡るブラウザ。</p>

<p align="center">
  <a href="https://github.com/bouhlel-dev/orbit-browser/releases/download/v0.2.0/Orbit-Setup-0.2.0-x64.exe">
    <img src="https://img.shields.io/badge/%E3%83%80%E3%82%A6%E3%83%B3%E3%83%AD%E3%83%BC%E3%83%89-Windows%E7%94%A8%20Orbit-6750A4?style=for-the-badge&logo=github" alt="Windows用 Orbit をダウンロード" />
  </a>
</p>

<p align="center">
  <sub>Windows x64 · 未署名 NSIS インストーラー · <a href="https://github.com/bouhlel-dev/orbit-browser/releases/latest">リリースノートとチェックサム</a></sub>
</p>

<p align="center">
  <sub><strong>v0.2.0</strong> は AI/Orbito リリースです。<a href="https://github.com/bouhlel-dev/orbit-browser/releases/tag/v0.1.1">v0.1.1</a> は以前の安定版（非AI）として引き続き利用できます。</sub>
</p>

Orbit は Electron と Chromium で作られたデスクトップブラウザです。従来の
ブラウザ UI を **Orbit（ワークスペース）** に置き換え、タブ・履歴・
ブックマークを色分けされたリングで整理します。UI は Material Design 3 の
動的ロールで構成され、英語・フランス語・日本語に対応しています。

> **状態: v0.2.0 - Orbito AI + シークレットタブ + 音声（Windows、未署名）。**
> Orbit は GitHub Releases で NSIS インストーラーを配布し、`electron-updater`
> で更新確認を行います。コード署名は未設定のため、Windows で「発行元不明」の
> 警告が表示される場合があります。macOS/Linux ビルドは手動です。

## プレビュー

<video src="https://github.com/bouhlel-dev/orbit-browser/raw/main/docs/media/demo.mp4" poster="https://github.com/bouhlel-dev/orbit-browser/raw/main/docs/media/01-home.png" controls width="100%"></video>

[MP4 デモを見る](docs/media/demo.mp4) · [GIF プレビュー](docs/media/demo.gif)

スクリーンショットとデモは、`pnpm --filter @orbit/browser media` で実際の
Electron シェルから **Eclipse**（完全な黒）モードで撮影しています。

![1. Orbito のあるホーム - Eclipse](docs/media/01-home.png)

![2. Orbito アシスタント - Eclipse](docs/media/02-assistant.png)

![3. AI 設定 - Eclipse](docs/media/03-settings.png)

![4. ジャンプパレット - Eclipse](docs/media/04-jump.png)

![5. ローカル検索 - Eclipse](docs/media/05-search.png)

![6. シールド - Eclipse](docs/media/06-shield.png)

![7. シークレットタブ - Eclipse](docs/media/07-incognito.png)

## 主な特徴

- **Orbito ブラウザ内アシスタント。** ホーム上の Visi キャラクターが、
  ナビゲーション、タブの開閉、ブックマーク/履歴管理、検索、ページ本文の
  読み取り、クリック/入力/スクロールを実行できます（設定で無効化可能）。
  オフラインのデモモード、または Gemini / OpenAI 互換エンドポイントの
  BYOK に対応。API キーは `safeStorage` でメインプロセスにのみ保存されます。
- **音声操作。** 連続したマイク取得、VAD、メインプロセスでの文字起こし
  （精度重視の Gemini BYOK、フォールバックとして Windows オフライン SAPI）。
  音声言語は UI に追従、または明示的に指定できます。
- **Chromium エンジン、Orbit UI。** 各タブは本物の `WebContentsView`。
  Orbit は独自の描画エンジンを持ちません。
- **Orbit（ワークスペース）。** 6 つのアクセント、レールのリング表示、
  `Ctrl+1–6` 切り替え、Orbit ごとに分離されたセッション。
- **シークレットタブ。** 一時的な `orbit-incognito` パーティション。
  履歴やセッション復元に保存されず、最後のシークレットタブを閉じると
  データが消去されます。
- **高速オムニボックス。** URL/ファイル/検索の正規化と、履歴・ブックマーク・
  開いているタブのあいまい検索。ネットワーク不要。
- **ジャンプパレット。** `Ctrl+Space` でタブ・ブックマーク・URL を即検索。
- **Material Design 3。** すべての色は生成された M3 ロール。UI にハードコード
  された色はありません。ライト/ダーク/完全な黒の **Eclipse** テーマ。
- **ローカルデータ。** 履歴、ブックマーク、ワークスペース、設定、セッションは
  ローカル SQLite（sql.js）に保存。外部送信はありません。
- **堅牢な IPC。** sandbox、context isolation、最小限の型付き preload、
  チャンネル許可リストと Zod 検証。

## 必要環境

- Node.js **22+**（Node 24 で開発）
- pnpm **10**（`corepack enable && corepack prepare pnpm@10.15.0 --activate`）
- デスクトップセッションがある Windows / macOS / Linux

## クイックスタート

```bash
pnpm install          # 依存関係と Electron をインストール
pnpm dev              # electron-vite 開発サーバー + Electron 起動
```

本番ビルドとプレビュー:

```bash
pnpm build            # main / preload / renderer をバンドル
pnpm start            # ビルド済みアプリを起動
```

品質チェック:

```bash
pnpm typecheck        # 全パッケージの TypeScript チェック
pnpm test             # 単体テスト
pnpm e2e              # Playwright で実際の Electron アプリをテスト
pnpm format           # Prettier
pnpm icons            # SVG/PNG アセット再生成
```

## キーボードショートカット

| ショートカット                           | 動作                            |
| ---------------------------------------- | ------------------------------- |
| `Ctrl/Cmd+Space`                         | ジャンプを開く                  |
| `Ctrl/Cmd+L`, `F6`                       | オムニボックスにフォーカス      |
| `Ctrl/Cmd+T` / `Ctrl/Cmd+W`              | 新しいタブ / タブを閉じる       |
| `Ctrl/Cmd+Shift+N`                       | 新しいシークレットタブ          |
| `Ctrl/Cmd+Shift+A`                       | Orbito アシスタントの表示切替   |
| `Ctrl/Cmd+R` / `Ctrl/Cmd+Shift+R`        | 再読み込み / 強制再読み込み     |
| `Ctrl/Cmd+H`                             | 履歴                            |
| `Ctrl/Cmd+Shift+O`                       | ブックマーク                    |
| `Ctrl/Cmd+,`                             | 設定                            |
| `Ctrl/Cmd+Tab` / `Ctrl/Cmd+Shift+Tab`    | 次 / 前のタブ                   |
| `Ctrl/Cmd+1–6`                           | Orbit を切り替え                |
| `Ctrl/Cmd++`, `Ctrl/Cmd+-`, `Ctrl/Cmd+0` | 拡大 / 縮小 / リセット          |
| `Alt+←`, `Alt+→`                         | 戻る / 進む                     |
| オムニボックスで `Enter` / `Ctrl/Cmd+Enter` | ここで開く / 新しいタブで開く |
| `F12`, `Ctrl/Cmd+Shift+I/J`              | 開発者ツール                    |

## リポジトリ構成

```
apps/browser            Electron アプリ（main / preload / React renderer）
  src/main              ウィンドウ、TabManager、SQLite、検証済み IPC、AI/STT
  src/renderer          Orbit UI（React 19 + zustand）
  tests/e2e             Playwright E2E
packages/core           Rust 製 URL/omnibox コア + JS フォールバック
packages/shared         URL/omnibox/i18n/コマンド、共有型
packages/ipc-contract   Zod スキーマ + 型付き preload ブリッジ
packages/ui-theme       M3 トークン、テーマ、フォント、ロゴ
docs/design.md          設計・アーキテクチャ・セキュリティ
docs/media/             スクリーンショット + デモ動画
```

## 現在の状態

- **M1 シェル:** Electron シェル、`WebContentsView` タブ、オムニボックス、履歴/ブックマーク、Orbit、テーマ、i18n、セキュリティ基盤、e2e。
- **M2 コア:** Rust コア（URL/クエリ/ランキング/インデックス）+ napi ブリッジ + JS フォールバック。
- **M3 Shield:** ローカル広告/トラッカーブロック、サイト別制御、権限プロンプト。
- **M4 ローカル検索:** 履歴/ブックマーク/タブのインメモリ検索。
- **M5 Orbit Search:** ローカル crawl/index パイプライン + 検索 Web アプリ + IPC 統合。
- **M6 パッケージ/リリース:** electron-builder、未署名 Windows NSIS、GitHub Releases、`electron-updater`。
- **AI/Orbito (v0.2.0):** Visi アシスタント、ブラウザ操作ツール、オフラインデモ、Gemini/OpenAI 互換 BYOK、連続音声入力 + メインプロセス STT、シークレットタブ。`v0.1.1` は以前の安定版（非AI）です。

## 既知の制限

- 検索クローラー/インデックスは最小限のローカルパイプライン（単一プロセス）。
- コード署名/公証は未対応。Windows インストーラーは未署名です。
- macOS/Linux の配布物は自動公開していません。
- ネイティブ Rust N-API ビルドはこの環境では `libnode` import library が必要。JS フォールバックが有効。
- Windows オフライン音声認識（SAPI）は精度が低めのフォールバックです。高精度には Gemini BYOK を使用してください。
- 拡張機能、同期、ダウンロード UI、タブグループ、プロファイル、クラッシュレポートは未実装。

## セキュリティ

- `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`、最小限の型付き preload。
- chrome renderer は厳格な CSP。Web コンテンツは独立した view のみで実行。
- すべての `invoke` は Zod スキーマと送信元ウィンドウで検証。
- Web タブは `persist:orbit-<id>` パーティションを使用。ナビゲーションは `http(s)`（および内部 `orbit:`）に制限。
- AI API キーは `safeStorage` でメインプロセスに保存され、renderer スナップショットには含まれません。

詳細は [docs/design.md](docs/design.md) と [BENCHMARKS.md](BENCHMARKS.md) を参照してください。

## ライセンス

MIT.
