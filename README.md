# may-bakery-site: Tiệm bánh Mây, đặt trước hộp quà Tết 2027

> **English summary.** A pre-order microsite for a small Vietnamese bakery's Lunar New Year gift boxes. One Cloudflare Worker (Hono) serves the React landing page, the order API (zod validation shared with the form, D1, rate limiting) and an admin page behind Cloudflare Access with Keycloak as the identity provider; the Worker verifies the Access JWT itself and fails closed. 181 unit tests run in CI. It is a portfolio demo, not a real shop: the page says so, is kept out of search results, and orders are deleted after 30 days. The rest of this README is in Vietnamese.

Microsite cho một tiệm bánh nhỏ: landing page Tết (làm cho điện thoại trước), form đặt trước hộp quà, và trang quản trị để chủ tiệm và quản lý xem, xử lý, xuất đơn. Toàn bộ chạy trên gói free của Cloudflare: **một Worker** phục vụ cả trang tĩnh lẫn API, dữ liệu ở **D1**, chống spam bằng **Rate Limiting binding**, `/admin` được bảo vệ bởi **Cloudflare Access + Keycloak** và Worker **tự verify JWT** của Access.

Tiệm, sản phẩm, địa chỉ và số điện thoại đều giả định. Trang công khai ghi rõ là trang mẫu, có `noindex` để không lên kết quả tìm kiếm, và đơn tự xoá sau 30 ngày (xem [Quyết định bảo mật](#quyết-định-bảo-mật)).

Đây là project luyện tập theo đề bài microsite của team (3 milestone, xem [Tiến độ](#tiến-độ)). Theme đăng nhập Keycloak của tiệm nằm ở repo theme nội bộ của team, ảnh chụp ở mục [M3](#tiến-độ).

- Bản chạy thật: `https://may-bakery-site.<subdomain>.workers.dev` (chưa deploy, xem [Tiến độ](#tiến-độ))
- Ảnh: ba hộp quà (nắp mở được, bên trong có bánh, mứt, trà) và cành mai là SVG tự vẽ trong `src/public/art.tsx`; `public/img/` giữ logo và bản tĩnh cho ảnh chia sẻ `public/og-tiem-banh-may.png` (1200×630), render từ `scripts/og-image.html` bằng `node scripts/make-og.mjs`. Font Be Vietnam Pro cho chữ thường, Playfair Display cho tiêu đề (cả hai SIL OFL, qua `@fontsource`; trang báo không có quyền do Worker trả thẳng nên dùng bản sao trong `public/fonts/`). Ngày nhận chọn bằng dải 17 ô ngày có kèm ngày âm lịch (13 – 29 tháng Chạp) thay cho ô lịch của trình duyệt.

| Trang Tết trên điện thoại | Đặt trước thành công | Trang quản trị trên điện thoại |
|---|---|---|
| ![Trang Tết, màn đầu trên điện thoại 390px](docs/screenshots/landing-390.png) | ![Form đặt trước báo thành công với mã đơn MAY-XXXXXX](docs/screenshots/form-success-390.png) | ![Trang quản trị trên điện thoại 390px](docs/screenshots/admin-390.png) |

![Trang Tết trên máy tính 1440px](docs/screenshots/landing-1440.png)
![Trang quản trị trên máy tính 1440px: số hộp cần làm, lọc theo trạng thái, danh sách đơn](docs/screenshots/admin-1440.png)

Nhân viên đăng nhập được nhưng không nằm trong danh sách quản lý thì nhận trang báo `403` của Worker:

![Trang báo không có quyền, có nút về trang chủ và nút đăng xuất để đổi tài khoản](docs/screenshots/admin-denied-1440.png)

Ảnh trang quản trị dùng dữ liệu demo giả.

## Mục lục

- [Kiến trúc](#kiến-trúc)
- [Luồng request](#luồng-request)
- [API](#api)
- [Dữ liệu](#dữ-liệu)
- [Quyết định bảo mật](#quyết-định-bảo-mật)
- [Biến môi trường và binding](#biến-môi-trường-và-binding)
- [Chạy local](#chạy-local)
- [Kiểm thử](#kiểm-thử)
- [Deploy](#deploy)
- [Tiến độ](#tiến-độ)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)

Tài liệu khác: [`NOTES.md`](NOTES.md) (lỗi đáng nhớ và quyết định), [`GLOSSARY.md`](GLOSSARY.md) (thuật ngữ), [`docs/deploy.md`](docs/deploy.md) (dựng Cloudflare Access + Keycloak từng bước).

## Kiến trúc

```mermaid
flowchart LR
  K[Khách] -->|"/ , POST /api/preorders"| W
  A[Chủ tiệm / quản lý] -->|"/admin, /api/admin/*"| CA[Cloudflare Access]
  CA -->|"OIDC + PKCE"| KC[Keycloak<br/>realm training<br/>client may-thuy-admin]
  CA -->|"Cf-Access-Jwt-Assertion"| W[Worker Hono<br/>run_worker_first]
  W --> AS[Static assets<br/>dist/]
  W --> D1[(D1<br/>may-bakery-db)]
  W --> RL[Rate limit<br/>20 / 60 s / IP]
```

| Phần | Công nghệ | Ghi chú |
|---|---|---|
| Frontend | React 19, Vite, Tailwind 4 | Hai entry: `index.html` (trang Tết) và `admin/index.html` |
| Backend | Hono 4 trên Cloudflare Worker | `run_worker_first = true`: mọi request qua Worker trước file tĩnh |
| Validate | zod, một schema dùng chung | `shared/preorder.ts` dùng cho cả form và Worker |
| Dữ liệu | D1 (SQLite) | Migration trong `migrations/` |
| Chống spam | Rate Limiting binding | 20 lần gửi / 60 giây / IP, đếm trước khi validate |
| Xác thực admin | Cloudflare Access (IdP: Keycloak OIDC), `jose` | Worker verify JWT của Access: chữ ký, `iss`, `aud`, `exp`, rồi so email với allow-list |
| Deploy | `cf` CLI | `cloudflare.config.ts` + `wrangler.config.ts`; `wrangler.toml` cho `wrangler dev` và `npm run db:migrate:*` |

## Luồng request

**Khách đặt hàng (`POST /api/preorders`)**

1. Middleware chung: `http://` (trừ localhost) được chuyển sang `https://`: `301` cho GET/HEAD, `308` cho method khác (giữ nguyên method và body).
2. Rate limit theo `cf-connecting-ip`. Quá 20 lần trong 60 giây: `429`. Bước này chạy **trước** khi đọc body, nên request rác cũng bị đếm.
3. Đọc body tối đa 8 KB (`Content-Length` khai lớn hơn hoặc body thật lớn hơn: `413`). JSON hỏng: `400`.
4. Validate bằng `preorderSchema`. Sai: `400 { error, fieldErrors }`, câu báo lỗi tiếng Việt theo từng trường.
5. Sinh mã `MAY-XXXXXX` từ `crypto.getRandomValues` (không lệch modulo, không suy ra từ `id`; bảng chữ bỏ `I L O 0 1` để khách đọc mã qua điện thoại không nhầm), ghi D1, trả `201 { id, code, createdAt }`. Trùng mã thì bốc lại, tối đa 5 lần.
6. Chống trùng đơn: form gửi header `Idempotency-Key` (một khoá cho mỗi đơn, đổi khi khách sửa thông tin). Khoá đã có trong D1 thì trả `200` với đơn đã lưu thay vì tạo đơn mới; khoá sai dạng (khác `[A-Za-z0-9-]{8,64}`) thì bỏ qua như không gửi.

**Quản trị (`/admin`, `/api/admin/*`)**

```mermaid
sequenceDiagram
  participant B as Trình duyệt
  participant CA as Cloudflare Access
  participant KC as Keycloak
  participant W as Worker
  B->>CA: GET /admin
  CA->>KC: chưa đăng nhập: chuyển tới trang login (code + PKCE S256)
  KC-->>CA: code, Access đổi lấy token của Keycloak
  CA->>W: request kèm Cf-Access-Jwt-Assertion (JWT do Access ký)
  W->>W: verify chữ ký (JWKS), iss, aud, exp, RS256
  W->>W: email trong ADMIN_EMAILS?
  W-->>B: 200 trang / dữ liệu, hoặc 401 / 403 / 503
```

Keycloak là IdP đứng sau Access: nó xác nhận người dùng là ai. JWT mà Worker nhận khi đã deploy do **Cloudflare Access** ký (issuer `https://<team>.cloudflareaccess.com`, audience là AUD tag của Access application), không phải token của Keycloak. Ở local không có Access, nên `wrangler.toml` trỏ thẳng vào Keycloak trên máy và token Keycloak dùng để thử được gửi vào cùng header.

Cổng admin (`worker/admin-auth.ts`) chạy cho mọi đường dẫn mà `isAdminPath()` nhận ra, **trước** khi định tuyến và trước file tĩnh:

| Trường hợp | Kết quả |
|---|---|
| Thiếu `AUTH_ISSUER`, `AUTH_AUDIENCE` hoặc `AUTH_JWKS_URL` (hoặc URL JWKS sai dạng) | `503`: fail closed, không bao giờ cho qua khi thiếu cấu hình |
| Không có header `Cf-Access-Jwt-Assertion` | `401` |
| Token rác, sai chữ ký, `alg: none` hoặc khác RS256, hết hạn hoặc không có `exp`, sai issuer, sai audience, không có claim `email` | `401` |
| Không tải được bộ khoá công khai (JWKS) để kiểm chữ ký: hết giờ, lỗi mạng, trả không phải `200` hoặc không phải JSON | `503`: lỗi phía hệ thống, không đổ cho người dùng là đăng nhập sai |
| Token hợp lệ, email không có trong `ADMIN_EMAILS` | `403` |
| Token hợp lệ, email được phép | Cho qua, email (chữ thường) thành `actor` |

`401` nghĩa là "chưa biết bạn là ai", `403` là "biết rồi nhưng không có quyền". Cùng một đoạn code chạy ở cả hai nơi, chỉ đổi biến môi trường. Khi đã deploy, người chưa đăng nhập không tới được Worker: Access trả `302` sang trang đăng nhập trước.

Đường dẫn được chuẩn hoá trước khi so: giải mã `%xx` (tối đa 3 lớp, từng cụm riêng nên một escape hỏng như `%ZZ` không giữ phần còn lại ở dạng mã hoá), chữ thường, `\` thành `/`, gộp `//`. Nhờ vậy `/API/ADMIN/preorders`, `/api/%61dmin/preorders`, `//api/admin/preorders` đều đi qua cổng. Router admin còn gắn `requireAdmin` lần nữa, phòng khi middleware chung bị sửa.

## API

Mọi lỗi của `/api/*` trả JSON `{ error }` với câu tiếng Việt; trình duyệt mở `/admin` mà bị chặn thì nhận trang HTML cùng mã lỗi. Đường dẫn `/api/*` không tồn tại: `404` JSON.

| Method + đường dẫn | Quyền | Thành công | Lỗi |
|---|---|---|---|
| `POST /api/preorders` | Công khai | `201 { id, code, createdAt }`; gửi lại cùng header `Idempotency-Key` thì `200` với đơn đã lưu, không tạo đơn thứ hai | `400` sai dữ liệu hoặc JSON hỏng, `413` body > 8 KB, `415` không phải JSON, `429` gửi quá nhanh |
| `GET /api/admin/preorders` | Admin | `200 { preorders: [...], actor }`, mới nhất trước, tối đa 5000 đơn | `401`, `403`, `503` |
| `GET /api/admin/preorders.csv` | Admin | `200 text/csv; charset=utf-8`, có BOM, tải về `don-dat-truoc-YYYY-MM-DD.csv` | `401`, `403`, `503` |
| `PATCH /api/admin/preorders/:id` | Admin | `200 { preorder }`, `updatedBy` = email trong token | `409 { error, preorder }` khi `from` không còn đúng (đơn đã bị người khác đổi), `400` status sai hoặc JSON hỏng, `404` không có đơn hoặc id không phải số nguyên dương, `413`, `415`, `401`, `403`, `503` |
| `GET /admin` | Admin | `200` trang quản trị (HTML) | `401`, `403`, `503`; trình duyệt (`Accept: text/html`) nhận trang báo lỗi theo màu tiệm, cùng mã trạng thái |

Body của `POST /api/preorders`:

| Trường | Luật |
|---|---|
| `name` | 2–80 ký tự sau khi trim |
| `phone` | 10 chữ số, bắt đầu bằng `0` |
| `box` | `hop-an-nhien`, `hop-sum-vay` hoặc `hop-phu-quy` |
| `quantity` | Số nguyên 1–50 |
| `pickupDate` | Ngày có thật dạng `YYYY-MM-DD`, từ `2027-01-20` đến `2027-02-05` |
| `method` | `pickup` hoặc `delivery` |
| `address` | Bắt buộc, ≥ 5 ký tự khi `method = delivery` (tối đa 300); bỏ đi khi `pickup` |
| `note` | Không bắt buộc, tối đa 500 ký tự |
| `consent` | Phải là `true` |

Body của `PATCH`: `{ "status": "new" | "confirmed" | "done" | "cancelled", "from"?: <trạng thái đang thấy> }`. Có `from` thì chỉ đổi khi đơn vẫn đang ở trạng thái đó, nên tab cũ không lỡ tay hồi sinh một đơn đã huỷ; trang quản trị luôn gửi `from`. Người sửa luôn lấy từ token, không bao giờ từ body.

```bash
# Đặt một đơn (dữ liệu giả)
curl -i http://localhost:8787/api/preorders -H 'content-type: application/json' \
  -d '{"name":"Nguyễn Văn A","phone":"0901234567","box":"hop-sum-vay","quantity":2,
       "pickupDate":"2027-01-25","method":"pickup","consent":true}'

# Admin không token: 401
curl -i http://localhost:8787/api/admin/preorders
```

## Dữ liệu

Một bảng, `migrations/0001_preorders.sql`, `0002_unit_price.sql`, `0003_request_id.sql`:

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | INTEGER PK | Tự tăng |
| `code` | TEXT UNIQUE | `MAY-XXXXXX`, ngẫu nhiên |
| `name`, `phone` | TEXT | |
| `box` | TEXT | `CHECK` trong 3 mã hộp |
| `quantity` | INTEGER | `CHECK` 1–50 |
| `unit_price` | INTEGER | Giá một hộp (VND) lúc khách đặt. Giá trong catalogue có thể đổi trước Tết, tổng tiền của đơn cũ thì không |
| `pickup_date` | TEXT | `YYYY-MM-DD` |
| `method` | TEXT | `CHECK` `pickup`/`delivery` |
| `address`, `note` | TEXT NULL | `address` chỉ có khi giao tận nơi |
| `status` | TEXT | Mặc định `new`; `CHECK` `new`/`confirmed`/`done`/`cancelled` |
| `created_at` | TEXT | ISO 8601 |
| `updated_by`, `updated_at` | TEXT NULL | Email admin và thời điểm đổi trạng thái gần nhất |
| `request_id` | TEXT NULL, UNIQUE | `Idempotency-Key` của lần gửi form; mạng rớt sau khi đơn đã lưu thì bấm gửi lại không tạo đơn trùng |

Ràng buộc `CHECK` lặp lại luật enum và số của zod (`box`, `quantity`, `method`, `status`, `unit_price`); luật chuỗi (tên, SĐT, ngày, địa chỉ, ghi chú) chỉ kiểm ở Worker. API trả về dạng camelCase (`pickupDate`, `createdAt`, `updatedBy`...).

## Quyết định bảo mật

| Quyết định | Lý do |
|---|---|
| Worker tự verify JWT của Access dù Access đã chặn ở edge | Preview URL, hostname thứ hai hoặc Access app cấu hình sai sẽ mở cửa nếu chỉ tin Access. Verify chữ ký bằng JWKS (`createRemoteJWKSet`, cache theo URL), cố định `algorithms: ['RS256']`, kiểm `iss`, `aud`, bắt buộc có `exp` |
| Allow-list email trong Worker (`ADMIN_EMAILS`) ngoài policy của Access | Hai lớp: đổi nhầm policy Access sang "mọi người đăng nhập được" thì nhân viên vẫn bị `403` |
| Fail closed (`503`) khi thiếu cấu hình | Quên biến môi trường khi deploy là lỗi hay gặp nhất, không được biến thành "ai cũng vào được" |
| Cổng admin chạy trên đường dẫn đã chuẩn hoá, trước router và file tĩnh | Access so đường dẫn theo nghĩa đen, còn Hono giải mã `%xx` khi định tuyến. `run_worker_first` để `/admin/index.html` không bao giờ được trả thẳng |
| Rate limit trước khi validate | Nếu đếm sau, kẻ spam gửi body sai mãi mà không bao giờ chạm giới hạn |
| Chỉ nhận `Content-Type: application/json` (khác thì `415`) | Form hay `fetch` `no-cors` từ site khác chỉ gửi được `text/plain` mà không cần preflight; bắt buộc JSON thì trình duyệt phải preflight, và Worker không trả CORS nên site khác không đặt đơn hộ được |
| Giới hạn body 8 KB, đọc từng chunk và dừng ngay khi vượt | Đơn thật dưới 1 KB; body chunked không có `Content-Length` cũng bị cắt ở 8 KB thay vì đọc hết vào bộ nhớ. Body lớn hoặc JSON hỏng trả `413`/`400`, không bao giờ `500` |
| CSV: BOM UTF-8, CRLF, mọi ô trong ngoặc kép, ô bắt đầu bằng `= + - @ \t \r` được thêm `'` ở đầu | Excel đọc đúng tiếng Việt; ghi chú như `=HYPERLINK(...)` hiện thành chữ, không chạy thành công thức (CSV injection). Áp cho mọi cột. Ngày giờ ghi theo giờ Việt Nam (`10/12/2026 22:13`), có cột đơn giá và thành tiền |
| Header bảo mật trên mọi response (kể cả redirect và lỗi): `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy`, `Content-Security-Policy` (chỉ cùng origin, `frame-ancestors 'none'`, `object-src 'none'`) | Chặn MIME sniffing, clickjacking, rò URL qua Referer; CSP là lưới an toàn nếu sau này có chỗ chèn chữ của khách thành HTML |
| Mọi response admin, kể cả `401/403/503`: `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow` | Không để proxy hay trình duyệt cache dữ liệu khách, không để công cụ tìm kiếm index trang admin |
| `preview_urls = false`, `http` → `https` (301/308) | Preview URL là hostname khác mà Access không che; workers.dev nhận cả http |
| Mã đơn ngẫu nhiên, không suy ra từ `id` | Không đoán được mã đơn của người khác, không lộ số lượng đơn |
| Không có secret trong repo | `.dev.vars`, `.env*` nằm trong `.gitignore`; file client Keycloak không chứa secret; secret khi deploy đặt bằng `cf`/dashboard |
| Log không bao giờ chứa body hay token | Body có SĐT và địa chỉ khách; `onError` chỉ ghi method, path và thông điệp lỗi |
| Đơn tự xoá sau 30 ngày: cron hằng ngày 19:00 UTC (02:00 giờ Việt Nam) chạy `purgeOldOrders` trong `worker/retention.ts` | Trang mẫu thì không giữ dữ liệu người lạ lâu hơn cần thiết; form nói rõ thời hạn này ngay dưới ô đồng ý |
| Trang công khai báo rõ là trang mẫu (dải trên header, dòng dưới ô đồng ý), có `<meta name="robots" content="noindex, nofollow">`; số điện thoại không bấm gọi được, không có link bản đồ | Không để ai tưởng là tiệm thật rồi đặt hàng, gọi nhầm số của người khác hay tìm tới địa chỉ có thật |

Hạn chế đã biết:

- Danh sách admin trả tối đa 5000 đơn, không phân trang (đủ cho một tiệm trong một mùa Tết).
- Excel tự đoán kiểu ô nên SĐT `0901234567` trong CSV hiện thành `901234567`. Không ghi dạng `="0901234567"` vì ô bắt đầu bằng `=` chính là mẫu CSV injection mà file này cam kết không có; cách đúng là Data → From Text/CSV và chọn cột SĐT là Text, hoặc xuất `.xlsx` sau này.
- Rate limit theo IP; một khối IPv6 /64 đổi được nhiều địa chỉ. Đủ cho bài tập, khách thật nên thêm Turnstile.
- Thiếu binding `PREORDER_LIMITER` thì Worker vẫn nhận đơn, chỉ là không giới hạn tốc độ: chống spam là lớp phụ, không phải cổng quyền như `/admin` (thiếu cấu hình admin thì `503`).
- Ngày nhận chỉ kiểm trong khoảng 20/01–05/02/2027, chưa chặn ngày đã qua khi đang trong mùa.
- Xoá theo ngày đặt, không theo ngày nhận: đơn đặt sớm có thể bị xoá trước ngày nhận. Đúng với trang mẫu; tiệm thật nên giữ tới khoảng 30 ngày sau ngày nhận.
- Chạy thật cho một tiệm cần thêm: thông tin người bán, chính sách bảo vệ dữ liệu cá nhân (Luật 91/2025/QH15), và thông báo website bán hàng theo Luật Thương mại điện tử 122/2025/QH15.

## Biến môi trường và binding

| Tên | Loại | Local (`wrangler.toml`) | Khi deploy (`cloudflare.config.ts`) |
|---|---|---|---|
| `DB` | D1 | `may-bakery-db` (SQLite local trong `.wrangler/`) | D1 remote `may-bakery-db` |
| `ASSETS` | Static assets | `./dist` | `./dist` (`wrangler.config.ts`) |
| `PREORDER_LIMITER` | Rate limit | 20 / 60 s | 20 / 60 s |
| `AUTH_ISSUER` | text | `http://localhost:58080/realms/training` | `https://<team>.cloudflareaccess.com` |
| `AUTH_JWKS_URL` | text | `http://localhost:58080/realms/training/protocol/openid-connect/certs` | `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs` |
| `AUTH_AUDIENCE` | text | `may-thuy-admin` (client id Keycloak) | AUD tag của Access application |
| `ADMIN_EMAILS` | text, phân cách bằng dấu phẩy | `quanly@example.com` | Email chủ tiệm và quản lý |
| `SITE_URL` | biến lúc build (Vite) | | Origin thật, dùng cho `og:url`, `og:image` |

`.dev.vars.example` là mẫu cho các giá trị ghi đè khi chạy local; chép thành `.dev.vars` (đã bị Git bỏ qua). Không có secret nào bắt buộc: Worker chỉ cần khoá công khai từ JWKS.

## Chạy local

Cần Node ≥ 22.18, Docker (cho Keycloak local).

```bash
npm install
cp .dev.vars.example .dev.vars   # tuỳ chọn: ghi đè biến trong wrangler.toml
npm run db:migrate:local         # tạo bảng trong D1 local
npm run build                    # Vite build ra dist/
npm run dev:worker               # wrangler dev, http://localhost:8787 (trang Tết, API, /admin)
```

Chạy thử cron xoá đơn cũ: `npx wrangler dev --port 8787 --test-scheduled` rồi `curl "http://localhost:8787/__scheduled?cron=0+19+*+*+*"` (log in `purged old orders N`).

Sửa giao diện có hot reload: chạy thêm `npm run dev:frontend` (http://localhost:5173). Vite proxy `/api` sang `:8787` và gắn header `Cf-Access-Jwt-Assertion` từ biến `DEV_ACCESS_TOKEN`.

**Keycloak local và token admin.** Trang admin ở local cần một JWT do Keycloak trên máy ký (không có Cloudflare Access ở local):

```bash
# Keycloak 26 trên http://localhost:58080 (theo hướng dẫn của repo theme nội bộ)

# realm training, client may-thuy-admin (import keycloak/may-thuy-admin.client.json), user quanly / nhanvien
# token sống 1 giờ, lấy qua công cụ kiểm thử của team (đặt SITE_CHECK_DIR trỏ tới thư mục của nó)
export DEV_ACCESS_TOKEN=$(scripts/dev-token.sh)            # quanly
export DEV_ACCESS_TOKEN=$(scripts/dev-token.sh nhanvien)   # nhân viên, để thử 403

curl -i http://localhost:8787/api/admin/preorders -H "Cf-Access-Jwt-Assertion: $DEV_ACCESS_TOKEN"
```

Token của `nhanvien` hợp lệ nhưng không có trong `ADMIN_EMAILS`, nên nhận `403`.

## Kiểm thử

```bash
npm run typecheck   # tsc cho frontend, Worker, test và file config (CI chạy đúng lệnh này)
npm test       # node --test tests/*.test.ts
```

Unit test trong `tests/` chạy bằng test runner có sẵn của Node (Node ≥ 22.18 tự bỏ kiểu TypeScript), không cần thêm framework. `tests/_resolve-ts.ts` giúp Node tìm file `.ts` khi import không ghi đuôi.

| File | Kiểm |
|---|---|
| `tests/preorder.test.ts` | Schema đơn hàng: tên, SĐT, hộp, số lượng, ngày có thật và trong khoảng, địa chỉ khi giao, ghi chú, đồng ý |
| `tests/admin-auth.test.ts` | `checkAdmin` với JWKS giả: thiếu cấu hình hoặc không tải được JWKS → 503; không token, token rác, sai audience/issuer, hết hạn, sai khoá, `kid` lạ, HS256, `alg: none`, thiếu email → 401; ngoài allow-list → 403; email hợp lệ không phân biệt hoa thường |
| `tests/csv.test.ts` | Ô CSV: ngoặc kép, ký tự công thức ở mọi cột, BOM, CRLF, nhãn tiếng Việt |
| `tests/worker.test.ts` | Gọi thẳng `app.fetch` với env giả (ASSETS, limiter, D1 stub): `isAdminPath` với đường dẫn mã hoá, `//`, chữ hoa, escape hỏng; cổng admin trả `401`/`503` kèm `no-store` + `noindex` và không chạm ASSETS; http→https; `404` JSON; `413`, `400`, `429` trước validate; tạo đơn `201`, bốc lại mã khi trùng, lỗi DB → `500` JSON; `Idempotency-Key` (gửi lại → `200` đơn cũ, hai bản chạy đua, khoá sai dạng); admin có token thật: danh sách, CSV đặt tên theo ngày Việt Nam, đổi trạng thái, `409` khi tab cũ, id sai → `404`; đường dẫn có `..` sau khi giải mã; cron xoá đơn quá 30 ngày (mốc thời gian đúng, chạy qua `waitUntil`) |

Hiện có 181 test, chạy dưới 1 giây. Ngoài unit test, cả ba milestone đã kiểm end-to-end ở local bằng bộ kiểm thử chấp nhận của team (trình duyệt thật + Keycloak thật): đạt toàn bộ.


## Deploy

Deploy bằng `cf` CLI. `cloudflare.config.ts` khai báo Worker và binding, `wrangler.config.ts` chỉ thư mục assets; `wrangler.toml` dùng cho `wrangler dev` và `npm run db:migrate:*`. **Sửa config thì sửa cả hai bên.**

```bash
npx wrangler d1 create may-bakery-db     # lần đầu: chép database id vào cloudflare.config.ts và wrangler.toml
npm run db:migrate:remote                # khi có migration mới
SITE_URL=https://may-bakery-site.<subdomain>.workers.dev npm run deploy:dry-run
SITE_URL=https://may-bakery-site.<subdomain>.workers.dev npm run deploy     # build + cf deploy
```

Cấu hình bắt buộc khi deploy: `workersDev: true`, `previewUrls: false`, `assets.runWorkerFirst: true`. Dựng Cloudflare Access + Keycloak (IdP, Access application, policy, AUD tag) xem [`docs/deploy.md`](docs/deploy.md).

## Tiến độ

**M1: Landing page Tết + form**

- [x] Trang Tết làm cho điện thoại trước (hero, 3 hộp quà, FAQ, địa chỉ, form), meta SEO và Open Graph
- [x] Form có `name` trùng trường API, lỗi tiếng Việt dưới ô (`aria-invalid`, `aria-describedby`), mã đơn trong `[data-testid="preorder-success"]`
- [x] `POST /api/preorders`: schema zod dùng chung, rate limit, giới hạn body, D1
- [x] Chuyển `http` sang `https` (301 cho GET/HEAD, 308 cho method khác)
- [x] Kiểm end-to-end ở local: đạt
- [x] Cấu hình deploy (`cloudflare.config.ts`, `wrangler.config.ts`), `cf deploy --dry-run` chạy qua
- [ ] Deploy lên `may-bakery-site.<subdomain>.workers.dev`: **chờ đăng nhập `cf`** để tạo D1 remote, chạy migration remote và deploy

**M2: Admin + Keycloak OIDC + Cloudflare Access**

- [x] Cổng admin trong Worker: verify JWT bằng `jose`, allow-list, 401/403/503, chuẩn hoá đường dẫn
- [x] API admin (danh sách, đổi trạng thái, CSV) và trang admin
- [x] Kiểm end-to-end với Keycloak local (realm `training`, user `quanly`/`nhanvien`): đạt
- [x] Định nghĩa client `keycloak/may-thuy-admin.client.json`: confidential, chỉ standard flow, PKCE S256, redirect URI là callback của Access (không wildcard), `login_theme = may-thuy-admin.v1`, không có secret
- [ ] Điền tên team Zero Trust thay cho `<team>` trong file client và `cloudflare.config.ts`, gửi file client cho người quản trị Keycloak tạo trên `auth.dsai.vn`
- [ ] Zero Trust: IdP OIDC, Access application cho `/admin` và `/api/admin`, policy riêng theo email: **chờ deploy**

**M3: Theme đăng nhập Tết**

- [x] Theme `may-thuy-admin.v1` trong repo theme nội bộ, vi + en, điện thoại, câu báo sai mật khẩu theo giọng tiệm, đặt làm login theme của client (không đặt lên realm)
- [x] Kiểm end-to-end theme với Keycloak local: đạt, kể cả email
- [x] Mở PR vào repo theme nội bộ kèm ảnh chụp

| Trang đăng nhập trên máy tính | Đăng nhập sai, trên điện thoại |
|---|---|
| ![Trang đăng nhập Keycloak theme Tiệm bánh Mây: panel đỏ có cành hoa đào, form bên phải](docs/screenshots/login-theme-1440.png) | ![Báo sai mật khẩu ngay dưới ô mật khẩu, trên điện thoại 360px](docs/screenshots/login-theme-error-360.png) |

Email theme của Keycloak chỉ đặt được theo realm, không theo client. Trong realm dùng chung như `training`, đổi email theme là đổi email của mọi app trong realm, nên theme email của tiệm chỉ nên bật khi realm thuộc riêng tiệm.

## Cấu trúc thư mục

```text
may-bakery-site/
├── index.html                 # entry trang Tết (meta SEO, Open Graph)
├── admin/index.html           # entry trang quản trị
├── src/
│   ├── public/                # App.tsx (trang Tết), PreorderForm.tsx (form 3 bước), art.tsx (hộp quà SVG)
│   ├── admin/                 # AdminApp.tsx (danh sách, đổi trạng thái, xuất CSV)
│   └── styles/tokens.css      # bộ màu sơn mài, hoa văn mây, font, chuyển động (tắt khi máy bật giảm chuyển động)
├── shared/preorder.ts         # schema zod, danh mục hộp quà, nhãn trạng thái
├── worker/
│   ├── index.ts               # Hono app: middleware, API public, API admin, assets
│   ├── admin-auth.ts          # verify JWT (jose), allow-list, 401/403/503
│   ├── csv.ts                 # xuất CSV có BOM, chống CSV injection
│   ├── denied-page.ts         # trang báo 401/403/503 cho trình duyệt
│   ├── retention.ts           # xoá đơn quá 30 ngày (cron hằng ngày)
│   └── env.ts                 # kiểu binding và biến môi trường
├── migrations/                # SQL cho D1
├── tests/                     # unit test (node --test)
├── keycloak/                  # định nghĩa client Keycloak, không có secret
├── scripts/                   # dev-token.sh (token test), make-og.mjs + og-image.html (ảnh chia sẻ)
├── public/                    # favicon, ảnh SVG, ảnh Open Graph
├── cloudflare.config.ts       # cấu hình deploy (cf deploy)
├── wrangler.config.ts         # thư mục assets cho cf deploy
├── wrangler.toml              # cấu hình chạy local (wrangler dev)
├── .dev.vars.example          # mẫu biến môi trường local
└── vite.config.ts             # 2 entry, thay %SITE_URL%, proxy /api khi dev
```
