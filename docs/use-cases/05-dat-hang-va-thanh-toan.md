# 05 · Đặt hàng & Thanh toán

[Về GĐ5](../gd5/README.md) · [Mở sơ đồ đặt hàng và thanh toán](../architecture/images/usecase-05-dat-hang-va-thanh-toan.png)

Một **checkout** là một lượt xác nhận mua, có một địa chỉ và một tổng tiền. Mỗi shop có một **đơn shop** riêng. Mỗi lần gửi yêu cầu thu online là một **lần thanh toán**. Thử lại có thể tạo lần thanh toán mới trên cùng checkout.

![Sơ đồ Use Case nhóm Đặt hàng & Thanh toán](../architecture/images/usecase-05-dat-hang-va-thanh-toan.png)

**GĐ5A** gồm đặt hàng, theo dõi, COD mô phỏng và VNPAY. **GĐ5B** bổ sung MoMo và đổi cổng khi thử lại. Tài liệu `docs/gd5/README.md` ghi nhận thử nghiệm local với dữ liệu mô phỏng. Chưa có bằng chứng nghiệm thu giao dịch, IPN, truy vấn hoặc hoàn tiền trên hai Sandbox thật. Các đường dẫn GĐ5 dưới đây tính từ gốc workspace. Đối chiếu `services/gateway/src/orders.ts`, `packages/contracts/src/orders.ts`, `services/order-service/src/orders.ts` và `services/order-service/src/saga.ts`.

Sơ đồ tóm tắt quy trình đặt hàng và thanh toán. Bảng dưới đây liên kết đến từng thao tác.

| Nhóm thao tác GĐ5 | Chọn mã để mở đặc tả |
| --- | --- |
| Xử lý đơn của shop | [UC-ORD-03 · Xem đơn của shop](#uc-ord-03) · [UC-ORD-08 · Bàn giao đơn trả trước](#uc-ord-08) · [UC-ORD-09 · Xác nhận giao thành công](#uc-ord-09) |
| Chuẩn bị đặt hàng | [UC-ADDR-01 · Lưu địa chỉ giao hàng](#uc-addr-01) · [UC-ADDR-02 · Chọn địa chỉ giao hàng](#uc-addr-02) · [UC-ORD-05 · Xem trước đơn hàng](#uc-ord-05) |
| Thu COD và nhận hàng hoàn | [UC-COD-01 · Bàn giao đơn COD](#uc-cod-01) · [UC-COD-02 · Xác nhận thu COD](#uc-cod-02) · [UC-ORD-10 · Báo giao thất bại](#uc-ord-10) · [UC-ORD-11 · Xác nhận hàng đã về kho](#uc-ord-11) |
| Đặt hàng và theo dõi | [UC-ORD-06 · Chọn phương thức thanh toán](#uc-ord-06) · [UC-ORD-01 · Đặt hàng nhiều shop](#uc-ord-01) · [UC-ORD-02 · Theo dõi đơn mua](#uc-ord-02) · [UC-ORD-07 · Xem chi tiết đơn mua](#uc-ord-07) |
| Hủy đơn và theo dõi hoàn tiền | [UC-ORD-04 · Hủy đơn shop](#uc-ord-04) · [UC-ORD-12 · Hủy cả lượt đặt](#uc-ord-12) · [UC-PAY-03 · Theo dõi hoàn tiền](#uc-pay-03) |
| Thanh toán trực tuyến | [UC-PAY-02 · Thử lại thanh toán](#uc-pay-02) · [UC-PAY-05 · Đổi cổng thanh toán](#uc-pay-05) · [UC-PAY-01 · Thanh toán qua VNPAY](#uc-pay-01) · [UC-PAY-04 · Thanh toán qua MoMo](#uc-pay-04) |

## UC-ORD-03

**Xem đơn của shop** · GĐ5A · **Đã triển khai**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Xác định đơn cần xử lý, thông tin giao và số tiền thuộc về shop mình. |
| Actor chính | Người bán |
| Actor phụ | Không có. Người bán mô phỏng cập nhật giao nhận. |
| Sự kiện bắt đầu | Người bán mở Đơn hàng của shop. |
| Tiền điều kiện và quyền | Đã đăng nhập với vai trò người bán, shop đã duyệt và sở hữu đơn cần xử lý. |

**Luồng chính**

1. Người bán mở danh sách → hệ thống xác minh chủ shop và chỉ hiển thị phần đơn của shop đó.
2. Người bán tìm theo mã hoặc chọn trạng thái → giao diện lọc các đơn phù hợp.
3. Người bán mở chi tiết → hệ thống trả địa chỉ nhận, mặt hàng, tổng riêng và các thao tác đang được phép.

**Luồng thay thế và lỗi**

- **1.a** Thiếu vai trò người bán hoặc shop chưa được duyệt → từ chối quyền.
- **2.a** Không có kết quả → hiển thị danh sách trống để người bán sửa điều kiện.
- **3.a** Mã thuộc shop khác → trả 404, không tiết lộ thông tin giao hàng.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Người bán xác định được đơn và tổng tiền của phần hàng mình phụ trách. |
| Hậu điều kiện thất bại | Thao tác trái quyền hoặc sai trạng thái không tạo lần chuyển trạng thái hay bút toán kho mới. |
| Quy tắc và dữ liệu thay đổi | Dùng mã checkout để đọc và mã đơn shop để thao tác. Chỉ `shipping` mới được báo giao thất bại. `complete` dành cho online. Chỉ `delivery_failed` mới có thể xác nhận hàng về lần đầu. |
| Route | `GET /seller/orders` và `GET /seller/orders/:checkoutId`. |
| UI | Kênh bán → Đơn hàng trong `apps/web-seller/src/components/shop-orders.tsx`. |
| Test | `scripts/gd5-check.mjs` kiểm tra chủ shop, hoàn tất online, thất bại và nhận hàng hai lần. `scripts/gd5-ui.mjs` kiểm tra màn đơn shop. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Checkout có hai shop | Shop A mở chi tiết | Chỉ hiện phần và tổng của A. |
| Không có đơn thuộc shop hiện tại trong checkout | Mở trực tiếp bằng mã | Trả 404, không lộ thông tin giao hàng. |

## UC-ORD-08

**Bàn giao đơn trả trước** · GĐ5A · **Đã triển khai**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Bàn giao kiện đã trả tiền. |
| Actor chính | Người bán |
| Actor phụ | Không có. |
| Sự kiện bắt đầu | Người bán chọn kiện đã trả trước. |
| Tiền điều kiện và quyền | Người bán sở hữu shop đã duyệt. Đơn online đã thanh toán và chốt kho. |

**Luồng chính**

1. Người bán chọn kiện đã trả trước → hệ thống hiển thị trạng thái hiện tại của riêng đơn shop.
2. Người bán xác nhận bàn giao → hệ thống chuyển đơn sang đang giao và ghi lịch sử.

**Luồng thay thế và lỗi**

- **2.a** Đơn đang chờ thanh toán → Không chuyển sang đang giao.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Trạng thái chuyển sang đang giao, sổ kho không bị ghi lần hai. |
| Hậu điều kiện thất bại | Không chuyển sang đang giao. |
| Quy tắc và dữ liệu thay đổi | Không trừ kho thêm khi bàn giao đơn online. |
| Route | `POST /seller/orders/:shopOrderId/ship`. |
| UI | Kênh bán, `apps/web-seller/src/components/shop-orders.tsx`. |
| Test | `scripts/gd5-check.mjs` thực hiện bàn giao đơn online sau khi thu và chốt kho. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Đơn đã trả trước | Bàn giao | Trạng thái chuyển sang đang giao, sổ kho không bị ghi lần hai. |
| Đơn đang chờ thanh toán | Bấm bàn giao | Không chuyển sang đang giao. |

## UC-ORD-09

**Xác nhận giao thành công** · GĐ5A · **Đã triển khai**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Ghi nhận kiện trả trước đã giao thành công. |
| Actor chính | Người bán |
| Actor phụ | Không có. |
| Sự kiện bắt đầu | Người bán mở kiện đang giao. |
| Tiền điều kiện và quyền | Chủ shop đã duyệt, đơn online đang giao. |

**Luồng chính**

1. Người bán mở kiện đang giao → hệ thống hiển thị trạng thái hiện tại của riêng đơn shop.
2. Người bán xác nhận giao xong → hệ thống ghi nhận hoàn tất và thời điểm thay đổi.

**Luồng thay thế và lỗi**

- **2.a** Đơn COD đang giao → Trả 409, không ghi thu COD.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Đơn chuyển sang hoàn tất. |
| Hậu điều kiện thất bại | Trả 409, không ghi thu COD. |
| Quy tắc và dữ liệu thay đổi | Thao tác này chỉ áp dụng cho online. COD dùng xác nhận thu riêng. |
| Route | `POST /seller/orders/:shopOrderId/complete`. |
| UI | Kênh bán, `apps/web-seller/src/components/shop-orders.tsx`. |
| Test | `scripts/gd5-check.mjs` đối chiếu trạng thái hoàn tất của đơn trả trước. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Đơn online đang giao | Xác nhận đã giao | Đơn chuyển sang hoàn tất. |
| Đơn COD đang giao | Dùng lệnh hoàn tất online | Trả 409, không ghi thu COD. |

## UC-ADDR-01

**Lưu địa chỉ giao hàng** · GĐ5A · **Đã triển khai**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Lưu nơi nhận hàng để sử dụng khi đặt đơn. |
| Actor chính | Người mua |
| Actor phụ | Không có. |
| Sự kiện bắt đầu | Người mua mở biểu mẫu địa chỉ. |
| Tiền điều kiện và quyền | Người mua đã đăng nhập. |

**Luồng chính**

1. Người mua mở biểu mẫu địa chỉ → hệ thống hiển thị các trường người nhận, điện thoại và địa chỉ.
2. Người mua bấm Lưu địa chỉ → hệ thống kiểm tra dữ liệu và gắn địa chỉ mới với tài khoản hiện tại.

**Luồng thay thế và lỗi**

- **2.a** Số điện thoại không hợp lệ → Không lưu địa chỉ sai.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Địa chỉ có mã mới và có thể chọn cho checkout. |
| Hậu điều kiện thất bại | Không lưu địa chỉ sai. |
| Quy tắc và dữ liệu thay đổi | Số điện thoại gồm 10 chữ số, bắt đầu bằng 0. Tên và từng phần địa chỉ sau khi bỏ khoảng trắng có 2–120 ký tự. |
| Route | `POST /addresses`. |
| UI | Kênh mua, `apps/web-buyer/src/components/checkout.tsx`. |
| Test | `scripts/gd5-check.mjs` và `scripts/gd5-ui.mjs`. Có bước tạo địa chỉ mua thử. Chưa thấy test riêng cho mọi lỗi định dạng. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Thông tin hợp lệ | Lưu địa chỉ | Địa chỉ có mã mới và có thể chọn cho checkout. |
| Số điện thoại không hợp lệ | Gửi biểu mẫu | Không lưu địa chỉ sai. |

## UC-ADDR-02

**Chọn địa chỉ giao hàng** · GĐ5A · **Đã triển khai**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Dùng đúng địa chỉ đã lưu của người mua. |
| Actor chính | Người mua |
| Actor phụ | Không có. |
| Sự kiện bắt đầu | Người mua chọn Thay đổi. |
| Tiền điều kiện và quyền | Người mua đăng nhập, đã lưu địa chỉ và chọn dòng giỏ. |

**Luồng chính**

1. Người mua chọn Thay đổi → hệ thống lấy danh sách địa chỉ của tài khoản.
2. Người mua chọn nơi nhận → hệ thống kiểm tra quyền rồi tạo lại bản xem trước với địa chỉ này.

**Luồng thay thế và lỗi**

- **2.a** Địa chỉ không thuộc tài khoản → Trả 404, không lộ địa chỉ khác.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Bản xem trước hiển thị đúng người nhận vừa chọn. |
| Hậu điều kiện thất bại | Trả 404, không lộ địa chỉ khác. |
| Quy tắc và dữ liệu thay đổi | Mã địa chỉ phải thuộc phiên hiện tại. Thay đổi lựa chọn làm cập nhật mã xác nhận khi thông tin thay đổi. |
| Route | `GET /addresses` và `POST /checkout/preview`. |
| UI | Kênh mua, `apps/web-buyer/src/components/checkout.tsx`. |
| Test | `scripts/gd5-check.mjs` và `scripts/gd5-ui.mjs`. Bài tích hợp có trường hợp mã địa chỉ không tồn tại. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Có hai địa chỉ của mình | Chọn địa chỉ khác | Bản xem trước hiển thị đúng người nhận vừa chọn. |
| Địa chỉ không thuộc tài khoản | Gửi mã vào yêu cầu xem trước | Trả 404, không lộ địa chỉ khác. |

## UC-ORD-05

**Xem trước đơn hàng** · GĐ5A · **Đã triển khai**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Kiểm tra tiền hàng, phí giao và tổng theo shop trước khi đặt. |
| Actor chính | Người mua |
| Actor phụ | Không có. |
| Sự kiện bắt đầu | Người mua chọn Mua hàng. |
| Tiền điều kiện và quyền | Có phiên người mua, một địa chỉ của mình và từ 1 đến 100 dòng giỏ khác nhau. |

**Luồng chính**

1. Người mua chọn Mua hàng → hệ thống kiểm tra lại dữ liệu giỏ và địa chỉ.
2. Người mua xem tổng → hệ thống nhóm theo shop, tính tiền, cấp mã xác nhận và liệt kê phương thức khả dụng.

**Luồng thay thế và lỗi**

- **2.a** Một dòng không còn khả dụng → Không cấp xác nhận mua cho giỏ sai.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Tổng là 288.000đ, chưa có đơn. |
| Hậu điều kiện thất bại | Không cấp xác nhận mua cho giỏ sai. |
| Quy tắc và dữ liệu thay đổi | Chỉ báo giá. Phí 20.000đ mỗi shop, giảm giá hiện bằng 0. Xem trước chưa tạo đơn hoặc giữ hàng. |
| Route | `POST /checkout/preview`. |
| UI | Kênh mua, `apps/web-buyer/src/components/checkout.tsx`. |
| Test | `scripts/gd5-check.mjs` và `scripts/gd5-ui.mjs`. Kiểm tra tổng 288.000đ và địa chỉ sai. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Hai shop có tiền hàng 149.000đ và 99.000đ | Xem trước | Tổng là 288.000đ, chưa có đơn. |
| Một dòng không còn khả dụng | Yêu cầu báo giá | Không cấp xác nhận mua cho giỏ sai. |

## UC-COD-01

**Bàn giao đơn COD** · GĐ5A · **Đã triển khai**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Ghi nhận đã bàn giao kiện COD cho bên giao hàng sau khi chốt đúng tồn của shop. |
| Actor chính | Người bán |
| Actor phụ | Không có. Việc bàn giao được mô phỏng từ kênh bán. |
| Sự kiện bắt đầu | Người bán chọn bàn giao trên một đơn COD. |
| Tiền điều kiện và quyền | Chủ shop có quyền xử lý, đơn ở `stock_reserved`, chưa thu tiền, còn hạn giữ và đã đồng bộ giỏ. |

**Luồng chính**

1. Người bán mở đơn COD → hệ thống hiển thị các mặt hàng của shop và trạng thái chưa thu tiền.
2. Người bán xác nhận bàn giao → hệ thống kiểm tra hạn, khóa thao tác và yêu cầu chốt các dòng đã giữ của riêng đơn đó.
3. Người bán kiểm tra lại đơn → sau khi kho xác nhận thành công, hệ thống chuyển sang `shipping` và giữ trạng thái `uncollected`.

**Luồng thay thế và lỗi**

- **2.a** Gửi lại khi đang chốt hoặc đã bàn giao → không ghi thêm bút toán xuất.
- **2.b** Hết hạn giữ trước bàn giao hoặc kho từ chối chốt → không chuyển sang đang giao, đối soát để hủy và nhả phần còn giữ.
- **3.a** Chưa nhận biên nhận kho → tiếp tục hiển thị đang xử lý, chưa cho thu COD.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Đơn của shop đang giao, tồn thực và đang giữ giảm đúng lượng đã chốt. Chưa ghi nhận thu tiền. |
| Hậu điều kiện thất bại | Không chuyển sang đang giao nếu chưa chốt được hàng và không có sự kiện thu COD. |
| Quy tắc và dữ liệu thay đổi | Chốt riêng từng đơn shop COD. Dấu ghi kho và lịch sử bàn giao phải chịu được yêu cầu lặp. Việc thu tiền thuộc [UC-COD-02](05-dat-hang-va-thanh-toan.md#uc-cod-02). |
| Route | `POST /seller/orders/:shopOrderId/ship`. |
| UI | Kênh bán → Đơn hàng → Xác nhận bàn giao trong `apps/web-seller/src/components/shop-orders.tsx`. Người mua xem trạng thái ở `apps/web-buyer/src/components/purchases.tsx`. |
| Test | `scripts/gd5-check.mjs` kiểm tra gửi lặp, chốt kho và trạng thái chưa thu. `scripts/gd5-ui.mjs` kiểm tra giao diện sau bàn giao. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Hai shop cùng giữ hàng | Shop A bàn giao | Chỉ A chuyển sang đang giao sau chốt và vẫn chưa thu, B còn giữ hàng. |
| Đơn COD đủ điều kiện | Gửi bàn giao đồng thời hai lần | Chỉ một lần xuất kho. |
| Thời hạn giữ đã hết | Người bán xác nhận bàn giao | Đơn không sang đang giao, không ghi thu. |

## UC-COD-02

**Xác nhận thu COD** · GĐ5A · **Đã triển khai**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Ghi nhận đã thu tiền của một kiện COD mà không ảnh hưởng kiện khác. |
| Actor chính | Người bán |
| Actor phụ | Không có. Người bán xác nhận kết quả thu trong môi trường mô phỏng. |
| Sự kiện bắt đầu | Người bán chọn xác nhận thu COD. |
| Tiền điều kiện và quyền | Đúng chủ shop đã duyệt. Đơn COD đang giao, đã chốt kho, tiền ở `uncollected`. |

**Luồng chính**

1. Người bán đối chiếu mã kiện và tổng tiền → hệ thống hiển thị khoản COD phải thu cho đơn của shop.
2. Người bán xác nhận đã thu → hệ thống kiểm tra quyền và trạng thái, ghi `collected`, chuyển đơn sang `completed` và ghi lịch sử cùng sự kiện thu.
3. Người bán xem lại đơn → hệ thống hiển thị đã thu COD cho đúng đơn shop.

**Luồng thay thế và lỗi**

- **2.a** Chưa bàn giao, là đơn online hoặc giao đã thất bại → từ chối thu. Dùng thao tác hoàn tất online thay thu COD cũng bị từ chối.
- **2.b** Xác nhận lặp khi đã hoàn tất → trả kết quả hiện có, không phát thêm sự kiện thu.
- **2.c** Không giao được → người bán báo thất bại theo [UC-ORD-03](05-dat-hang-va-thanh-toan.md#uc-ord-03). Tiền COD chuyển sang `failed`, kho chờ hàng về.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Đúng một đơn hoàn tất và có một lần ghi thu. |
| Hậu điều kiện thất bại | Không đổi trạng thái thu ngoài điều kiện, không tạo khoản thu hoặc xuất kho lần hai. |
| Quy tắc và dữ liệu thay đổi | Người bán xác nhận trọn số tiền đã lưu của đơn shop. Không nhập lại số tiền. Ghi `order.cod_collected` cùng giao dịch. Người mua không có quyền xác nhận thu. |
| Route | `POST /seller/orders/:shopOrderId/collect`. |
| UI | Kênh bán → Đơn hàng trong `apps/web-seller/src/components/shop-orders.tsx`, nhãn Đã thu COD trong `apps/web-buyer/src/components/purchases.tsx`. |
| Test | `scripts/gd5-check.mjs` kiểm tra thu lặp, đếm sự kiện và tách kết quả hai shop. `scripts/gd5-ui.mjs` kiểm tra luồng thu mô phỏng. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Hai kiện đang giao | Shop A xác nhận thu | A hoàn tất và đã thu, B vẫn chưa thu. |
| Đơn COD mới giữ hàng | Gửi lệnh thu | Trả 409, không ghi nhận đã thu. |
| Đang giao và chưa thu | Gửi hai xác nhận cùng lúc | Chỉ một sự kiện thu và một lần hoàn tất. |
| Đơn online đang giao | Dùng thao tác thu COD | Trả 409, trạng thái giữ nguyên. |

## UC-ORD-10

**Báo giao thất bại** · GĐ5A · **Đã triển khai**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Ghi nhận kiện giao thất bại và chờ nhận lại. |
| Actor chính | Người bán |
| Actor phụ | Không có. |
| Sự kiện bắt đầu | Người bán chọn kiện không giao được. |
| Tiền điều kiện và quyền | Chủ shop đã duyệt, đơn đang giao. |

**Luồng chính**

1. Người bán chọn kiện không giao được → hệ thống hiển thị trạng thái hiện tại của riêng đơn shop.
2. Người bán báo giao thất bại → hệ thống ghi `delivery_failed`, với COD ghi thêm `failed`.

**Luồng thay thế và lỗi**

- **2.a** Chưa bàn giao → Không ghi thất bại cho kiện chưa giao.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Chờ nhận hàng hoàn, chưa tăng tồn thực. |
| Hậu điều kiện thất bại | Không ghi thất bại cho kiện chưa giao. |
| Quy tắc và dữ liệu thay đổi | Chưa nhập lại hàng khi mới báo giao thất bại. |
| Route | `POST /seller/orders/:shopOrderId/fail`. |
| UI | Kênh bán, `apps/web-seller/src/components/shop-orders.tsx`. |
| Test | `scripts/gd5-check.mjs` kiểm tra COD thất bại và chưa có bút toán trả kho. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Đơn COD đang giao | Báo giao thất bại | Chờ nhận hàng hoàn, chưa tăng tồn thực. |
| Chưa bàn giao | Báo giao thất bại | Không ghi thất bại cho kiện chưa giao. |

## UC-ORD-11

**Xác nhận hàng đã về kho** · GĐ5A · **Đã triển khai**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Ghi nhận hàng về kho sau lần giao không thành công. |
| Actor chính | Người bán |
| Actor phụ | Không có. |
| Sự kiện bắt đầu | Người bán đối chiếu kiện trả về. |
| Tiền điều kiện và quyền | Chủ shop đã duyệt, đơn giao thất bại và đã nhận lại hàng. |

**Luồng chính**

1. Người bán đối chiếu kiện trả về → hệ thống hiển thị trạng thái hiện tại của riêng đơn shop.
2. Người bán xác nhận hàng đã về → hệ thống bù tồn và chuyển sang đã nhận hàng hoàn.

**Luồng thay thế và lỗi**

- **2.a** Kiện vẫn đang giao → Không cộng tồn khi chưa ghi nhận giao thất bại.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Chỉ có một bút toán nhập trả. |
| Hậu điều kiện thất bại | Không cộng tồn khi chưa ghi nhận giao thất bại. |
| Quy tắc và dữ liệu thay đổi | Chỉ nhập lại một lần. Đơn online đã thu sẽ có yêu cầu hoàn tiền. |
| Route | `POST /seller/orders/:shopOrderId/return`. |
| UI | Kênh bán, `apps/web-seller/src/components/shop-orders.tsx`. |
| Test | `scripts/gd5-check.mjs` gửi xác nhận hàng về đồng thời và đếm bút toán. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Kiện đã giao thất bại | Xác nhận hàng về hai lần | Chỉ có một bút toán nhập trả. |
| Kiện vẫn đang giao | Yêu cầu nhập trả | Không cộng tồn khi chưa ghi nhận giao thất bại. |

## UC-ORD-06

**Chọn phương thức thanh toán** · GĐ5A · **Đã triển khai**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Chọn cách trả tiền cho cả lượt đặt. |
| Actor chính | Người mua |
| Actor phụ | Không có. |
| Sự kiện bắt đầu | Người mua mở phần thanh toán. |
| Tiền điều kiện và quyền | Người mua có bản xem trước hợp lệ. |

**Luồng chính**

1. Người mua mở phần thanh toán → hệ thống hiển thị COD và các cổng được phép cho tổng hiện tại.
2. Người mua chọn một phương thức và xác nhận → hệ thống kiểm tra lại lựa chọn trước khi tạo checkout.

**Luồng thay thế và lỗi**

- **2.a** Cổng đã tắt → Trả 409, không tạo checkout cho lựa chọn này.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Có thể đặt và theo dõi số chưa thu của mỗi shop. |
| Hậu điều kiện thất bại | Trả 409, không tạo checkout cho lựa chọn này. |
| Quy tắc và dữ liệu thay đổi | COD thu riêng từng kiện. Online thu một lần cho toàn lượt. Khả năng chọn cổng không chứng minh cổng đã được nghiệm thu. |
| Route | `POST /checkout/preview` và `POST /checkout` với `method`. |
| UI | Kênh mua, `apps/web-buyer/src/components/checkout.tsx`. |
| Test | `scripts/gd5-check.mjs` và `scripts/gd5-ui.mjs`. Các lựa chọn online được kiểm tra bằng mô phỏng. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Không bật cổng online | Chọn COD | Có thể đặt và theo dõi số chưa thu của mỗi shop. |
| Cổng đã tắt | Gửi yêu cầu chốt bằng cổng đó | Trả 409, không tạo checkout cho lựa chọn này. |

## UC-ORD-01

**Đặt hàng nhiều shop** · GĐ5A · **Đã triển khai**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Xác nhận một lần cho các dòng của nhiều shop và nhận đúng số đơn, phí và tổng phải trả. |
| Actor chính | Người mua |
| Actor phụ | Không có ở bước đặt. Cổng tham gia khi thanh toán theo [UC-PAY-01](05-dat-hang-va-thanh-toan.md#uc-pay-01) hoặc [UC-PAY-04](05-dat-hang-va-thanh-toan.md#uc-pay-04). |
| Sự kiện bắt đầu | Người mua chọn các dòng trong giỏ và bấm Mua hàng. |
| Tiền điều kiện và quyền | Đăng nhập, có dòng thuộc giỏ của mình. Khi chốt cần địa chỉ của chính mình và phương thức khả dụng. |

**Luồng chính**

1. Người mua chọn dòng và địa chỉ nhận hàng hoặc lưu địa chỉ mới → hệ thống kiểm tra chủ sở hữu, đọc lại số lượng, giá, biến thể, quyền bán của shop và số khả dụng.
2. Người mua xem trước đơn → hệ thống nhóm theo shop, tính phí từng shop, tổng VND và cấp mã xác nhận cho dữ liệu vừa xem.
3. Người mua chọn COD hoặc cổng đang bật rồi bấm Đặt hàng → hệ thống kiểm tra lại dữ liệu, tạo một checkout, các đơn shop, dòng hàng, lịch sử và sự kiện tạo đơn trong cùng giao dịch. Người mua có thể nhận mã checkout khi hệ thống vẫn đang giữ hàng.
4. Người mua mở trạng thái lượt đặt → hệ thống giữ toàn bộ các dòng trong một nhóm. Khi đủ hàng, hệ thống trừ đúng lượng đã đặt khỏi giỏ một lần, giữ các dòng chưa chọn và phần vừa thêm.
5. Người mua xem kết quả → COD hiển thị đã giữ hàng, chưa thu. Với online, hệ thống chuyển sang chờ thanh toán theo [UC-PAY-01](05-dat-hang-va-thanh-toan.md#uc-pay-01) hoặc [UC-PAY-04](05-dat-hang-va-thanh-toan.md#uc-pay-04).

**Luồng thay thế và lỗi**

- **1.a** Địa chỉ không thuộc tài khoản → trả 404. Dòng bị ẩn, không còn trong giỏ hoặc thiếu hàng ngay khi báo giá → yêu cầu kiểm tra lại giỏ.
- **3.a** Giá, địa chỉ hoặc giỏ không còn khớp mã xác nhận → trả 409, người mua phải xem và xác nhận lại. Cổng không khả dụng cũng bị từ chối.
- **3.b** Cùng tài khoản, khóa và nội dung → trả mã checkout cũ kể cả sau khi dọn giỏ. Dùng lại khóa cho nội dung khác → trả 409.
- **4.a** Một SKU không thể giữ sau khi tạo đơn → hoàn tác phần giữ của cả nhóm, hủy các đơn thuộc lượt đó, không dọn giỏ và không mở cổng.
- **4.b** Chưa nhận được kết quả → hiển thị đang xử lý, đối chiếu biên nhận kho trước khi kết luận.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Một checkout có đúng một đơn cho mỗi shop và cùng hạn giữ. COD chưa thu tiền. Online chờ kết quả riêng. |
| Hậu điều kiện thất bại | Nếu bị từ chối trước khi tạo thì không có đơn mới. Nếu giữ thất bại thì giữ lại lịch sử hủy, không còn phần giữ dở hoặc yêu cầu thu. |
| Quy tắc và dữ liệu thay đổi | Chọn 1–100 mã biến thể khác nhau. Server lưu bản chụp địa chỉ, sản phẩm, biến thể và giá. Phí 20.000đ mỗi shop, giảm giá 0đ. Hạn giữ mặc định 900 giây. `Idempotency-Key` dài 8–100 ký tự gồm chữ, số, dấu gạch ngang hoặc gạch dưới. |
| Route | `GET /addresses`, `POST /addresses`, `POST /checkout/preview` với `ids` và `addressId`. `POST /checkout` thêm `method`, `confirmation` và header `Idempotency-Key`. |
| UI | Giỏ → Mua hàng → Đặt hàng trong `apps/web-buyer/src/components/checkout.tsx`, sau đó xem `apps/web-buyer/src/components/purchases.tsx`. |
| Test | `scripts/gd5-check.mjs` kiểm tra đổi giá, khóa lặp, giỏ vừa thêm, thiếu SKU và khởi động lại. `scripts/gd5-ui.mjs` kiểm tra đặt hai shop. Xem xử lý nhóm ở `services/inventory-service/src/groups.ts`. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Hai shop bán hàng giá 149.000đ và 99.000đ, đủ tồn | Chốt COD cho cả hai | Một checkout 288.000đ tách thành 169.000đ và 119.000đ, cả hai chưa thu. |
| Giá đổi sau khi xem trước | Chốt bằng mã cũ | Trả 409, không tạo đơn theo giá cũ. |
| Một SKU mất khả dụng lúc giữ | Chốt online | Cả lượt bị hủy, không còn giữ hàng và không có lần thanh toán. |
| Hai yêu cầu giống nhau dùng chung khóa | Gửi đồng thời rồi gửi lại sau khi dọn giỏ | Cùng một mã checkout, không trừ giỏ hai lần. |
| Checkout đã có mã | Đổi phương thức và gửi lại cùng khóa | Trả 409, checkout gốc giữ nguyên. |

## UC-ORD-02

**Theo dõi đơn mua** · GĐ5A · **Đã triển khai**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Theo dõi từng kiện hàng, lịch sử và số tiền của chính mình. |
| Actor chính | Người mua |
| Actor phụ | Không có. |
| Sự kiện bắt đầu | Người mua mở Đơn của tôi hoặc quay về từ trang thanh toán. |
| Tiền điều kiện và quyền | Có phiên người mua. Xem một checkout cụ thể cần là chủ của checkout đó. |

**Luồng chính**

1. Người mua mở danh sách → hệ thống trả các lượt mua của tài khoản, mới nhất trước.
2. Người mua chọn bộ lọc trạng thái → giao diện giữ các lượt có ít nhất một đơn shop phù hợp.
3. Người mua mở chi tiết → hệ thống hiển thị địa chỉ, các dòng, tiền theo shop, lịch sử và hành động được phép.
4. Người mua cập nhật hoặc chờ trang làm mới → giao diện đọc lại trạng thái đang xử lý và khoản hoàn nếu có.

**Luồng thay thế và lỗi**

- **1.a** Chưa đăng nhập → yêu cầu đăng nhập. Không có đơn phù hợp → hiển thị thông báo trống.
- **3.a** Mã không tồn tại hoặc thuộc người khác → trả 404, không trả địa chỉ và chi tiết.
- **4.a** Người mua quay về với tham số báo thành công → trang chỉ đọc dữ liệu server, không tự xác nhận đã thu.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Người mua thấy đúng tiến độ riêng cho mỗi shop. |
| Hậu điều kiện thất bại | Không thay đổi trạng thái thanh toán hoặc tiết lộ đơn ngoài quyền. |
| Quy tắc và dữ liệu thay đổi | Danh sách lấy tối đa 100 checkout gần nhất. Xem đơn chỉ đọc. Giao diện tách trạng thái giao hàng, thu COD và hoàn tiền. |
| Route | `GET /checkouts`, `GET /checkouts/:id`. |
| UI | `/don-mua` và `/don-mua?id=…` trong `apps/web-buyer/src/components/purchases.tsx`. |
| Test | `scripts/gd5-ui.mjs` mở danh sách và chi tiết. `scripts/gd5-check.mjs` kiểm tra cách ly chủ đơn. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Hai kiện đang ở hai trạng thái | Mở chi tiết | Thấy tiền và lịch sử đúng từng shop. |
| Có mã checkout của tài khoản khác | Mở chi tiết | Nhận 404, không thấy thông tin người nhận. |
| Chưa có xác nhận từ hệ thống | Trình duyệt quay về từ cổng | Đơn chưa chuyển thành đã thanh toán. |

## UC-ORD-07

**Xem chi tiết đơn mua** · GĐ5A · **Đã triển khai**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Kiểm tra các mặt hàng, địa chỉ và lịch sử của một lượt mua. |
| Actor chính | Người mua |
| Actor phụ | Không có. |
| Sự kiện bắt đầu | Người mua chọn Chi tiết đơn. |
| Tiền điều kiện và quyền | Người mua đã xác thực và là chủ checkout. |

**Luồng chính**

1. Người mua chọn Chi tiết đơn → hệ thống kiểm tra quyền theo mã checkout.
2. Người mua xem từng kiện → hệ thống trả số tiền, địa chỉ nhận và diễn biến riêng của từng đơn shop.

**Luồng thay thế và lỗi**

- **2.a** Checkout thuộc người khác → Nhận 404, không lấy được địa chỉ.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Xem được hai phần tiền và lịch sử riêng. |
| Hậu điều kiện thất bại | Nhận 404, không lấy được địa chỉ. |
| Quy tắc và dữ liệu thay đổi | Chỉ đọc bản chụp đã lưu. Thay đổi giá sau khi mua không làm thay đổi giá của đơn. |
| Route | `GET /checkouts/:id`. |
| UI | Kênh mua, `apps/web-buyer/src/components/purchases.tsx`. |
| Test | `scripts/gd5-check.mjs` và `scripts/gd5-ui.mjs`. Đọc chi tiết và thử truy cập chéo tài khoản. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Đơn gồm hai shop | Mở chi tiết | Xem được hai phần tiền và lịch sử riêng. |
| Checkout thuộc người khác | Mở bằng mã biết trước | Nhận 404, không lấy được địa chỉ. |

## UC-ORD-04

**Hủy đơn shop** · GĐ5A · **Đã triển khai**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Hủy phần được phép trước khi bàn giao, giải phóng tồn hoặc hoàn lại phần đã thu. |
| Actor chính | Người mua, Người bán |
| Actor phụ | Không có. Hai vai trò khởi tạo độc lập theo phạm vi quyền. |
| Sự kiện bắt đầu | Chủ đơn hoặc người bán chọn hủy. |
| Tiền điều kiện và quyền | Người mua sở hữu checkout hoặc người bán được duyệt sở hữu đơn shop. Giỏ đã đồng bộ, chưa bàn giao, không có lệnh chốt hoặc xử lý khác đang chờ. |

**Luồng chính**

1. Người dùng mở đơn đủ điều kiện → hệ thống xác định phạm vi hủy theo quyền, phương thức và trạng thái.
2. Người dùng hủy đơn shop trước giao → hệ thống khóa lượt đặt, kiểm tra lại điều kiện và ghi yêu cầu hủy.
3. Người dùng xem cập nhật → với COD đã giữ hàng, hệ thống nhả phần giữ. Với online đã thanh toán, hệ thống bù lại kho đã chốt và yêu cầu hoàn đúng khoản của shop theo [UC-PAY-03](05-dat-hang-va-thanh-toan.md#uc-pay-03).
4. Người dùng kiểm tra lịch sử → hệ thống ghi `cancelled` cho phần đã hủy và giữ nguyên các đơn shop còn lại.

**Luồng thay thế và lỗi**

- **1.a** Online còn `awaiting_payment` → chỉ người mua được hủy cả lượt theo [UC-ORD-12](05-dat-hang-va-thanh-toan.md#uc-ord-12). Hệ thống đóng yêu cầu thanh toán, ẩn liên kết và nhả hàng toàn nhóm. Người bán hủy riêng ở trạng thái này nhận 409.
- **2.a** Đã giao cho bên vận chuyển hoặc đang chốt kho → từ chối hủy. Nếu lệnh hủy và lệnh bàn giao COD đến đồng thời, chỉ một kết quả có hiệu lực.
- **2.b** Mã không thuộc phạm vi của người gọi → trả 404. Lặp yêu cầu hủy đã tiếp nhận không tạo thêm lần hủy.
- **3.a** Có khoản thu tới sau khi đã hủy → ghi nhận để hoàn trên đúng lần thanh toán, giữ nguyên trạng thái đã hủy.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Phạm vi được phép chuyển sang đã hủy. Kho được nhả hoặc bù đúng một lần, tiền cần hoàn được theo dõi riêng. |
| Hậu điều kiện thất bại | Không hủy chéo shop, không nhả kho khi kết quả chốt còn chưa rõ. |
| Quy tắc và dữ liệu thay đổi | Hủy và hoàn tiền có trạng thái riêng. Hủy một đơn đã trả tiền không làm thay đổi phần phải giao của shop khác. Dùng mã đơn shop cả khi người mua yêu cầu hủy lượt còn chờ thu. |
| Route | Người mua dùng `POST /orders/:id/cancel`. Người bán dùng `POST /seller/orders/:shopOrderId/cancel`. |
| UI | Nút Hủy đơn shop hoặc Hủy cả lượt đặt trong `apps/web-buyer/src/components/purchases.tsx`, thao tác của người bán ở `apps/web-seller/src/components/shop-orders.tsx`. |
| Test | `scripts/gd5-check.mjs` kiểm tra tranh chấp với bàn giao, khóa khi chốt, hủy một phần và thu muộn. `scripts/gd5-ui.mjs` theo dõi hủy và hoàn. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| COD đã giữ, chưa giao | Hủy một đơn shop | Nhả đúng phần giữ, không phát sinh thu. |
| Hai đơn đã trả online, chưa giao | Hủy đơn 169.000đ | Bù tồn và yêu cầu hoàn 169.000đ, đơn 119.000đ còn hiệu lực. |
| Online đang chờ thu | Người bán hủy riêng một đơn | Trả 409, không thay đổi tổng thanh toán. |
| Online đang chờ thu | Chủ đơn hủy toàn lượt rồi có thông báo thu muộn | Các đơn vẫn hủy, phát sinh hoàn theo khoản thực thu. |
| Đơn đang chốt kho | Gửi lệnh hủy | Bị từ chối, không vừa chốt vừa nhả. |

## UC-ORD-12

**Hủy cả lượt đặt** · GĐ5A · **Đã triển khai**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Dừng cả lượt đặt khi khoản thu online còn chờ. |
| Actor chính | Người mua |
| Actor phụ | Không có. |
| Sự kiện bắt đầu | Người mua chọn Hủy cả lượt đặt. |
| Tiền điều kiện và quyền | Người mua sở hữu checkout đang chờ thanh toán và chưa có lệnh chốt kho đang chạy. |

**Luồng chính**

1. Người mua chọn Hủy cả lượt đặt → hệ thống kiểm tra quyền trên đơn và trạng thái toàn nhóm.
2. Người mua xem kết quả → hệ thống đóng thanh toán, ẩn liên kết, nhả phần giữ và ghi hủy các đơn trong lượt.

**Luồng thay thế và lỗi**

- **2.a** Kho đang chốt → Nhận 409, không nhả hàng đang chốt.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Mọi đơn bị hủy, không còn liên kết thanh toán. |
| Hậu điều kiện thất bại | Nhận 409, không nhả hàng đang chốt. |
| Quy tắc và dữ liệu thay đổi | Trong lúc chờ thu, không cho người bán hủy một phần. Tiền đến muộn được hoàn trên lần thực thu. |
| Route | `POST /orders/:id/cancel` với mã một đơn thuộc lượt. |
| UI | Kênh mua, `apps/web-buyer/src/components/purchases.tsx`. |
| Test | `scripts/gd5-check.mjs` và `scripts/gd5-ui.mjs`. Có thử thu muộn sau hủy toàn lượt. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Checkout online còn chờ | Chủ đơn hủy | Mọi đơn bị hủy, không còn liên kết thanh toán. |
| Kho đang chốt | Yêu cầu hủy | Nhận 409, không nhả hàng đang chốt. |

## UC-PAY-03

**Theo dõi hoàn tiền** · GĐ5A / GĐ5B · **Có code nhưng chưa nghiệm thu**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Biết khoản nào đang chờ hoàn, đã hoàn hay hoàn thất bại theo từng đơn shop. |
| Actor chính | Người mua |
| Actor phụ | Không có khi xem trạng thái. Kết quả đến từ cổng đã thu trước đó. |
| Sự kiện bắt đầu | Người mua kiểm tra đơn sau khi hủy, hàng đã về kho, thu muộn hoặc thu trùng. |
| Tiền điều kiện và quyền | Có quyền đọc checkout. Khoản hoàn phát sinh từ giao dịch online đã ghi nhận thu và có lý do cần hoàn. |

**Luồng chính**

1. Người mua mở chi tiết → hệ thống đối chiếu từng khoản cần hoàn với lần thanh toán thực thu và phần tiền của từng đơn shop.
2. Người mua xem dòng hoàn → hệ thống hiển thị số tiền và tình trạng đang đối soát khi yêu cầu mới tạo hoặc cổng chưa trả kết quả cuối.
3. Người mua cập nhật trang → hệ thống đọc lại kết quả, hiển thị đã hoàn hoặc hoàn thất bại cho đúng khoản và giữ nguyên trạng thái giao của các shop khác.

**Luồng thay thế và lỗi**

- **1.a** Khoản thu muộn hoặc trùng → theo dõi khoản hoàn trên chính lần thu đó, phân biệt với hoàn do hủy một đơn shop.
- **2.a** Mất phản hồi → giữ trạng thái đang đối soát, truy vấn khi cổng hỗ trợ. Với khoản hoàn VNPAY chưa rõ, cần đối soát theo mã yêu cầu, không gửi lại chỉ vì chưa có phản hồi.
- **2.b** Yêu cầu bị lặp hoặc phần hoàn vượt mức cho phép → không tạo thêm khoản hoàn vượt trần.
- **3.a** Cổng báo thất bại cuối → hiển thị hoàn thất bại. Chưa đọc được trạng thái → không kết luận đã hoàn.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Người mua biết kết quả và số tiền cho từng khoản. Chỉ kết quả `succeeded` được ghi đã hoàn. |
| Hậu điều kiện thất bại | Khoản chưa rõ hoặc thất bại vẫn có trạng thái riêng, không phục hồi đơn đã hủy và không trả trùng tiền. |
| Quy tắc và dữ liệu thay đổi | Trạng thái `requested` → `pending` → `succeeded` hoặc `failed`. Tổng tiền hoàn bị giới hạn bởi số đã thu của lần thanh toán và phần phân bổ cho shop, kể cả khoản đang yêu cầu hoặc đang chờ. Người mua không tự khai số tiền hoàn. |
| Route | `GET /checkouts` và `GET /checkouts/:id` trả các khoản hoàn trong dữ liệu thanh toán. Không có thao tác công khai để người mua tự xác nhận đã hoàn. |
| UI | `apps/web-buyer/src/components/purchases.tsx` hiển thị số tiền và lý do theo từng đơn shop, có nhãn riêng cho thu muộn và thu trùng. |
| Test | `scripts/gd5-check.mjs` đối chiếu các khoản hoàn theo lần thu. `scripts/gd5-ui.mjs` kiểm tra hiển thị kết quả. `services/payment-service/src/adapter.test.ts` kiểm tra xử lý phản hồi giả lập. Chưa có chứng từ hoàn Sandbox thật. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Đã thu 288.000đ, hủy đơn 169.000đ | Kết quả hoàn phần đó thành công | Hiển thị đã hoàn 169.000đ, đơn 119.000đ tiếp tục xử lý. |
| Đang có khoản hoàn chờ phản hồi | Tải lại hoặc nhận yêu cầu lặp | Vẫn đang đối soát, không nhân đôi khoản hoàn. |
| Đã hủy và có lần thu muộn | Mở lại chi tiết | Thấy lý do thu muộn, không mở lại đơn. |
| Cổng xác định hoàn thất bại | Cập nhật trang | Hiển thị hoàn tiền thất bại, không báo đã hoàn. |

## UC-PAY-02

**Thử lại thanh toán** · GĐ5A / GĐ5B · **Có code nhưng chưa nghiệm thu**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Thử thanh toán lại mà không đặt lại hàng hoặc thay đổi giá, các kiện và hạn giữ. |
| Actor chính | Người mua |
| Actor phụ | Không có khi gửi yêu cầu thử lại. Cổng tham gia ở [UC-PAY-01](05-dat-hang-va-thanh-toan.md#uc-pay-01) hoặc [UC-PAY-04](05-dat-hang-va-thanh-toan.md#uc-pay-04). |
| Sự kiện bắt đầu | Người mua chọn Thử lại với cổng đang khả dụng. |
| Tiền điều kiện và quyền | Chính chủ checkout online. Lần hiện tại thất bại cuối, chưa đóng thanh toán, mọi đơn đang chờ, không có thao tác dở, toàn bộ phần giữ còn hiệu lực và `canRetry` đúng. |

**Luồng chính**

1. Người mua mở chi tiết → hệ thống kiểm tra kết quả lần trước, hạn và biên nhận giữ hàng, rồi hiển thị các cổng còn dùng được.
2. Người mua chọn lại cùng cổng hoặc đổi cổng theo [UC-PAY-05](05-dat-hang-va-thanh-toan.md#uc-pay-05) → hệ thống kiểm tra quyền, khóa yêu cầu và điều kiện tại thời điểm nhận, trả cùng mã checkout.
3. Người mua chờ lần mới → hệ thống tạo tham chiếu thanh toán mới với số tiền cũ và xử lý kết quả theo [UC-PAY-01](05-dat-hang-va-thanh-toan.md#uc-pay-01) hoặc [UC-PAY-04](05-dat-hang-va-thanh-toan.md#uc-pay-04).

**Luồng thay thế và lỗi**

- **1.a** Lần trước còn chờ, chưa rõ kết quả, đã thu, đơn COD hoặc hết hạn → không cho thử lại. Gửi lệnh không đủ điều kiện bị từ chối.
- **2.a** Gửi cùng khóa và cùng cổng → không tạo lần thứ hai. Dùng lại khóa cho cổng khác hoặc chọn cổng chưa bật → trả 409.
- **3.a** Một lần cũ báo đã thu sau khi có lần được chấp nhận → xử lý khoản thu thừa trên đúng lần cũ, không chốt kho lại.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Có một lần thanh toán mới trên cùng checkout với tham chiếu riêng. |
| Hậu điều kiện thất bại | Không phát sinh checkout, lần thu hoặc thời hạn giữ mới từ yêu cầu bị từ chối. |
| Quy tắc và dữ liệu thay đổi | GĐ5A có VNPAY. GĐ5B bổ sung MoMo và đổi cổng. Mỗi thao tác thử mới dùng khóa riêng. Giữ nguyên mã các đơn shop, dòng, số lượng, tiền, địa chỉ và hạn giữ. |
| Route | `POST /checkouts/:id/retry` với `provider` và `Idempotency-Key`. Theo dõi qua `GET /checkouts/:id`. |
| UI | Các nút Thử lại với… trong `apps/web-buyer/src/components/purchases.tsx`. Nút phụ thuộc khả năng thử lại mà server trả về. |
| Test | `scripts/gd5-check.mjs` thử cùng cổng và đổi cổng, gửi đồng thời và đối chiếu dữ liệu đơn. `scripts/gd5-ui.mjs` kiểm tra đổi VNPAY sang MoMo mô phỏng. Chưa có bằng chứng thử lại qua Sandbox thật. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| VNPAY thất bại cuối, còn giữ đủ và có MoMo | Chọn thử lại với MoMo | Đổi tham chiếu và cổng, không đổi mã đơn, tổng hay hạn giữ. |
| Kết quả còn `pending` hoặc `unknown` | Yêu cầu thử lại | Trả 409, không có thêm lần thanh toán. |
| Giữ hàng đã hết hạn | Mở đơn | Không có lựa chọn thử lại. |
| Cùng khóa thử và cùng cổng | Gửi hai lần đồng thời | Tạo một lần thanh toán mới duy nhất. |

## UC-PAY-05

**Đổi cổng thanh toán** · GĐ5B · **Có code nhưng chưa nghiệm thu**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Chuyển sang cổng khác sau một lần thanh toán đã thất bại. |
| Actor chính | Người mua |
| Actor phụ | Không có khi đổi lựa chọn. Cổng được chọn tham gia lần thanh toán mới. |
| Sự kiện bắt đầu | Người mua xem các cổng cho phép thử lại. |
| Tiền điều kiện và quyền | Chủ checkout được phép thử lại, các đơn còn chờ, giữ đủ, còn hạn và cổng đích khả dụng. |

**Luồng chính**

1. Người mua xem các cổng cho phép thử lại → hệ thống đọc kết quả cuối của lần trước và thời hạn giữ.
2. Người mua chọn cổng khác → hệ thống tạo lần thanh toán với tham chiếu mới trên checkout hiện có.

**Luồng thay thế và lỗi**

- **2.a** VNPAY chưa có kết quả cuối → Từ chối tạo lần thanh toán mới.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Đổi cổng trên cùng checkout và cùng tổng tiền. |
| Hậu điều kiện thất bại | Từ chối tạo lần thanh toán mới. |
| Quy tắc và dữ liệu thay đổi | Cần khóa thử mới. Không thay đổi tổng, hạn giữ hoặc mã đơn. Khoản thu thừa ở cổng cũ được ghi nhận riêng để hoàn. |
| Route | `POST /checkouts/:id/retry` với `provider` và `Idempotency-Key`. |
| UI | Kênh mua, `apps/web-buyer/src/components/purchases.tsx`. |
| Test | `scripts/gd5-check.mjs` và `scripts/gd5-ui.mjs`. Chỉ xác minh chuyển VNPAY sang MoMo bằng mô phỏng. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| VNPAY đã thất bại cuối, MoMo còn khả dụng | Thử lại bằng MoMo | Đổi cổng trên cùng checkout và cùng tổng tiền. |
| VNPAY chưa có kết quả cuối | Yêu cầu đổi sang MoMo | Từ chối tạo lần thanh toán mới. |

## UC-PAY-01

**Thanh toán qua VNPAY** · GĐ5A · **Có code nhưng chưa nghiệm thu**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Thanh toán tổng của một checkout qua VNPAY Sandbox và biết khi nào đơn được xác nhận đã trả. |
| Actor chính | Người mua |
| Actor phụ | VNPAY Sandbox. Thanh toán qua MoMo được mô tả tại [UC-PAY-04](05-dat-hang-va-thanh-toan.md#uc-pay-04). |
| Sự kiện bắt đầu | Người mua chọn phương thức online khi đặt và mở chi tiết sau khi hệ thống giữ đủ hàng. |
| Tiền điều kiện và quyền | Chủ checkout còn hạn giữ, đủ hàng, đơn đang chờ thanh toán và cổng được bật. Muốn nghiệm thu thật cần cấu hình thử hợp lệ và đường nhận thông báo từ cổng. |

**Luồng chính**

1. Người mua chọn VNPAY → sau khi giữ hàng và đồng bộ giỏ, hệ thống tạo yêu cầu thu theo tổng đã chốt, gắn tham chiếu riêng cho lần thanh toán.
2. Người mua mở liên kết Sandbox khi có và thao tác tại cổng → cổng xử lý giao dịch. Trang quay về MuaNè chỉ tải lại trạng thái từ server.
3. Cổng gửi thông báo thanh toán (IPN) → hệ thống kiểm tra chữ ký, đối tác, tham chiếu, tiền VND và kết quả, đối chiếu lần thanh toán và chỉ chấp nhận một lần thu cho checkout.
4. Người mua theo dõi trạng thái → khi có khoản thu hợp lệ, hệ thống chốt kho toàn nhóm. Chỉ sau khi đủ biên nhận chốt mới chuyển các đơn sang `paid`.

**Luồng thay thế và lỗi**

- **1.a** Không có cấu hình phù hợp → không cung cấp lựa chọn đó. Trong bài mô phỏng, không phát liên kết giả tới cổng.
- **2.a** Đóng trình duyệt hoặc sửa tham số trang quay về → không làm thay đổi kết quả thanh toán.
- **3.a** Thông báo sai chữ ký, đối tác, tiền, loại tiền hoặc tham chiếu → không xác nhận thu, không chặn thông báo hợp lệ đến sau. Gửi lại cùng kết quả hợp lệ không chốt lần hai.
- **3.b** Thất bại cuối → xem [UC-PAY-02](05-dat-hang-va-thanh-toan.md#uc-pay-02). Trạng thái chưa rõ → chờ truy vấn đối soát và khóa thử lại.
- **4.a** Kho từ chối chốt, tiền đến sau hủy hoặc có khoản thu thừa → không mở lại đơn đã hủy. Ghi nhận khoản tiền cần hoàn theo [UC-PAY-03](05-dat-hang-va-thanh-toan.md#uc-pay-03).

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Đúng một lần thu được dùng cho checkout, toàn nhóm chốt kho và các đơn được đánh dấu đã trả. |
| Hậu điều kiện thất bại | Khi chưa rõ kết quả thì không báo đã trả. Khoản thực thu không thể dùng để hoàn tất đơn được theo dõi để hoàn. |
| Quy tắc và dữ liệu thay đổi | Thông báo hợp lệ, kết quả xử lý và sự kiện phát ra được lưu trong cùng giao dịch. VNPAY trả `RspCode`. Đối chiếu `services/payment-service/src/payments.ts`. |
| Route | Chọn cổng qua `POST /checkout`. Cổng gọi `GET /payments/vnpay/ipn`. Trang quay về đọc `GET /checkouts/:id`. |
| UI | `apps/web-buyer/src/components/checkout.tsx` hiển thị phương thức. `apps/web-buyer/src/components/purchases.tsx` hiển thị liên kết khi có và nhãn Mô phỏng cho dữ liệu thử. |
| Test | `scripts/gd5-fixture.mjs` tạo dữ liệu ký mô phỏng. `scripts/gd5-check.mjs` kiểm tra IPN sai, lặp, thu muộn và chờ chốt. `scripts/gd5-ui.mjs` kiểm tra trang quay về. Chưa tìm thấy bằng chứng IPN từ VNPAY Sandbox thật. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Đủ tồn và lần thu hợp lệ | Cổng gửi kết quả thành công, kho xác nhận chốt | Các đơn cùng sang đã thanh toán, mỗi dòng chỉ xuất một lần. |
| Chỉ có tham số trả về báo thành công | Mở lại trang Đơn của tôi | Chưa thể hiện đã trả nếu server chưa xác nhận. |
| Sai tiền hoặc chữ ký | Gửi thông báo sai, sau đó gửi đúng | Yêu cầu sai không ghi thu, yêu cầu đúng vẫn được xử lý. |
| Đã thu, kho còn chờ chốt | Nhận lặp thông báo thành công | Chưa báo đã trả, sau chốt chỉ ghi nhận một lần. |
| Đơn đã hủy | Cổng báo thu thành công muộn | Đơn vẫn hủy, có yêu cầu hoàn đúng khoản thu. |

## UC-PAY-04

**Thanh toán qua MoMo** · GĐ5B · **Có code nhưng chưa nghiệm thu**

| Thuộc tính | Đặc tả |
| --- | --- |
| Mục tiêu | Trả tổng checkout qua ví MoMo trong môi trường thử. |
| Actor chính | Người mua |
| Actor phụ | MoMo Sandbox |
| Sự kiện bắt đầu | Người mua chọn MoMo. |
| Tiền điều kiện và quyền | Chủ checkout được phép dùng MoMo, giữ đủ hàng, còn hạn. Nghiệm thu cần cấu hình đối tác thử. |

**Luồng chính**

1. Người mua chọn MoMo → hệ thống tạo lần thanh toán có tham chiếu riêng và cung cấp liên kết nếu cổng trả về hợp lệ.
2. Người mua thao tác ở ví thử → hệ thống kiểm tra IPN hoặc đối soát kết quả, chỉ báo đã thanh toán sau khi chốt đủ kho.

**Luồng thay thế và lỗi**

- **2.a** Thông báo sai đối tác hoặc số tiền → Không ghi thu và không chặn lần thông báo hợp lệ sau đó.

| Kết quả và căn cứ | Chi tiết |
| --- | --- |
| Hậu điều kiện thành công | Đơn được ghi đã trả một lần. |
| Hậu điều kiện thất bại | Không ghi thu và không chặn lần thông báo hợp lệ sau đó. |
| Quy tắc và dữ liệu thay đổi | Giao dịch hợp lệ hoặc đã xử lý trả HTTP 204 cho IPN. Trang quay về chỉ đọc trạng thái. Thu muộn không mở lại đơn. |
| Route | `POST /checkout` với `method=momo`, `POST /payments/momo/ipn` và `GET /checkouts/:id`. |
| UI | `apps/web-buyer/src/components/checkout.tsx` và `apps/web-buyer/src/components/purchases.tsx`. |
| Test | `services/payment-service/src/adapter.test.ts` và `scripts/gd5-check.mjs` dùng phản hồi mô phỏng, chưa xác minh Sandbox thật. |

**Tiêu chí nghiệm thu**

| Given · Bối cảnh | When · Thao tác | Then · Kết quả mong đợi |
| --- | --- | --- |
| Được cổng xác nhận thu đúng tiền | Kho chốt thành công | Đơn được ghi đã trả một lần. |
| Thông báo sai đối tác hoặc số tiền | Nhận IPN | Không ghi thu và không chặn lần thông báo hợp lệ sau đó. |

[Về tài liệu GĐ5](../gd5/README.md)
