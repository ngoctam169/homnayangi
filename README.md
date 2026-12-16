# Hôm Nay Ăn Gì? — Gợi Ý Quán Đi Date Sài Gòn

Ứng dụng web chọn lọc các quán ăn, bistro, sushi, BBQ/lẩu, quán vỉa hè ngon và cafe/rooftop phù hợp **đi hẹn hò (date)** tại TP.HCM, đã chuẩn hóa sạch quận, địa chỉ, tọa độ GPS và tự động đồng bộ + deploy mỗi ngày lúc **09:00 sáng (GMT+7)**.

## Đường dẫn triển khai

- **Live URL:** [https://homnayangi-sg.vercel.app](https://homnayangi-sg.vercel.app)
- **GitHub:** [https://github.com/ngoctam169/homnayangi](https://github.com/ngoctam169/homnayangi)

## Cấu trúc mã nguồn

- `index.html`: Giao diện gọn nhẹ 2 hàng lọc theo phong cách hẹn hò (gồm cả `Vỉa hè ngon`), ngân sách, khu vực; chọn nhanh 1 quán; thực đơn tham khảo xác minh; tìm quán gần vị trí và bản đồ Leaflet.
- `data.js`: Chỉ mục quán đi date phủ rộng 16 khu vực TP.HCM (gồm cả TP. Thủ Đức — xác minh thực tế 2026, loại quán đóng cửa, cập nhật địa chỉ mới, gồm đầy đủ Âu/Steak, Hàn Quốc, Nhật/Ramen/Sushi, Lẩu/Dimsum, Thái/Việt, Vỉa hè ngon và Rooftop/Cafe/Brunch).
- `details/*.json`: Dữ liệu chi tiết, thực đơn tham khảo giá thật và đánh giá tách theo 16 khu vực, tải lười khi mở chi tiết từng quán.
- `scripts/daily-places-sync.mjs`: Script tự động đồng bộ chế độ kép — **chạy miễn phí không cần API Key** qua OpenStreetMap (Photon + Nominatim) để kiểm tra giờ mở cửa, trạng thái đóng/đổi địa chỉ và tự tìm thêm quán mới hằng ngày; đồng thời tự nâng cấp lên **Google Places API (New)** nếu bạn thêm `GOOGLE_PLACES_API_KEY`.
- `scripts/verify-data.mjs`: Bộ kiểm thử bắt buộc về toàn vẹn dữ liệu, đối chiếu 16 khu vực/địa chỉ và lớp bảo vệ XSS/regex trước khi push.
- `.github/workflows/daily-places-sync.yml`: Cron job tự chạy lúc **09:00 sáng (GMT+7)** hằng ngày, chạy `verify-data.mjs` và tự động push thẳng lên `main` để Vercel cập nhật bản live ngay lập tức.

## Nâng cấp tùy chọn (Google Places API)

Hệ thống đã tự chạy hoàn toàn miễn phí ngay bây giờ (không cần cấu hình thêm). Nếu muốn bổ sung thêm đồng bộ số sao/lượt đánh giá trực tiếp từ Google Maps:

1. Tạo API Key trên Google Cloud và bật **Places API (New)**.
2. Vào **Settings → Secrets and variables → Actions → New repository secret**, thêm secret `GOOGLE_PLACES_API_KEY`.
3. Hệ thống tự nhận diện key và chuyển sang Google Places API (New) với giới hạn an toàn `20 calls/ngày` (~`600 calls/tháng`, nằm trong hạn mức miễn phí `1.000 calls/tháng`).
