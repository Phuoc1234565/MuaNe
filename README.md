# MuaNè · GĐ1

Monorepo TypeScript chạy local với Node.js 24, pnpm 10.32.1, Turborepo và Docker Desktop (Linux containers). Chạy các lệnh PowerShell dưới đây từ thư mục gốc.

## Khởi động lần đầu

Nếu máy đã có pnpm trên PATH, bỏ qua bước tạo shim. Với Node.js 24 có Corepack, các lệnh sau chỉ thêm pnpm vào PATH của phiên PowerShell hiện tại.

```powershell
$shim = Join-Path $env:TEMP 'muane-corepack'
New-Item -ItemType Directory -Force -Path $shim | Out-Null
corepack.cmd enable --install-directory "$shim" pnpm
$env:Path = "$shim;$env:Path"
pnpm.cmd --version
pnpm.cmd install --frozen-lockfile
node scripts/setup.mjs
pnpm.cmd infra config -q
pnpm.cmd infra up -d --wait --wait-timeout 360
pnpm.cmd infra ps
pnpm.cmd build
pnpm.cmd migrate
pnpm.cmd start
```

`setup.mjs` tạo khóa RSA và các mật khẩu ngẫu nhiên dựa trên `.env.example`, từ chối ghi đè `.env`. Chỉ chạy một lần. PostgreSQL giữ dữ liệu trên volume và chỉ chạy SQL khởi tạo khi volume còn trống. Giữ nguyên mật khẩu khi dùng lại volume. Nếu cổng bận, đổi cổng trong `.env` trước khi chạy Compose. Các lần sau chỉ cần khởi động hạ tầng, build, migrate và start.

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

Dừng hai service bằng Ctrl+C ở terminal chạy `start`. Dùng `pnpm.cmd infra down` để dừng hạ tầng, giữ volume PostgreSQL.

## Kiểm tra

```powershell
pnpm.cmd lint
pnpm.cmd typecheck
pnpm.cmd test
pnpm.cmd build
pnpm.cmd migrate
pnpm.cmd smoke
```

Smoke cần Compose đang chạy và DB đã migrate. Dừng `pnpm.cmd start` trước vì smoke tự mở rồi đóng hai service. Mỗi lần chạy tạo một buyer mới trong DB local. Smoke kiểm tra đăng ký, quyền, đăng nhập, JWT, cookie, refresh đồng thời và từ chối token cũ. Dùng `pnpm.cmd smoke --rate-limit` khi chưa đăng nhập trong 60 giây để kiểm tra thêm HTTP 429. Lệnh này sử dụng hết hạn mức của IP trong cửa sổ hiện tại.

## Kiến trúc và giới hạn local

- `services/gateway` (3000) là điểm vào của client. Gateway kiểm tra JWT RS256 bằng khóa công khai, giới hạn 10 yêu cầu đăng nhập/IP/60 giây qua Redis và chuyển yêu cầu xác thực qua REST nội bộ. `GET /me` cần JWT, `GET /admin` cần vai trò admin.
- `services/identity-service` (3001) chỉ lắng nghe loopback. Các route xác thực yêu cầu khóa nội bộ. Đăng ký chỉ nhận email, fullName và password (ít nhất 8 ký tự, tối đa 72 byte với bcrypt). Tài khoản mới luôn là buyer. JWT có hạn 10 phút. Cookie refresh HttpOnly, SameSite=Strict có hạn 7 ngày và chỉ gửi tới `/auth/refresh`. DB lưu SHA-256 của token ngẫu nhiên. Mỗi lần đổi token thu hồi bản cũ trong cùng giao dịch.
- `scripts/start.mjs` giới hạn biến môi trường chuyển cho từng service. Gateway không nhận khóa riêng hay mật khẩu DB. Identity dùng `identity_user` trên `identity_db`. Script migration lần lượt áp dụng các tệp SQL chưa chạy trong `services/identity-service/migrations`. Khi bổ sung DB mới, thu hồi CONNECT của PUBLIC và cấp riêng cho role sở hữu.
- `packages/contracts` chứa DTO Zod và kiểu dữ liệu. `packages/nest-common` cung cấp guard, log theo request ID và các endpoint kiểm tra. `/health` kiểm tra tiến trình. `/ready` trả 503 khi thiếu phụ thuộc. Gateway kiểm tra Redis và readiness của identity. Identity kiểm tra bảng PostgreSQL và kết nối AMQP đã xác thực.
- Cấu hình HTTP và `COOKIE_SECURE=false` chỉ dành cho loopback local. Khi triển khai cần HTTPS, cookie Secure, mạng nội bộ riêng và quản lý khóa ngoài repo. Không đưa `.env` vào Git.
