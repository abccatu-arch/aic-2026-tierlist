# Đặc tả Bàn giao Kỹ thuật: AIC 2026 Liquipedia Ban/Pick Tier List Web App

## 1. Mục tiêu & Phạm vi (Goal & Non-Goals)
- **Mục tiêu cốt lõi:** Xây dựng ứng dụng web Full-Stack đặt tại `e:\antigravity-new\aic_2026_tierlist\` tự động lấy dữ liệu Ban/Pick/Win/Lose thực tế từ Liquipedia Honor of Kings Wiki cho giải **Arena of Valor International Championship 2026** (`https://liquipedia.net/honorofkings/Arena_of_Valor_International_Championship/2026` và các subpage `/Statistics`, `/Swiss_Stage/Statistics`, `/Playoffs/Statistics`, `/Wildcard/Statistics`, đồng thời hỗ trợ dán URL giải Liquipedia HoK/AoV tùy chọn), tính điểm Meta bằng công thức thống kê (Bayesian Win Rate + Presence + Ban Pressure) và hiển thị **Tier List trực quan (S+, S, A, B, C, D)** có hỗ trợ:
  - Chọn vòng đấu (Main Event, Swiss Stage, Playoffs, Wildcard) hoặc dán URL Liquipedia tùy chỉnh.
  - 3 chế độ preset công thức xếp hạng (`Balanced Pro Meta`, `Win Rate Focused`, `Ban/Pick Priority`) + thanh trượt tùy chỉnh trọng số trực tiếp (`Presence`, `Bayesian WR`, `Ban Pressure`, `Min Presence`, `Prior Strength m`) + chuyển đổi giữa phân tầng thích ứng (`Adaptive Z-Score`) và ngưỡng cố định (`Fixed Cutoffs`).
  - Kéo-thả (Drag & Drop) để người dùng tự điều chỉnh vị trí tướng trên Tier List (lưu `localStorage`, có nút Reset).
  - Bảng thống kê đầy đủ có tìm kiếm & sắp xếp (Pick, W-L, WR%, Pick%, Blue/Red WR, Ban, Ban%, Presence%, Score, Tier).
  - Modal chi tiết từng tướng (Blue vs Red side performance, Top Teams `Played By Teams`, Synergies `Played With`, Matchups `Played Against`).
  - Xuất Tier List ra ảnh **PNG độ phân giải cao** (HTML5 Canvas dùng icon same-origin không bị lỗi CORS) và xuất dữ liệu **JSON / CSV**.
- **Ngoài phạm vi (Non-Goals):**
  - Không lưu trữ tài khoản người dùng / đăng nhập / cloud database.
  - Không scrape trang chi tiết từng trận đấu riêng lẻ (tránh spam request Liquipedia).
  - Không viết crawler bỏ qua rate-limit hay anti-bot của Liquipedia; chỉ dùng MediaWiki API chính thức (`api.php?action=parse`) kèm `User-Agent` hợp lệ, `Accept-Encoding: gzip`, disk cache TTL và cooldown 35 giây.
- **Phân loại mảng:** `App` | **Có viết/sửa code:** `Có -> Bắt buộc qua Chặng 2 Neon`

---

## 2. Danh sách File, Symbols & Hợp đồng Giao diện (Exact Target Files, Functions & Contracts)

### 2.1. Cấu trúc Thư mục Dự án (`e:\antigravity-new\aic_2026_tierlist\`)
- `final_spec.md` — Bản đặc tả 6 mục này (cập nhật mục 6 sau khi tham vấn Neon).
- `.env.example` — Mẫu biến môi trường (`PORT=5000`, `LIQUIPEDIA_USER_AGENT=...`, `CACHE_TTL_SECONDS=900`, `REFRESH_COOLDOWN_SECONDS=35`).
- `.gitignore` — Bỏ qua `.env`, `data/cache/`, `data/icons/`, `__pycache__/`, `.pytest_cache/`, `frontend/node_modules/`, `frontend/dist/`.
- `requirements.txt` — `flask`, `beautifulsoup4`, `lxml`, `requests`, `pytest`.
- `README.md` — Hướng dẫn cài đặt, chạy server, công thức tính điểm Tier List.
- `backend/__init__.py`
- `backend/config.py` — Class `AppConfig` đọc env vars, định nghĩa `AIC_2026_STAGES` mapping (`main_event`, `swiss_stage`, `playoffs`, `wildcard`).
- `backend/models.py` — Dataclasses & serialization helpers:
  - `RelatedStat(name: str, games: int, wins: int, losses: int, win_rate: float)`
  - `HeroStats(rank: int, name: str, slug: str, wiki_url: str, icon_path: str | None, picks: int, wins: int, losses: int, win_rate: float | None, pick_rate: float, blue_picks: int, blue_wins: int, blue_losses: int, blue_win_rate: float | None, red_picks: int, red_wins: int, red_losses: int, red_win_rate: float | None, bans: int, ban_rate: float, presence: int, presence_rate: float, played_by_teams: list[RelatedStat], played_with: list[RelatedStat], played_against: list[RelatedStat])`
  - `TournamentStats(page: str, title: str, stage_key: str | None, revid: int | None, total_games: int, blue_wins: int, blue_losses: int, red_wins: int, red_losses: int, heroes: list[HeroStats], fetched_at: str, source: str, stale_warning: str | None)`
  - `ScoringWeights(presence_weight: float = 0.45, winrate_weight: float = 0.35, ban_weight: float = 0.20, bayesian_prior_m: float = 6.0, min_presence: int = 1, mode: str = "adaptive", cutoffs: dict[str, float] | None = None)`
  - `TieredHero(hero: HeroStats, bayesian_win_rate: float, score: float, tier: str)`
- `backend/scoring.py`:
  - `compute_bayesian_win_rate(wins: int, picks: int, prior_m: float = 6.0) -> float`
  - `compute_hero_score(hero: HeroStats, total_games: int, weights: ScoringWeights) -> tuple[float, float]` -> `(bayesian_wr_pct, score_0_to_100)`
  - `assign_tiers(heroes: list[HeroStats], total_games: int, weights: ScoringWeights) -> dict` -> trả về danh sách `scored_heroes` và `tiers: dict[str, list[dict]]` (`S+`, `S`, `A`, `B`, `C`, `D`, `Unranked`).
  - Công thức chuẩn:
    - `WR_bayes = (W + 0.5 * m) / (P + m)` (khi `P == 0`, trả về `0.50`).
    - `WR_score = clamp((WR_bayes - 0.30) / 0.40, 0.0, 1.0)`.
    - `PR = clamp(presence / max(1, total_games), 0.0, 1.0)` (fallback dùng `hero.presence_rate / 100.0` nếu `total_games == 0`).
    - `BR = clamp(bans / max(1, total_games), 0.0, 1.0)`.
    - Chuẩn hóa trọng số: `w_sum = max(1e-9, w_pr + w_wr + w_br)`.
    - `score = round(100.0 * ((w_pr/w_sum)*PR + (w_wr/w_sum)*WR_score + (w_br/w_sum)*BR), 2)`.
    - Lọc `hero.presence < min_presence` -> gán tier `"Unranked"` (vẫn giữ trong bảng thống kê).
    - Phân tầng `adaptive` (Z-score trên nhóm đủ điều kiện `>= min_presence`): nếu `std < 1e-6` dùng ngưỡng cố định; ngược lại `z = (score - mean) / std`: `S+ >= 1.30`, `S >= 0.60`, `A >= 0.0`, `B >= -0.55`, `C >= -1.10`, `D < -1.10`.
    - Phân tầng `fixed`: mặc định `S+ >= 65`, `S >= 52`, `A >= 40`, `B >= 30`, `C >= 20`, `D < 20` (có thể override qua `cutoffs`).
- `backend/parser.py`:
  - `normalize_liquipedia_page(input_str: str) -> str`: nhận stage key, page path, hoặc full URL `https://liquipedia.net/honorofkings/...`; tự động nối `/Statistics` nếu input là URL trang chính giải đấu chưa kết thúc bằng `/Statistics`; chặn SSRF / domain ngoài `liquipedia.net/honorofkings/` và ký tự `..`.
  - `parse_statistics_html(html: str, page: str, title: str, revid: int | None) -> TournamentStats`:
    - Dùng `BeautifulSoup(html, "lxml")`.
    - Tìm tất cả `tr.character-stats-row`. Với mỗi row, lấy trực tiếp `tds = row.find_all("td", recursive=False)` (bắt buộc `recursive=False` vì `td[19]` chứa nested tables!).
    - Ánh xạ chính xác 20 cột đã xác minh trên live Liquipedia AIC 2026:
      - `td[0]`: rank
      - `td[1]`: hero name (`a[title]` hoặc text sau img), `wiki_url`, `icon_path` (ưu tiên URL `2x` trong `img['srcset']`, fallback `img['src']`, chuẩn hóa thành `/commons/images/...`).
      - `td[2..6]`: picks `∑, W, L, WR, %T`
      - `td[7..10]`: blue side `∑, W, L, WR`
      - `td[11..14]`: red side `∑, W, L, WR`
      - `td[15..16]`: bans `∑, %T`
      - `td[17..18]`: picks & bans (presence) `∑, %T`
      - `td[19]`: parse 3 bảng con theo tiêu đề `Played By Teams`, `Played With`, `Played Against` (lấy top 8 mỗi bảng).
    - Parse footer row cuối cùng của bảng cha (`42 games played`, `19W - 23L (45.24%)`, `23W - 19L (54.76%)`) bằng regex an toàn để lấy `total_games`, `blue_wins`, `blue_losses`, `red_wins`, `red_losses`.
- `backend/liquipedia_client.py`:
  - Class `LiquipediaClient`:
    - `fetch_tournament_stats(page: str, stage_key: str | None = None, force_refresh: bool = False) -> TournamentStats`
    - Disk JSON cache tại `data/cache/<sha256(page)>.json` với TTL (`CACHE_TTL_SECONDS`, mặc định 900s).
    - Rate-limit guard (thread-safe `threading.Lock`): nếu `force_refresh=True` nhưng lần gọi API gần nhất chưa qua `REFRESH_COOLDOWN_SECONDS` (35s), trả về cache hiện tại kèm `stale_warning="Cooldown active: đợi Xs trước khi làm mới từ Liquipedia"`.
    - Khi gọi `https://liquipedia.net/honorofkings/api.php?action=parse&page=<page>&format=json&prop=text|revid|displaytitle`: gửi `User-Agent` rõ ràng và `Accept-Encoding: gzip`, `timeout=20`.
    - Nếu Liquipedia trả 429/5xx/timeout và có cache cũ -> trả cache cũ với `source="stale_cache"` và `stale_warning`. Nếu không có cache -> raise `LiquipediaFetchError(status_code, code, message)`.
    - `fetch_hero_icon(icon_path: str) -> tuple[bytes, str]`: validate strict regex `^/commons/images/[A-Za-z0-9_./%-]+\.(png|jpg|jpeg|webp)$` (cấm `..`, `//`, `\`), cache ra `data/icons/<sha256(icon_path)>.<ext>`, kiểm tra `Content-Type` bắt đầu bằng `image/` và dung lượng `<= 2MB`.
- `backend/app.py`:
  - `create_app(config: AppConfig | None = None, client: LiquipediaClient | None = None) -> Flask`
  - Phục vụ static SPA từ `frontend/dist/` tại `/` và fallback routes không bắt đầu bằng `/api/`.
  - **API Contract (JSON):**
    - `GET /api/health` -> `200 { "status": "ok", "version": "1.0.0" }`
    - `GET /api/stages` -> `200 { "tournament": "Arena of Valor International Championship 2026", "source_url": "https://liquipedia.net/honorofkings/Arena_of_Valor_International_Championship/2026", "stages": [ { "key": "main_event", "label": "Main Event", "page": "..." }, ... ] }`
    - `GET /api/stats?stage=main_event&refresh=false` hoặc `?url=<liquipedia_url>&refresh=false`:
      - `200 { "meta": { "page", "title", "stage_key", "revid", "total_games", "blue_wins", "blue_losses", "red_wins", "red_losses", "fetched_at", "source", "stale_warning", "hero_count" }, "heroes": [...], "default_tierlist": { "weights": {...}, "tiers": {...} } }`
      - `400 { "error": { "code": "INVALID_PAGE", "message": "..." } }`
      - `404 { "error": { "code": "PAGE_NOT_FOUND", "message": "..." } }`
      - `429 / 502 { "error": { "code": "UPSTREAM_ERROR", "message": "..." } }`
    - `POST /api/tierlist/compute`:
      - Body: `{ "total_games": int, "heroes": [...], "weights": { ... } }`
      - `200 { "weights": {...}, "scored_heroes": [...], "tiers": {...} }`
      - `400 { "error": { "code": "INVALID_PAYLOAD", "message": "..." } }`
    - `GET /api/icon?path=/commons/images/...`:
      - `200` image binary với `Cache-Control: public, max-age=604800`
      - `400` nếu `path` không hợp lệ (chống SSRF).
- **Frontend (`frontend/` — Vite + React 18 + TypeScript):**
  - `frontend/package.json`, `tsconfig.json`, `vite.config.ts` (proxy `/api` -> `http://127.0.0.1:5000` khi dev, build ra `dist/`).
  - `frontend/src/types.ts` — TypeScript DTO khớp 100% Backend API.
  - `frontend/src/api.ts` — Typed fetch wrappers (`fetchStages`, `fetchStats`).
  - `frontend/src/utils/tierScoring.ts` — Bản mirror thuật toán tính điểm & phân tầng khớp tuyệt đối `backend/scoring.py` để slider phản hồi 0ms tức thì.
  - `frontend/src/utils/exportPng.ts` — Render toàn bộ Tier List ra `<canvas>` 2x HiDPI (header giải đấu + vòng đấu + tổng số game + các hàng S+/S/A/B/C/D với ảnh tướng từ `/api/icon` + điểm score) và tải xuống `aic-2026-tierlist-<stage>.png`.
  - `frontend/src/components/`:
    - `HeaderBar.tsx`, `SummaryStrip.tsx`, `ScoringControls.tsx`, `TierBoard.tsx`, `HeroCard.tsx`, `StatsTable.tsx`, `HeroDetailModal.tsx`.
  - **4 trạng thái UI bắt buộc (`App.tsx`):** `Idle` -> `Loading` -> `Success (kèm Empty State)` -> `Error`.

---

## 3. Các Lát cắt Thực thi Tuần tự (Ordered Slices)

- **Slice 0 (Khởi tạo & Cổng Neon):**
  - Chạy `init_project_folder.py aic_2026_tierlist` tạo `e:\antigravity-new\aic_2026_tierlist\`.
  - Ghi `final_spec.md`, `.env.example`, `.gitignore`, `requirements.txt`.
  - Thực hiện **Chặng 2 (`neon-code-consult`)**: spawn `neon-consultant` (`gemini-4-neon-high`, Read-Only) phản biện đặc tả, ghi kết quả vào Mục 6 của `final_spec.md`, `kill` worker. Nếu `ARCHITECTURE_BLOCKER` -> dừng gọi `enter_plan_mode`.
- **Slice 1 (Domain Models, Scoring Engine & HTML Parser + Unit Tests):**
  - Viết `backend/__init__.py`, `backend/config.py`, `backend/models.py`, `backend/scoring.py`, `backend/parser.py`.
  - Tạo `tests/fixtures/sample_stats.html` và viết `tests/test_scoring.py`, `tests/test_parser.py`.
  - Chạy `pytest tests/test_scoring.py tests/test_parser.py -v`.
- **Slice 2 (Liquipedia API Client, Disk Cache, Cooldown & SSRF-Safe Icon Proxy):**
  - Viết `backend/liquipedia_client.py`.
- **Slice 3 (Flask API Server & Integration Tests):**
  - Viết `backend/app.py` và `tests/test_api.py`.
  - Chạy `pytest -v`.
- **Slice 4 (Frontend React + Vite + TypeScript UI, Build & Live Smoke Verification):**
  - Khởi tạo `frontend/`, cài packages, viết components + styles + PNG/CSV/JSON export.
  - Chạy `npx tsc --noEmit` và `npm run build`.
  - Viết `README.md`.
  - Chạy live smoke test với Liquipedia AIC 2026 thực tế.

---

## 4. Cạm bẫy & Bất biến (Pitfalls, Edge Cases, Seeds & Invariants)

1. **Nested Tables trong Liquipedia (`td[19]`):** Bắt buộc dùng `row.find_all("td", recursive=False)`.
2. **Liquipedia API Rate Limit & Terms of Use:** Gửi `User-Agent` mô tả rõ app + `Accept-Encoding: gzip`, disk cache TTL 900s, cooldown 35s, fallback `stale_cache`.
3. **Tướng chỉ bị Ban (`picks == 0`, `bans > 0`) & Tướng 1 trận (`1W-0L`):** `WR == "-"` -> `None`, Bayesian `WR_bayes = (W + 0.5*m)/(P + m)` tránh chia cho 0 và giảm nhiễu mẫu nhỏ.
4. **SSRF & Path Traversal Protection:** Validate chặt `/api/icon?path=...` và `/api/stats?url=...`.
5. **Consistency giữa Backend & Frontend Scoring:** Đảm bảo công thức và tie-break đồng nhất 100%.
6. **PowerShell 5.1 trên Windows:** Không dùng `&&` hay `||`; dùng `;` và kiểm tra `$LASTEXITCODE`.
7. **Không rò rỉ Secret / Không ghi file rác ra workspace gốc:** Mọi file nằm gọn trong `e:\antigravity-new\aic_2026_tierlist\`.

---

## 5. Lệnh Kiểm chứng & Đầu ra Kỳ vọng (Exact Verification Commands & Expected Output)

1. `Set-Location "e:\antigravity-new\aic_2026_tierlist"; pytest tests/test_scoring.py tests/test_parser.py -v` -> Exit code `0`, all PASS.
2. `Set-Location "e:\antigravity-new\aic_2026_tierlist"; pytest -v` -> Exit code `0`, all PASS.
3. `Set-Location "e:\antigravity-new\aic_2026_tierlist\frontend"; npx tsc --noEmit; if ($LASTEXITCODE -eq 0) { npm run build }` -> Exit code `0`, tạo ra `frontend/dist/index.html`.
4. Live End-to-End Smoke Verification với dữ liệu thật từ Liquipedia AIC 2026 -> all PASS.

---

## 6. Neon Code Advisory & Điều kiện Re-plan (Neon Gate + Re-plan if:)

- **Neon Code Advisory (`VERDICT: APPROVE_WITH_NOTES`):**
  1. **API Payload & Schema Parity:** `GET /api/stats` (`default_tierlist`) và `POST /api/tierlist/compute` dùng chung cấu trúc gọn nhẹ `{ weights, scored_heroes: [{ slug, bayesian_win_rate, score, tier }], tiers: { "S+": [slug, ...], ... } }` tránh nhân 3 payload `HeroStats`. `bayesian_win_rate` thống nhất thang `0..100` (%).
  2. **Scoring Parity & Edge Cases:** Kiểm tra input `prior_m >= 0`, `min_presence >= 0`, weights `>= 0`, tổng > 0, không `NaN`/`Inf` (trả `400 INVALID_PAYLOAD`). Khi `total_games == 0`, cả `PR` và `BR` fallback sang `presence_rate/100` và `ban_rate/100`. Z-score dùng `ddof=0`, fallback `fixed` khi số tướng đủ điều kiện `< 2` hoặc `std < 1e-6`. Tie-break deterministic `(-score, -presence, -wins, -bans, name.lower())` và làm tròn `round_half_up_2` đồng nhất Python/TS.
  3. **Security (SSRF, Redirects, SVG XSS, DoS):** Mọi `requests.get` đặt `allow_redirects=False`. `/api/icon` giải mã `unquote()` kiểm tra traversal/null/query trên cả raw & decoded, chỉ cho phép `Content-Type` thuộc `{"image/png", "image/jpeg", "image/webp"}` (cấm `image/svg+xml`), thêm `X-Content-Type-Options: nosniff`, stream giới hạn `2MB`. `normalize_liquipedia_page` validate chặt `https://liquipedia.net/honorofkings/...` và truyền `page` qua `params={...}`.
  4. **Concurrency, Cache & Cooldown:** Dùng global upstream cooldown (tránh bấm nhiều tab gây 429) kết hợp per-page lock (không giữ lock tổng suốt HTTP call), ghi cache atomic qua `.tmp` + `os.replace()`, xử lý file cache lỗi JSON như cache miss.
  5. **Parser & MediaWiki API:** Parse footer chỉ từ `tr` cấp 1 trực tiếp (tránh dính `tr` của nested table ở hero cuối); map `{"error": {"code": "missingtitle"}}` thành `404 PAGE_NOT_FOUND`; hỗ trợ trang `0 games played`; parse `srcset` bằng regex lấy độ phân giải cao nhất.
  6. **Frontend & Export:** Namespace `localStorage` overrides theo `page`; `/api/*` không tồn tại trả JSON `404`; PNG export dùng `Promise.allSettled`; CSV thêm UTF-8 BOM `\uFEFF`.
- **Re-plan if:**
  - `npm install` bị chặn mạng hoặc thất bại 2 lần liên tiếp.
  - Liquipedia chặn `api.php` bằng Cloudflare/anti-bot dù đã gửi `User-Agent` + `gzip` hợp lệ, hoặc subpage thực tế đổi cấu trúc cột (`!= 20` cột / đổi class `character-stats-row`).
  - Bất kỳ bước build hoặc `pytest` thất bại 2 lần liên tiếp mà nguyên nhân không nằm ở typo hiển nhiên.
  - Cần thay đổi hợp đồng API hoặc thêm thư viện Python ngoài `flask`, `beautifulsoup4`, `lxml`, `requests`, `pytest`.

---

## 7. Mở rộng v1.1 (User Follow-up): Toàn bộ Tướng + Down-Tier mẫu nhỏ & Xếp hạng Blue/Red Side
- `ScoringWeights` bổ sung `side: "all" | "blue" | "red"`, `low_sample_threshold: int = 3`, `down_tier_steps: int = 1`, `min_presence: int = 0` (hiển thị toàn bộ tướng đã xuất hiện lên `S+..D`, hạ bậc tướng mẫu nhỏ).
- `TieredHero` bổ sung `base_tier`, `down_tiered`, `effective_sample`, `side_pick_share`.
- `GET /api/stats` trả thêm `side_tierlists: { blue, red }`.
- Frontend bổ sung Draft Side Selector (`All`, `Blue Side`, `Red Side`), chế độ so sánh song song `SideCompareBoard.tsx`, badge `↓` down-tier + `B-Fav`/`R-Fav` trên `HeroCard.tsx`, cột `Blue Tier` / `Red Tier` trong `StatsTable.tsx`, và cập nhật `exportPng.ts` / CSV export.
