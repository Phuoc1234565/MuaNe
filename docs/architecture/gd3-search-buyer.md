# GĐ3 · Tìm kiếm và giao diện người mua

Mỗi sơ đồ có một tệp SVG gốc và một bản PNG xuất cùng kích thước. SVG giữ chữ, đường nối và nhóm đối tượng riêng để có thể chỉnh sửa. Các mô hình GĐ2 về [duyệt shop, schema và outbox](gd2-shop-catalog.md) vẫn là cơ sở của luồng ghi.

## 1. Kiến trúc thành phần

[Xem PNG](images/gd3-01-kien-truc.png) · [Chỉnh sửa SVG](images/gd3-01-kien-truc.svg)

![Gateway phân luồng từ Web Buyer đến Search và Catalog.](images/gd3-01-kien-truc.png)

[Gateway](../../services/gateway/src/buyer.ts) cung cấp các route đọc công khai. Giữa các service, [InternalGuard](../../packages/nest-common/src/internal.ts) kiểm tra `x-internal-key`. Search chỉ lấy dữ liệu qua API Catalog. PostgreSQL giữ ba database riêng của Identity, Shop và Catalog. Bucket MinIO do Catalog quản lý.

## 2. Chức năng và quyền truy cập

[Xem PNG](images/gd3-02-phan-quyen.png) · [Chỉnh sửa SVG](images/gd3-02-phan-quyen.svg)

![Khách xem và tìm sản phẩm. Người bán quản lý hàng của mình. Admin duyệt qua API.](images/gd3-02-phan-quyen.png)

[API người bán](../../services/gateway/src/commerce.ts) vẫn cần JWT cho các thao tác quản lý. [Catalog](../../services/catalog-service/src/controller.ts) lấy chủ shop từ tài khoản đã xác thực. Khách chỉ xem ảnh của hàng `active` thuộc shop `approved`. Chủ shop đã duyệt có quyền xem trước ảnh riêng bằng JWT seller. [Shop](../../services/shop-service/src/shops.ts) kiểm tra vai trò `admin` khi duyệt hồ sơ. GĐ3 chưa có màn quản trị.

## 3. Hành trình người mua

[Xem PNG](images/gd3-03-hanh-trinh.png) · [Chỉnh sửa SVG](images/gd3-03-hanh-trinh.svg)

![Tìm từ trang chủ, duyệt gợi ý, thay đổi bộ lọc, xử lý lỗi hoặc mở chi tiết.](images/gd3-03-hanh-trinh.png)

[Ô tìm kiếm](../../apps/web-buyer/src/components/search-box.tsx) đợi 250 ms sau lần nhập cuối và hủy yêu cầu cũ. Dùng ↑ hoặc ↓ rồi Enter để mở một gợi ý. Escape đóng danh sách. Enter khi chưa chọn gợi ý sẽ gửi từ khóa. [Trang kết quả](../../apps/web-buyer/src/app/tim-kiem/page.tsx) đọc tham số từ URL. Khi đổi cách sắp xếp, trang quay về đầu.

[Web Buyer](../../apps/web-buyer/src/app/layout.tsx) render động và [gọi Gateway với `no-store`](../../apps/web-buyer/src/lib/api.ts). Chưa có cơ chế vô hiệu hóa mọi trang ISR ngay khi sản phẩm bị ẩn hoặc shop mất điều kiện. [Điều hướng](../../apps/web-buyer/src/components/navigation.tsx) cũng yêu cầu tải lại khi trình duyệt khôi phục trang từ bộ nhớ lịch sử.

## 4. Dữ liệu gốc và chỉ mục

[Xem PNG](images/gd3-04-du-lieu.png) · [Chỉnh sửa SVG](images/gd3-04-du-lieu.svg)

![Quan hệ giữa các bảng Shop, Catalog và cách ánh xạ sang chỉ mục products.](images/gd3-04-du-lieu.png)

[Schema Shop](../../services/shop-service/migrations/001_shops.sql) và [schema Catalog](../../services/catalog-service/migrations/001_catalog.sql) chỉ liên hệ qua ID. `products.shop_id` và `outbox_events.aggregate_id` là tham chiếu logic. Mỗi sản phẩm thuộc một danh mục. Catalog kiểm tra có biến thể và shop đã duyệt trước khi trả dữ liệu công khai.

[Hợp đồng giá](../../packages/contracts/src/search.ts) dùng giá nhỏ nhất trong các biến thể sau khi ưu tiên `salePrice` nếu có. Ví dụ, hai biến thể giá 159.000 ₫ và 179.000 ₫, biến thể thứ hai đang bán 149.000 ₫ thì thẻ sản phẩm, bộ lọc và sắp xếp đều dùng 149.000 ₫. Chọn biến thể đầu trên trang chi tiết sẽ hiện 159.000 ₫.

[Search](../../services/search-service/src/documents.ts) tách số tiền thành hai phần để bảo toàn toàn bộ khoảng `bigint`. Chỉ mục không chứa SKU, khóa object, ảnh, thông tin tài khoản hay số sao. GĐ3 hoãn lọc đánh giá cho đến khi có dữ liệu thật.

## 5. Đồng bộ sự kiện

[Xem PNG](images/gd3-05-dong-bo.png) · [Chỉnh sửa SVG](images/gd3-05-dong-bo.svg)

![Catalog lưu outbox cùng sản phẩm, RabbitMQ xác nhận phát tin, Search xác nhận sau khi cập nhật chỉ mục.](images/gd3-05-dong-bo.png)

[Catalog](../../services/catalog-service/src/products.ts) tạo `product.created` hoặc `product.updated` kèm bản ghi sản phẩm trong giao dịch. [OutboxWorker](../../services/catalog-service/src/outbox.ts) gửi lại cùng ID khi chưa nhận xác nhận từ broker. [Cấu hình hàng đợi](../../packages/nest-common/src/search-queue.ts) dùng `product.*` trên exchange topic `muane.catalog`. Hàng đợi riêng của Search có một consumer hoạt động, `prefetch(1)` và xác nhận thủ công.

[Indexer](../../services/search-service/src/indexer.ts) xếp tuần tự các lần ghi và đối soát trong tiến trình Search. Mỗi lần nhận tin, nó dùng `productId` để đọc lại Catalog. Event cũ hoặc lặp không thể ghi đè giá hiện hành bằng giá trong payload. Nếu Catalog xác nhận hàng không còn công khai, Search gửi lệnh xóa theo ID. [Meilisearch](../../services/search-service/src/meili.ts) trả `taskUid` trước khi xử lý xong. Consumer phải đợi `succeeded` mới ACK.

## 6. Truy vấn và xác minh

[Xem PNG](images/gd3-06-truy-van.png) · [Chỉnh sửa SVG](images/gd3-06-truy-van.svg)

![Search xác minh ID qua Catalog và Shop. Chi tiết đi qua Catalog dù Meilisearch gặp lỗi.](images/gd3-06-truy-van.png)

[Search](../../services/search-service/src/search.ts) xin ID theo lô rồi gọi `POST /internal/public-products`. [Catalog](../../services/catalog-service/src/public.ts) kiểm tra trạng thái và gọi `POST /internal/public-shops` cho tối đa 100 ID mỗi lô. Search giữ thứ tự liên quan, kiểm tra lại giá và danh mục, sắp xếp theo lựa chọn rồi mới tính tổng và phân trang. Khi bằng nhau, ID quyết định thứ tự. Mỗi trang tối đa 50 sản phẩm. Gợi ý chỉ trả tối đa 6 thẻ, không trả tổng.

Khi chỉ mục chậm, sản phẩm mới hoặc vừa đổi giá có thể chưa lọt vào tập ứng viên. Kết quả không dùng giá, tên, đoạn trích hay tổng thô từ chỉ mục. Nếu lỗi xác minh, tìm kiếm trả 503. Trang chi tiết đọc trực tiếp dữ liệu công khai qua Gateway và trả 404 cho sản phẩm không còn công khai.

## 7. Trạng thái đồng bộ và khôi phục

[Xem PNG](images/gd3-07-khoi-phuc.png) · [Chỉnh sửa SVG](images/gd3-07-khoi-phuc.svg)

![Retry có giới hạn, hàng đợi lỗi và các bước đối soát thủ công hoặc theo lịch.](images/gd3-07-khoi-phuc.png)

[Consumer](../../services/search-service/src/consumer.ts) từ chối ngay tin sai định dạng hoặc sai routing key. Với lỗi xử lý, consumer thử tối đa bốn lần, chờ lần lượt 1, 2 và 4 giây. Sau cùng `nack(message, false, false)` đưa tin vào `muane.search.failed` qua cấu hình dead-letter. Khi mất kết nối RabbitMQ, consumer thử kết nối lại sau 2 giây.

Search đối soát lúc khởi động. Nếu chưa khởi tạo được, Search thử lại sau 3 giây. Sau khi đã khởi tạo, mỗi lượt đối soát kết thúc sẽ hẹn lượt tiếp theo sau 60 giây. Cơ chế này cập nhật thay đổi trạng thái shop ngay cả khi không có sự kiện sản phẩm. Khi đọc dữ liệu, hệ thống luôn kiểm tra shop mà không chờ lượt đối soát tiếp theo.

Sau khi khắc phục nguồn lỗi, chạy `pnpm.cmd reindex` khi backend đang chạy. [Lệnh này](../../scripts/reindex.mjs) gọi `POST /internal/reindex` có xác thực tại Search. Search quét Catalog bằng `GET /internal/public-products?after=…`, ghi lại tài liệu hợp lệ và chỉ xóa ID dư sau khi đọc thành công toàn bộ các trang. Kiểm tra `indexed`, `written`, `removed` và thử tìm sản phẩm. Việc đối soát không phát lại hay xóa tin trong hàng đợi lỗi.

## 8. Triển khai local

[Xem PNG](images/gd3-08-trien-khai.png) · [Chỉnh sửa SVG](images/gd3-08-trien-khai.svg)

![Edge truy cập web trên Windows, các backend chạy bằng Node.js và hạ tầng chạy bằng Docker Compose.](images/gd3-08-trien-khai.png)

[Trình khởi động](../../scripts/start.mjs) cấp biến môi trường theo từng tiến trình. [Compose](../../infra/docker/docker-compose.yml) chỉ xuất cổng lên loopback. Sơ đồ dùng [cổng mặc định](../../.env.example). Nếu đã đổi cổng, dùng giá trị trong `.env` trên máy.

[Gateway](../../services/gateway/src/main.ts) kiểm tra Redis và bốn service. [Search](../../services/search-service/src/main.ts) kiểm tra consumer và khả năng đọc thống kê chỉ mục sau khởi tạo. Khi Search gặp sự cố, `/ready` của Gateway có thể trả 503 trong khi endpoint chi tiết vẫn hoạt động. Dùng [hướng dẫn chạy và kiểm thử](../../README.md) để xác nhận từng luồng.
