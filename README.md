# DRL Helper - Tự động chấm Điểm rèn luyện HUTECH

Chrome Extension (Manifest V3) hỗ trợ tự động chấm Điểm rèn luyện (ĐRL) trên hệ thống HUTECH. Tiện ích chạy cục bộ ngay trong trình duyệt, không dùng thư viện ngoài và không gửi dữ liệu lên máy chủ.

## Cài đặt (Load unpacked)

1. Giải nén thư mục dự án ra một vị trí cố định. Không xóa thư mục này sau khi cài.
2. Mở `chrome://extensions/` và bật `Developer mode`.
3. Bấm `Load unpacked` rồi chọn thư mục vừa giải nén.
4. Mở trang ĐRL HUTECH và nhấn `F5` để tải lại trang.

## Cách sử dụng

- Nhấn `Alt + D` để mở hoặc ẩn bảng điều khiển.
- Chọn `Cột đích`:
  - `SV`: xử lý bảng điểm/danh sách sinh viên và tối ưu các môn được tick theo `Điểm mục tiêu`.
  - `Lớp`: xử lý danh sách lớp và phiếu chi tiết lớp.
  - `Khoa`: xử lý bảng Khoa; chỉ tick cột Khoa cho dòng có minh chứng, hỗ trợ `Xuất CSV` (UTF-8 có BOM) và `Xóa danh sách` minh chứng đã lưu.
- `Điểm mục tiêu`: tổng điểm mong muốn khi chấm tự động (không áp dụng cho chế độ Khoa).
- `Auto tick`: bắt đầu xử lý theo cột đích đã chọn.
- `Dừng`: dừng phiên đang chạy.
- `Tự động lưu và quay lại sau khi tick`: tự bấm lưu và quay lại danh sách sau khi xử lý xong phiếu.

## Lưu ý vận hành và dữ liệu

- Dữ liệu cấu hình và kết quả được lưu trong `localStorage` / `sessionStorage` của trình duyệt, riêng trên từng máy và từng hồ sơ Chrome. Gửi mã nguồn cho người khác sẽ không kèm dữ liệu này.
- Với danh sách lớn (khoảng 100-200 SV), nên đóng DevTools (`F12`) và thỉnh thoảng nhấn `F5` để giải phóng bộ nhớ trang web.
- Khi có bản cập nhật: chép đè các file mới vào thư mục tiện ích cũ, sau đó bấm `Reload` tại `chrome://extensions/`.

## Cấu trúc mã nguồn

Tiện ích gồm 4 module JavaScript được nạp theo thứ tự trong `manifest.json`:

- `manifest.json`: khai báo tiện ích Manifest V3 và thứ tự nạp script.
- `storage.js`: hằng số, state dùng chung `DRLHelper.state`, helper DOM/text và toàn bộ truy cập `localStorage` / `sessionStorage`.
- `sv-mode.js`: xử lý bảng SV/Lớp, đọc bảng và thuật toán tối ưu điểm.
- `faculty-mode.js`: xử lý bảng Khoa, nhận diện minh chứng, áp dụng quy tắc tick và xuất CSV.
- `content.js`: giao diện Shadow DOM, kéo thả bảng điều khiển, phím tắt `Alt + D` và điều phối batch.
