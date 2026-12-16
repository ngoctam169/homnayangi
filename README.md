# Hôm Nay Ăn Gì? — Gợi Ý Quán Đi Date Sài Gòn

Ứng dụng web chọn lọc các quán ăn, bistro, sushi, BBQ/lẩu, quán vỉa hè ngon và cafe/rooftop phù hợp **đi hẹn hò (date)** tại TP.HCM, đã chuẩn hóa sạch quận, địa chỉ, tọa độ GPS và tự động đồng bộ + deploy mỗi ngày lúc **09:00 sáng (GMT+7)**.

## Đường dẫn triển khai

- **Live URL:** [https://homnayangi-sg.vercel.app](https://homnayangi-sg.vercel.app)
- **GitHub:** [https://github.com/ngoctam169/homnayangi](https://github.com/ngoctam169/homnayangi)

## Cấu trúc mã nguồn

- `index.html`: Giao diện gọn nhẹ 2 hàng lọc theo phong cách hẹn hò (gồm cả `Vỉa hè ngon`), ngân sách, khu vực; chọn nhanh 1 quán; thực đơn tham khảo xác minh; tìm quán gần vị trí và bản đồ Leaflet.
- `data.js`: Chỉ mục 420+ quán ăn & hẹn hò phủ rộng 18 khu vực TP.HCM (xác minh thực tế 2026, đủ mọi nhóm: Âu/Steak/Pasta/Pizza/Burger, Hàn Quốc, Nhật Bản, Lẩu, Nướng vỉa hè/ngói/chill, Hủ tiếu/Phở/Bún các loại/Mì Quảng/Bánh canh, Cơm tấm/Cơm gà, Bánh cuốn/Bánh ướt/Bánh xèo/Bánh mì/Ăn vặt, Ốc/Hải sản, Dimsum/Sủi cảo, Thái/Ấn, Chay, Chè/Kem bơ/Tàu hũ, Cafe/Rooftop/Hidden Bar).
- `details/*.json`: Dữ liệu chi tiết, thực đơn tham khảo giá thật và đánh giá tách theo 18 khu vực, tải lười khi mở chi tiết từng quán.
- `scripts/daily-places-sync.mjs`: Script tự động đồng bộ chế độ kép — **chạy miễn phí không cần API Key** qua OpenStreetMap (Photon + Nominatim có dự phòng tự động) kiểm tra `20 quán/ngày` và tự bổ sung tối đa `8 quán mới/ngày` xoay vòng 19 khu vực × 34 nhóm món; đồng thời tự nâng cấp lên **Google Places API (New)** nếu bạn thêm `GOOGLE_PLACES_API_KEY`.
- `scripts/verify-data.mjs`: Bộ kiểm thử bắt buộc về toàn vẹn dữ liệu, đối chiếu 16 khu vực/địa chỉ và lớp bảo vệ XSS/regex trước khi push.
- `.github/workflows/daily-places-sync.yml`: Cron job tự chạy lúc **09:00 sáng (GMT+7)** hằng ngày, chạy `verify-data.mjs` và tự động push thẳng lên `main` để Vercel cập nhật bản live ngay lập tức.

## Nâng cấp tùy chọn (Google Places API)

Hệ thống đã tự chạy hoàn toàn miễn phí ngay bây giờ (không cần cấu hình thêm). Nếu muốn bổ sung thêm đồng bộ số sao/lượt đánh giá trực tiếp từ Google Maps:

1. Tạo API Key trên Google Cloud và bật **Places API (New)**.
2. Vào **Settings → Secrets and variables → Actions → New repository secret**, thêm secret `GOOGLE_PLACES_API_KEY`.
3. Hệ thống tự nhận diện key và chuyển sang Google Places API (New) với giới hạn an toàn `20 calls/ngày` (~`600 calls/tháng`, nằm trong hạn mức miễn phí `1.000 calls/tháng`).
