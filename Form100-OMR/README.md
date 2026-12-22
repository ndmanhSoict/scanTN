# Form100 OMR

Ứng dụng web tĩnh để đọc và chấm mẫu `Form100_VI_6SBD_NOLABEL.pdf`:

- Đọc 6 chữ số SBD, mã đề 3 chữ số và 100 câu A–D.
- Căn chỉnh ảnh theo bốn dấu đen ngoài cùng, có hỗ trợ ảnh chụp nghiêng.
- Tạo nhiều bộ đáp án theo mã đề, đặt tổng điểm và tính điểm theo số câu đúng.
- Quét nhiều ảnh hoặc chụp bằng camera.
- Lưu dữ liệu trên trình duyệt; nhập danh sách học sinh CSV và xuất điểm/danh sách CSV.

Không có máy chủ xử lý ảnh và không tải ảnh lên Internet. Web app được đóng gói với các file tĩnh, không dùng thư viện CDN.

## Chạy ứng dụng

Yêu cầu Python 3 hoặc một static web server khác:

```powershell
cd Form100-OMR
python -m http.server 8000
```

Mở `http://localhost:8000`. Hãy dùng địa chỉ `localhost` hoặc HTTPS để trình duyệt nạp các module và cấp quyền camera.

## Cách sử dụng

1. Mở tab **Đáp án & học sinh**, nhập mã đề 3 chữ số và đáp án. Có thể chọn từng ô hoặc dán chuỗi gồm 100 chữ A–D.
2. Thêm học sinh theo SBD, hoặc nhập CSV có tiêu đề `sbd,name,class`.
3. Mở tab **Quét & chấm**, chọn ảnh hoặc bật camera. Với nhiều ảnh, chọn chúng trong cùng một lần.
4. Kiểm tra SBD, mã đề, điểm và cảnh báo; xuất kết quả CSV.

Mặc định mỗi câu có điểm bằng nhau. Điểm = số câu đúng / số câu có đáp án × tổng điểm đã đặt cho mã đề. Câu bỏ trống hoặc tô nhiều ô không được tính đúng.

Chạy kiểm thử thuật toán bằng `npm test` (không cần cài package).

## Hiệu chỉnh và giới hạn

Tọa độ ô được trích từ hình học vector của PDF mẫu và chuẩn hóa về hệ tọa độ 1057 × 1600 pixel theo bốn dấu góc. Ảnh chụp được biến đổi phối cảnh về hệ tọa độ đó trước khi đọc. Ngưỡng nhận nét tô có thể điều chỉnh trong giao diện.

Đây là bản MVP; cần kiểm chứng bằng ảnh phiếu đã tô trên máy in, camera và điều kiện ánh sáng thực tế trước khi dùng chấm chính thức. Nếu phiếu bị cắt mất dấu đen ngoài, mờ, lóa hoặc tô quá nhẹ, ứng dụng sẽ báo lỗi hoặc có thể đọc thiếu.
