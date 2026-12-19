"""Render the seven technical diagrams directly to PNG with Pillow and Segoe UI."""
from functools import lru_cache
from math import atan2, cos, sin
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parents[1] / 'architecture' / 'images'
W, H = 1800, 1120
NAVY, INK, SOFT, BG = '#102746', '#203654', '#526984', '#f6f9fc'
BLUE, TEAL, ORANGE, RED, PURPLE = '#245bb4', '#087769', '#af480d', '#b33c43', '#6743a3'
PALETTE = {BLUE: '#e9f1ff', TEAL: '#e3f7f1', ORANGE: '#fff0df', RED: '#ffebeb',
           PURPLE: '#f2ebff', SOFT: '#edf2f8', NAVY: '#ffffff'}


@lru_cache(None)
def font(size, bold=False):
    return ImageFont.truetype('C:/Windows/Fonts/segoeui' + ('b' if bold else '') + '.ttf', size)


def text(x, y, label, size=28, color=INK, bold=False, width=1600, anchor='mm'):
    while size > 20 and d.textlength(label, font(size, bold)) > width:
        size -= 1
    assert d.textlength(label, font(size, bold)) <= width, label
    box = d.textbbox((x, y), label, font=font(size, bold), anchor=anchor)
    assert box[0] > 0 and box[1] > 0 and box[2] < W and box[3] < H, label
    d.text((x, y), label, color, font(size, bold), anchor=anchor)


def start(number, slug, title, subtitle):
    global im, d, path
    path = OUT / f'gd4-{number:02}-{slug}.png'
    im = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W, 10), fill='#ff6319')
    text(73, 60, 'MuaNè    /    GIAI ĐOẠN 4', 25, ORANGE, True, anchor='lm')
    text(1725, 60, f'{number:02}   /   07', 26, SOFT, True, anchor='rm')
    text(70, 126, title, 52, NAVY, True, anchor='lm')
    text(73, 186, subtitle, 28, SOFT, anchor='lm')


def finish(legend):
    d.line((72, 1018, 1728, 1018), '#c9d6e4', 2)
    text(74, 1060, legend, 26, INK, False, 1640, 'lm')
    im.save(path)
    print(path.name)


def rect(x, y, w, h, c=BLUE, white=False):
    d.rounded_rectangle((x, y, x+w, y+h), 19, fill='white' if white else PALETTE[c], outline=c, width=3)


def node(x, y, w, h, title, *lines, c=BLUE):
    rect(x, y, w, h, c)
    center = y+h/2
    text(x+w/2, center-19*len(lines), title, 31, c, True, w-32)
    for n, line in enumerate(lines):
        text(x+w/2, center-19*len(lines)+42+n*36, line, 26, INK, False, w-34)


def arrow(*points, c=SOFT, dashed=False):
    for (x, y), (a, b) in zip(points, points[1:]):
        assert x == a or y == b
        if dashed:
            length = int(abs(x-a)+abs(y-b))
            for t in range(0, length, 20):
                u, v = t/length, min(t+11, length)/length
                d.line((x+u*(a-x), y+u*(b-y), x+v*(a-x), y+v*(b-y)), c, 4)
        else:
            d.line((x, y, a, b), c, 4)
    angle = atan2(b-y, a-x)
    d.polygon([(a, b)] + [(a-19*cos(angle+t), b-19*sin(angle+t)) for t in (.5, -.5)], fill=c)


def down(x, a, b, c=SOFT):
    arrow((x, a), (x, b), c=c)


def right(a, b, y, c=SOFT):
    arrow((a, y), (b, y), c=c)


def fork(x, y, mid, end, targets):
    for a in targets:
        if a == x:
            down(x, y, end)
        else:
            arrow((x, y), (x, mid), (a, mid), (a, end))


start(1, 'kien-truc', 'Giỏ hàng và tồn kho trong MuaNè',
      'Gateway xác thực phiên. Chỉ các dịch vụ nội bộ có khoá mới được gọi API giữ, chốt và nhả hàng.')
node(150, 240, 550, 100, 'web-buyer  ·  3200', 'Giỏ khách trong localStorage')
node(1100, 240, 550, 100, 'web-seller  ·  3100', 'Bảng SKU và phiếu nhập')
for x in [425, 1375]:
    down(x, 340, 390)
node(165, 390, 1470, 108, 'Gateway  ·  3000', 'JWT  /  vai trò  /  kiểm tra dữ liệu bằng contracts', c=NAVY)
for x in [205, 540, 890, 1250, 1595]:
    down(x, 498, 558)
for x, title, detail, col in [(60, 'Identity', 'Phiên đăng nhập', BLUE), (395, 'Shop', 'Chủ shop, duyệt', BLUE),
                             (745, 'Catalog', 'Sản phẩm, SKU', BLUE), (1105, 'Cart', 'Giỏ tài khoản', TEAL),
                             (1450, 'Inventory', 'Nhập và giữ kho', TEAL)]:
    node(x, 558, 290, 116, title, detail, c=col)
arrow((745, 616), (685, 616), c=PURPLE)
arrow((1105, 616), (1035, 616), c=PURPLE)
right(1395, 1450, 616, PURPLE)
down(1250, 674, 757, TEAL)
node(1110, 757, 280, 105, 'Redis', 'Hash · 30 ngày', c=TEAL)
down(1595, 674, 757, TEAL)
node(1450, 757, 290, 105, 'PostgreSQL', 'inventory_db', c=TEAL)
node(1450, 909, 290, 82, 'Worker hết hạn', c=TEAL)
arrow((1595, 909), (1595, 862), c=TEAL)
node(60, 755, 530, 110, 'GĐ5  ·  chưa triển khai', 'Order sẽ gửi yêu cầu giữ / chốt', c=SOFT)
node(660, 755, 385, 110, 'RabbitMQ', 'Catalog và Inventory', c=ORANGE)
down(890, 674, 755, ORANGE)
arrow((1045, 810), (1072, 810), (1072, 714), (1510, 714), (1510, 674), c=ORANGE, dashed=True)
arrow((1510, 862), (1510, 884), (890, 884), (890, 865), c=ORANGE, dashed=True)
text(70, 948, 'Tím   ·   gọi nội bộ       Cam   ·   sự kiện qua Outbox       Xanh lá   ·   dữ liệu riêng', 27, INK, True, 1320, 'lm')
finish('Inventory kiểm tra SKU qua Catalog. Catalog kiểm tra Shop. Cart đọc cả Catalog và Inventory, độc lập với Search.')

start(2, 'luong-gio-hang', 'Từ biến thể đến giỏ hàng', 'Giá và số lượng khả dụng được đọc lại khi mở hoặc cập nhật giỏ.')
node(80, 249, 430, 115, 'Chọn biến thể', 'variantId và số lượng')
node(665, 249, 470, 115, 'Thêm, sửa hoặc xoá', '1–99 sản phẩm / phân loại')
node(1290, 249, 430, 115, 'Kiểm tra phiên', 'Đã đăng nhập hay chưa?')
right(510, 665, 306)
right(1135, 1290, 306)
node(1000, 455, 345, 118, 'Giỏ khách', 'localStorage', c=TEAL)
node(1390, 455, 330, 118, 'Giỏ tài khoản', 'Redis Hash', c=TEAL)
fork(1505, 364, 410, 455, [1172, 1555])
node(160, 455, 670, 118, 'Cart đọc dữ liệu hiện hành', 'Catalog lấy giá, ảnh, shop  ·  Inventory lấy tồn', c=PURPLE)
arrow((1000, 514), (830, 514), c=PURPLE)
arrow((1555, 573), (1555, 610), (725, 610), (725, 573), c=PURPLE)
fork(495, 573, 666, 717, [251, 683, 1117, 1549])
for x, title, a, b, col in [(60, 'Còn đủ hàng', 'Tính giá × số lượng', 'bằng BigInt', TEAL),
                            (492, 'Không còn bán', 'Ẩn hoặc đã bị xoá', 'Cho phép xoá dòng', RED),
                            (926, 'Hết hoặc thiếu', 'Hiện số khả dụng', 'Giảm hoặc xoá', ORANGE),
                            (1358, 'Dịch vụ gián đoạn', 'Hiện lỗi và tải lại', 'Không suy ra hết hàng', PURPLE)]:
    node(x, 717, 382, 146, title, a, b, c=col)
    down(x+191, 863, 911)
node(60, 911, 1680, 78, 'Nhóm theo shop  ·  Hiện từng dòng và tạm tính các dòng hợp lệ đã chọn', c=NAVY)
finish('Thêm vào giỏ không đặt giữ, không trừ kho và không tạo đơn. Dòng có cảnh báo được loại khỏi tạm tính.')

start(3, 'gop-gio-sau-dang-nhap', 'Gộp giỏ sau khi đăng nhập',
      'Hai tab dùng chung mã gộp của một phiên bản giỏ khách. Redis ghi giỏ và dấu đã gộp trong cùng một script Lua.')
actors = [240, 674, 1115, 1557]
for x, name in zip(actors, ['Trình duyệt', 'Gateway', 'Cart', 'Redis']):
    node(x-160, 238, 320, 78, name, c=BLUE if x < 900 else TEAL)
    for y in range(316, 983, 19):
        d.line((x, y, x, y+10), '#aebfd3', 3)


def msg(a, b, y, label, col=BLUE):
    x, z = actors[a], actors[b]
    arrow((x, y), (z, y), c=col, dashed=b < a)
    if abs(a-b) > 1:
        d.rectangle((438, y-46, 1362, y-7), fill=BG)
    text((x+z)/2, y-26, label, 25, col, True, abs(x-z)-24)


msg(0, 1, 389, 'JWT + mã M + các dòng')
msg(1, 2, 455, 'Xác thực và chuyển tiếp')
msg(2, 3, 521, 'Lua kiểm tra mã M')
node(330, 555, 1140, 96, 'Lần đầu  ·  Cộng theo variantId, tối đa 99',
     'Giữ riêng SKU khác. Lưu dấu M và danh sách dòng bị giới hạn. Gia hạn 30 ngày.', c=TEAL)
msg(3, 2, 710, 'Giỏ hiện tại + dòng bị giới hạn', TEAL)
msg(2, 1, 765, 'Giá, tồn và cảnh báo', TEAL)
msg(1, 0, 820, 'Xác nhận thành công', TEAL)
msg(0, 3, 890, 'Gửi lại qua Gateway và Cart với cùng M  →  Redis không cộng lần nữa', PURPLE)
msg(3, 0, 960, 'Phản hồi qua Cart và Gateway  ·  replayed = true', PURPLE)
finish('Chỉ xoá bản khách trùng mã M sau xác nhận. Mất phản hồi thì giữ lại để thử tiếp. Cùng M khác dữ liệu trả 409.')

start(4, 'erd-inventory', 'Mô hình dữ liệu Inventory', 'PostgreSQL  ·  Khoá ngoại chỉ nằm trong inventory_db. Các mã liên dịch vụ là tham chiếu logic.')


def table(x, y, w, name, rows, col):
    h = 80+len(rows)*49
    rect(x, y, w, h, col, True)
    text(x+22, y+34, name, 31, col, True, w-44, 'lm')
    for i, (tag, field) in enumerate(rows):
        top = y+68+i*49
        d.line((x+2, top, x+w-2, top), '#d8e0ea', 2)
        text(x+20, top+24, tag, 22, col, True, 84, 'lm')
        text(x+112, top+24, field, 25, INK, False, w-130, 'lm')


table(60, 302, 475, 'stocks', [('PK', 'variant_id   uuid'), ('LOGIC', 'shop_id   uuid'), ('LOGIC', 'product_id   uuid'),
    ('', 'listed   boolean'), ('', 'on_hand   int'), ('', 'reserved   int')], BLUE)
table(675, 240, 492, 'reservations', [('PK', 'id   uuid'), ('UK1', 'order_id   uuid'), ('FK UK1', 'variant_id   uuid'),
    ('', 'quantity   int > 0'), ('', 'status   reservation_status'), ('', 'expires_at   timestamptz'), ('', 'created_at   timestamptz')], TEAL)
table(1270, 480, 470, 'stock_movements', [('PK', 'id   uuid'), ('FK', 'variant_id   uuid'), ('', 'delta   int'),
    ('UK2', 'reason   text'), ('UK2', 'ref_id   uuid'), ('', 'created_at   timestamptz')], PURPLE)
right(535, 675, 430)
text(604, 395, '1 → n', 25, SOFT, True)
arrow((300, 676), (300, 775), (1270, 775))
text(754, 738, '1 → n    theo variant_id', 25, SOFT, True)
node(60, 840, 1110, 146, '0 ≤ reserved ≤ on_hand', 'Khả dụng = on_hand − reserved',
     'Chưa có bản ghi tồn thì số khả dụng bằng 0.', c=ORANGE)
text(1500, 300, 'Tham chiếu logic', 29, BLUE, True)
text(1500, 353, 'variant_id, product_id → Catalog', 25, INK)
text(1500, 398, 'shop_id → Shop', 25, INK)
text(1500, 908, 'UK1  ·  order_id + variant_id', 25, TEAL, True)
text(1500, 957, 'UK2  ·  reason + ref_id', 25, PURPLE, True)
finish('Các bảng hỗ trợ gồm processed_events để chống lặp và outbox_events lưu một kết quả cho mỗi orderId, SKU và bước.')

start(5, 'seller-nhap-kho', 'Người bán nhập kho', 'Mỗi lần nhập có một operationId. Khi mất phản hồi, trình duyệt gửi lại cùng mã và số lượng.')
node(70, 250, 425, 117, '1   Xác thực', 'Gateway và Inventory kiểm JWT')
node(685, 250, 430, 117, '2   Kiểm tra số lượng', 'Số nguyên từ 1 đến 1.000.000')
node(1300, 250, 430, 117, '3   Kiểm tra chủ shop', 'Catalog → Shop và đối chiếu SKU')
right(495, 685, 308)
right(1115, 1300, 308)
for x, title, note in [(282, '401 / 403', 'Thiếu phiên hoặc sai vai trò'), (900, '400', 'Số lượng không hợp lệ'),
                       (1515, '403', 'Shop chưa duyệt hoặc sai SKU')]:
    down(x, 367, 443, RED)
    node(x-205, 443, 410, 113, title, note, c=RED)
arrow((1730, 308), (1760, 308), (1760, 672), (1610, 672), c=TEAL)
node(190, 612, 1420, 120, '4   Giao dịch PostgreSQL  ·  Khoá theo operationId',
     'Tra sổ stock_movements theo reason = restock và ref_id. Không cho phép hai lần nhập cùng mã.', c=NAVY)
fork(900, 732, 772, 815, [322, 900, 1478])
node(70, 815, 504, 157, 'Mã mới', 'Tăng on_hand và ghi +quantity', 'trong cùng giao dịch', c=TEAL)
node(648, 815, 504, 157, 'Cùng mã, cùng dữ liệu', 'Trả movementId cũ', 'Tồn kho giữ nguyên', c=BLUE)
node(1226, 815, 504, 157, 'Cùng mã, khác dữ liệu', '409 · Xung đột', 'Không thay đổi sổ kho', c=RED)
finish('5   Sau thành công, web-seller đọc lại tồn thực, đang giữ và khả dụng từ Inventory. Tải lại trang vẫn thấy số đã nhập.')

start(6, 'vong-doi-giu-hang', 'Vòng đời giữ hàng', 'Mỗi lượt giữ kết thúc đúng một lần. API chốt và nhả cùng khoá bản ghi với worker hết hạn.')
node(76, 251, 540, 137, 'Yêu cầu giữ nội bộ', 'orderId + variantId + quantity', 'UPDATE nếu đủ khả dụng')
node(763, 251, 944, 137, 'active   ·   đang giữ', 'reserved tăng q  ·  on_hand giữ nguyên', 'TTL mặc định 15 phút  ·  inventory.reserved', c=TEAL)
right(616, 763, 319)
fork(1235, 388, 451, 530, [322, 900, 1478])
for x, title, a, b, c, color in [
    (70, 'committed', 'Chốt trước hạn', 'on_hand − q  ·  reserved − q', 'Ghi order_paid đúng một lần', TEAL),
    (648, 'released', 'Nhả trước hạn', 'reserved − q', 'on_hand không đổi', BLUE),
    (1226, 'expired', 'Đã tới expires_at', 'reserved − q', 'on_hand không đổi', ORANGE)]:
    node(x, 530, 504, 207, title, a, b, c, c=color)
    down(x+252, 737, 793, color)
    node(x, 793, 504, 111, 'Trạng thái cuối', 'inventory.committed' if x == 70 else 'Chốt lại → inventory.commit_rejected', c=color)
text(900, 961, 'Quá hạn thì từ chối chốt ngay cả khi worker chưa quét. Worker dùng FOR UPDATE SKIP LOCKED.', 27, RED, True)
finish('Thiếu tồn trả inventory.reserve_failed. Cùng khoá và dữ liệu trả lại kết quả cũ. Đổi số lượng khi gửi lại gây xung đột.')

start(7, 'tranh-mua-mon-cuoi', 'Hai yêu cầu cùng giữ món cuối', 'Hai orderId khác nhau, cùng một SKU. Mỗi yêu cầu giữ một sản phẩm. Ví dụ minh hoạ A lấy được khoá trước.')
node(510, 233, 780, 86, 'Ban đầu   ·   on_hand = 1, reserved = 0', c=NAVY)
fork(900, 319, 355, 392, [470, 1330])
node(113, 392, 714, 98, 'Yêu cầu A', 'Khoá dòng tồn và kiểm tra điều kiện')
node(973, 392, 714, 98, 'Yêu cầu B', 'Chờ A kết thúc giao dịch')
for x in [470,1330]:
    down(x, 490, 541)
node(113, 541, 1574, 122, 'UPDATE stocks SET reserved = reserved + 1',
     'WHERE variant_id = $1 AND listed AND on_hand − reserved >= 1', c=PURPLE)
for x in [470,1330]:
    down(x, 663, 724)
node(113, 724, 714, 135, 'A  ·  cập nhật 1 dòng', 'Tạo reservation active và ghi Outbox', 'inventory.reserved', c=TEAL)
node(973, 724, 714, 135, 'B  ·  cập nhật 0 dòng', 'Kiểm tra lại sau khi A commit. Khả dụng = 0.', 'inventory.reserve_failed', c=RED)
for x in [470,1330]:
    down(x, 859, 912)
node(113, 912, 1574, 78, 'Trước khi chốt   ·   on_hand = 1     /     reserved = 1     /     khả dụng = 0', c=NAVY)
finish('Kiểm thử độc lập bằng 20 yêu cầu đồng thời. Xem lệnh, số dòng và kết quả kiểm tra dữ liệu trong tài liệu nghiệm thu.')
