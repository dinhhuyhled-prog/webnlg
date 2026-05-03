# Huy Test Home

Website tĩnh kèm backend Node.js nhỏ để nhận form liên hệ và lưu lead.

## Chạy local

```powershell
& 'C:\Program Files\nodejs\npm.cmd' start
```

Mở trình duyệt tại:

```text
http://localhost:3000
```

Trang đăng nhập admin:

```text
http://localhost:3000/admin-login.html
```

Tài khoản admin mặc định:

```text
admin / admin123
```

Đăng nhập admin được xử lý bởi backend qua cookie `HttpOnly`. Trình duyệt không đọc được token đăng nhập bằng JavaScript.

Trang quản lý tài khoản admin là đường dẫn ẩn, không đặt trong menu public:

```text
http://localhost:3000/admin-users.html
```

## Đổi mật khẩu admin

Trên Windows PowerShell:

```powershell
$env:ADMIN_PASSWORD='mat-khau-moi'; & 'C:\Program Files\nodejs\npm.cmd' start
```

Lead được lưu tại:

```text
data/leads.json
```
