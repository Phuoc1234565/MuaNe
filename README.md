# MuaNè · GĐ3

Monorepo TypeScript chạy local với Node.js 24, pnpm 10.32.1, Turborepo và Docker Desktop (Linux containers). Chạy các lệnh PowerShell dưới đây từ thư mục gốc.

Khách có thể tìm và xem sản phẩm công khai mà không cần tài khoản. [Khởi động trên Windows](#khởi-động-lần-đầu) · [Kênh người mua](#kênh-người-mua) · [Đồng bộ tìm kiếm](#đồng-bộ-tìm-kiếm) · [Kiểm tra](#kiểm-tra)

## Sơ đồ GĐ3

[Hướng dẫn đọc và đối chiếu mã nguồn](docs/architecture/gd3-search-buyer.md)

![Kiến trúc tìm kiếm và xem sản phẩm](docs/architecture/images/gd3-01-kien-truc.png)

| Sơ đồ | Bản xem | Nguồn chỉnh sửa |
| --- | --- | --- |
| Kiến trúc thành phần | [PNG](docs/architecture/images/gd3-01-kien-truc.png) | [SVG](docs/architecture/images/gd3-01-kien-truc.svg) |
| Chức năng theo vai trò | [PNG](docs/architecture/images/gd3-02-phan-quyen.png) | [SVG](docs/architecture/images/gd3-02-phan-quyen.svg) |
| Hành trình người mua | [PNG](docs/architecture/images/gd3-03-hanh-trinh.png) | [SVG](docs/architecture/images/gd3-03-hanh-trinh.svg) |
| Dữ liệu và chỉ mục | [PNG](docs/architecture/images/gd3-04-du-lieu.png) | [SVG](docs/architecture/images/gd3-04-du-lieu.svg) |
| Đồng bộ sự kiện | [PNG](docs/architecture/images/gd3-05-dong-bo.png) | [SVG](docs/architecture/images/gd3-05-dong-bo.svg) |
| Truy vấn và xác minh | [PNG](docs/architecture/images/gd3-06-truy-van.png) | [SVG](docs/architecture/images/gd3-06-truy-van.svg) |
| Trạng thái và khôi phục | [PNG](docs/architecture/images/gd3-07-khoi-phuc.png) | [SVG](docs/architecture/images/gd3-07-khoi-phuc.svg) |
| Triển khai local | [PNG](docs/architecture/images/gd3-08-trien-khai.png) | [SVG](docs/architecture/images/gd3-08-trien-khai.svg) |

### Sơ đồ GĐ2

[Duyệt shop, hai database và luồng outbox](docs/architecture/gd2-shop-catalog.md)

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
$env:TURBO_CONCURRENCY = '1'
pnpm.cmd install --frozen-lockfile
if (Test-Path .env) {
  node scripts/setup.mjs --upgrade
} else {
  node scripts/setup.mjs
}
pnpm.cmd infra config -q
pnpm.cmd infra --parallel 1 up -d --wait --wait-timeout 360
pnpm.cmd infra ps
pnpm.cmd build
pnpm.cmd migrate
pnpm.cmd seed:demo
pnpm.cmd start
```

`setup.mjs` tạo khóa RSA và mật khẩu ngẫu nhiên từ `.env.example`. Trên máy GĐ1/GĐ2, `--upgrade` chỉ nối các biến mới còn thiếu. Giữ nguyên mật khẩu gốc khi dùng lại volume. Nếu Docker Desktop chưa chạy, dùng `docker desktop start` và chờ Linux engine sẵn sàng. Các lần sau chỉ cần khởi động hạ tầng, build, migrate và start.

Mở terminal thứ hai ở gốc repo, chờ Gateway sẵn sàng rồi chạy web.

```powershell
$env:Path = "$env:TEMP\muane-corepack;$env:Path"
Invoke-RestMethod http://127.0.0.1:3000/ready
pnpm.cmd buyer
```

## Kênh người mua

Mở [trang chủ](http://127.0.0.1:3200) trong Edge. Seed nhỏ `pnpm.cmd seed:demo` dùng hai shop demo GĐ2, hai danh mục và sáu mẫu tranh. Script tự tạo hai ảnh cùng mẫu cho mỗi sản phẩm, tải qua Catalog vào MinIO và bỏ qua slug hoặc SKU đã có trong cùng shop. Không cần ZIP hay thư mục ảnh. Gõ `da lat`, dùng ↑ ↓ và Enter để mở gợi ý hoặc Escape để đóng. Thử [tranh in theo giá tăng](http://127.0.0.1:3200/tim-kiem?q=tranh+in&minPrice=79000&maxPrice=129000&sort=price_asc), chọn danh mục rồi tải lại. Mở tranh Đà Lạt, đổi ảnh và chọn A4 hoặc A3 để xem giá 89.000 ₫ hoặc 149.000 ₫.

| Tiến trình Node | Cổng mặc định | Chức năng |
| --- | --- | --- |
| web-buyer / web-seller | 3200 / 3100 | Next.js, chạy riêng bằng `buyer` / `seller` |
| gateway | 3000 | Điểm vào của hai web |
| identity-service / shop-service | 3001 / 3002 | Xác thực, chủ sở hữu và duyệt shop |
| catalog-service / search-service | 3003 / 3004 | Dữ liệu gốc, ảnh và tìm kiếm |

Gateway có các API dành cho khách sau đây. Mọi trang dùng URL để lưu trạng thái, render động và gọi API với `no-store`. Chưa dùng ISR vì không có cách thu hồi ngay mọi trang đã lưu khi hàng bị ẩn hoặc shop bị đình chỉ.

- `GET /public/categories`, `GET /public/products/:id` và `GET /media/:id` đọc từ Catalog. Chi tiết cần sản phẩm `active` có biến thể và shop `approved`, nếu không trả 404. Chi tiết vẫn chạy khi Meilisearch ngừng.
- `GET /search` nhận `q` tối đa 150 ký tự, `categoryId` UUID, `minPrice`, `maxPrice` nguyên VND không âm, `sort=relevance|newest|price_asc|price_desc`, `page` từ 1 và `limit` từ 1 đến 50, mặc định 20. `GET /search/suggest?q=...` trả tối đa 6 thẻ. Từ khóa và trường tìm kiếm đều bỏ dấu tiếng Việt, kể cả đ. Tham số sai trả 400.
- Giá thẻ, lọc và sắp xếp dùng giá thấp nhất trong các biến thể, ưu tiên `salePrice` trên từng biến thể rồi mới dùng `price`. Giữ nguyên chuỗi số khi truyền qua HTTP. Trong chỉ mục, tách thương và dư khi chia cho 1.000.000 để so sánh chính xác cả giá vượt giới hạn số nguyên an toàn của JavaScript.
- Search lấy ID ứng viên rồi xác minh qua Catalog và Shop theo lô 100. Tổng, phân trang và nội dung được tính từ dữ liệu đã xác minh. Sắp xếp dùng ID để phân xử khi bằng nhau. Lỗi dịch vụ hoặc lỗi xác minh trả 503 và cho thử lại. Với quy mô local, mỗi truy vấn kiểm tra tối đa 10.000 ứng viên, vượt mức này trả lỗi để tránh công bố tổng thiếu. Khi chỉ mục đang cập nhật, có thể tạm thiếu sản phẩm vừa được tạo hoặc vừa đổi giá.

Tài liệu kế hoạch trên máy là `MuaNe(1).md`. So với mục 4.11 và GĐ3, code hiện có một danh mục trên mỗi sản phẩm, dùng REST nội bộ có xác thực thay cho gRPC, nhận cả `product.created` và `product.updated` kèm snapshot. GĐ3 chưa có đánh giá thật nên hoãn lọc số sao. Giỏ hàng, giữ tồn kho, đơn hàng và thanh toán nằm ngoài phạm vi.

## Đồng bộ tìm kiếm

Compose chạy Meilisearch `v1.15.2` trên 127.0.0.1:7700 và volume `meilidata`. Chỉ backend Search nhận `MEILI_MASTER_KEY` từ trình khởi động. Đổi cổng bằng `MEILI_PORT`, `SEARCH_PORT` và `BUYER_PORT` trong `.env`. Không đưa khóa vào biến `NEXT_PUBLIC_*`.

Catalog ghi sản phẩm và outbox trong cùng giao dịch. Search nghe `muane.search.products` trên exchange `muane.catalog`, tách khỏi `muane.catalog.events`. Với mỗi sự kiện, Search dùng ID để đọc lại trạng thái mới nhất qua Catalog, ghi thay thế hoặc xóa theo ID và chờ tác vụ Meilisearch thành công rồi mới ACK. Ảnh, tên hiển thị và giá hiện hành đến từ Catalog. GĐ2 chưa có sự kiện đình chỉ shop. Search đối soát khi khởi động và 60 giây sau mỗi lần hoàn tất, đồng thời kiểm tra quyền công khai ngay khi đọc.

Khi backend đang chạy, dùng terminal khác để kiểm tra và khôi phục.

```powershell
pnpm.cmd search:status
pnpm.cmd infra logs --tail 30 meilisearch rabbitmq
pnpm.cmd reindex
pnpm.cmd search:status
Invoke-RestMethod 'http://127.0.0.1:3000/search?q=da+lat'
```

`search:status` hiển thị số tài liệu, trạng thái tạo chỉ mục, năm tác vụ gần nhất, số tin đang chờ và consumer từng queue. Nếu có lỗi, đối chiếu `Index failed`, event ID, lần thử và mã task trong terminal `start`. Sau 4 lần xử lý với các khoảng chờ 1, 2, 4 giây, tin lỗi vào `muane.search.failed`. Tin sai định dạng vào đó ngay. Khắc phục kết nối hoặc cấu hình rồi chạy `reindex` để Search quét lại Catalog, ghi các bản công khai và xóa ID dư sau lần quét đầy đủ. Có thể chạy lại mà không sửa dữ liệu gốc. Kiểm tra `indexed`, `written`, `removed`, task `succeeded` và tìm thử. Đối soát và reindex không xóa hoặc phát lại tin lỗi.

## Hạ tầng local

Compose chỉ xuất cổng trên 127.0.0.1. Mặc định PostgreSQL dùng 5432, Redis 6379, RabbitMQ 5672, MinIO 9000. Nếu cổng bận, sửa `.env` trước khi khởi động. Image [Cool Labs MinIO](https://github.com/coollabsio/minio/pkgs/container/minio/557103840?tag=RELEASE.2025-10-15T17-29-55Z) ghim theo digest của bản 2025-10-15. Lần đầu cần mạng để tải image.

Trên volume sạch PostgreSQL chạy cả hai SQL trong `infra/docker/postgres-init`. Với volume cũ, `pnpm.cmd migrate` gọi lại riêng `02-commerce.sql` qua Compose để bổ sung DB và role còn thiếu, sau đó chạy các migration chưa áp dụng dưới tài khoản từng service và tạo bucket riêng. Có thể chạy lại. Không xóa volume.

Nếu đã nhập image MinIO tương ứng bằng `docker load`, có thể đặt `MINIO_IMAGE` trong `.env` bằng tên tag local trước khi chạy Compose. Khi chuyển sang máy khác, bỏ dòng tùy chọn này để dùng lại digest mặc định.

## Kênh người bán

Seed đầy đủ GĐ2 là tùy chọn. Mặc định script tìm `03-Tham-khao/San-pham.json` và `02-San-pham` từ bộ `Mua-Ne-Plus.zip` đã giải nén ở gốc repo. Nếu để chỗ khác, đặt biến này **trước** khi chạy seed. Nếu không có bộ ảnh, chỉ cần `pnpm.cmd seed:demo` như trên.

```powershell
$env:MUANE_ASSETS = 'D:\Mua Ne'
pnpm.cmd seed
```

Script nhóm 36 ngành hàng thành 10 danh mục, tạo 3 shop đã duyệt. Tên hiển thị lấy từ `title`, SKU từ `id`, tên phân loại từ `unit`, giá từ `price`. Script kiểm tra tên thư mục theo SKU, tên đã bỏ dấu, thứ tự 01–05 và file `01-Anh-chinh.webp`, báo SKU thiếu hoặc mơ hồ trước khi ghi. Với một số đồ dùng, seed đưa ảnh trong bối cảnh sử dụng lên đầu và giữ đủ năm ảnh của cùng SKU. Mặc định, script bỏ qua các sản phẩm đã có trong cùng shop.

Nếu đã nhập bộ GĐ2 cũ, có thể chạy `pnpm.cmd seed --refresh-covers` khi các ứng dụng đã dừng và các container đang chạy. Lệnh chỉ đổi thứ tự ảnh của mẫu gốc chưa chỉnh sửa nếu ảnh đầu vẫn khớp với file 01. Sau khi khởi động lại ứng dụng, sự kiện Catalog sẽ cập nhật chỉ mục. Ba ảnh minh họa danh mục và nguồn ảnh được ghi trong [tài liệu giao diện](docs/qa/gd3.md#ảnh-chụp-từ-edge).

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
- Tối đa 8 ảnh JPEG, PNG hoặc WebP, 5 MiB và 20 triệu pixel mỗi ảnh. Catalog giải mã và chuyển thành WebP. Thứ tự `images` gồm các phần tử `{id}` hoặc `{fileIndex}` tính từ 0. Ảnh đầu là đại diện. `GET /media/:id` kiểm tra trạng thái sản phẩm và shop. Web Seller dùng JWT chủ shop để tải ảnh nháp hoặc ẩn. Khóa object, mật khẩu và quyền ghi bucket chỉ ở backend.
- Năm backend có `/health`, `/ready` và chỉ nghe loopback. Khi RabbitMQ mất kết nối, readiness báo lỗi nhưng API vẫn ghi vào DB cùng outbox. Worker đợi broker confirm, thử lại sau 1–60 giây, giữ nguyên event ID. Bên nhận cần xử lý lặp theo sơ đồ.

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

[Biên bản kiểm thử GĐ3 và ảnh chụp Edge trên máy tính, điện thoại](docs/qa/gd3.md)

```powershell
pnpm.cmd lint
pnpm.cmd typecheck
pnpm.cmd test
pnpm.cmd build
pnpm.cmd migrate
pnpm.cmd smoke
pnpm.cmd integration --meili-outage
```

Smoke và integration cần Compose đang chạy và DB đã migrate. Dừng `pnpm.cmd start` trước vì hai lệnh tự mở rồi đóng năm backend. Smoke tạo buyer mới, kiểm tra đăng ký, phân quyền, đăng nhập, JWT, cookie, refresh đồng thời và từ chối token cũ. Dùng `pnpm.cmd smoke --rate-limit` khi chưa đăng nhập trong 60 giây để kiểm tra thêm HTTP 429. Lệnh này dùng hết hạn mức trong cửa sổ hiện tại.

Integration tạo hai shop thử riêng, kiểm tra duyệt lặp, quyền sở hữu, pending/suspended, giá, SKU, ảnh, dữ liệu sau request lỗi và sự kiện thật. GĐ3 kiểm tra tìm tiếng Việt, lọc, sort, phân trang, phát lặp sự kiện tạo sau khi sửa hoặc ẩn, kiểm tra shop bị đình chỉ khi chỉ mục cũ và chạy lại reindex. Cờ `--meili-outage` dừng riêng Meilisearch, kiểm tra HTTP 503, chi tiết qua Catalog, retry và hàng đợi lỗi, bật lại rồi reindex. Cờ GĐ2 `--outage` kiểm tra riêng sự cố RabbitMQ và khôi phục cùng event ID. Chỉ chạy trên môi trường dev. Dữ liệu thử được giữ lại, hai sản phẩm kiểm thử được ẩn khi hoàn tất.

### Playwright trên Edge

Chạy `pnpm.cmd start`, `pnpm.cmd buyer` ở hai terminal sau khi đã có seed demo. Ở terminal thứ ba, dùng thư mục Playwright riêng. Có thể bỏ bước cài nếu đã có `playwright-core`. Để kiểm tra HTTP 404 trên web, đặt `HIDDEN_ID` bằng UUID sản phẩm vừa ẩn của lượt integration. Nếu thiếu biến, script báo bỏ qua bước này.

```powershell
$env:Path = "$env:TEMP\muane-corepack;$env:Path"
$env:PLAYWRIGHT_HOME = Join-Path $env:TEMP 'muane-browser'
npm.cmd install --prefix "$env:PLAYWRIGHT_HOME" playwright-core
$env:HIDDEN_ID = Read-Host 'UUID từ dòng HIDDEN_ID của integration'
pnpm.cmd reindex
pnpm.cmd buyer:check --outage
```

Kiểm tra ở 1440 × 1050 và 390 × 844, dùng bàn phím chọn gợi ý, kiểm tra bộ lọc khi tải lại và tiến/lùi, ảnh, biến thể và kết quả rỗng. Cờ `--outage` kiểm tra tìm kiếm bị gián đoạn và nút thử lại bằng cách dừng rồi khởi động riêng Meilisearch. Sáu [ảnh chụp từ Edge](docs/qa/gd3.md#ảnh-chụp-từ-edge) nằm trong `docs/qa`. Khi có SP01, script chụp luồng tìm tai nghe. Khi chỉ có `seed:demo`, script dùng tranh Đà Lạt.

## Kiến trúc và giới hạn local

- `services/gateway` (3000) là điểm vào của client. Gateway kiểm tra JWT RS256 bằng khóa công khai, giới hạn 10 yêu cầu đăng nhập/IP/60 giây qua Redis và chuyển yêu cầu xác thực qua REST nội bộ. `GET /me` cần JWT, `GET /admin` cần vai trò admin.
- `services/identity-service` (3001) chỉ lắng nghe loopback. Các route xác thực yêu cầu khóa nội bộ. Đăng ký chỉ nhận email, fullName và password (ít nhất 8 ký tự, tối đa 72 byte với bcrypt). Tài khoản mới luôn là buyer. JWT có hạn 10 phút. Cookie refresh HttpOnly, SameSite=Strict có hạn 7 ngày và chỉ gửi tới `/auth/refresh`. DB lưu SHA-256 của token ngẫu nhiên. Mỗi lần đổi token thu hồi bản cũ trong cùng giao dịch.
- `scripts/start.mjs` giới hạn biến môi trường chuyển cho từng service. Gateway không nhận khóa riêng hay mật khẩu DB. Các cặp role/DB là `identity_user/identity_db`, `shop_user/shop_db`, `catalog_user/catalog_db`. Mỗi service chỉ truy cập DB của mình.
- `packages/contracts` chứa DTO Zod và kiểu dữ liệu. `packages/nest-common` cung cấp guard, log theo request ID và các endpoint kiểm tra. Gateway kiểm tra Redis và readiness của Identity, Shop, Catalog và Search. Ba service GĐ2 kiểm tra PostgreSQL và AMQP đã xác thực. Catalog kiểm tra thêm bucket MinIO. Search kiểm tra consumer và thống kê chỉ mục.
- Cấu hình HTTP và `COOKIE_SECURE=false` chỉ dành cho loopback local. Khi triển khai cần HTTPS, cookie Secure, mạng nội bộ riêng và quản lý khóa ngoài repo. Không đưa `.env` vào Git.
