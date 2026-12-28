# Đặc tả tính năng: Một người không giữ hai phòng chồng giờ (`one-room-per-person`)

## 1. Bối cảnh & Vấn đề

Trên `starter-booking-app`, hệ thống hiện chỉ kiểm tra trùng khung giờ **trong cùng một phòng**. Vì vậy `Nam` có thể đặt **Phòng Sen** và **Phòng Trúc** cùng khung giờ `09:00–10:00` trong cùng một ngày. Hệ quả là phòng bị giữ chỗ nhưng thực tế không ai sử dụng.

---

## 2. Quy tắc nghiệp vụ

1. **Một người, một lịch tại một thời điểm:** Một người (`owner`) không được giữ hai lịch có trạng thái `Đã đặt` (`booked`) chồng lấn khung giờ trong cùng một ngày (`date`), **dù khác phòng** (`roomId` khác nhau).
   - Hai khung giờ `[startA, endA)` và `[startB, endB)` chồng lấn khi và chỉ khi `startA < endB` và `endA > startB` (bao gồm trùng hệt, chồng một phần đầu/cuối, hoặc một khung bao trọn khung kia).
2. **Ngoại lệ hợp lệ (ranh giới):**
   - **Lịch liền kề** (ví dụ `09:00–10:00` và `10:00–11:00`, tức `endA === startB` hoặc `endB === startA`) **không** tính là trùng.
   - **Lịch đã hủy** (`status = 'cancelled'`) **không** tính là trùng; người đó được phép đặt lại cùng khung giờ ở cùng phòng hoặc phòng khác.
   - **Khác người đặt** (`owner` khác nhau, ở hai phòng khác nhau) vẫn đặt cùng khung giờ bình thường.
3. **Thông báo lỗi phân biệt rõ nguyên nhân:**
   - Khi bị từ chối do **người đặt đã có lịch khác chồng giờ**, API trả về HTTP `409` với thông điệp khác rõ ràng so với lỗi phòng đã có người đặt (`"Phòng đã có người đặt trong giờ này"`).
   - Câu thông báo đề xuất:
     - Đặt một buổi: `Bạn đã có lịch khác trong khung giờ này` (có thể kèm tên phòng hoặc ghi rõ là trùng lịch cá nhân).
     - Đặt lặp hằng tuần:
       - Nếu tất cả các tuần đều vướng: `Tất cả các tuần được chọn đều bị trùng phòng hoặc trùng lịch khác của bạn`.
       - Nếu một số tuần bị vướng: trả về `409` với `partialConflict: true`, danh sách `conflictDates`, `availableDates` (giữ nguyên hợp đồng API đặt lặp hiện tại để UI cho người dùng chọn bỏ qua tuần vướng).
4. **Quyết định xử lý tuần bị vướng khi đặt lặp hằng tuần:**
   - Quy tắc "không chồng giờ của cùng một người" áp dụng cho **từng ngày** trong chuỗi lặp hằng tuần, ngang hàng với quy tắc trùng phòng.
   - Nếu một tuần bị vướng vì **phòng đã có người đặt** HOẶC **chính người đặt đã có lịch `Đã đặt` chồng giờ ở phòng khác**, tuần đó được đánh dấu là tuần xung đột (`conflictDates`).
   - Khi có ít nhất 1 tuần còn trống (`availableDates.length > 0`) và người dùng chưa xác nhận bỏ qua (`skipConflicts !== true`): hệ thống **chưa lưu buổi nào**, trả `409` kèm danh sách ngày bị trùng (`conflictDates`) để người dùng chọn **"Đặt các tuần còn trống"** hoặc **"Hủy thao tác"**.
   - Nếu người dùng xác nhận **"Đặt các tuần còn trống"** (`skipConflicts: true`), hệ thống chỉ tạo các buổi trong `availableDates` và bỏ qua các tuần bị vướng.
   - Nếu **tất cả** các tuần trong chuỗi đều bị vướng (do trùng phòng hoặc trùng lịch cá nhân của người đặt), hệ thống trả `409`, không cho đặt và không lưu bản ghi nào.
   - Khi một chuỗi lặp trùng cả phòng lẫn lịch cá nhân, ưu tiên báo rõ lý do từng loại hoặc câu báo lỗi tổng hợp phân biệt rõ với `"Phòng đã có người đặt trong giờ này"`.

---

## 3. Tiêu chí nghiệm thu

### TC1 — Đường đúng: Đặt khác người hoặc khác giờ đều thành công
- **Trường hợp 1a (khác người, khác phòng, cùng giờ):** `Nam` đặt `Phòng Sen` ngày `D`, `09:00–10:00` → thành công (`201`). Sau đó `Hà` đặt `Phòng Trúc` cùng ngày `D`, `09:00–10:00` → thành công (`201`).
- **Trường hợp 1b (cùng người, khác phòng, khác giờ không chồng lấn):** `Nam` đặt `Phòng Sen` ngày `D`, `09:00–10:00` → thành công (`201`). Sau đó `Nam` đặt `Phòng Trúc` cùng ngày `D`, `11:00–12:00` → thành công (`201`).

### TC2 — Đường từ chối: Cùng người đặt hai phòng khác nhau bị chồng giờ
- `Nam` đặt `Phòng Sen` ngày `D`, `09:00–10:00` → thành công (`201`).
- `Nam` đặt `Phòng Trúc` cùng ngày `D` với các khung giờ chồng lấn:
  - Trùng hệt: `09:00–10:00` → bị từ chối (`409`).
  - Chồng một phần sau: `09:30–10:30` → bị từ chối (`409`).
  - Chồng một phần trước: `08:30–09:30` → bị từ chối (`409`).
  - Bao trọn lịch cũ: `08:00–11:00` → bị từ chối (`409`).
  - Nằm gọn trong lịch cũ: `09:15–09:45` → bị từ chối (`409`).
- Câu báo lỗi phải khác với `"Phòng đã có người đặt trong giờ này"` và nói rõ người dùng đã có lịch khác trong khung giờ này.
- Không có bản ghi mới nào được tạo ở `Phòng Trúc`.

### TC3 — Ranh giới: Lịch liền kề cùng người, khác phòng được chấp nhận
- `Nam` đặt `Phòng Sen` ngày `D`, `09:00–10:00` → thành công (`201`).
- `Nam` đặt `Phòng Trúc` ngày `D`, `10:00–11:00` (bắt đầu đúng lúc lịch cũ kết thúc) → thành công (`201`).
- `Nam` đặt `Phòng Mai` ngày `D`, `08:00–09:00` (kết thúc đúng lúc lịch cũ bắt đầu) → thành công (`201`).

### TC4 — Ranh giới: Lịch đã hủy không chặn đặt mới ở phòng khác
- `Nam` đặt `Phòng Sen` ngày `D`, `09:00–10:00`, sau đó hủy lịch (`status = 'cancelled'`).
- `Nam` đặt `Phòng Trúc` ngày `D`, `09:00–10:00` → thành công (`201`).

### TC5 — Đặt lặp hằng tuần bị vướng lịch cá nhân ở phòng khác
- **Trường hợp 5a (vướng 1 tuần):** `Nam` có lịch `Đã đặt` ở `Phòng Trúc` ngày `D+7`, `09:00–10:00`. `Nam` đặt lặp `3` tuần ở `Phòng Sen` từ ngày `D` (`D`, `D+7`, `D+14`), `09:00–10:00`.
  - Lần gửi đầu (`skipConflicts: false`): trả `409`, `partialConflict: true`, `conflictDates: [D+7]`, `availableDates: [D, D+14]`, câu báo lỗi phân biệt rõ lý do trùng lịch cá nhân, **chưa lưu buổi nào**.
  - Khi gửi lại với `skipConflicts: true`: trả `201`, chỉ tạo 2 buổi vào `D` và `D+14`.
- **Trường hợp 5b (vướng tất cả các tuần):** Nếu cả `D` và `D+7` đều có lịch `Đã đặt` của `Nam` ở phòng khác, đặt lặp `2` tuần ở `Phòng Sen` từ `D` → trả `409`, không có `partialConflict`, không lưu bản ghi nào.

### TC6 — Đặt lặp không tự va chạm nội bộ và tôn trọng thông báo lỗi trên web
- Khi đặt lặp `3` tuần trên `Phòng Sen` không vướng lịch cá nhân nào → tạo đủ 3 buổi bình thường.
- Trên giao diện web:
  - Đặt một buổi bị từ chối vì trùng lịch cá nhân ở phòng khác hiện rõ thông báo khác lỗi phòng đã có người đặt.
  - Đặt lặp bị vướng tuần do lịch cá nhân ở phòng khác hiện hộp thoại liệt kê ngày bị vướng (`DD/MM/YYYY`) và nêu rõ có tuần bị trùng lịch cá nhân, cho chọn **"Đặt các tuần còn trống"** hoặc **"Hủy thao tác"**.
