# Deploy và dựng Cloudflare Access + Keycloak

Các bước đưa site lên `https://may-bakery-site.<subdomain>.workers.dev` và khoá `/admin` sau Cloudflare Access, với Keycloak (`auth.dsai.vn`, realm `training`) làm IdP. Làm theo thứ tự; xong mỗi bước thì kiểm tra rồi mới sang bước sau.

Mọi thứ dùng tài khoản Cloudflare cá nhân gói free. Không có secret nào nằm trong repo: client secret của Keycloak chỉ nhập vào Zero Trust.

## 1. Worker, D1, assets

```bash
cf auth whoami                                   # đúng tài khoản Cloudflare
npx wrangler d1 create may-bakery-db             # lần đầu
```

Chép database id vào **cả hai** nơi: `cloudflare.config.ts` (`bindings.d1({ id })`) và `wrangler.toml` (`database_id`). Sau đó:

```bash
npm run db:migrate:remote                        # áp migrations/ lên D1 remote
SITE_URL=https://may-bakery-site.<subdomain>.workers.dev npm run deploy:dry-run
SITE_URL=https://may-bakery-site.<subdomain>.workers.dev npm run deploy
```

`SITE_URL` là origin thật, Vite thay vào `og:url` và `og:image` (ảnh chia sẻ cần URL tuyệt đối).

Kiểm tra:

```bash
curl -sI https://may-bakery-site.<subdomain>.workers.dev/ | head -1       # 200
curl -sI http://may-bakery-site.<subdomain>.workers.dev/ | grep -i '^location'   # 301 sang https
```

Cho tới khi điền xong bước 4, `/admin` vẫn đóng: URL có `<team>` chưa hợp lệ nên Worker coi như thiếu cấu hình và trả `503` cho mọi request admin.

## 2. Zero Trust

Zero Trust → đặt tên team → chọn gói Free (Cloudflare hỏi thẻ hoặc PayPal nhưng không trừ tiền). Từ đây có `https://<team>.cloudflareaccess.com`. Thay `<team>` trong `keycloak/may-thuy-admin.client.json` và `cloudflare.config.ts` (chữ thường, không có `/` cuối).

## 3. Client Keycloak

`keycloak/may-thuy-admin.client.json` định nghĩa client `may-thuy-admin`: confidential, chỉ bật standard flow, PKCE `S256`, redirect URI đúng `https://<team>.cloudflareaccess.com/cdn-cgi/access/callback` (không wildcard), `login_theme = may-thuy-admin.v1`. File không có secret.

- Local: Keycloak trên máy → realm `training` → Clients → Import client → chọn file này.
- `auth.dsai.vn`: gửi file cho người quản trị Keycloak tạo client; client secret nhận lại qua kênh riêng. Chỉ đặt `login_theme` khi theme đã có trên server.

## 4. Identity provider, rồi Access application

**Tạo IdP trước, app sau.** App chưa giới hạn IdP thì Access cho đăng nhập bằng One-time PIN qua email.

1. Zero Trust → Identity providers (Login methods) → thêm OpenID Connect:
   - Auth URL `https://auth.dsai.vn/realms/training/protocol/openid-connect/auth`
   - Token URL `https://auth.dsai.vn/realms/training/protocol/openid-connect/token`
   - Certificate URL `https://auth.dsai.vn/realms/training/protocol/openid-connect/certs`
   - Client ID `may-thuy-admin`, client secret từ người quản trị Keycloak, scopes `openid email profile`, bật PKCE.
   - Bấm Test: phải đăng nhập được và thấy claim `email`.
2. Access → Applications → Add → Self-hosted:
   - Destinations: `may-bakery-site.<subdomain>.workers.dev/admin` và `may-bakery-site.<subdomain>.workers.dev/api/admin`. Trang chủ không nằm trong danh sách.
   - Login methods: chỉ IdP vừa tạo, bật instant auth (tự chuyển thẳng tới Keycloak).
   - Policy riêng của app: Allow, Include → Emails → email chủ tiệm và quản lý. Không dùng policy "mọi người đăng nhập được".
3. Mở app → Overview → chép **Application Audience (AUD) Tag**.

## 5. Cấu hình Worker theo Access, deploy lại

Trong `cloudflare.config.ts`:

| Biến | Giá trị |
|---|---|
| `AUTH_ISSUER` | `https://<team>.cloudflareaccess.com` |
| `AUTH_JWKS_URL` | `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs` |
| `AUTH_AUDIENCE` | AUD tag ở bước 4.3 |
| `ADMIN_EMAILS` | Cùng danh sách email với policy Access |

JWT mà Worker nhận là do **Access** ký, không phải Keycloak, nên issuer và JWKS là của team Zero Trust. Rồi `npm run deploy`.

## 6. Kiểm tra

```bash
B=https://may-bakery-site.<subdomain>.workers.dev
curl -sI $B/admin | grep -iE '^(HTTP|location)'                 # 302 tới <team>.cloudflareaccess.com
curl -s -o /dev/null -w '%{http_code}\n' $B/api/admin/preorders   # 302 (Access) hoặc 401
curl -s -o /dev/null -w '%{http_code}\n' $B/api/%61dmin/preorders # không được là 200 kèm dữ liệu
curl -s -o /dev/null -w '%{http_code}\n' $B/api/admin/preorders -H 'Cf-Access-Jwt-Assertion: abc.def.ghi'  # không được là 200
```

Trên trình duyệt: `/admin` chuyển thẳng tới trang đăng nhập Keycloak (không có màn chọn One-time PIN); tài khoản quản lý vào được, tài khoản nhân viên bị chặn. Cuối cùng chạy lại bộ kiểm thử end-to-end với URL đã deploy.

## Nếu Access không chặn riêng được `/admin` trên workers.dev

Phương án dự phòng: tách admin ra Worker thứ hai `may-bakery-admin` dùng chung D1, bật Access cho cả Worker đó (Workers & Pages → Worker → Access), và kiểm lại end-to-end với URL của Worker admin. Ghi kết quả vào [`NOTES.md`](../NOTES.md).
