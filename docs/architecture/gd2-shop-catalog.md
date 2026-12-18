# GĐ2 · Shop và Catalog

Các tệp SVG chứa bố cục và chữ có thể chỉnh sửa. Mỗi PNG được xuất từ SVG cùng tên. Ba khối Mermaid bên dưới mô tả luồng và quan hệ trong mã nguồn.

## 1. Mở shop và kiểm tra quyền

[Xem PNG](images/gd2-01-mo-va-duyet-shop.png) · [Chỉnh sửa SVG](images/gd2-01-mo-va-duyet-shop.svg)

Gateway xác thực JWT RS256. Shop lấy chủ sở hữu từ `sub` và khóa dòng khi duyệt. Lần duyệt tiếp theo trả về shop đã duyệt. Nếu cấp vai trò thành công nhưng giao dịch Shop thất bại, Catalog vẫn chặn shop đang chờ duyệt. Admin có thể thử lại an toàn.

```mermaid
flowchart TD
  A["Người dùng đăng nhập"] --> B["POST /shops qua gateway"]
  B --> C["shop-service lưu pending"]
  C --> D{"Người duyệt là admin?"}
  D -->|Không| E["403 · Từ chối duyệt"]
  D -->|Có| F{"Trạng thái hiện tại?"}
  F -->|suspended| G["403 · Tạm ngưng"]
  F -->|approved| H["Trả lại shop đã duyệt"]
  F -->|pending| I["identity-service cấp vai trò seller"]
  I --> J["shop-service lưu approved"]
  J --> K["web-seller làm mới phiên"]
  K --> L{"Có vai trò seller?"}
  L -->|Không| M["403 · Từ chối quản lý"]
  L -->|Có| N{"Shop của tài khoản đã approved?"}
  N -->|pending hoặc suspended hoặc chưa có shop| M
  N -->|Có| O{"Tạo mới hoặc sửa sản phẩm thuộc shop này?"}
  O -->|Không| P["404 · Không phải chủ sản phẩm"]
  O -->|Có| Q["catalog-service cho phép quản lý sản phẩm"]
```

## 2. Hai cơ sở dữ liệu

[Xem PNG](images/gd2-02-erd-shop-catalog.png) · [Chỉnh sửa SVG](images/gd2-02-erd-shop-catalog.svg)

`shops` nằm trong `shop_db`. Năm bảng còn lại nằm trong `catalog_db`. Đường nét đứt từ `shops` biểu diễn tham chiếu logic qua `products.shop_id`, không có khóa ngoại hay phép JOIN liên database. `aggregate_id` giúp truy vết sự kiện. Ảnh có `position = 0` là ảnh đại diện.

```mermaid
erDiagram
  shops ||..o{ products : "tham chiếu logic"
  categories o|--o{ categories : "phân cấp"
  categories ||--o{ products : "phân nhóm"
  products ||--|{ product_variants : "có"
  products ||--o{ product_images : "hiển thị"
  products ||..o{ outbox_events : "phát sinh"
  shops {
    uuid id PK
    uuid owner_id UK
    text name
    text slug UK
    text description
    text logo_url
    shop_status status "pending, approved, suspended"
    boolean is_mall
    timestamptz created_at
  }
  categories {
    uuid id PK
    uuid parent_id FK
    text name
    text slug UK
    text icon_url
    int position
  }
  products {
    uuid id PK
    uuid shop_id "logic sang shop_db"
    uuid category_id FK
    text name
    text slug UK
    text description
    text brand
    product_status status "draft, active, hidden, banned"
    numeric rating_avg
    int rating_count
    int sold_count
    timestamptz created_at
    timestamptz updated_at
  }
  product_variants {
    uuid id PK
    uuid product_id FK
    text sku UK
    text name
    jsonb attributes
    bigint price
    bigint sale_price
    smallint position
  }
  product_images {
    uuid id PK
    uuid product_id FK
    text url
    text object_key UK
    smallint position
  }
  outbox_events {
    uuid id PK
    uuid aggregate_id
    text type
    jsonb payload
    text correlation_id
    timestamptz created_at
    timestamptz published_at
    int attempts
    timestamptz next_attempt_at
  }
```

## 3. Lưu sản phẩm và chuyển sự kiện

[Xem PNG](images/gd2-03-outbox-rabbitmq.png) · [Chỉnh sửa SVG](images/gd2-03-outbox-rabbitmq.svg)

MinIO chỉ lưu ảnh. PostgreSQL lưu thông tin ảnh và sự kiện. Nếu ghi ảnh thất bại, Catalog rollback giao dịch. Khi giao dịch lỗi, Catalog cố gắng xóa object vừa tải chưa được tham chiếu.

```mermaid
sequenceDiagram
  participant W as web-seller
  participant G as gateway
  participant C as catalog-service
  participant S as shop-service
  participant D as Catalog DB
  participant M as MinIO
  participant O as OutboxWorker
  participant R as RabbitMQ
  W->>G: POST /products hoặc PUT /products/{id}
  G->>C: JWT và dữ liệu sản phẩm
  C->>S: GET /shops/me
  S-->>C: Chủ shop và trạng thái approved
  C->>D: BEGIN, kiểm tra quyền trên sản phẩm và danh mục
  C->>D: Ghi products và product_variants
  opt Có ảnh mới
    C->>M: Ghi WebP đã kiểm tra
    M-->>C: Đã lưu object
    C->>D: Ghi product_images
  end
  C->>D: INSERT outbox_events với eventId cố định
  C->>D: COMMIT
  C-->>G: Sản phẩm đã lưu
  G-->>W: Cập nhật danh sách
  loop Sự kiện đến hạn và chưa gửi
    O->>D: BEGIN, SELECT FOR UPDATE SKIP LOCKED
    D-->>O: id và payload
    O->>R: product.created hoặc product.updated
    alt Broker confirm
      R-->>O: ACK
      O->>D: Ghi published_at rồi COMMIT
    else Mất kết nối, NACK hoặc hết hạn
      O->>D: Tăng attempts, đặt next_attempt_at rồi COMMIT
      Note over D,O: published_at vẫn NULL, thử lại với cùng eventId
    end
  end
```

Worker phát tới exchange topic `muane.catalog`, có hàng đợi bền vững `muane.catalog.events`. Cơ chế **at-least-once** có thể gửi lặp nếu worker mất kết nối sau ACK và trước khi ghi nhận vào DB. Bên nhận cần khử trùng theo `eventId` và đối chiếu `product.updatedAt` khi sự kiện đến sai thứ tự.
