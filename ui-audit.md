# Audit giao diện Curi0 — 20/09/2026

## Phạm vi

Luồng giáo viên với lớp `DEMO · Lớp 6A – Toán`: Tổng quan lớp, Đề kiểm tra, Học sinh, Cài đặt lớp và Kết quả của `Kiểm tra Chương 2`. Đã kiểm tra lại dashboard ở màn hình điện thoại 390 × 844.

## Mục tiêu người dùng

Giáo viên cần nhìn nhanh tình hình cả lớp, tìm một học sinh hoặc bài kiểm tra, rồi xác định chủ đề/câu hỏi cần dạy lại.

## Điểm tốt

- Điều hướng theo bốn phần rõ ràng; lớp đang mở, mã tham gia lớp và nút tạo đề đều dễ tìm.
- Dashboard đưa được chuỗi thông tin hợp lý: trạng thái làm bài, tỷ lệ hoàn thành, điểm trung bình, phân bố điểm, độ chính xác theo chủ đề và câu cần dạy lại.
- Trạng thái `Đã nộp`, `Đang làm`, `Hết lượt`, `Chưa bắt đầu` được hiển thị bằng chữ, không chỉ dựa vào màu.
- Các trường nhập có nhãn trong cây truy cập; danh sách học sinh và bài làm có thể chọn bằng bàn phím.

## Rủi ro cần xử lý

### P1 — Hồ sơ học sinh chưa thực hiện nhiệm vụ mà nhãn hứa hẹn

Tại **Học sinh**, bấm `Xem hồ sơ` chỉ hiện tên học sinh và câu yêu cầu giáo viên mở lại `Kết quả` của đề. Giáo viên không thể xem điểm, trạng thái làm bài hay chủ đề yếu của một em ngay tại nơi họ vừa chọn em đó.

**Khuyến nghị:** dùng cùng dữ liệu dashboard đã có để hiển thị một thẻ hồ sơ gọn: trạng thái, điểm của đề được chọn gần nhất, 1–2 chủ đề cần ôn, và liên kết `Xem bài làm`.

### P1 — Câu chữ dữ liệu demo mâu thuẫn

Tên lớp có tiền tố `DEMO`, nhưng mô tả chung ghi “bài nộp thực tế” và dashboard ghi “Số liệu được tính từ bài nộp thật”. Điều này dễ khiến người xem hiểu dữ liệu mẫu là dữ liệu học sinh thật.

**Khuyến nghị:** khi lớp có tiền tố/thuộc tính demo, dùng một badge `Dữ liệu mẫu` và đổi các câu trên thành “Dữ liệu demo mô phỏng bài nộp”.

### P2 — Trạng thái điều hướng không khớp khi xem kết quả

Sau khi chọn `Kết quả` ở phần Đề kiểm tra, nội dung trang là dashboard kết quả nhưng sidebar vẫn tô sáng `Học sinh`. Người dùng mất dấu đang ở đâu.

**Khuyến nghị:** giữ mục `Đề kiểm tra` ở trạng thái đang chọn, hoặc bổ sung breadcrumb `Đề kiểm tra / Kiểm tra Chương 2 / Kết quả`.

### P2 — KPI trên điện thoại chiếm quá nhiều chiều cao

Ở 390 × 844, sáu KPI xếp thành một cột cao; cần cuộn đáng kể mới đến biểu đồ/chủ đề. Nội dung vẫn đọc được nhưng tốc độ quét số liệu giảm.

**Khuyến nghị:** dùng lưới hai cột cho các KPI ngắn trên điện thoại; giữ `Điểm trung bình` có thể chiếm toàn hàng nếu cần.

### P3 — Tổng quan lớp chưa dẫn thẳng đến dữ liệu quan trọng

Trang Tổng quan chỉ có ba số đếm và một nút chung `Mở danh sách đề`. Để xem tình trạng thật của bài vừa giao, giáo viên phải đi qua thêm một bước.

**Khuyến nghị:** đặt một thẻ đề gần nhất với tỷ lệ hoàn thành và nút `Xem kết quả`.

## Khả năng tiếp cận và giới hạn kiểm tra

- Đã xác nhận nhãn văn bản cho phần lớn hành động và trạng thái.
- Chưa đo tỷ lệ tương phản bằng công cụ WCAG, chưa kiểm tra thứ tự Tab toàn luồng, screen reader hay trạng thái lỗi/empty state; vì vậy chưa thể kết luận tuân thủ WCAG.
- Không bấm `Lưu`, `Lưu trữ lớp`, `Đăng xuất` hoặc thao tác thay đổi dữ liệu trong lúc audit.

## Thứ tự sửa đề xuất

1. Làm hồ sơ học sinh có dữ liệu thực sự và sửa nhãn dữ liệu demo.
2. Đồng bộ trạng thái điều hướng ở dashboard kết quả.
3. Nén lưới KPI cho điện thoại.
