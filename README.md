---
title: AIC 2026 Tier List
emoji: 🏆
colorFrom: yellow
colorTo: red
sdk: docker
app_port: 7860
pinned: false
---

# AIC 2026 Liquipedia Ban/Pick Meta Tier List

Ứng dụng web thu thập dữ liệu Ban/Pick/Win/Lose thực tế từ **Liquipedia Honor of Kings Wiki** cho giải đấu **Arena of Valor International Championship 2026** và tự động xếp hạng Tier List (`S+`, `S`, `A`, `B`, `C`, `D`) theo tổng thể hoặc từng bên Xanh (First Pick) / Đỏ (Counter Pick), kèm cơ chế hạ bậc mẫu nhỏ (Down-Tier).

## Deploy Lên Hugging Face Spaces (Miễn Phí, Công Khai)

1. Đăng nhập [huggingface.co/spaces](https://huggingface.co/spaces) và bấm **Create new Space**.
2. Điền tên Space (ví dụ `aic-2026-tierlist`), chọn **Space SDK: Docker** (Blank template), **Visibility: Public** rồi tạo Space.
3. Đưa toàn bộ thư mục `e:\antigravity-new\aic_2026_tierlist\` lên Space bằng một trong 2 cách:
   - **Cách A (Upload trên web):** Vào tab **Files** -> **Add file** -> **Upload files**, kéo thả các thư mục `backend/`, `frontend/` (trừ `node_modules/` và `dist/`), cùng `Dockerfile`, `.dockerignore`, `requirements.txt`, `README.md`.
   - **Cách B (Git push):** Clone repo Space về rồi copy các file trên và `git push`.
4. *(Khuyên làm)* Vào tab **Settings** -> **Variables and secrets** -> **New variable**, đặt:
   - `LIQUIPEDIA_USER_AGENT` = `AICTierListTool/1.0 (https://huggingface.co/spaces/<ten-tai-khoan>/<ten-space>; <email-cua-ban>)`
5. Đợi 2–3 phút để Hugging Face build Docker xong, sau đó chia sẻ đường link `https://huggingface.co/spaces/<ten-tai-khoan>/<ten-space>` (hoặc Direct URL `https://<ten-tai-khoan>-<ten-space>.hf.space`) cho mọi người dùng ngay!

---

## Cài Đặt & Chạy Cục Bộ (Local)

### 1. Cài đặt Backend (Python 3.10+)
```powershell
pip install -r requirements.txt
```

### 2. Build Frontend (Node 18+)
```powershell
cd frontend
npm install
npm run build
cd ..
```

### 3. Chạy ứng dụng
```powershell
python -m backend.app
```
Mở trình duyệt tại `http://127.0.0.1:5000`.

### 4. Chạy kiểm thử tự động
```powershell
python -m pytest -v
```

## Công thức Xếp hạng Meta
- **Bayesian Win Rate:** `WR_bayes = (W + 0.5 * m) / (P + m)` — giảm nhiễu từ tướng chỉ xuất hiện 1–2 trận và xử lý an toàn tướng bị ban 100% (`P = 0`).
- **Low-Sample Down-Tier:** Toàn bộ tướng đã xuất hiện đều được xếp hạng; tướng dưới ngưỡng `low_sample_threshold` tự động bị hạ bậc (`down_tier_steps`) thay vì bị ẩn.
- **Blue vs Red Side:** Tính điểm và so sánh riêng bên Xanh (First Pick) và bên Đỏ (Counter Pick) dựa trên Side Picks, Side Bayesian WR và áp lực Ban tổng.
