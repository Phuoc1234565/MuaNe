# MuaNè · GĐ2

Monorepo TypeScript chạy local với Node.js 24, pnpm 10.32.1, Turborepo và Docker Desktop (Linux containers). Chạy các lệnh PowerShell dưới đây từ thư mục gốc.

[Sơ đồ duyệt shop, hai database và luồng outbox](docs/architecture/gd2-shop-catalog.md)

### Sơ đồ GĐ2

| Sơ đồ | Ảnh PNG | Nguồn SVG |
| --- | --- | --- |
| Mở và duyệt shop | [Mở PNG](docs/architecture/images/gd2-01-mo-va-duyet-shop.png) | [Mở SVG](docs/architecture/images/gd2-01-mo-va-duyet-shop.svg) |
| Quan hệ dữ liệu Shop và Catalog | [Mở PNG](docs/architecture/images/gd2-02-erd-shop-catalog.png) | [Mở SVG](docs/architecture/images/gd2-02-erd-shop-catalog.svg) |
| Lưu sản phẩm và phát sự kiện | [Mở PNG](docs/architecture/images/gd2-03-outbox-rabbitmq.png) | [Mở SVG](docs/architecture/images/gd2-03-outbox-rabbitmq.svg) |

## Khởi động lần đầu

Nếu máy đã có pnpm trên PATH, bỏ qua bước tạo shim. Với Node.js 24 có Corepack, các lệnh sau chỉ thêm pnpm vào PATH của phiên PowerShell hiện tại.

```powershell
$shim = Join-Path $env:TEMP 'muane-corepack'
New-Item -ItemType Directory -Force -Path $shim | Out-Null
corepack.cmd enable --install-directory "$shim" pnpm
$env:Path = "$shim;$env:Path"
pnpm.cmd --version
pnpm.cmd install --frozen-lockfile
if (Test-Path .env) {
  node scripts/setup.mjs --upgrade
} else {
  node scripts/setup.mjs
}
pnpm.cmd infra config -q
pnpm.cmd infra up -d --wait --wait-timeout 360
pnpm.cmd infra ps
pnpm.cmd build
pnpm.cmd migrate
pnpm.cmd seed
pnpm.cmd start
```

`setup.mjs` tạo khóa RSA và mật khẩu ngẫu nhiên từ `.env.example`. Trên máy GĐ1, `--upgrade` chỉ nối các biến GĐ2 còn thiếu. Giữ nguyên mật khẩu gốc khi dùng lại volume. Nếu Docker Desktop chưa chạy, dùng `docker desktop start` và chờ Linux engine sẵn sàng. Các lần sau chỉ cần khởi động hạ tầng, build, migrate và start.

Compose chỉ xuất cổng trên 127.0.0.1. Mặc định PostgreSQL dùng 5432, Redis 6379, RabbitMQ 5672, MinIO 9000. Nếu cổng bận, sửa `.env` trước khi khởi động. Image [Cool Labs MinIO](https://github.com/coollabsio/minio/pkgs/container/minio/557103840?tag=RELEASE.2025-10-15T17-29-55Z) ghim theo digest của bản 2025-10-15. Lần đầu cần mạng để tải image.

Trên volume sạch PostgreSQL chạy cả hai SQL trong `infra/docker/postgres-init`. Với volume cũ, `pnpm.cmd migrate` gọi lại riêng `02-commerce.sql` qua Compose để bổ sung DB và role còn thiếu, sau đó chạy các migration chưa áp dụng dưới tài khoản từng service và tạo bucket riêng. Có thể chạy lại. Không xóa volume.

Nếu đã nhập image MinIO tương ứng bằng `docker load`, có thể đặt `MINIO_IMAGE` trong `.env` bằng tên tag local trước khi chạy Compose. Khi chuyển sang máy khác, bỏ dòng tùy chọn này để dùng lại digest mặc định.

## Kênh người bán

Seed dev cần thư mục tài nguyên đã giải nén. Mặc định script tìm `03-Tham-khao/San-pham.json` và `02-San-pham` ở gốc repo. Nếu để chỗ khác, đặt biến này **trước** khi chạy seed. Không có bộ ảnh thì bỏ qua seed và dùng `pnpm.cmd integration` sau migration để tạo admin và danh mục thử nghiệm, trước khi chạy `pnpm.cmd start`.

```powershell
$env:MUANE_ASSETS = 'D:\Mua Ne'
pnpm.cmd seed
```

Script nhóm 36 ngành hàng thành 10 danh mục, tạo 3 shop đã duyệt. Tên hiển thị lấy từ `title`, SKU từ `id`, tên phân loại từ `unit`, giá từ `price`. Tra `pics[position]` theo SKU trong JSON gốc. Script kiểm tra tên thư mục theo SKU và tên đã bỏ dấu, thứ tự 01–05 và file chính `01-Anh-chinh.webp`, báo SKU thiếu hoặc mơ hồ trước khi ghi. Sản phẩm có slug seed đã tồn tại trong cùng shop được bỏ qua để giữ các chỉnh sửa và tránh upload lặp.

Mở terminal thứ hai, thêm shim như trên nếu cần. Web dùng đúng địa chỉ 127.0.0.1 để cookie cùng site với gateway.

```powershell
$env:Path = "$env:TEMP\muane-corepack;$env:Path"
pnpm.cmd seller
```

Truy cập [Kênh người bán](http://127.0.0.1:3100). Dùng `seller1@demo.muane.test` (Mộc Studio), `seller2@demo.muane.test` hoặc `seller3@demo.muane.test` và giá trị `DEMO_SELLER_PASSWORD` trong `.env` local. Để thử quy trình duyệt, đăng ký tài khoản mới, nhập tên và đường dẫn shop, gửi hồ sơ rồi sao chép mã shop ở màn chờ duyệt.

Trong PowerShell thứ ba, chạy đoạn dưới với mã vừa sao chép. Không in mật khẩu hoặc token ra console.

```powershell
$base = 'http://127.0.0.1:3000'
$shopId = [guid](Read-Host 'Mã shop đang chờ')
$pw = (Get-Content .env | Where-Object { $_ -like 'DEMO_ADMIN_PASSWORD=*' }) -replace '^DEMO_ADMIN_PASSWORD=', ''
$adminBody = @{ email = 'admin@demo.muane.test'; password = $pw } | ConvertTo-Json
$adminSession = Invoke-RestMethod -Method Post -Uri "$base/auth/login" -ContentType 'application/json' -Body $adminBody
$headers = @{ Authorization = "Bearer $($adminSession.accessToken)" }
Invoke-RestMethod -Method Post -Uri "$base/admin/shops/$shopId/approve" -Headers $headers
pnpm.cmd infra logs --tail 40 postgres minio rabbitmq redis
```

Nhấn **Kiểm tra trạng thái**. Web tự xoay refresh cookie nếu JWT cũ còn vai trò buyer. Cũng có thể đăng nhập lại. Thêm sản phẩm, chọn danh mục, nhập SKU và giá bằng chữ số nguyên VND, thêm phân loại, chọn ảnh rồi lưu. Chọn một ảnh thu nhỏ để đặt làm đại diện, di chuyển hoặc xóa. Sửa giá rồi tải lại để kiểm tra. Log HTTP theo request ID xuất ở terminal chạy `pnpm.cmd start`.

### API qua gateway

- `POST /shops`, `GET /shops/me`, `POST /admin/shops/:id/approve`. Mỗi tài khoản có tối đa một shop. Shop khóa dòng khi duyệt và yêu cầu Identity cấp vai trò qua API nội bộ. Kiểm tra cả JWT seller và shop của chủ tài khoản đang approved trên mỗi request Catalog.
- `GET /categories`, `GET /products?page=1&limit=10&q=&status=active`. Kết quả danh sách gồm `items`, `total`, `page`, `limit`. Bỏ `status` để xem tất cả. Tối đa 50 sản phẩm mỗi trang.
- `POST /products` và `PUT /products/:id` nhận JSON hoặc multipart với trường JSON `data` và các tệp `files`. PUT gửi toàn bộ bản ghi, giữ ID biến thể và ảnh cần giữ. Giá là chuỗi số nguyên dương, tối đa bigint có dấu. Hợp đồng ở `packages/contracts/src/commerce.ts`.
- Tối đa 8 ảnh JPEG, PNG hoặc WebP, 5 MiB và 20 triệu pixel mỗi ảnh. Catalog giải mã và chuyển thành WebP. Thứ tự `images` gồm các phần tử `{id}` hoặc `{fileIndex}` tính từ 0. Ảnh đầu là đại diện. `GET /media/:id` đọc công khai từng ảnh qua gateway. Khóa object, mật khẩu và quyền ghi bucket chỉ ở backend.
- Shop 3002 và Catalog 3003 chỉ nghe loopback. Cả bốn backend có `/health`, `/ready`. Khi RabbitMQ mất kết nối, readiness báo lỗi nhưng API vẫn ghi vào DB cùng outbox. Worker đợi broker confirm, thử lại sau 1–60 giây, giữ nguyên event ID. Bên nhận cần xử lý lặp theo sơ đồ.

## Demo qua gateway

Mở PowerShell thứ hai. Ví dụ dùng cổng mặc định, tài khoản thử ngẫu nhiên và cookie jar của PowerShell. Không cần in token hoặc cookie ra terminal.

```powershell
$base = 'http://127.0.0.1:3000'
Invoke-RestMethod "$base/ready"
$login = @{ email = "$([guid]::NewGuid())@example.com"; password = [guid]::NewGuid().ToString() }
$signup = $login.Clone()
$signup.fullName = 'An'
$params = @{ Method = 'Post'; ContentType = 'application/json' }
Invoke-RestMethod @params -Uri "$base/auth/register" -Body ($signup | ConvertTo-Json)
$first = Invoke-RestMethod @params -Uri "$base/auth/login" -Body ($login | ConvertTo-Json) -SessionVariable jar
Invoke-RestMethod "$base/me" -Headers @{ Authorization = "Bearer $($first.accessToken)" }
$next = Invoke-RestMethod @params -Uri "$base/auth/refresh" -WebSession $jar -Body '{}'
Invoke-RestMethod "$base/me" -Headers @{ Authorization = "Bearer $($next.accessToken)" }
```

Dừng các tiến trình Node bằng Ctrl+C ở từng terminal. Dùng `pnpm.cmd infra stop` để dừng hạ tầng MuaNè và giữ volume.

## Kiểm tra

```powershell
pnpm.cmd lint
pnpm.cmd typecheck
pnpm.cmd test
pnpm.cmd build
pnpm.cmd migrate
pnpm.cmd smoke
pnpm.cmd integration --outage
```

Smoke và integration cần Compose đang chạy và DB đã migrate. Dừng `pnpm.cmd start` trước vì hai lệnh tự mở rồi đóng bốn backend. Smoke tạo buyer mới, kiểm tra đăng ký, phân quyền, đăng nhập, JWT, cookie, refresh đồng thời và từ chối token cũ. Dùng `pnpm.cmd smoke --rate-limit` khi chưa đăng nhập trong 60 giây để kiểm tra thêm HTTP 429. Lệnh này dùng hết hạn mức trong cửa sổ hiện tại.

Integration tạo hai shop thử riêng, kiểm tra duyệt lặp, quyền sở hữu, pending/suspended, giá, SKU, ảnh, dữ liệu sau request lỗi và nhận sự kiện thật. Cờ `--outage` dừng riêng RabbitMQ của muane, ghi thay đổi, kiểm tra bản ghi chờ, bật lại và kiểm tra cùng ID trong hàng đợi. Chỉ chạy trên môi trường dev. Các tài khoản, sản phẩm và sự kiện thử nghiệm được giữ lại, tách khỏi số lượng seed.

## Kiến trúc và giới hạn local

- `services/gateway` (3000) là điểm vào của client. Gateway kiểm tra JWT RS256 bằng khóa công khai, giới hạn 10 yêu cầu đăng nhập/IP/60 giây qua Redis và chuyển yêu cầu xác thực qua REST nội bộ. `GET /me` cần JWT, `GET /admin` cần vai trò admin.
- `services/identity-service` (3001) chỉ lắng nghe loopback. Các route xác thực yêu cầu khóa nội bộ. Đăng ký chỉ nhận email, fullName và password (ít nhất 8 ký tự, tối đa 72 byte với bcrypt). Tài khoản mới luôn là buyer. JWT có hạn 10 phút. Cookie refresh HttpOnly, SameSite=Strict có hạn 7 ngày và chỉ gửi tới `/auth/refresh`. DB lưu SHA-256 của token ngẫu nhiên. Mỗi lần đổi token thu hồi bản cũ trong cùng giao dịch.
- `scripts/start.mjs` giới hạn biến môi trường chuyển cho từng service. Gateway không nhận khóa riêng hay mật khẩu DB. Các cặp role/DB là `identity_user/identity_db`, `shop_user/shop_db`, `catalog_user/catalog_db`. Mỗi service chỉ truy cập DB của mình.
- `packages/contracts` chứa DTO Zod và kiểu dữ liệu. `packages/nest-common` cung cấp guard, log theo request ID và các endpoint kiểm tra. Gateway kiểm tra Redis và readiness của Identity, Shop và Catalog. Ba service kiểm tra PostgreSQL và AMQP đã xác thực. Catalog kiểm tra thêm bucket MinIO.
- Cấu hình HTTP và `COOKIE_SECURE=false` chỉ dành cho loopback local. Khi triển khai cần HTTPS, cookie Secure, mạng nội bộ riêng và quản lý khóa ngoài repo. Không đưa `.env` vào Git.
