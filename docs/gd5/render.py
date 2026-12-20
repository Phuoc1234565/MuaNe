"""Render the eight technical diagrams directly to PNG with Pillow and Segoe UI."""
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
    path = OUT / f'gd5-{number:02}-{slug}.png'
    im = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W, 10), fill='#ff6319')
    text(73, 60, 'MuaNè    /    GIAI ĐOẠN 5', 25, ORANGE, True, anchor='lm')
    text(1725, 60, f'{number:02}   /   08', 26, SOFT, True, anchor='rm')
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



start(1, 'kien-truc-order-payment', 'Đặt hàng và thanh toán trong MuaNè',
      'Gateway xác thực tài khoản. IPN đi riêng qua Payment để kiểm tra chữ ký và tham chiếu giao dịch.')
node(80,241,480,104,'Người mua · 3200','Giỏ → xác nhận → đơn mua')
node(660,241,480,104,'Người bán · 3100','Đơn theo shop · thu COD')
node(1240,241,480,104,'VNPAY / MoMo · Sandbox','IPN có chữ ký · Return chỉ đọc',c=ORANGE)
for x in [320,900,1480]: down(x,345,400)
node(80,400,1640,95,'Gateway · 3000','JWT / vai trò  ·  x-internal-key cho API nội bộ  ·  IPN công khai không nhận lệnh của buyer',c=NAVY)
for x in [265,685,1525]: down(x,495,565)
text(1105,530,'Kho · API nội bộ',22,TEAL,True)
for i,(name,subtitle,db,col) in enumerate([
    ('Cart / Catalog','Giá và shop còn bán','Redis · catalog_db',BLUE),
    ('Order · 3007','Điều phối checkout','order_db',TEAL),
    ('Inventory · 3006','Giữ và chốt theo nhóm','inventory_db',TEAL),
    ('Payment · 3008','Lần thu và hoàn tiền','payment_db',PURPLE)]):
    node(80+i*420,565,370,154,name,subtitle,db,c=col)
arrow((500,642),(450,642))
right(870,920,642,TEAL)
arrow((685,719),(685,762),(1525,762),(1525,719),c=TEAL,dashed=True)
node(80,824,370,145,'Identity / Shop','Địa chỉ · chủ shop','identity_db · shop_db',c=BLUE)
arrow((540,719),(540,757),(265,757),(265,824))
node(500,824,1210,145,'Outbox  ↔  RabbitMQ  ↔  processed_events',
     'order.created  ·  order.stock_commit_requested  ·  payment.requested',
     'inventory.*  ·  payment.*  /  lưu dấu xử lý, thử lại và hàng đợi lỗi',c=PURPLE)
for x in [685,1105,1525]:
    down(x-75,719,824,PURPLE)
    arrow((x+75,824),(x+75,719),c=PURPLE)
finish('Order gọi API nội bộ để đối soát kho và thanh toán. Mũi tên tím biểu thị sự kiện. IPN kiểm thử được mô phỏng.')

start(2,'checkout-nhieu-shop','Một lần đặt, hai đơn shop',
      'Ví dụ demo dùng VND nguyên. Server đọc lại giá Catalog và các dòng trong giỏ của tài khoản đang đăng nhập.')
node(270,240,1260,126,'Checkout · 288.000đ','Giá trị hàng 248.000đ + giao hàng 40.000đ − giảm giá 0đ',
     'Chụp địa chỉ và nội dung xác nhận · duy nhất theo buyer và Idempotency-Key',c=NAVY)
fork(900,366,409,455,[462,1338])
for x,shop,item,cost,total in [(75,'01   Mộc Studio','Đà Lạt · A3 × 1','149.000','169.000'),
                               (951,'02   Nhà Mây','Đà Nẵng · A4 × 1','99.000','119.000')]:
    node(x,455,774,174,shop,item+'   /   lưu tên, ảnh, SKU và đơn giá',
         cost+'đ + 20.000đ phí giao − 0đ', 'Thực trả  '+total+'đ',c=TEAL)
    down(x+387,629,692)
    node(x,692,774,100,'COD · thu '+total+'đ','Chỉ ghi đã thu khi seller xác nhận riêng',c=BLUE)
    arrow((x+730,629),(x+730,660),(x+791,660),(x+791,821),(x+387,821),(x+387,856),c=PURPLE,dashed=True)
node(75,856,1650,120,'Phương án online · 1 intent × 288.000đ',
     'Hai phần bằng đúng số đã thu. Hủy riêng Mộc Studio sau chốt kho → yêu cầu hoàn 169.000đ.',c=PURPLE)
finish('COD và online là hai lựa chọn loại trừ nhau. Không áp voucher hay miễn phí vận chuyển trong GĐ5.')

start(3,'erd-order-payment','Cấu trúc dữ liệu Order và Payment',
      'PK là khóa chính, FK là khóa ngoại nội bộ, UK là ràng buộc duy nhất. Mũi tên nét đứt chỉ tham chiếu logic.')
for x,t,col in [(70,'order_db',BLUE),(958,'payment_db',PURPLE)]:
    rect(x,230,772,761,col,True)
    text(x+386,264,t,30,col,True)
for x,t,rows,col in [
 (100,'checkouts',('PK id · UK (user_id, idempotency_key)','total_amount · address_snapshot · expires_at'),BLUE),
 (988,'payment_intents',('PK id · UK checkout_id · amount_vnd','allocations · status · expires_at'),PURPLE)]:
    node(x,306,712,132,t,*rows,c=col)
    down(x+356,438,503,col)
    text(x+418,468,'1 → N',22,col,True)
node(100,503,712,130,'orders','PK id · FK checkout_id · UK (checkout_id, shop_id)',
     'total · status · cod_collection_status',c=BLUE)
node(988,503,712,130,'payment_attempts','PK id · FK intent_id · UK (intent_id, request_key)',
     'UK (provider, merchant_ref) · accepted_at',c=PURPLE)
fork(456,633,697,755,[270,642])
node(100,755,339,180,'order_items','PK id · FK order_id','unit_price · quantity','variant_id · sku · image_url',c=BLUE)
node(472,755,340,180,'order_status_history','PK id · FK order_id','from_status → to_status','note · created_at',c=BLUE)
down(1344,633,695,PURPLE)
node(988,695,712,122,'payment_refunds','PK id · FK attempt_id · UK request_key','shop_order_id · amount_vnd · status',c=PURPLE)
node(988,852,712,110,'payment_webhook_logs','PK id · UK (provider, event_key) khi signature_ok',c=SOFT)
arrow((812,374),(988,374),c=ORANGE,dashed=True)
arrow((812,570),(899,570),(899,757),(988,757),c=ORANGE,dashed=True)
finish('Hai DB đều có outbox_events và processed_events. Mỗi intent tối đa một lần mở và một lần được chấp nhận.')

def box(col,row,title,a='',b='',c=BLUE):
    node(74+col*570,242+row*273,510,174,title,*[v for v in (a,b) if v],c=c)


def across(row,col=0,c=SOFT):
    right(584+570*col,644+570*col,329+273*row,c)


def below(col,row=0,c=SOFT):
    down(329+570*col,416+273*row,515+273*row,c)


start(4,'saga-giu-va-chot-kho','Giữ và chốt kho theo nhóm nguyên tử',
      'Order lưu tiến độ và lệnh Outbox trước khi chờ. Inventory khóa theo thứ tự variantId để tránh tranh chấp.')
box(0,0,'order.created','Checkout và đơn con','cùng giao dịch với Outbox')
box(1,0,'Inventory · reserve','Một nhóm cho cả lượt đặt','Kiểm tra listed và khả dụng')
box(2,0,'Thiếu một SKU','Rollback cả nhóm · hủy đơn','Không tạo lần thu',RED)
across(0); across(0,1,RED); below(1,0,TEAL)
box(0,1,'Hủy hoặc hết hạn','Chỉ nhả phần active','Không trừ tồn thực',ORANGE)
box(1,1,'Đã giữ đủ','Dọn đúng dòng trong giỏ','Giữ nguyên hạn đã cấp',TEAL)
box(2,1,'Yêu cầu chốt','COD khi bàn giao từng shop','Online khi thu được chấp nhận',PURPLE)
arrow((644,602),(584,602),c=ORANGE); across(1,1); below(2,1)
box(2,2,'Đọc lại kết quả kho','Chờ nếu còn đang chốt','Khóa thao tác hủy khi chưa rõ',PURPLE)
box(1,2,'Đã chốt toàn nhóm','COD → đang giao','Online → đã thanh toán',TEAL)
box(0,2,'Chốt bị từ chối','Nhả phần còn active','Đã thu thì tạo yêu cầu hoàn',RED)
arrow((1214,875),(1154,875),c=TEAL)
arrow((1469,962),(1469,990),(329,990),(329,962),c=RED)
finish('Mất phản hồi → worker đọc lại kho. Sau chốt, chỉ bù bằng order_return một lần cho mỗi reservation.')

start(5,'cod-ban-giao-va-thu-tien','COD tách giao hàng và thu tiền',
      'Thao tác trên kênh người bán chỉ áp dụng cho shop được duyệt thuộc tài khoản đó. Demo mô phỏng việc giao và thu.')
box(0,0,'Đặt hàng thành công','Đã giữ kho','Chưa thu tiền',BLUE)
box(1,0,'Seller bàn giao','Ghi lệnh chốt kho','Chưa thu tiền',PURPLE)
box(2,0,'Kho xác nhận chốt','Đang giao','Chưa thu tiền',TEAL)
across(0);across(0,1);below(0,0,ORANGE);below(2,0,TEAL)
box(0,1,'Hủy trước bàn giao','Active → released / expired','Không có khoản thu',ORANGE)
box(1,1,'Xác nhận thu COD','Theo đơn shop · không lặp','Ghi lịch sử và Outbox',TEAL)
box(2,1,'Kết quả giao','Seller chọn theo thực tế','Từng kiện độc lập',BLUE)
arrow((1214,602),(1154,602),c=TEAL);below(2,1,RED)
box(0,2,'Hàng đã về kho','Seller xác nhận hàng về','Nhập bù đúng một lần',TEAL)
box(1,2,'Đã thu COD','completed · collected','order.cod_collected',TEAL)
box(2,2,'Giao thất bại','delivery_failed · failed','Chưa tăng tồn',RED)
below(1,1,TEAL)
arrow((1469,962),(1469,992),(329,992),(329,962),c=ORANGE)
finish('Đã bàn giao không đồng nghĩa đã thu tiền. Người mua không có quyền ghi nhận thu COD.')

start(6,'online-ipn-va-doi-cong','Thanh toán online và điều kiện đổi cổng',
      'Sandbox VNPAY và MoMo dùng chung một intent. Bộ kiểm thử nội bộ gửi IPN đã ký bằng khóa mô phỏng.')
box(0,0,'Đã giữ đủ hàng','payment.requested','Tổng checkout cố định')
box(1,0,'Tạo link Sandbox','Ref mới cho từng lần thử','Một lần đang mở',PURPLE)
box(2,0,'Return URL','Đưa về trang đơn mua','Chỉ đọc trạng thái backend',SOFT)
across(0);across(0,1);below(1)
box(0,1,'Chưa rõ kết quả','Chỉ truy vấn giao dịch cũ','Không cấp thêm link',ORANGE)
box(1,1,'IPN / truy vấn','Chữ ký IPN · đối tác · ref','VND · số tiền · mã giao dịch',BLUE)
box(2,1,'Thu được chấp nhận','Còn hạn và kho còn giữ','Chốt đủ mới ghi paid',TEAL)
arrow((644,602),(584,602),c=ORANGE);across(1,1,TEAL);below(1,1,RED)
box(0,2,'Giữ nguyên snapshot','Mã đơn · hạn giữ','Không tạo checkout khác',SOFT)
box(1,2,'Đã thất bại cuối cùng','Kiểm tra giữ hàng lần nữa','Khóa thử lại riêng',RED)
box(2,2,'Thử cùng hoặc đổi cổng','VNPAY → MoMo','Tạo attempt và ref khác',PURPLE)
across(2,1,PURPLE);arrow((644,875),(584,875),c=SOFT,dashed=True)
finish('Thông báo sai chữ ký, sai tham chiếu hoặc sai số tiền không chiếm khóa của IPN hợp lệ.')

start(7,'trang-thai-don-va-lan-thu','Trạng thái đơn và trạng thái từng lần thu',
      'Luồng chính của đơn online đi qua paid. Đơn COD chuyển từ stock_reserved sang shipping khi kho xác nhận chốt.')
text(75,255,'ORDER    /    theo shop',26,BLUE,True,anchor='lm')
text(75,635,'PAYMENT ATTEMPT    /    theo mã tham chiếu',26,PURPLE,True,anchor='lm')
for y,items,col in [(296,[('pending','Đang giữ'),('stock_reserved','Đủ hàng'),('awaiting_payment','Chờ cổng'),
                         ('paid','Đã thu và chốt'),('shipping','Đã bàn giao')],BLUE),
                    (687,[('created','Tạo lần thử'),('pending','Chờ kết quả'),('unknown','Cần truy vấn'),
                          ('succeeded','Cổng báo thu'),('accepted_at','Nếu được chấp nhận')],PURPLE)]:
    for i,(a,b) in enumerate(items):
        x=70+i*339
        node(x,y,299,112,a,b,c=col)
        if y==687 and i==3:
            arrow((x+299,y+56),(x+339,y+56),c=TEAL,dashed=True)
        elif i<4: right(x+299,x+339,y+56,col)
node(70,478,415,104,'cancelled','Hủy trước giao / hết hạn giữ',c=RED)
node(530,478,280,104,'returned','Hàng đã về kho',c=TEAL)
node(865,478,395,104,'delivery_failed','Giao thất bại, chưa nhập kho',c=ORANGE)
node(1310,478,415,104,'completed','Đã giao và đã thu tiền',c=TEAL)
arrow((557,408),(557,444),(275,444),(275,478),c=RED)
arrow((1525,408),(1525,444),(1062,444),(1062,478),c=ORANGE)
arrow((865,530),(810,530),c=TEAL)
down(1600,408,478,TEAL)
node(70,868,636,108,'failed / expired','Chỉ thử lại khi thất bại cuối và giữ đủ hàng',c=RED)
node(790,868,935,108,'Điều kiện paid','accepted_at có giá trị + Inventory xác nhận chốt cả nhóm',c=TEAL)
down(558,799,868,RED);down(1575,799,868,TEAL)
finish('IPN có thể chuyển pending thẳng sang succeeded. Thu muộn hoặc trùng sẽ được đối soát và hoàn, không ghi accepted_at.')

start(8,'doi-soat-va-hoan-tien','Đối soát theo khoản thực thu',
      'Khóa intent và lần thu trước khi phân bổ. Mỗi cặp attempt và đơn shop có một mã yêu cầu hoàn.')
box(0,0,'Một shop hủy sau thu','Hoàn đúng phần đã chụp','Giữ nguyên đơn shop khác',BLUE)
box(1,0,'Thu sau hủy / hết hạn','Không mở lại checkout','Không chốt kho lần nữa',ORANGE)
box(2,0,'Thu trùng','Gắn đúng lần thu thừa','Chỉ một lần được chấp nhận',RED)
for i in range(3): below(i)
box(0,1,'Phần của shop','Tối đa tổng thực trả','theo đơn shop này',BLUE)
box(1,1,'Đúng attempt','Tổng đang chờ và đã hoàn','≤ số thực thu của lần đó',PURPLE)
box(2,1,'Tách theo từng đơn','Tạo từng phần của khoản thu','Khóa trùng theo cặp ID',PURPLE)
across(1);arrow((1214,602),(1154,602));below(1,1)
box(0,2,'failed / chưa rõ','Không gửi lại khi chưa rõ','Đối soát trước',ORANGE)
box(1,2,'requested → pending','Ghi trước khi gọi adapter','Timeout giữ pending',PURPLE)
box(2,2,'succeeded','Chỉ sau xác nhận','Mới hiện “Đã hoàn tiền”',TEAL)
arrow((644,875),(584,875),c=ORANGE);across(2,1,TEAL)
finish('Mô phỏng xác nhận hoàn sau hai nhịp xử lý. Sandbox thật còn chờ cấu hình và kiểm chứng IPN.')
