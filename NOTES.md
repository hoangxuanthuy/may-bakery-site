# NOTES: lỗi đáng nhớ và quyết định

Ba lỗi đáng nhớ nhất khi làm project, mỗi lỗi theo thứ tự: triệu chứng, nguyên nhân, cách sửa, bài học. Cuối file là các quyết định khác cần ghi lại.

## 1. Response 401 của cổng admin thiếu `no-store` và `noindex`

**Triệu chứng.** `GET /admin` không token trả đúng `401`, nhưng response không có `Cache-Control: no-store` và `X-Robots-Tag: noindex`. Kiểm thử tự động báo lỗi dù trang admin khi đã đăng nhập vẫn có đủ hai header đó.

**Nguyên nhân.** Middleware chung gắn header bảo mật vào `c.res` sau `await next()`. Khi cổng admin từ chối, middleware `return` thẳng response của cổng, không đi tới `next()`, nên đoạn gắn header chạy trên `c.res` (một response khác, không ai trả về) chứ không phải trên response 401 thật sự gửi đi.

**Cách sửa.** Gắn header lên chính response của cổng trước khi trả về (`worker/index.ts`):

```ts
const gate = await requireAdmin(c, async () => {});
if (gate) {
  const res = wantsHtml ? await deniedPage(gate) : gate; // trình duyệt nhận trang HTML, API giữ JSON
  applySecurityHeaders(res.headers, true);
  return res;
}
```

**Bài học.** Trong middleware có nhánh `return` sớm, mọi việc "làm sau `next()`" sẽ bị bỏ qua ở nhánh đó. Header bảo mật phải nằm trên đúng đối tượng được trả về, và phải kiểm trên cả response lỗi, không chỉ response thành công.

## 2. `/admin` trả redirect thay vì `401`

**Triệu chứng.** Ở local, `GET /admin` không token trả `307` sang `/admin/` thay vì `401`. Đề bài đòi **đúng** `401` (không phải 302/307), và với token hợp lệ thì `200` trang HTML.

**Nguyên nhân.** File tĩnh của trang admin là `dist/admin/index.html`. Tầng static assets của Cloudflare tự chuyển `/admin` sang `/admin/` (xử lý dấu `/` cuối cho HTML). Redirect đó xảy ra trước khi bàn tới quyền, nên người chưa đăng nhập nhận `307` thay vì bị từ chối. Thêm một route `redirect('/admin/')` trong Worker cũng cho cùng kết quả.

**Cách sửa.** Cổng admin chạy đầu tiên cho mọi đường dẫn admin, với `run_worker_first = true` để mọi request qua Worker trước file tĩnh. Khi đã qua cổng, Worker tự lấy trang từ assets thay vì redirect:

```ts
app.get('/admin', (c) => c.env.ASSETS.fetch(new Request(new URL('/admin/', c.req.url), c.req.raw)));
```

**Bài học.** "Chặn được" chưa đủ: mã trạng thái là một phần của hợp đồng. Ở local, Worker là người trả lời nên phải là `401`; khi deploy, Access đứng trước và trả `302` sang trang đăng nhập. Hai môi trường khác nhau ở tầng nào trả lời, không phải ở code của Worker.

## 3. Rate limit và đường vòng vào admin: thứ tự kiểm tra quyết định tất cả

Hai lỗi cùng một gốc: kiểm tra đặt sai chỗ trong luồng request.

**Triệu chứng (a).** Gửi 40 request với body sai liên tục không bao giờ bị `429`.
**Nguyên nhân.** Rate limit chạy sau validate, nên request sai trả `400` trước khi được đếm. Kẻ spam chỉ cần gửi dữ liệu rác.
**Cách sửa.** Gọi `PREORDER_LIMITER.limit({ key: ip })` ngay đầu handler, trước khi đọc body.

**Triệu chứng (b).** Các biến thể như `/API/ADMIN/preorders`, `/api/%61dmin/preorders`, `//api/admin/preorders` có nguy cơ lọt qua cổng.
**Nguyên nhân.** So đường dẫn theo nghĩa đen (`startsWith('/api/admin')`) trong khi router giải mã `%xx` khi định tuyến; Cloudflare Access cũng so theo nghĩa đen. Đường dẫn mà cổng không nhận ra nhưng router vẫn khớp là một cửa sau.
**Cách sửa.** `isAdminPath()` chuẩn hoá trước khi so: giải mã `%xx` lặp tối đa 3 lớp (từng cụm `%XX` riêng, để một escape hỏng như `/%61dmin/%ZZ` không làm cả đường dẫn giữ nguyên dạng mã hoá), chữ thường, `\` thành `/`, gộp `//`. Router admin gắn `requireAdmin` thêm một lần nữa.

**Bài học.** Kiểm tra rẻ và mang tính chặn (rate limit, xác thực) đặt trước kiểm tra đắt và mang tính nghiệp vụ (đọc body, validate, định tuyến). Cổng bảo vệ phải nhìn đường dẫn giống như router nhìn, hoặc rộng hơn.

## Quyết định khác

**Khoá phiên bản major theo mẫu của công ty.** `npm install` không ghi phiên bản kéo về Hono 5 và TypeScript 7 (major mới, đổi API và cách kiểm kiểu), trong khi code mẫu của team chạy trên Hono 4 và TypeScript 5. Đã khoá `hono@^4`, `typescript@^5` trong `package.json` để giống môi trường mà người review quen, và nâng major khi có lý do riêng chứ không phải vì lệnh install tình cờ.

**Access trên workers.dev: chờ kiểm chứng.** Kế hoạch là một Access application self-hosted chỉ bảo vệ `may-bakery-site.<subdomain>.workers.dev/admin` và `/api/admin`, trang chủ vẫn công khai. Nếu Cloudflare không cho chặn riêng đường dẫn trên workers.dev (hoặc chặn nhầm cả trang chủ), phương án dự phòng là tách admin ra Worker thứ hai `may-bakery-admin` dùng chung D1 và bật Access cho cả Worker đó. Sẽ ghi kết quả ở đây sau khi deploy.

**Worker vẫn verify JWT dù đã có Access.** Xem bảng "Quyết định bảo mật" trong [README](README.md#quyết-định-bảo-mật).
