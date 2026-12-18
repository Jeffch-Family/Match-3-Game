# 泡泡糖果冒險（暫名）— 三消＋RPG

面向女性玩家、治癒可愛風的【三消＋RPG 冒險】遊戲，目標平台 Android 手機（直式 9:16），第 1 階段 MVP 為 1 關可玩原型。

## 文件
- [核心玩法企劃書 GDD](docs/GDD.md)
- [系統架構](docs/ARCHITECTURE.md)
- [MVP 開發階段規劃](docs/MVP_PLAN.md)

## 現況
- 階段：第 1 階段 MVP 已完成 1 關可玩原型（待實機試玩回饋打磨手感）。
- MVP 範圍：7×7 基礎三消 ＋ 4 消條紋 / L/T 愛心炸彈 / 5 消彩虹星星 ＋ 連鎖特效 ＋ 上半部角色攻擊 Boss；4 消方塊移至第 2 階段。
- 勝負規則：血量制。取消總步數限制，玩家與 Boss 都有 HP 血條；Boss 每隔固定步數攻擊扣玩家血，步數只作 Boss 蓄力計數。治療與護盾因此成立。
- 技術定案：Vite + TypeScript + 原生 HTML5 Canvas（不引入 Phaser 3），UI 以輕量 HTML/CSS 疊加 Canvas；先以網頁版在 Android 瀏覽器可玩驗證，再以 Capacitor 打包成 Android App（APK/AAB）。

## 本機執行
```bash
npm install
npm test        # core 單元測試
npm run dev     # 開發伺服器（手機同網段可開顯示的網址試玩）
npm run build   # 產出 dist/ 靜態網站
```

## 核心體驗一句話
消除糖果寶石，化作彩色泡泡魔法彈，由 Q 版夥伴發射打 Boss；連鎖越爽，技能卡充能越快，通關三選一強化，陪夥伴一起在馬卡龍魔法森林冒險。

## 手機試玩
- GitHub Pages（需在 repo Settings → Pages 將 Source 設為 GitHub Actions 後自動部署）：https://jeffch-family.github.io/Match-3-Game/
- 或本機 `npm run dev` 後，用手機瀏覽器開終端機顯示的區網網址。
