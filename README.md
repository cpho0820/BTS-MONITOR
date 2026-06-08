# BTS 台灣演唱會拓元釋票監控

這是一個純前端 Web App，用來監控指定的拓元售票頁面是否出現可能可購買的票券狀態。

## 功能

- 可同時監控多個 BTS 演唱會場次
- 可設定不同票價或區域關鍵字
- 手動更新與自動更新
- 自訂更新間隔，預設 5 分鐘
- 顯示最後更新時間與最後成功連線時間
- 偵測到可能釋票時顯示醒目通知、播放提示音、觸發瀏覽器通知
- 支援監控紀錄匯出 CSV
- 支援深色模式
- 支援 Telegram Bot 通知
- 支援 Discord Webhook 通知

## 使用方式

1. 開啟 `index.html`。
2. 填入拓元售票頁網址。
3. 填入票價或區域關鍵字，例如 `VIP, 5800, 4800, 搖滾區`。
4. 按「手動更新」測試一次。
5. 按「開始監控」啟動自動檢查。

## 部署

此專案只需要靜態檔案，可部署到 GitHub Pages、Netlify、Vercel 或任何靜態網站主機。

若使用 GitHub Pages：

1. 進入 repo 的 `Settings`。
2. 找到 `Pages`。
3. Source 選擇 `Deploy from a branch`。
4. Branch 選擇 `main`，資料夾選擇 `/root`。
5. 儲存後等待 GitHub Pages 完成部署。

## CORS 注意事項

拓元網站可能不允許瀏覽器跨站直接讀取頁面內容。若監控時出現連線失敗，請使用自己的 CORS proxy，並在 App 內的「CORS 代理網址」填入代理前綴。

代理網址支援兩種格式：

- `https://your-proxy.example.com/?url=`
- `https://your-proxy.example.com/?url={url}`

## 重要提醒

本工具只協助監控公開頁面文字狀態，不會自動購票，也不會繞過任何售票系統規則。請遵守拓元售票規範與活動主辦單位規定。
