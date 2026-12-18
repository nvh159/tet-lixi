# Lì Xì May Mắn – Bốc thăm lì xì Tết (React + Vite + Firebase Realtime DB)

## 1. Tạo Firebase (miễn phí, ~3 phút)
1. https://console.firebase.google.com → Add project → Add app (Web `</>`) → copy config.
2. Build → **Realtime Database** → Create database → Rules dán:
   `{ "rules": { "rooms": { "$id": { ".read": true, ".write": true } } } }`
3. Copy `.env.example` thành `.env`, điền 5 giá trị (databaseURL có dạng https://xxx-default-rtdb.firebaseio.com).

## 2. Chạy thử
npm install && npm run dev

## 3. Deploy Vercel
Đẩy lên GitHub → Vercel → Import → thêm 5 biến VITE_FIREBASE_* trong Environment Variables → Deploy.
(Dùng hash-routing nên không cần cấu hình rewrite.)
