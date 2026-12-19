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
| Ảnh theo SKU GĐ2 | Tìm không dấu, lấy chi tiết và so sánh từng byte WebP qua web-buyer với kết quả xử lý ảnh nguồn bằng `decode` của Catalog. Khớp 5/5 ảnh đúng thứ tự cho cả SP01 (Tai nghe AirBeat H1) và SP13 (Dâu tây Đà Lạt). |

## Kiểm tra khi dữ liệu và chỉ mục lệch nhau

- Đình chỉ riêng shop thử khi chỉ mục vẫn còn sản phẩm. Kết quả và gợi ý rỗng, URL chi tiết và ảnh trả 404. Reindex loại một tài liệu. Duyệt lại trong dữ liệu thử rồi reindex khôi phục sản phẩm.
- Dừng riêng Meilisearch của MuaNè. Search và gợi ý trả 503, chi tiết vẫn trả giá mới 133.000 ₫. Consumer thử lại có giới hạn rồi đưa thông điệp vào queue lỗi. Sau khi bật lại và reindex, giá trong chỉ mục và bộ lọc khớp Catalog.
- Sau khi ẩn, phát lại hai lần chính sự kiện tạo ban đầu qua RabbitMQ. Sản phẩm vẫn vắng khỏi chỉ mục, kết quả, gợi ý và chi tiết. Khách và seller khác không đọc được ảnh. Chủ shop vẫn xem trước được.

## Sự cố gặp trong lúc chạy

- `pnpm.cmd install --offline --no-frozen-lockfile` phát hiện đường dẫn store khác lần cài trước. Đã dùng lại store có sẵn qua `--store-dir D:\.pnpm-store`. Không xóa thư mục phụ thuộc.
- Sandbox chặn tiến trình con của `pnpm.cmd test` và `pnpm.cmd build` với `spawn EPERM`. Hai lệnh đã chạy thành công ngoài sandbox.
- Một lượt `pnpm.cmd seed:demo` bị timeout khi kết nối PostgreSQL. Chạy lại riêng thành công và bỏ qua cả sáu sản phẩm.
- Lượt đầu `pnpm.cmd integration --meili-outage` gặp `ECONNRESET` sau khi dừng Meilisearch. Đã đổi lệnh Docker và reindex sang chạy bất đồng bộ để không chặn kết nối của script, ẩn sản phẩm do lượt thử đó tạo và chạy lại toàn bộ thành công.

## Ảnh chụp từ Edge

[Trang chủ](gd3-home.jpg) · [Kết quả đã lọc](gd3-results.jpg) · [Chi tiết](gd3-detail.jpg)

Các bước chạy lại có trong [README](../../README.md). Đây là kết quả local. Chưa chạy GitHub Actions, bài thử ngắt riêng RabbitMQ của GĐ2 hoặc kiểm thử tải.
