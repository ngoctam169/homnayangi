# Hôm Nay Ăn Gì? — Gợi Ý Quán Đi Date Sài Gòn

Ứng dụng web chọn lọc các quán ăn, bistro, sushi, BBQ/lẩu và tiệm bánh phù hợp **đi hẹn hò (date)** tại TP.HCM, đã chuẩn hóa sạch quận, địa chỉ, tọa độ GPS và thiết lập tự động đồng bộ dữ liệu hằng ngày qua Google Places API (New).

## Đường dẫn triển khai

- **Live URL:** [https://homnayangi-sg.vercel.app](https://homnayangi-sg.vercel.app)
- **GitHub:** [https://github.com/ngoctam169/homnayangi](https://github.com/ngoctam169/homnayangi)

## Cấu trúc mã nguồn

- `index.html`: Giao diện gọn nhẹ 2 hàng lọc theo phong cách hẹn hò, ngân sách, khu vực; chọn nhanh 1 quán; tìm quán gần vị trí và bản đồ Leaflet.
- `data.js`: Chỉ mục 74 quán đi date đã xác minh địa chỉ, quận, tọa độ và mức giá thực tế (~94 KB).
- `details/*.json`: Dữ liệu chi tiết và đánh giá thực tế tách theo quận, tải lười khi mở chi tiết từng quán.
- `scripts/daily-places-sync.mjs`: Script tự động đối chiếu điểm đánh giá, giờ mở cửa, trạng thái đóng cửa, đánh giá mới và tìm thêm quán đi date nổi bật theo quận xoay vòng.
- `scripts/verify-data.mjs`: Bộ kiểm thử toàn vẹn dữ liệu, đối chiếu quận/địa chỉ và các lớp bảo vệ XSS/regex.
- `.github/workflows/daily-places-sync.yml`: Cron job chạy lúc **09:00 sáng (GMT+7)** hằng ngày và tự mở/cập nhật 1 Pull Request (`auto/daily-places-sync`) để duyệt trước khi deploy Vercel.

## Kích hoạt tự động cập nhật hằng ngày

1. Tạo API Key trên Google Cloud và bật **Places API (New)**.
2. Vào **Settings → Secrets and variables → Actions → New repository secret** trên repo này, thêm:
   - **Name:** `GOOGLE_PLACES_API_KEY`
   - **Value:** API Key của bạn
3. (Tùy chọn) Vào tab **Actions → Daily Date Spots Sync → Run workflow** để chạy thử ngay. Giới hạn mặc định `20 billable calls/ngày` (~600 calls/tháng), nằm gọn trong hạn mức miễn phí 1.000 calls/tháng của Google Places API (New).
