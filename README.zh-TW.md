# G-LLM Client

[简体中文](./README.md) | [繁體中文](./README.zh-TW.md) | [English](./README.en-US.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Español](./README.es-ES.md) | [Português (Brasil)](./README.pt-BR.md) | [Deutsch](./README.de-DE.md) | [Français](./README.fr-FR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md)

目前程式碼版本：[V2.0.47](docs/releases/v2.0.47.md)

> 自研的跨平台桌面 AI 工作台：用你自己的模型與 API Key，在一個本地優先的用戶端裡完成對話、檔案理解、知識引用、截圖提問與工作區任務。

[下載用戶端](https://llm.gprophet.com/download) · [Microsoft Store](https://apps.microsoft.com/detail/9MVD547V4ZN9) · [Mac App Store](https://apps.apple.com/app/id6830715482) · [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases)

## 為什麼選擇它

- **三端一致、完全自研**：Windows / macOS / Linux 統一體驗，Windows 提供系統匣與懸浮快速對話；macOS 經 Developer ID 簽署與 Apple 公證，無上游換殼相依。
- **模型與資料由你掌控**：自帶 API Key，支援 G-LLM 閘道、OpenAI 相容供應商及 Anthropic / Gemini 原生協定；對話、助手、知識庫與記憶優先保存在本機，不蒐集聊天、API Key、檔案、截圖與知識庫內容。
- **助手優先，不只聊天**：依情境建立或選擇助手，總控助手「帷幄」可把複雜任務拆給多個專業助手並行處理。
- **能動手的工作區 Agent**：在授權目錄內讀改檔案、執行指令稿、接管受控瀏覽器；Windows 提供 OS 級寫入隔離沙箱，操作逐次審批，授權規則可查可撤銷。

## 適合誰 / 不適合誰

- **適合**：希望自帶模型、重視本地資料與隱私、需要三端一致桌面體驗的個人和團隊；以及需要白牌、OEM 或私有化部署的企業（見[商業授權](./COMMERCIAL_LICENSE.md)）。
- **不適合**：希望零設定、直接使用某家廠商託管聊天服務的使用者——本專案需要你提供自己的模型供應商與 API Key。

## 授權與版本

V1.1.0 起採用 [BUSL-1.1](./LICENSE)：個人使用與企業內部業務使用免費；白牌、OEM、轉售、競品分發及向第三方提供託管或管理服務需[商業授權](./COMMERCIAL_LICENSE.md)。各版本轉換日期以隨包 `LICENSE` 為準。Microsoft Store 目前公開版為 V2.0.46（V2.0.47 已提交認證），以 [Store 頁面](https://apps.microsoft.com/detail/9MVD547V4ZN9) 為準。

## 核心功能

- 建立不同職責的助手，並設定模型、Skill、工具和可協作助手。
- 在使用者授權的資料夾中讀取、修改與產生檔案，並顯示執行過程。
- 自主目標模式可規劃步驟、呼叫工具、持續執行並驗證交付成果。
- 支援 OpenAI-compatible 雲端、本機與區域網路 API。
- 支援聯網搜尋、圖片生成模型、知識庫、快速對話與本機使用統計。
- 對話、設定與工作資料預設保存在本機。

## 安裝

請前往[下載頁面](https://llm.gprophet.com/download)或 [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases) 取得適用於您系統的版本。

## 文件與授權

完整且持續更新的說明請參閱[簡體中文 README](./README.md)或 [English README](./README.en-US.md)。V1.1.0 起採用 BUSL-1.1；各版本的轉換日期以該版本隨附的 `LICENSE` 為準。V1.0.10 與更早版本沿用其發布標籤中的 AGPL-3.0-only。
