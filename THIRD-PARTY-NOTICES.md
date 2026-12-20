# 第三方聲明

本專案改寫自 [Heartmorrow](https://github.com/HMDSimDev/heartmorrow)（The Unlicense，公有領域），
保留了它的語言模型連線層（`apps/server/src/llm/`）、結構化輸出重試機制與安裝／啟動腳本，
其餘（世界模擬、商店、小遊戲、資料庫等）已移除，遊戲本體重寫。本專案自己的程式碼同樣以
The Unlicense 釋出，見 [LICENSE.md](./LICENSE.md)。

相依套件不屬於上述授權，各自保留原授權（MIT／ISC／Apache-2.0），安裝時由 pnpm 下載到
`node_modules`，本 repo 不另外散布。主要有：Fastify 及其外掛、Zod、React、Vite、TypeScript、
Vitest、tsx、opencc-js（簡轉繁）。

`skills/` 裡的資料是整理過的說話習慣與短句範例，不含任何可辨識個人的資訊。

介面是自行設計的通訊軟體風格，與任何實際的通訊軟體產品無關。
