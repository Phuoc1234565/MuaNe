# GĐ5 · Đặt hàng nhiều shop, COD và thanh toán Sandbox

[Trang chính](../../README.md) · [Nền GĐ4](../gd4/README.md) · [Khởi động](#khởi-động) · [Kết quả kiểm thử](#kết-quả-kiểm-thử) · [Sơ đồ](#sơ-đồ) · [Ảnh giao diện](#ảnh-giao-diện)

[Đặc tả đặt hàng và thanh toán GĐ5A–GĐ5B](../use-cases/05-dat-hang-va-thanh-toan.md)

**Trạng thái kiểm thử ngày 20/12/2026**

| Phần | Đã chạy | Chưa kiểm chứng |
| --- | --- | --- |
| 5A | Checkout, COD, kho, Outbox và VNPAY mô phỏng trên hạ tầng local. Bộ lõi 5A đạt trước khi thêm MoMo. | Merchant VNPAY Sandbox, mở link ở cổng, IPN đến từ VNPAY, truy vấn và hoàn Sandbox. |
| 5B | MoMo mô phỏng và chuyển VNPAY → MoMo trên cùng checkout. | Merchant MoMo test, liên kết ví thử, IPN từ MoMo, truy vấn và hoàn Sandbox. |

**Chưa nghiệm thu Sandbox thật ở cả hai phần.** Máy thử chưa có thông tin đối tác hoặc IPN HTTPS công khai để kiểm chứng. Không dùng tiền thật, thẻ thật hay endpoint production. Các ảnh bên dưới đều là giao diện MuaNè. Nhãn **Mô phỏng** chỉ xuất hiện trong bài thử fixture.

## Khởi động

Dùng PowerShell ở gốc repo với Node.js 24, pnpm 10.32.1 và Docker Desktop chạy Linux containers. Dữ liệu được giữ trên các volume hiện có. Không cần reset database.

```powershell
Set-Location 'D:\Mua Ne'
$shim = Join-Path $env:TEMP 'muane-corepack'
New-Item -ItemType Directory -Force -Path $shim | Out-Null
corepack.cmd enable --install-directory "$shim" pnpm
$env:Path = "$shim;$env:Path"
$env:TURBO_CONCURRENCY = '1'
pnpm.cmd install --frozen-lockfile
if (Test-Path .env) { node scripts/setup.mjs --upgrade } else { node scripts/setup.mjs }
pnpm.cmd infra config -q
pnpm.cmd infra up -d --wait --wait-timeout 360
pnpm.cmd build
pnpm.cmd migrate
pnpm.cmd migrate
pnpm.cmd seed:demo
```

`--upgrade` chỉ thêm biến thiếu. [Compose](../../infra/docker/docker-compose.yml) nạp mật khẩu DB mới vào PostgreSQL. [SQL khởi tạo](../../infra/docker/postgres-init/02-commerce.sql) bổ sung role và DB riêng khi dùng lại volume. [Order](../../services/order-service/migrations), [Payment](../../services/payment-service/migrations) và [Inventory](../../services/inventory-service/migrations) theo dõi migration riêng. Không có FK hoặc truy vấn xuyên DB trong service.

Mở ba terminal ở thư mục gốc khi demo thủ công. Tắt ba tiến trình này trước khi dùng script kiểm thử tích hợp hoặc chụp ảnh.

| Thành phần | Lệnh | Trang mở |
| --- | --- | --- |
| Backend | `node --env-file=.env scripts/start.mjs` | [Gateway ready](http://127.0.0.1:3000/ready) |
| Buyer | `node --env-file=.env scripts/buyer.mjs` | [Giỏ hàng](http://127.0.0.1:3200/gio-hang) · [Đơn của tôi](http://127.0.0.1:3200/don-mua) |
| Seller | `node --env-file=.env scripts/seller.mjs` | [Đơn shop](http://127.0.0.1:3100/?don=) |

Các backend lắng nghe loopback. Order dùng cổng 3007, Payment dùng 3008. Dùng hai hồ sơ trình duyệt tách biệt cho buyer và seller để cookie đăng nhập không thay thế nhau.

## Cấu hình và kiểm chứng Sandbox

Để trống biến cổng trong [mẫu môi trường](../../.env.example) để chỉ dùng COD. Khóa thử do nhà cung cấp cấp được điền cục bộ trong `.env` của môi trường **test**. Không đưa secret vào lệnh, trình duyệt, kho Git hoặc tài liệu. Script khởi động chỉ cấp các biến cổng cho Payment. Không bật `PAYMENT_FIXTURE` khi kết nối Sandbox.

| Cấu hình | Giá trị cần có |
| --- | --- |
| Dùng chung | `SANDBOX_RETURN_URL` là URL HTTPS của trang `/don-mua` ở web test, không kèm query hoặc fragment. Adapter gắn ID checkout. |
| VNPAY | `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET` do VNPAY Sandbox cấp và `VNPAY_SERVER_IP` hợp lệ. Đăng ký IPN HTTPS với VNPAY trỏ đến `GET /payments/vnpay/ipn`. |
| MoMo | `MOMO_PARTNER_CODE`, `MOMO_ACCESS_KEY`, `MOMO_SECRET_KEY` của môi trường test và `MOMO_IPN_URL` dạng `https://<host-test>/payments/momo/ipn`. Adapter gửi URL này trong lệnh tạo. |
| Fixture | [Bộ chạy](../../scripts/gd5-fixture.mjs) tự tạo khóa ngẫu nhiên chỉ cho tiến trình test. Dùng chữ ký theo cổng, chặn gửi HTTP đến cổng, không cung cấp link giả cho buyer. Tách intent fixture khỏi intent Sandbox. |

1. Chỉ dùng địa chỉ HTTPS thử nghiệm đã được phê duyệt. Chuyển hai route IPN cần thiết tới Gateway `127.0.0.1:3000`, giữ nguyên method, query và body JSON. Không công khai route nội bộ, port DB, broker hay công cụ quản trị. Tắt ghi query, body và header nhạy cảm ở proxy. Return URL cần đưa trình duyệt thử về web buyer đang dùng đúng phiên. Nếu dùng tên miền khác cho web, cấu hình proxy, CORS và cookie phù hợp với tên miền thử trước khi chạy.
2. Khởi động lại backend sau khi cài biến. Chọn một checkout còn đủ thời gian giữ, dùng duy nhất phương tiện thử do cổng cung cấp. Kiểm tra link chuyển tới `sandbox.vnpayment.vn` hoặc `test-payment.momo.vn`. Không nhập dữ liệu thẻ trên MuaNè. Việc có cấu hình đúng định dạng không chứng minh merchant đã hoạt động.
3. Trang quay về chỉ đọc `GET /checkouts/:id`. Đóng trang hoặc đổi tham số Return không xác nhận thu. Đối chiếu IPN từ cổng với merchant, ref, số tiền, VND, trạng thái và chữ ký. VNPAY trả `RspCode`, MoMo nhận HTTP 204 khi xử lý hợp lệ hoặc đã xử lý. Đối chiếu số bản ghi webhook, lần được chấp nhận, lịch sử, sổ kho và hoàn với dashboard Sandbox.
4. Kiểm tra thêm truy vấn sau mất phản hồi, thất bại cuối rồi thử lại, thu muộn, hoàn một phần và hoàn trùng. Ghi bằng chứng đã che dữ liệu. Chỉ chuyển dòng “Chưa chạy” sang “Sandbox thật” sau khi quan sát được phản hồi và IPN thật. Không có URL tunnel hay merchant thật trong repo.

[VNPAY 2.1.0](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html) ký tham số đã sắp xếp bằng HMAC-SHA512, số tiền nhân 100 bằng BigInt. [QueryDR và hoàn tiền](https://sandbox.vnpayment.vn/apis/docs/truy-van-hoan-tien/querydr%26refund.html) dùng thứ tự trường riêng cho từng lệnh và phản hồi. Với yêu cầu hoàn VNPAY chưa rõ, giữ pending để đối soát theo mã yêu cầu trên portal. QueryDR của khoản thu gốc không đủ để xác nhận một phần hoàn. Không tự gửi lại.

[MoMo captureWallet](https://developers.momo.vn/v3/docs/payment/api/wallet/onetime/) dùng HMAC-SHA256, VND và tối đa 50.000.000đ mỗi giao dịch ví. [IPN](https://developers.momo.vn/v3/docs/payment/api/result-handling/), [truy vấn giao dịch](https://developers.momo.vn/v3/docs/payment/api/payment-api/query/) và [truy vấn hoàn](https://developers.momo.vn/v3/docs/payment/api/payment-api/refund/) dùng hợp đồng riêng. Chỉ mã cuối đã nhận diện mới cho thử lại. Mã chưa rõ tiếp tục chờ đối soát.

## Demo và phân quyền

1. Seller demo dùng `seller1@demo.muane.test` và `seller2@demo.muane.test`, mật khẩu từ `DEMO_SELLER_PASSWORD` tại máy. Nếu thiếu tồn, vào **Sản phẩm → Tồn kho** nhập SKU `GD3-ART-DA-LAT-A3` và `GD3-ART-DA-NANG-A4` tại đúng shop.
2. Dùng buyer thử nghiệm đăng ký qua `POST /auth/register` hoặc chạy bài browser tự tạo buyer. Chọn hai biến thể ở giỏ, bấm **Mua hàng**, lưu địa chỉ demo và kiểm tra tổng. Giá 149.000đ và 99.000đ cộng phí cố định 20.000đ mỗi shop cho ra **288.000đ**. Mộc Studio nhận phần 169.000đ, Nhà Mây 119.000đ. Phí do [Order](../../services/order-service/src/model.ts) tính. Giảm giá bằng 0, chưa dùng voucher, hãng giao hàng hoặc khuyến mãi.
3. Với COD, bấm **Đặt hàng** và đợi giữ đủ kho. Seller mở **Đơn hàng**, tìm mã đơn shop, xác nhận bàn giao, chờ kho chốt rồi xác nhận đã thu. Giao thất bại giữ nguyên tồn thực. Chỉ chọn **Xác nhận hàng đã về kho** khi nhận lại hàng. Các thao tác vận chuyển và thu COD là mô phỏng.
4. Với online, chỉ chọn cổng có cấu hình hoặc chạy `gd5:ui` bên dưới. Khi chưa rõ kết quả, theo dõi màn trạng thái. Sau thất bại cuối, dùng nút thử lại do backend cho phép. Sau khi thu và chốt kho, hủy một đơn shop để xem trạng thái hoàn riêng, kiểm tra đơn còn lại.

| Chủ thể | Quyền qua Gateway |
| --- | --- |
| Khách | Xem Catalog, lập giỏ khách. Đăng nhập trước khi đặt. |
| Tài khoản mua | `GET/POST /addresses` chỉ theo JWT. `POST /checkout/preview` đọc giá và giỏ của mình. `POST /checkout` yêu cầu `Idempotency-Key` và mã xác nhận. `GET /checkouts`, `GET /checkouts/:id` chỉ trả đơn của tài khoản. |
| Chủ đơn | `POST /orders/:id/cancel` trước giao khi không có thao tác chốt đang chạy. COD và online đã paid hủy theo shop. Online đang chờ chỉ cho hủy toàn lượt. `POST /checkouts/:id/retry` có khóa riêng và cổng được bật. |
| Seller được duyệt | `GET /seller/orders`, `GET /seller/orders/:checkoutId` chỉ trả phần của shop mình. `POST /seller/orders/:shopOrderId/:action` với `ship`, `cancel` trước giao, `collect` cho COD đang giao, `complete` cho online đã giao, `fail` khi giao thất bại và `return` khi hàng về. Kiểm tra cả vai trò, trạng thái duyệt và chủ shop. |
| Cổng | Chỉ IPN công khai. Không có API buyer tự xác nhận thu, chốt kho hay tự khai số tiền hoàn. |

**Hủy trước khi thu online.** Khi còn chờ, seller không thể hủy riêng một phần của link tổng. Buyer có thể hủy cả checkout trước lệnh chốt. Order đóng intent, ẩn link và nhả hàng. Nếu IPN đến sau đó thì Payment ghi khoản thực thu và hoàn trên đúng attempt. Khi đã paid, hủy riêng một shop trước giao sẽ bù kho và hoàn đúng phần của shop đó. Các shop khác vẫn giao bình thường.

## Hợp đồng và phục hồi

- Catalog trả mã SKU cho từng biến thể công khai. Order đưa mã này vào nội dung xác nhận và lưu trong `order_items.sku`. Các dòng cũ thiếu SKU giữ giá trị NULL vì mã ở thời điểm mua có thể đã thay đổi.
- VNPAY giới hạn số tiền sau khi nhân 100 ở 12 chữ số, tương ứng tối đa 9.999.999.999đ. Cấu hình IP cố định chỉ phù hợp khi máy khách và máy chủ dùng chung địa chỉ thử. Trước khi thử với máy khách từ xa, cần chuyển IP khách đáng tin cậy từ Gateway cho lệnh tạo link. Không lấy IP từ nội dung do buyer gửi.

- [Contracts](../../packages/contracts/src/orders.ts) chỉ nhận ID dòng giỏ, địa chỉ của tài khoản, phương thức và mã xác nhận. Cart lấy lại giá, ảnh, tên, biến thể từ Catalog và kiểm tra shop được duyệt. Order so mã xác nhận với snapshot hiện hành khi chốt. Tiền qua HTTP là chuỗi, tính bằng BigInt và lưu PostgreSQL bigint. Số gửi qua JSON của MoMo nằm trong miền chính xác sau khi kiểm tra trần.
- [Order](../../services/order-service/src/orders.ts) ghi checkout, đơn shop, dòng, lịch sử và `order.created` cùng giao dịch. Dùng lại khóa và nội dung trả cùng ID kể cả sau lúc giỏ đã dọn. Nội dung khác trả 409. [Cart](../../services/cart-service/src/cart.ts) dùng Lua, mã thế hệ dòng và dấu checkout để trừ đúng lượng đặt một lần, giữ các dòng chưa chọn hoặc vừa thêm lại.
- [Inventory](../../services/inventory-service/src/groups.ts) khóa theo SKU và dùng savepoint để giữ hoặc chốt cả nhóm. Thiếu một dòng rollback cả nhóm. Kết quả dùng bốn event GĐ4 và cùng sổ kho. Giữ mặc định 900 giây. Bàn giao COD chốt theo shop, online chốt toàn lượt. Trước chốt chỉ nhả active. Sau chốt nghiệp vụ `order_return` có khóa duy nhất theo lượt giữ.
- [Saga](../../services/order-service/src/saga.ts) lưu thao tác và lịch đánh thức ở PostgreSQL. Mất kết quả thì đọc lại biên nhận Inventory, không suy diễn từ thời gian hết hạn khi lệnh chốt còn chạy. [Outbox và inbox](../../packages/nest-common/src/saga.ts) dùng publisher confirm, ID sự kiện ổn định, correlation theo checkout, xử lý một lần trong giao dịch. Các hàng đợi `muane.checkout.{inventory,payment,order}` thử tối đa 5 lần mỗi lượt giao trước khi đưa sang `.failed`. Kiểm tra dịch vụ, sửa nguyên nhân và phát lại cùng messageId khi cần. Không tự ý sửa tồn.
- [Payment](../../services/payment-service/src/payments.ts) khóa intent, chỉ nhận một lần thu để hoàn tất checkout. Ghi callback đã kiểm tra, thay đổi và Outbox cùng giao dịch. Lưu ref, trạng thái và tiền đã lọc. Lỗi chữ ký hoặc sai tiền không chiếm khóa. `unknown` chặn lần thử mới. Khi thử lại, kiểm tra lần trước đã thất bại cuối, đủ kho, còn hạn. Không thay ID đơn hoặc gia hạn. Chỉ `paid` sau khi kho xác nhận đủ.
- Hoàn theo cặp attempt và đơn shop. Khóa khoản thu trước khi kiểm tra cả hai trần, cộng cả phần yêu cầu và đang chờ. `requested → pending → succeeded / failed`. Mất phản hồi thì truy vấn hoặc chờ đối soát, không gửi lặp. Giao dịch thừa và khoản thu muộn không mở lại đơn. Fixture trả pending trước khi mô phỏng xác nhận hoàn.

## Kết quả kiểm thử

```powershell
pnpm.cmd lint
pnpm.cmd typecheck
pnpm.cmd test
pnpm.cmd build
pnpm.cmd gd4:check
# Gateway giới hạn số lần đăng nhập theo IP mỗi phút
Start-Sleep -Seconds 61
pnpm.cmd gd5:check
# Có thể chạy riêng 5A bằng node --env-file=.env scripts/gd5-check.mjs --5a-only
Start-Sleep -Seconds 61
$env:PLAYWRIGHT_HOME = Join-Path $env:TEMP 'muane-gd2-qa'
$env:WITHOUT_SEARCH = '1'
pnpm.cmd gd5:ui
Remove-Item Env:WITHOUT_SEARCH
node --env-file=.env scripts/gd5-audit.mjs
```

[Kiểm thử tích hợp](../../scripts/gd5-check.mjs) tự bật backend, dùng PostgreSQL, Redis, RabbitMQ thật và sản phẩm thử riêng. Script ẩn sản phẩm thử khi kết thúc và giữ sổ kho để đối chiếu. [Bài Edge](../../scripts/gd5-ui.mjs) cần Edge và `playwright-core` trong `node_modules` bên dưới `PLAYWRIGHT_HOME`. Nó tự bật backend và cả hai web, bổ sung tồn demo nếu dưới 3, tạo tài khoản và đơn thử thật trong DB local. Chỉ chạy trên dữ liệu dev. Không chạy chung với phiên server khác.

| Phân loại | Bằng chứng và kết quả |
| --- | --- |
| Hạ tầng thật, local | Compose config hợp lệ, migrate lặp an toàn trên 6 DB, lint, typecheck, 34 test đơn vị và build đều đạt. |
| Hồi quy GĐ4 | 1/20 yêu cầu tranh món cuối giữ thành công, 19 thiếu hàng. Chặn nhập sai shop. 20 lượt cộng và 5 yêu cầu gộp trùng chỉ cộng phần gộp một lần. |
| Tích hợp local | Đổi giá buộc xác nhận lại. Cùng khóa chỉ một checkout, khác nội dung bị chặn. Hai đơn cộng đúng 288.000đ. Chặn truy cập chéo. Khởi động lại khi giữ kho, thiếu SKU không có attempt, hủy đua chốt. |
| Tích hợp local + COD mô phỏng | Bàn giao chưa thu. Ghi thu riêng, giao thất bại không nhập lại, xác nhận hàng về lặp chỉ nhập một lần. |
| Mô phỏng VNPAY và MoMo | IPN sai chữ ký, đối tác, tiền, VND và ref trước IPN đúng. IPN lặp, sai thứ tự, unknown, giao dịch bị thu sau hết hạn, thu trùng, một shop hủy và yêu cầu đồng thời. Đối chiếu trạng thái, event, bút toán và trần hoàn bằng SQL. Đã thử phát lại lệnh giữ khi mất ACK và báo thu sau khi buyer hủy trước chốt. |
| Mô phỏng HTTP adapter | [Kiểm thử chữ ký và đối soát](../../services/payment-service/src/adapter.test.ts) thay fetch trong tiến trình test. Kiểm tra link MoMo ngoài danh sách, ref sai, QueryDR sai chữ ký, hoàn từng phần và pending không phát lại yêu cầu. |
| Mô phỏng thử lại | VNPAY → VNPAY, MoMo → MoMo, VNPAY → MoMo giữ ID, dòng hàng, số tiền và hạn, mỗi SKU chốt một lần. Khi pending hoặc unknown, đổi cổng trả 409. |
| Edge local + IPN mô phỏng | Dùng Enter từ giỏ, reload seller, xác nhận Return URL có mã thành công vẫn không tạo paid, theo dõi đổi cổng và hoàn tiền. Kiểm tra nội dung chọn được, không tràn ngang. |
| Sandbox thật | Chưa có ca nào được xác nhận bởi nhà cung cấp. |
| Chưa chạy | Gọi trực tiếp merchant Sandbox, thanh toán bằng công cụ thử do cổng cấp, IPN HTTPS từ nhà cung cấp và đối soát hoàn trên dashboard của mỗi cổng. |

### Kiểm tra chéo sau chạy

Ngày 20/12, cả 9 phép kiểm tra đều đạt sau bài Edge. Lần đầu chạy tích hợp gặp HTTP 503 khi xem trước đơn ở ca chuyển VNPAY sang MoMo. Bài UI từng hết thời gian chờ Gateway và gặp 503 khi đăng nhập. Chạy lại riêng từng bài đạt cả 5A, 5B và 12 ảnh Edge với Search tắt cho UI. Chưa xác định nguyên nhân các lỗi gián đoạn. Chưa kiểm thử riêng tình huống Cart mất kết nối suốt thời hạn giữ hàng.

[Chín phép đối chiếu chỉ đọc](../../scripts/gd5-audit.mjs) chạy độc lập trên từng DB. Order kiểm tra tổng checkout, tạm tính từng shop, trạng thái cuối so với lịch sử và chuyển trùng. Inventory kiểm tra tổng giữ active so với reserved và đúng một bút toán trừ cho mỗi lượt đã chốt. Payment kiểm tra trần từng lần thu, trần từng shop, số lần thử mở và số lần được chấp nhận.

## Sơ đồ

[Chương trình vẽ PNG](render.py) dùng Python, Pillow và Segoe UI trên Windows. Chạy `python docs/gd5/render.py` từ gốc repo. Mỗi hình 1800 × 1120 px.

**01 · Kiến trúc và ranh giới giữa các dịch vụ**

![Kiến trúc và ranh giới giữa các dịch vụ](../architecture/images/gd5-01-kien-truc-order-payment.png)

**02 · Chia 288.000đ cho hai shop theo snapshot**

![Chia 288.000đ cho hai shop theo snapshot](../architecture/images/gd5-02-checkout-nhieu-shop.png)

**03 · Khóa và liên kết dữ liệu trong từng DB**

![Khóa và liên kết dữ liệu trong từng DB](../architecture/images/gd5-03-erd-order-payment.png)

**04 · Giữ nguyên tử và đối soát kết quả chốt kho**

![Giữ nguyên tử và đối soát kết quả chốt kho](../architecture/images/gd5-04-saga-giu-va-chot-kho.png)

**05 · Bàn giao, thu COD và nhận hàng hoàn**

![Bàn giao, thu COD và nhận hàng hoàn](../architecture/images/gd5-05-cod-ban-giao-va-thu-tien.png)

**06 · IPN, trang quay về và điều kiện đổi cổng**

![IPN, trang quay về và điều kiện đổi cổng](../architecture/images/gd5-06-online-ipn-va-doi-cong.png)

**07 · Phân biệt trạng thái đơn và lần thử thanh toán**

![Phân biệt trạng thái đơn và lần thử thanh toán](../architecture/images/gd5-07-trang-thai-don-va-lan-thu.png)

**08 · Hoàn trên đúng giao dịch và kiểm tra hai trần tiền**

![Hoàn trên đúng giao dịch và kiểm tra hai trần tiền](../architecture/images/gd5-08-doi-soat-va-hoan-tien.png)

## Ảnh giao diện

Ảnh chụp Edge từ hai web chạy thật. Desktop 1440 × 900, mobile 390 × 844. Tài khoản, địa chỉ và điện thoại đều là dữ liệu demo. Bản so bố cục 1536 × 1024 tương ứng mẫu 38, 39, 40, 51, 52 nằm trong thư mục tạm `muane-gd5`. Không dùng ảnh mẫu làm UI. Chỉ hiển thị tính năng đang triển khai, bỏ khu vực voucher và vận chuyển ngoài phạm vi.

**01 · Xác nhận hai kiện, phí giao và tổng thanh toán**

![Xác nhận hai kiện, phí giao và tổng thanh toán](../screenshots/gd5/01-checkout-nhieu-shop.png)

**02 · Chọn VNPAY trong chế độ mô phỏng**

![Chọn VNPAY trong chế độ mô phỏng](../screenshots/gd5/02-checkout-chon-phuong-thuc.png)

**03 · COD đã giữ đủ hàng và chưa thu tiền**

![COD đã giữ đủ hàng và chưa thu tiền](../screenshots/gd5/03-cod-dat-hang-chua-thu.png)

**04 · Người bán kiểm tra đơn trước bàn giao**

![Người bán kiểm tra đơn trước bàn giao](../screenshots/gd5/04-seller-don-truoc-ban-giao.png)

**05 · Kho đã chốt, đơn đang giao và chưa thu tiền**

![Kho đã chốt, đơn đang giao và chưa thu tiền](../screenshots/gd5/05-seller-da-ban-giao-chua-thu.png)

**06 · Đã xác nhận thu COD, giữ nguyên sau tải lại**

![Đã xác nhận thu COD, giữ nguyên sau tải lại](../screenshots/gd5/06-seller-da-xac-nhan-thu-cod.png)

**07 · VNPAY đang xác nhận trong MuaNè dù URL quay về mang mã thành công**

![VNPAY đang xác nhận trong MuaNè dù URL quay về mang mã thành công](../screenshots/gd5/07-vnpay-trang-thai-xac-nhan.png)

**08 · Đã thất bại cuối, có thể thử lại trên cùng checkout**

![Đã thất bại cuối, có thể thử lại trên cùng checkout](../screenshots/gd5/08-online-thu-lai-tren-cung-checkout.png)

**09 · MoMo mô phỏng thành công và Inventory đã chốt đủ**

![MoMo mô phỏng thành công và Inventory đã chốt đủ](../screenshots/gd5/09-momo-trang-thai-cuoi.png)

**10 · Đơn của tôi nhóm các shop theo checkout**

![Đơn của tôi nhóm các shop theo checkout](../screenshots/gd5/10-don-cua-toi-nhieu-shop.png)

**11 · Hoàn 169.000đ cho Mộc Studio, Nhà Mây vẫn đã thanh toán**

![Hoàn 169.000đ cho Mộc Studio, Nhà Mây vẫn đã thanh toán](../screenshots/gd5/11-chi-tiet-don-hoan-tien.png)

**12 · Checkout trên điện thoại 390 × 844**

![Checkout trên điện thoại 390 × 844](../screenshots/gd5/12-mobile-checkout.png)
