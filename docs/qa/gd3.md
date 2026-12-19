# Kiểm thử GĐ3 trên Windows · 19/12/2026

Điểm xuất phát là `main` ở `96abeb1`. Môi trường local dùng Node 24.21.0, pnpm 10.32.1, Docker Desktop và Meilisearch v1.15.2. Chạy từng nhóm lệnh theo lượt với `TURBO_CONCURRENCY=1`. PostgreSQL và MinIO dùng lại volume GĐ2.

| Lệnh hoặc kiểm tra | Kết quả quan sát |
| --- | --- |
| `pnpm.cmd infra config -q`, `pnpm.cmd infra ps` | Cấu hình hợp lệ, năm container của dự án healthy. |
| `pnpm.cmd lint`, `pnpm.cmd typecheck` | Đạt trên chín workspace. |
| `pnpm.cmd test`, `pnpm.cmd build` | 21 test đạt, không có test lỗi. Chín workspace build thành công. |
| `pnpm.cmd migrate` | Ba DB đã cập nhật, bucket MinIO riêng sẵn sàng. |
| `pnpm.cmd seed:demo` | Hai shop, hai danh mục. Lần đầu tạo sáu sản phẩm. Khi chạy lại, tạo 0 và bỏ qua 6. Seed tự tạo WebP qua Catalog, không đọc ZIP hay bộ ảnh. |
| `pnpm.cmd smoke` | Đạt đăng ký, đăng nhập, phân quyền, JWT, cookie và xoay refresh token đồng thời. |
| `pnpm.cmd integration --meili-outage` | Đạt kiểm tra hai chủ shop, sự kiện thật, tìm có dấu và không dấu, giá bán theo biến thể, danh mục, sort và phân trang. Chuyển sang nháp, ẩn, đình chỉ shop và phát lại sự kiện tạo cũ đều không làm lộ dữ liệu. |
| `pnpm.cmd reindex`, `pnpm.cmd search:status` | Lần đối soát thủ công cuối ghi 109 tài liệu, xóa 0. Queue xử lý không còn tin chờ. Một tin thử lỗi có chủ ý vẫn ở `muane.search.failed`. Số liệu phụ thuộc dữ liệu GĐ2 trên máy. |
| `pnpm.cmd buyer:check --outage` | Playwright chạy Edge ở 1440 × 960 và 390 × 844. Kiểm tra gợi ý, ↑ ↓ Enter Escape, bộ lọc sau reload và Back–Forward, canonical, giá A4/A3, gallery, kết quả rỗng và HTTP 404 với ID đã ẩn. Kiểm tra thêm lỗi tìm kiếm, chi tiết độc lập và thử lại sau khi bật Meilisearch. |
| Ảnh theo SKU GĐ2 | Trước khi đổi ảnh đại diện, tìm không dấu, lấy chi tiết và so sánh từng byte WebP qua web-buyer với kết quả xử lý ảnh nguồn bằng `decode` của Catalog. Khớp 5/5 ảnh đúng thứ tự cho cả SP01 (Tai nghe AirBeat H1) và SP13 (Dâu tây Đà Lạt). |
| `pnpm.cmd seed --refresh-covers` | Bộ GĐ2 có 100 sản phẩm, 500 ảnh hợp lệ. Đã đổi thứ tự ảnh cho 21 mẫu. Tạo 0 sản phẩm và tải lên 0 ảnh. SP01 dùng góc nhìn từ trên xuống (ảnh 04) làm ảnh đại diện. |
| `pnpm.cmd buyer:check` sau khi đổi ảnh | Kiểm tra desktop và mobile đạt, bao gồm gợi ý, bộ lọc, giá tăng, ảnh đại diện SP01, trang trống và HTTP 404 cho sản phẩm đã ẩn. Đã lưu sáu ảnh bên dưới. |
| Bố cục và liên kết trang chủ | Đo bằng Edge ở chiều rộng 320, 360, 390, 768, 1024, 1440 và 1920 px. Không tràn ngang và chữ không đè lên đồng hồ trong ảnh. Ba banner dẫn tới đúng danh mục. 15 sản phẩm gợi ý đều là đồ dùng. |
| `pnpm.cmd search:status` sau khi đổi ảnh | 109 tài liệu, không còn tác vụ đang lập chỉ mục. Hàng đợi tìm kiếm còn 0 tin chờ. Hàng đợi lỗi giữ nguyên một tin thử có chủ ý từ lượt trước. |

## Kiểm tra khi dữ liệu và chỉ mục lệch nhau

- Đình chỉ riêng shop thử khi chỉ mục vẫn còn sản phẩm. Kết quả và gợi ý rỗng, URL chi tiết và ảnh trả 404. Reindex loại một tài liệu. Duyệt lại trong dữ liệu thử rồi reindex khôi phục sản phẩm.
- Dừng riêng Meilisearch của MuaNè. Search và gợi ý trả 503, chi tiết vẫn trả giá mới 133.000 ₫. Consumer thử lại có giới hạn rồi đưa thông điệp vào queue lỗi. Sau khi bật lại và reindex, giá trong chỉ mục và bộ lọc khớp Catalog.
- Sau khi ẩn, phát lại hai lần chính sự kiện tạo ban đầu qua RabbitMQ. Sản phẩm vẫn vắng khỏi chỉ mục, kết quả, gợi ý và chi tiết. Khách và seller khác không đọc được ảnh. Chủ shop vẫn xem trước được.

## Sự cố gặp trong lúc chạy

- `pnpm.cmd install --offline --no-frozen-lockfile` phát hiện đường dẫn store khác lần cài trước. Đã dùng lại store có sẵn qua `--store-dir D:\.pnpm-store`. Không xóa thư mục phụ thuộc.
- Sandbox chặn tiến trình con của `pnpm.cmd test` và `pnpm.cmd build` với `spawn EPERM`. Hai lệnh đã chạy thành công ngoài sandbox.
- Một lượt `pnpm.cmd seed:demo` bị timeout khi kết nối PostgreSQL. Chạy lại riêng thành công và bỏ qua cả sáu sản phẩm.
- Lượt đầu `pnpm.cmd integration --meili-outage` gặp `ECONNRESET` sau khi dừng Meilisearch. Đã đổi lệnh Docker và reindex sang chạy bất đồng bộ để không chặn kết nối của script, ẩn sản phẩm do lượt thử đó tạo và chạy lại toàn bộ thành công.
- Khi kiểm tra lại giao diện, Compose hết thời gian chờ 360 giây. RabbitMQ khởi động xong sau khoảng 445 giây. Truy vấn đầu tiên trả 503 trong lúc cập nhật chỉ mục. Sau khi kiểm tra lại Gateway và truy vấn công khai đều trả 200, đã chạy lại bài kiểm tra Edge.

## Ảnh chụp từ Edge

Lượt chụp với dữ liệu GĐ2 dùng khung nhìn máy tính 1440 × 1050 và điện thoại 390 × 844. Hai ảnh kết quả và chi tiết trên điện thoại chụp toàn trang. Lọc danh mục Công nghệ, chọn khoảng giá từ 390.000 ₫ đến 899.000 ₫, sắp xếp giá tăng rồi mở Tai nghe AirBeat H1.

| Thiết bị | Trang chủ | Kết quả đã lọc | Chi tiết |
| --- | --- | --- | --- |
| Máy tính | [Trang chủ](gd3-home.jpg) | [Tai nghe](gd3-results.jpg) | [AirBeat H1](gd3-detail.jpg) |
| Điện thoại | [Trang chủ](gd3-home-mobile.jpg) | [Tai nghe](gd3-results-mobile.jpg) | [AirBeat H1](gd3-detail-mobile.jpg) |

Ảnh minh họa cho ba liên kết danh mục trên trang chủ được lưu cục bộ theo [giấy phép Unsplash](https://unsplash.com/license). Ảnh [góc bếp của Jakub Żerdzicki](https://unsplash.com/photos/a-kitchen-counter-with-a-tea-kettle-oranges-and-other-kitchen-items-fRSga9AP28Y), [tai nghe của Sam Grozyan](https://unsplash.com/photos/black-wireless-headphones-on-white-desk-P7KF3cTRKcE) và [giày của Josiah Quijano](https://unsplash.com/photos/person-in-black-pants-and-white-nike-sneakers-sitting-on-white-concrete-stairs-tp0kksx5OKk) chỉ minh họa danh mục. Thẻ sản phẩm và thư viện ảnh lấy từ Catalog theo đúng SKU.

Các bước chạy lại có trong [README](../../README.md). Đây là kết quả local. Chưa chạy GitHub Actions, bài thử ngắt riêng RabbitMQ của GĐ2 hoặc kiểm thử tải.
