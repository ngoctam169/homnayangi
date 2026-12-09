# 🍜 Hôm Nay Ăn Gì? — Bản Đồ & Đánh Giá Quán Ngon Sài Gòn

Ứng dụng gợi ý, lọc đa chiều và bản đồ trực quan **502 quán ăn thực tế** tại **Bình Thạnh, Phú Nhuận, Gò Vấp, Quận 6, Bình Tân, Tân Phú & Phụ Cận**, đi kèm thực đơn tham khảo, đánh giá khen/chê minh bạch và tìm quán gần vị trí hiện tại.

## 🌐 Đường dẫn triển khai trên Vercel

- **Live URL:** [https://homnayangi-sg.vercel.app](https://homnayangi-sg.vercel.app)
- **Kho mã nguồn GitHub:** [https://github.com/ngoctam169/homnayangi](https://github.com/ngoctam169/homnayangi)

## 📁 Cấu trúc mã nguồn

- `index.html`: Giao diện, bộ lọc đa chiều, vòng quay chọn món ngẫu nhiên, tìm kiếm gần vị trí và bản đồ Leaflet tương tác.
- `data.js`: Chỉ mục gọn nhẹ 502 quán ăn phục vụ hiển thị danh sách, tìm kiếm và bản đồ nhanh ngay khi mở trang.
- `details/*.json`: Dữ liệu chi tiết thực đơn, đánh giá và điểm nổi bật tách theo quận, tự động tải lười (lazy-load) khi mở chi tiết từng quán.
- `vercel.json`: Cấu hình triển khai tĩnh, cache và security headers trên Vercel.
