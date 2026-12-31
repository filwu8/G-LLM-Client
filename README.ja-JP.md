# G-LLM Client

[简体中文](./README.md) | [繁體中文](./README.zh-TW.md) | [English](./README.en-US.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Español](./README.es-ES.md) | [Português (Brasil)](./README.pt-BR.md) | [Deutsch](./README.de-DE.md) | [Français](./README.fr-FR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md)

現在のコードバージョン：[V2.0.46](docs/releases/v2.0.46.md)

> 自社開発のクロスプラットフォーム デスクトップ AI ワークベンチ。自分のモデルと API キーを使い、ローカルファーストのクライアント一つで会話、ファイル理解、ナレッジ参照、スクリーンショット質問、ワークスペース作業を完結できます。

[クライアントをダウンロード](https://llm.gprophet.com/download) · [Microsoft Store](https://apps.microsoft.com/detail/9MVD547V4ZN9) · [Mac App Store](https://apps.apple.com/app/id6830715482) · [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases)

## 選ぶ理由

- **3 プラットフォームで一貫、完全自社開発**：Windows / macOS / Linux で統一された体験。Windows はトレイとフローティング クイック チャットに対応、macOS 版は Developer ID 署名と Apple 公証済みで、上流クライアントの流用ではありません。
- **モデルもデータも自分で管理**：API キーは自分で持ち、G-LLM ゲートウェイ、OpenAI 互換プロバイダー、Anthropic / Gemini ネイティブ プロトコルに対応。会話・アシスタント・ナレッジ ベース・メモリはまずローカルに保存し、チャット、API キー、ファイル、スクリーンショット、ナレッジ ベースの内容を収集しません。
- **アシスタント優先、チャットだけではない**：シーンごとにアシスタントを作成・選択でき、統括アシスタント「Weiwo」は複雑なタスクを複数の専門アシスタントへ並列で割り当てます。
- **実際に手を動かすワークスペース エージェント**：許可されたディレクトリ内でファイルの読み書き、スクリプト実行、制御されたブラウザーの操作が可能。Windows は OS レベルの書き込み分離サンドボックスを備え、操作はその都度承認され、記憶した許可ルールは確認・取り消しできます。

## こんな人に向いています / 向いていません

- **向いている**：自分のモデルを持ちたい、ローカル データとプライバシーを重視したい、3 プラットフォームで一貫したデスクトップ体験が必要な個人とチーム。ホワイトラベル、OEM、オンプレミス導入が必要な企業にも（[商用ライセンス](./COMMERCIAL_LICENSE.md)参照）。
- **向いていない**：設定ゼロで特定ベンダーのホスト型チャット サービスをそのまま使いたい方。本プロジェクトではモデル プロバイダーと API キーを自分で用意する必要があります。

## ライセンスとバージョン

V1.1.0 から [BUSL-1.1](./LICENSE) を採用：個人利用と企業内業務利用は無料。ホワイトラベル、OEM、再販、競合他社による配布、第三者向けホスティング・管理サービスの提供には[商用ライセンス](./COMMERCIAL_LICENSE.md)が必要です。各バージョンの転換日は同梱の `LICENSE` に従います。Microsoft Store の現在の公開版は V2.0.45（V2.0.46 は審査中）で、[Store ページ](https://apps.microsoft.com/detail/9MVD547V4ZN9)が基準です。

## 主な機能

- 役割別アシスタントと、モデル、Skill、ツール、連携アシスタントの設定。
- 許可したフォルダー内でのファイル読み取り、編集、生成と作業状況の表示。
- 自律目標モードによる計画、ツール実行、継続作業、成果物の検証。
- クラウド、ローカル、LAN 上の OpenAI-compatible API に対応。
- Web 検索、画像生成モデル、ナレッジベース、クイックチャット、ローカル利用統計。
- 会話、設定、作業データは既定でローカルに保存。

## インストール

[ダウンロードページ](https://llm.gprophet.com/download)または [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases) から、お使いの OS 向けビルドを入手してください。

## ドキュメントとライセンス

詳細で継続的に更新される情報は、[簡体字中国語 README](./README.md)または [English README](./README.en-US.md) を参照してください。V1.1.0 以降は BUSL-1.1 が適用され、変換日は各リリースの `LICENSE` に記載されています。V1.0.10 以前は、対応するタグの AGPL-3.0-only が適用されます。
