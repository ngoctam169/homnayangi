# Hôm Nay Ăn Gì? — Gợi Ý Quán Đi Date Sài Gòn

Ứng dụng web chọn lọc các quán ăn, bistro, sushi, BBQ/lẩu và tiệm bánh phù hợp **đi hẹn hò (date)** tại TP.HCM, đã chuẩn hóa sạch quận, địa chỉ, tọa độ GPS và thiết lập tự động đồng bộ dữ liệu hằng ngày qua Google Places API (New).

## Đường dẫn triển khai

- **Live URL:** [https://homnayangi-sg.vercel.app](https://homnayangi-sg.vercel.app)
- **GitHub:** [https://github.com/ngoctam169/homnayangi](https://github.com/ngoctam169/homnayangi)

## Cấu trúc mã nguồn

- `index.html`: Giao diện gọn nhẹ 2 hàng lọc theo phong cách hẹn hò (gồm cả `Vỉa hè ngon`), ngân sách, khu vực; chọn nhanh 1 quán; thực đơn tham khảo xác minh; tìm quán gần vị trí và bản đồ Leaflet.
- `data.js`: Chỉ mục 269 quán đi date phủ rộng 16 khu vực TP.HCM (gồm cả TP. Thủ Đức — xác minh thực tế 2026, loại quán đóng cửa, cập nhật địa chỉ mới, gồm đầy đủ Âu/Steak, Hàn Quốc, Nhật/Ramen/Sushi, Lẩu/Dimsum, Thái/Việt, Vỉa hè ngon và Rooftop/Cafe/Brunch).
- `details/*.json`: Dữ liệu chi tiết, thực đơn tham khảo giá thật và đánh giá tách theo 16 khu vực, tải lười khi mở chi tiết từng quán.
- `scripts/daily-places-sync.mjs`: Script tự động đối chiếu điểm đánh giá, giờ mở cửa, **tự phát hiện đổi địa chỉ & chuyển quận**, cảnh báo đóng cửa và tìm thêm quán đi date / quán ngon vỉa hè nổi bật.
- `scripts/verify-data.mjs`: Bộ kiểm thử toàn vẹn dữ liệu, đối chiếu quận/địa chỉ và các lớp bảo vệ XSS/regex.
- `.github/workflows/daily-places-sync.yml`: Cron job chạy lúc **09:00 sáng (GMT+7)** hằng ngày và tự mở/cập nhật 1 Pull Request (`auto/daily-places-sync`) để duyệt trước khi deploy Vercel.

## Kích hoạt tự động cập nhật hằng ngày

1. Tạo API Key trên Google Cloud và bật **Places API (New)**.
2. Vào **Settings → Secrets and variables → Actions → New repository secret** trên repo này, thêm:
   - **Name:** `GOOGLE_PLACES_API_KEY`
   - **Value:** API Key của bạn
3. (Tùy chọn) Vào tab **Actions → Daily Date Spots Sync → Run workflow** để chạy thử ngay. Giới hạn mặc định `20 billable calls/ngày` (~600 calls/tháng), nằm gọn trong hạn mức miễn phí 1.000 calls/tháng của Google Places API (New).
