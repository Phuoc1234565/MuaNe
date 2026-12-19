# GĐ4 · Giỏ hàng và tồn kho

[Trang chính](../../README.md) · [Cách chạy](#cách-chạy) · [Kiểm thử](#kiểm-thử) · [Sơ đồ](#sơ-đồ) · [Ảnh giao diện](#ảnh-giao-diện)

GĐ4 cho phép khách chọn biến thể, gộp giỏ khi đăng nhập và xem giá cùng số khả dụng hiện tại. Người bán nhập hàng theo SKU. **Thêm vào giỏ không giữ hàng, không giảm tồn thực và không tạo đơn.** Chỉ API nội bộ của Inventory được giữ, chốt hoặc nhả hàng.

Bài thử ngày 19/12/2026 trên Windows dùng PostgreSQL, Redis, RabbitMQ, MinIO và hai bản web chạy local. Với đúng một sản phẩm trong kho, **1 trong 20 yêu cầu giữ thành công**. Trước khi chốt, tồn thực là 1, đang giữ là 1 và khả dụng là 0.

GĐ5 mới tích hợp Order và checkout. Chưa có COD, VNPAY, MoMo, voucher hay Flash Sale. Mỗi yêu cầu giữ hiện xử lý một SKU. `orderId` trong kiểm thử là UUID tham chiếu, không trỏ đến đơn thật.

## Cách chạy

Dùng PowerShell, Docker Desktop chạy Linux containers, Node.js 24 và pnpm 10.32.1. Các lệnh dưới đây chạy từ thư mục gốc.

```powershell
Set-Location 'D:\Mua Ne'
$shim = Join-Path $env:TEMP 'muane-corepack'
New-Item -ItemType Directory -Force -Path $shim | Out-Null
corepack.cmd enable --install-directory "$shim" pnpm
$env:Path = "$shim;$env:Path"
$env:TURBO_CONCURRENCY = '2'
pnpm.cmd install --frozen-lockfile
if (Test-Path .env) { node scripts/setup.mjs --upgrade } else { node scripts/setup.mjs }
pnpm.cmd infra config -q
pnpm.cmd infra up -d --wait --wait-timeout 360
pnpm.cmd build
pnpm.cmd migrate
pnpm.cmd migrate
pnpm.cmd seed:demo
```

`--upgrade` chỉ thêm biến còn thiếu. Compose nạp `INVENTORY_DB_PASSWORD` vào container PostgreSQL. Migration chạy [02-commerce.sql](../../infra/docker/postgres-init/02-commerce.sql) để tạo role và DB nếu thiếu, kể cả trên volume GĐ trước. Không xoá volume. [Hai migration Inventory](../../services/inventory-service/migrations) chạy một lần theo bảng `migrations`. GĐ4 không đọc dữ liệu bằng cách nối chéo DB.

Mở ba terminal tại thư mục gốc. Các lệnh Node dưới đây không cần thêm pnpm vào PATH của terminal mới.

| Terminal | Lệnh | Địa chỉ |
| --- | --- | --- |
| Backend | `node --env-file=.env scripts/start.mjs` | [Gateway ready](http://127.0.0.1:3000/ready) |
| Người bán | `node --env-file=.env scripts/seller.mjs` | [Kênh người bán](http://127.0.0.1:3100/) |
| Người mua | `node --env-file=.env scripts/buyer.mjs` | [Giỏ hàng](http://127.0.0.1:3200/gio-hang) |

Mở bằng `127.0.0.1` để đúng CORS và cookie. Mỗi backend có `/health` và `/ready`. Cart mặc định chạy cổng 3005, Inventory chạy 3006. Nếu chỉ kiểm tra GĐ4, đặt `$env:WITHOUT_SEARCH = '1'` trước khi khởi động backend. Chi tiết theo ID và giỏ vẫn hoạt động. Trang chủ và tìm kiếm của GĐ3 cần Search. Dùng `Remove-Item Env:WITHOUT_SEARCH` trong terminal đó trước lần chạy đầy đủ tiếp theo.

### Tái hiện demo

1. Dùng seller demo `seller1@demo.muane.test`, mật khẩu lấy từ `DEMO_SELLER_PASSWORD` trong `.env` tại máy. Trong **Sản phẩm**, tìm `GD3-ART-DA-LAT-A3`, bấm biểu tượng hộp **Tồn kho**. Đây là tranh Đà Lạt của Mộc Studio. Chọn đúng A3, nhập 5, xác nhận và tải lại. Trong lần chụp, tồn thực từ 0 lên 5, đang giữ 0, khả dụng 5. A4 vẫn bằng 0.
2. Dùng một tài khoản buyer thử nghiệm. Có thể tạo qua `POST /auth/register` với `fullName`, `email`, `password` hoặc để script bên dưới tạo tự động. Đăng nhập trên web-buyer, thêm 1 bản A3, sau đó đăng xuất.
3. Tìm **Tranh in Đà Lạt**, chọn A3, tăng lên 2 và thêm vào giỏ khách. Giá 149.000đ mỗi bản, tạm tính 298.000đ. Mở giỏ ở hai tab, đăng nhập lại cùng tài khoản. Kết quả là 3 bản và 447.000đ. Tải lại hoặc gửi lại cùng mã gộp vẫn có 3 bản.
4. Sửa giá A3 ở Catalog thành 159.000đ. Bấm **Cập nhật giá và tồn** để thấy 477.000đ, sau đó trả giá về 149.000đ. Tăng lên 6 để thấy cảnh báo chỉ còn 5. Giảm xuống 5, xoá dòng cuối và kiểm tra giỏ trống. Tồn kho vẫn là 5, đang giữ 0.

[Script chụp bằng Edge](../../scripts/gd4-ui.mjs) cần hai web và backend đang chạy, cùng `playwright-core` trong một thư mục công cụ riêng. Không đưa mật khẩu hay token vào đối số. Script thêm thật 5 đơn vị vào SKU demo mỗi lần chạy đầy đủ, tạo buyer ngẫu nhiên, tạm đổi và khôi phục giá A3. Chỉ dùng trên dữ liệu dev. Nếu đã nhập và chỉ cần chụp lại giỏ, dùng `pnpm.cmd gd4:ui --buyer-only`.

```powershell
# Trỏ tới thư mục chứa node_modules/playwright-core
$env:PLAYWRIGHT_HOME = Join-Path $env:TEMP 'muane-gd2-qa'
pnpm.cmd gd4:ui
```

## Quy ước API và dữ liệu

| Đường dẫn qua Gateway | Xác thực và kết quả |
| --- | --- |
| `POST /cart/quote` | Khách gửi `items` gồm `variantId`, `qty`. Đọc giá và tồn, không ghi giỏ tài khoản. |
| `GET /cart` | JWT xác định người dùng. Trả các dòng, `subtotal` dạng chuỗi VND, `limited` và `replayed`. |
| `POST /cart/items`, `PUT /cart/items` | Cộng nguyên tử hoặc đặt số lượng tuyệt đối cho một dòng. |
| `DELETE /cart/items/:variantId` | Xoá được cả dòng ẩn, ngừng bán hoặc hết hàng. |
| `POST /cart/merge` | `mergeId` và `items`. Cùng mã khác dữ liệu trả 409. |
| `POST /inventory/stocks` | Seller gửi `ids`. Catalog xác nhận quyền sở hữu và Shop đã duyệt. |
| `POST /inventory/restock` | Seller gửi `operationId`, `variantId`, `quantity` nguyên từ 1 đến 1.000.000. Trả `movementId`. |

[Contracts](../../packages/contracts/src/cart.ts) từ chối giá, shop hoặc user do client tự gán. [Cart](../../services/cart-service/src/cart.ts) dùng Redis Hash `cart:{userId}`, field là UUID biến thể, value là số lượng. Mỗi giỏ có tối đa 100 phân loại, mỗi dòng 1–99. Cộng vượt 99 được giới hạn và thông báo theo dòng. Vượt 100 dòng thì từ chối cả lượt và giữ bản khách. Lua cập nhật giỏ, dấu gộp và `EXPIRE` trên key chính trong cùng thao tác. Giỏ được gia hạn 30 ngày khi sử dụng. Dấu của từng mã gộp có hạn 30 ngày từ lần sử dụng mã gần nhất.

[Trình duyệt](../../apps/web-buyer/src/components/cart-provider.tsx) giữ giỏ khách trong localStorage, dùng Web Locks để tuần tự hoá cập nhật và làm mới phiên giữa các tab. Chỉ xoá đúng phiên bản đã được xác nhận. Access token ở bộ nhớ, refresh cookie HttpOnly tách theo kênh mua và bán. Giá VND từ Catalog được giữ dạng chuỗi và tính bằng BigInt. Trạng thái `hidden`, `out`, `short` và `unavailable` có cảnh báo riêng. Giỏ chỉ cộng các dòng được chọn, đủ tồn và xác minh được.

### Đồng bộ Catalog và giữ hàng

[Consumer](../../services/inventory-service/src/catalog.ts) nghe `product.*` trên exchange `muane.catalog` qua queue bền `muane.inventory.products`. Khi khởi động, nó đọc Catalog theo trang, bổ sung SKU thiếu cho volume cũ. Mỗi sự kiện `product.created` hoặc `product.updated` được kiểm tra theo `eventId`, khoá theo sản phẩm rồi đọc lại Catalog để tránh snapshot cũ. SKU mới khởi tạo 0. SKU ẩn, bị bỏ khỏi sản phẩm hoặc sản phẩm đã xoá được đánh dấu ngừng bán, giữ nguyên sổ và hai số tồn. Consumer nhận được `product.deleted`, còn Catalog hiện chỉ phát tạo và cập nhật. `processed_events` và thay đổi SKU cùng giao dịch. Chỉ ACK sau commit.

[Inventory](../../services/inventory-service/src/inventory.ts) chỉ nhận `POST /internal/reserve`, `/internal/commit` và `/internal/release` qua cổng nội bộ với `InternalGuard`. Gateway không định tuyến ba lệnh này. Khoá tham chiếu là `orderId + variantId`. Giữ thêm `quantity`. Nhập kho khoá theo `operationId`, ghi tồn và bút toán dương cùng giao dịch. Chốt chỉ ghi một bút toán âm tham chiếu reservation. Nhả và hết hạn không tạo bút toán thay đổi tồn thực.

| Kết quả nội bộ | HTTP | Nội dung bổ sung ngoài eventId, occurredAt, orderId và variantId |
| --- | --- | --- |
| `inventory.reserved` | 201 | reservationId, quantity, expiresAt |
| `inventory.reserve_failed` | 409 | quantity, reason bằng `insufficient_stock` hoặc `already_closed` |
| `inventory.committed` | 201 | reservationId, quantity |
| `inventory.commit_rejected` | 409 | reservationId hoặc null, reason bằng `expired`, `released` hoặc `not_found` |

[Hợp đồng sự kiện](../../packages/contracts/src/inventory.ts) cũng là phản hồi cho luồng nội bộ. Kết quả thành công và từ chối được ghi vào `outbox_events` trong cùng transaction. Ràng buộc duy nhất theo mã tham chiếu, SKU và bước giữ/chốt bảo đảm retry trả kết quả cũ. Đổi số lượng với cùng khoá gây 409, không sinh sự kiện nghiệp vụ mới. [Worker Outbox dùng chung](../../packages/nest-common/src/outbox.ts) lấy bản ghi bằng `SKIP LOCKED`, đợi RabbitMQ xác nhận trên `muane.inventory` rồi mới đánh dấu đã phát. Queue `muane.inventory.events` giữ kết quả phục vụ đối soát. Cơ chế giao ít nhất một lần đòi hỏi consumer sau này khử trùng theo `eventId` nếu mất xác nhận.

TTL mặc định `RESERVATION_TTL_SECONDS=900`. Worker và API khoá cùng dòng reservation. Thời hạn được kiểm lại bằng đồng hồ PostgreSQL tại lúc chuyển trạng thái. Yêu cầu chốt muộn nhận từ chối ngay cả khi worker chưa quét. Không có order-service trong bài thử.

## Kiểm thử

Dừng các tiến trình Node MuaNè đang giữ cổng bằng Ctrl+C trong terminal tương ứng trước các script tự khởi động backend. Giữ nguyên Compose. Bài kiểm tra đăng nhập dùng hết hạn mức theo IP, cần đợi qua cửa sổ 60 giây.

```powershell
pnpm.cmd lint
pnpm.cmd typecheck
pnpm.cmd build
pnpm.cmd test
pnpm.cmd smoke --rate-limit
Start-Sleep -Seconds 62
pnpm.cmd integration --meili-outage
pnpm.cmd gd4:check
git diff --check
```

[Kiểm thử GĐ4](../../scripts/gd4-check.mjs) tự đặt `WITHOUT_SEARCH=1`, tạo fixture theo UUID, chạy API nội bộ thật và đọc trực tiếp Redis, PostgreSQL cùng bản tin RabbitMQ để đối chiếu. Bài thử dùng mốc hết hạn ngắn bằng cách điều chỉnh `expires_at` trên chính reservation của fixture. Sản phẩm thử được ẩn khi kết thúc, giữ lại sổ và sự kiện để đối soát.

| Hạng mục | Trạng thái | Kết quả local |
| --- | --- | --- |
| Compose, migration, seed | Pass | `config -q` hợp lệ, 5 container healthy, hai migration Inventory đã áp dụng. Chạy lại không tạo trùng. Seed nhận lại 6 tranh demo. |
| Lint, typecheck, build, test | Pass | 11 tác vụ lint, 13 tác vụ typecheck, 11 tác vụ build. 25 unit test đạt, 0 lỗi. |
| Auth, Shop, Catalog, Search | Pass | JWT, refresh đồng thời, giới hạn đăng nhập 429, quyền chủ shop, trạng thái shop, ảnh, giá lớn, Outbox Catalog, 503 và phục hồi Meilisearch. |
| Quyền và sổ nhập | Pass | Buyer và seller khác nhận 403. Sai số lượng nhận 400. Hai lần nhập đồng thời cùng mã chỉ tăng 1 và trả cùng movementId. |
| Sự kiện Catalog | Pass | Tạo SKU tồn 0, thêm SKU qua cập nhật, phát lại sự kiện cũ lúc đang giữ 1 vẫn là 1 thực và 1 giữ. |
| Tranh món cuối | Pass | 20 orderId riêng. 1 thành công, 19 thiếu tồn, 1 reservation. Trước chốt là 1/1/0, sau chốt là 0/0/0 theo thứ tự thực/giữ/khả dụng. |
| Hết hạn và retry | Pass | Giữ trùng, khác lượng, chốt và nhả lặp, chốt muộn khi worker chưa quét, giữ lại sau hết hạn và đua chốt/nhả/worker. |
| Đối soát PostgreSQL và RabbitMQ | Pass | 3 bút toán gồm 2 lần nhập và 1 lần chốt, tổng delta +1. Cả 28 sự kiện thuộc 4 loại đều khớp ID, routing key và payload. Tất cả đã có published_at. 5 reservation kết thúc gồm 1 chốt, 1 nhả và 3 hết hạn. |
| Giỏ Redis | Pass | 20 lần cộng và 5 lần gửi chung một mã gộp cho kết quả 22 ở SKU thứ nhất, 1 ở SKU thứ hai. Đã kiểm TTL trên key chính, giới hạn 99, ẩn và xoá. |
| Trình duyệt | Pass | Nhập 5, reload, gộp 2 + 1, thử lại, đổi và trả giá, vượt tồn, giảm và xoá. Tồn giữ không thay đổi. |
| Tài liệu | Pass | 7 sơ đồ PNG 1800×1120, 8 ảnh desktop 1440×900 và 2 ảnh mobile 390×844. Không còn SVG sơ đồ trong docs. |

## Sơ đồ

Nguồn [render.py](render.py) dùng Pillow và Segoe UI trên Windows. Chạy `python docs/gd4/render.py` để xuất trực tiếp bảy PNG.

### 1. Kiến trúc

Hai web đi qua Gateway. Cart tách khỏi Search, Inventory sở hữu PostgreSQL và worker.

![Kiến trúc GĐ4](../architecture/images/gd4-01-kien-truc.png)

### 2. Luồng giỏ hàng

Mỗi dòng được kiểm tra lại khi giỏ thay đổi hoặc người mua tải lại.

![Luồng giỏ hàng](../architecture/images/gd4-02-luong-gio-hang.png)

### 3. Gộp sau đăng nhập

Mã gộp tồn tại qua refresh. Trình duyệt chỉ bỏ đúng bản khách đã xác nhận.

![Gộp giỏ và thử lại](../architecture/images/gd4-03-gop-gio-sau-dang-nhap.png)

### 4. Dữ liệu tồn kho

Hai quan hệ 1–n bên trong database kho. Mã sản phẩm và shop là tham chiếu logic.

![ERD Inventory](../architecture/images/gd4-04-erd-inventory.png)

### 5. Nhập kho

Bảng được đọc lại sau transaction. Một mã thao tác chỉ tương ứng một phiếu nhập.

![Nhập kho theo SKU](../architecture/images/gd4-05-seller-nhap-kho.png)

### 6. Vòng đời giữ hàng

Chỉ chốt thành công mới giảm tồn thực. Cả ba trạng thái kết thúc đều giảm số đang giữ.

![Ba trạng thái kết thúc](../architecture/images/gd4-06-vong-doi-giu-hang.png)

### 7. Tranh món cuối

A và B minh hoạ hai yêu cầu đại diện. Số liệu của lần chạy 20 yêu cầu nằm trong [bảng kiểm thử](#kiểm-thử).

![Hai yêu cầu và một sản phẩm](../architecture/images/gd4-07-tranh-mua-mon-cuoi.png)

## Ảnh giao diện

Đã đối chiếu thêm tại 1536×1024 với mẫu 32, 37 và 50 trong `01-Giao-dien`. Bản chạy dùng Be Vietnam Pro, chữ xanh đậm, điểm nhấn cam, ảnh bên trái trang chi tiết, giỏ chia hai cột và thanh điều hướng seller như thiết kế. Khác biệt chính là sản phẩm demo thật, đầu trang gọn hơn, không có công cụ chat, khuyến mãi hay gợi ý giả. Nút mua bị vô hiệu hoá. Bảng seller tách ba số tồn và dùng hộp thoại nhập thay cho sửa số tồn trực tiếp. Trên mobile, tóm tắt nằm dưới danh sách và các ô kho xếp thành thẻ. Script kiểm tra chiều rộng tài liệu trước mỗi lần chụp.

### 01 · Chọn đúng A3

Phân loại 29,7 × 42 cm, giá 149.000đ và còn 5 bản. Người mua chọn 2.

![Chọn A3](../screenshots/gd4/01-buyer-chon-bien-the.png)

### 02 · Giỏ khách

Hai bản A3 của Mộc Studio có tạm tính 298.000đ.

![Giỏ khách](../screenshots/gd4/02-buyer-gio-khach.png)

### 03 · Giỏ sau gộp

Tài khoản đã có 1 bản, khách thêm 2 bản. Sau gộp chỉ còn một dòng số lượng 3, tổng 447.000đ.

![Kết quả gộp giỏ](../screenshots/gd4/03-buyer-gio-sau-gop.png)

### 04 · Vượt tồn

Yêu cầu 6 khi chỉ còn 5. Dòng vẫn sửa và xoá được, chưa tính vào tạm tính.

![Cảnh báo thiếu hàng](../screenshots/gd4/04-buyer-gio-thieu-hang.png)

### 05 · Giỏ trống

Sau khi giảm và xoá, API giỏ trả danh sách rỗng.

![Giỏ sau khi xoá](../screenshots/gd4/05-buyer-gio-trong.png)

### 06 · Trước nhập kho

Dòng `GD3-ART-DA-LAT-A3` có ba số tồn đều bằng 0.

![Tồn trước nhập](../screenshots/gd4/06-seller-ton-kho-truoc.png)

### 07 · Phiếu nhập

Nhập đúng 5 bản A3, kiểm tra mã và số dự kiến trước khi xác nhận.

![Nhập số lượng 5](../screenshots/gd4/07-seller-form-nhap-kho.png)

### 08 · Sau khi tải lại

Cùng SKU có 5 thực, 0 giữ, 5 khả dụng. SKU A4 không thay đổi.

![Tồn sau nhập](../screenshots/gd4/08-seller-ton-kho-sau.png)

### 09 · Giỏ trên điện thoại

Giữ đúng 3 bản sau khi tải lại, có thể tăng giảm và xoá.

![Giỏ mobile](../screenshots/gd4/09-mobile-gio-hang.png)

### 10 · Nhập kho trên điện thoại

Hộp thoại hiện đủ SKU, số nhập và số tồn dự kiến trên màn hình rộng 390 px.

![Phiếu nhập mobile](../screenshots/gd4/10-mobile-nhap-kho.png)
