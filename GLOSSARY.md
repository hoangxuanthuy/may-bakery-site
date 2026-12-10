# GLOSSARY: thuật ngữ

Giải thích ngắn bằng lời của mình, kèm chỗ dùng trong project và một lệnh để thử khi có. `$B` là URL của site (`http://localhost:8787` hoặc bản deploy), `$TOKEN` là token test (`scripts/dev-token.sh`).

## Cloudflare

| Thuật ngữ | Nghĩa | Trong project |
|---|---|---|
| **Worker** | Hàm JS/TS chạy ở edge của Cloudflare: nhận `Request`, trả `Response`, không có server riêng | `worker/index.ts` là toàn bộ backend |
| **Static Assets** | File build (HTML, JS, CSS, ảnh) deploy cùng Worker | `dist/`, binding `ASSETS` |
| **`run_worker_first`** | Mọi request vào Worker trước, Worker tự quyết có trả file tĩnh hay không | Không bật thì `/admin/index.html` được trả thẳng, bỏ qua cổng admin |
| **Binding** | Cách Worker dùng tài nguyên Cloudflare (D1, rate limit, assets, biến) qua đối tượng `env` | Khai báo trong `cloudflare.config.ts` và `wrangler.toml`, kiểu trong `worker/env.ts` |
| **D1** | Database SQLite do Cloudflare quản lý, gọi qua binding | Bảng `preorders`; migration chạy riêng cho local (`npm run db:migrate:local`) và remote |
| **Migration** | File SQL đổi schema, chạy theo thứ tự và chỉ chạy một lần | `migrations/0001_preorders.sql`, `0002_unit_price.sql`, `0003_request_id.sql` |
| **Rate limit** (giới hạn tần suất) | Giới hạn số request theo một khoá (ở đây là IP) trong một khoảng thời gian | 20 lần gửi đơn / 60 giây / IP; gửi dồn dập quá mức đó thì nhận `429` |
| **workers.dev / preview URL** | Hostname miễn phí của Worker; preview URL là hostname riêng cho từng phiên bản | `preview_urls = false`, vì Access chỉ che đúng hostname đã cấu hình |
| **Cloudflare Access (Zero Trust)** | Lớp đăng nhập đứng trước app: chưa đăng nhập thì chuyển tới IdP, đăng nhập rồi thì gắn JWT do Access ký vào header `Cf-Access-Jwt-Assertion` | Bảo vệ `/admin` và `/api/admin` |
| **AUD tag** | Mã định danh của một Access application, nằm trong claim `aud` của JWT mà Access ký | Giá trị của `AUTH_AUDIENCE` khi deploy |
| **Fail closed** | Thiếu cấu hình thì từ chối, không mặc định cho qua | Thiếu `AUTH_*` → `503` |

## Đăng nhập và token

| Thuật ngữ | Nghĩa | Trong project |
|---|---|---|
| **Xác thực / phân quyền** (authentication / authorization) | Xác thực: bạn là ai. Phân quyền: bạn được làm gì | Token hỏng → `401`; token tốt nhưng email không trong allow-list → `403` |
| **IdP** (Identity Provider) | Hệ thống xác nhận danh tính người dùng | Keycloak là IdP đứng sau Access |
| **OAuth 2.0 / OIDC** | OAuth 2.0 là chuẩn uỷ quyền; OIDC thêm lớp danh tính lên trên (ID token, claim `email`) | Access nói chuyện với Keycloak bằng OIDC |
| **Authorization Code + PKCE** | Đăng nhập qua trình duyệt: nhận `code` rồi đổi lấy token. PKCE gửi `code_challenge` (SHA-256 của một chuỗi bí mật) lúc đầu và chuỗi gốc lúc đổi, nên ai cướp được `code` cũng không đổi được | Luồng duy nhất bật cho client `may-thuy-admin` (`pkce.code.challenge.method = S256`) |
| **JWT** | Token dạng `header.payload.signature`, mỗi phần là base64url. Ai cũng decode được, nên chỉ tin sau khi verify chữ ký | Header `Cf-Access-Jwt-Assertion` |
| **JWS** | Phần chữ ký của JWT; `alg` trong header cho biết thuật toán | Chỉ chấp nhận `RS256`; `alg: none` và `HS256` bị từ chối |
| **JWKS** | Danh sách public key của issuer, mỗi key có `kid`; dùng để kiểm chữ ký | `AUTH_JWKS_URL`, `jose.createRemoteJWKSet` |
| **`iss`** (issuer) | Ai phát hành token | Phải bằng `AUTH_ISSUER` |
| **`aud`** (audience) | Token phát cho app nào | Phải bằng `AUTH_AUDIENCE`; không kiểm thì token của app khác cũng vào được |
| **`exp`** (expiry) | Thời điểm token hết hạn | Bắt buộc có; hết hạn hoặc thiếu → `401` |
| **Allow-list** | Danh sách được phép; ai không có tên thì bị chặn | `ADMIN_EMAILS` |

Thử: decode phần payload để xem claim (chỉ xem, không phải verify).

```bash
echo "$TOKEN" | cut -d. -f2 | tr '_-' '/+' | base64 -d 2>/dev/null; echo
curl -s -o /dev/null -w '%{http_code}\n' $B/api/admin/preorders -H "Cf-Access-Jwt-Assertion: $TOKEN"   # 200 hoặc 403
curl -s -o /dev/null -w '%{http_code}\n' $B/api/admin/preorders -H 'Cf-Access-Jwt-Assertion: abc.def.ghi'  # 401
```

## Keycloak

| Thuật ngữ | Nghĩa | Trong project |
|---|---|---|
| **Realm** | Một không gian người dùng riêng, có cấu hình riêng | `training` |
| **Client** | Một app đăng nhập qua Keycloak | `may-thuy-admin`, định nghĩa ở `keycloak/may-thuy-admin.client.json` |
| **Confidential / public client** | Confidential có client secret do server giữ; public (SPA, mobile) không có | Access là server nên client là confidential; secret không nằm trong repo |
| **Redirect URI** | Địa chỉ Keycloak được phép trả `code` về; phải khớp chính xác | `https://<team>.cloudflareaccess.com/cdn-cgi/access/callback`, không wildcard |
| **Theme** | Giao diện trang login/account/email, viết bằng FreeMarker + CSS, kế thừa theme cha | `may-thuy-admin.v1` |
| **Login theme theo client** | Theme đặt trong thuộc tính `login_theme` của một client, chỉ client đó đổi giao diện | Không đặt lên realm dùng chung; email theme thì chỉ đặt được theo realm |

```bash
# Cấu hình OIDC công khai của realm local: issuer, endpoint auth/token, jwks_uri
curl -s http://localhost:58080/realms/training/.well-known/openid-configuration | head -c 600; echo
```

## Web và dữ liệu

| Thuật ngữ | Nghĩa | Trong project |
|---|---|---|
| **CSV injection** | Ô bắt đầu bằng `=`, `+`, `-`, `@`, tab hoặc `\r` bị Excel hiểu là công thức | `worker/csv.ts` thêm `'` ở đầu những ô đó |
| **BOM** (Byte Order Mark) | 3 byte `EF BB BF` ở đầu file, báo cho Excel đây là UTF-8 | Không có BOM thì Excel hiện tiếng Việt thành ký tự lỗi |
| **CRLF** | Xuống dòng `\r\n`, chuẩn của CSV (RFC 4180) | Mọi dòng của file CSV |
| **Chuẩn hoá đường dẫn** (path normalization) | Đưa các cách viết khác nhau của một đường dẫn về một dạng trước khi so | `isAdminPath`: `/api/%61dmin` và `/API/ADMIN` đều là đường dẫn admin |
| **`Cache-Control: no-store`** | Không cho trình duyệt hay proxy lưu response | Mọi response admin |
| **`X-Robots-Tag: noindex`** | Bảo công cụ tìm kiếm không index trang | Mọi response admin |
| **`X-Content-Type-Options: nosniff`** | Trình duyệt không được đoán lại kiểu nội dung | Mọi response |
| **Open Graph** | Thẻ `og:*` trong `<head>`, Zalo/Facebook đọc để hiện ảnh và tiêu đề khi chia sẻ link | `og:image` cần URL tuyệt đối, lấy từ `SITE_URL` |
| **Design token** | Đặt tên cho màu, font (`--may-cream`) rồi dùng tên thay vì mã màu | `src/styles/tokens.css`, dùng chung với theme Keycloak |

```bash
curl -s $B/api/admin/preorders.csv -H "Cf-Access-Jwt-Assertion: $TOKEN" | head -c 3 | xxd   # efbbbf = BOM
curl -sI $B/admin | grep -iE 'cache-control|x-robots-tag'
```
