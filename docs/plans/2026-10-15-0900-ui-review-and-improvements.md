# Đánh giá giao diện và phương án cải thiện

Phạm vi: web (`frontend/`) và mobile (`mobile/`), phong cách Mặc định. Bản dựng của giao diện hiện tại và các màn đề xuất nằm trên canvas thiết kế "Money Management UI" (hàng "Đề xuất cải tiến").

## Điểm mạnh nên giữ

- **Điều hướng rõ ràng.** Sidebar chia 3 nhóm Theo dõi / Kế hoạch / Thiết lập; web có đủ 3 bố cục điện thoại, tablet (rail 96px) và desktop (sidebar 240px).
- **Không phụ thuộc vào màu.** Thu/chi có dấu `+`/`−` và mũi tên; trạng thái ngân sách và mục tiêu được viết thành chữ; nút và ô nhập cao tối thiểu 44px.
- **Trạng thái đầy đủ.** Mỗi khối dữ liệu có trạng thái đang tải, lỗi kèm nút Thử lại, và trạng thái trống chỉ ra bước tiếp theo.
- **Token nhất quán.** Mọi màu, bo góc và đổ bóng đi qua token trong `themes.css`, nên đổi phong cách không làm vỡ bố cục.

## Vấn đề và phương án

### 1. Tổng quan có hai con số "số dư" gây nhầm

- **Hiện tại:** "Tổng số dư hiện tại" nằm trong một dải mỏng, còn "Số dư" của tháng lại nằm trong thẻ có chữ to hơn. Người dùng không biết đâu là con số chính.
- **Phương án:** gộp thành một thẻ lớn ở đầu trang.
  - Số to là tổng số dư.
  - Dòng phụ ghi "Tháng 10/2026: chênh lệch +8.658.000đ · Thu 18,5tr · Chi 9,8tr".
  - Đổi nhãn "Số dư" của tháng thành **"Chênh lệch tháng"**, khớp với cách gọi ở màn Thống kê.
- **Phạm vi:** chỉ giao diện (`DashboardPage.tsx`, `mobile/src/app/(tabs)/index.tsx`), thêm khóa dịch.

### 2. Việc cần xử lý bị giấu trong chuông thông báo

- **Hiện tại:** vượt ngân sách, hóa đơn sắp đến hạn hay mục tiêu quá hạn chỉ hiện thành một con số nhỏ trên chuông.
- **Phương án:** thêm dải **"Cần chú ý"** ngay dưới thẻ số dư. Mỗi mục một dòng, có chấm mức độ và nút hành động tại chỗ (Ghi nhận thanh toán / Xem ngân sách / Xem mục tiêu). Chỉ hiện khi có mục.
- **Phạm vi:** dùng lại `useNotifications()` vì API đã trả về sẵn danh sách này, không tính thêm ở giao diện.

### 3. Màu nhấn xanh chanh có độ tương phản thấp

- **Hiện tại:** `#C8EE44` trên nền trắng chỉ đạt khoảng **1,3:1**, trong khi WCAG 1.4.11 yêu cầu 3:1 cho viền thành phần.
  - Nút thêm nổi (FAB) và nút chính bị lẫn vào nền.
  - Vạch 4px đánh dấu mục đang chọn ở sidebar gần như không thấy.
- **Phương án:**
  - Xanh chanh chỉ dùng làm *nền khối có chữ tối*.
  - Vạch đánh dấu mục đang chọn chuyển sang màu `fg`.
  - Thêm token `--accent-edge: #7A9616` làm viền 1px cho nút chính và FAB. Màu này đạt 3,4:1 trên nền trắng và 3,1:1 trên nền trang `#F5F6F8`; một màu nhạt hơn như `#8FB11A` chỉ đạt 2,5:1 nên không dùng được.
- **Phạm vi:** `themes.css` (thêm token cho cả 5 phong cách), `index.css`, `ui.tsx`, `AppLayout.tsx`; cập nhật `lib/theme.test.tsx` để kiểm cả độ tương phản viền.

### 4. Màu danh mục trùng với màu mang ý nghĩa

- **Hiện tại:**
  - Sức khỏe `#EF4444` gần với màu chi tiêu `#C2372D`.
  - Lương và Tiết kiệm dùng xanh lá giống màu thu nhập.
  - Nhiều cặp trùng màu hẳn: Đi lại và Đầu tư, Giáo dục và Thưởng, hai mục "Khác".
- **Phương án:** dùng bảng màu danh mục riêng, tránh vùng đỏ và xanh lá vốn dành cho thu/chi, và các màu khác nhau cả về độ sáng (đọc được với người mù màu):

  | Danh mục | Màu mới |
  |---|---|
  | Nhà ở | `#5F3DC4` |
  | Ăn uống | `#E8590C` |
  | Đi lại | `#1971C2` |
  | Mua sắm | `#D6336C` |
  | Giải trí | `#0C8599` |
  | Sức khỏe | `#AE3EC9` |
  | Giáo dục | `#9C6F00` |
  | Tiết kiệm / đầu tư | `#364FC7` |
  | Khác | `#868E96` |

- **Phạm vi:**
  - Sửa dữ liệu mặc định trong `core/src/store.ts` và bảng chọn `COLORS` ở `CategoriesPage.tsx` / `mobile/src/app/categories.tsx`.
  - Dữ liệu người dùng đã có không đổi (chỉ áp dụng cho lần chạy đầu và bảng chọn).
  - Fixture `api.test.ts` có thể phải cập nhật.

### 5. Biểu tượng danh mục bằng emoji

- **Hiện tại:**
  - Mỗi hệ điều hành vẽ emoji một kiểu: Windows khác iOS, khác Android.
  - Emoji không đổi màu theo phong cách, nên lạc lõng ở Terminal và Tối giản.
  - Emoji không có màu đồng bộ với màu danh mục.
- **Phương án:**
  - Dùng bộ icon lucide (đã có trong cả hai app), nét vẽ màu danh mục trên nền màu danh mục 15%.
  - Lưu tên icon (ví dụ `utensils`); emoji cũ vẫn hiển thị được như phương án dự phòng.
- **Phạm vi:** thêm trường hoặc quy ước trong `core/` cho tên icon, một bảng ánh xạ ở mỗi app, cập nhật `CategoryIcon`.

### 6. Thêm giao dịch còn chậm

- **Hiện tại:** đây là thao tác dùng nhiều nhất, nhưng form có 9 chip danh mục, 5 chip phương thức, ngày, giờ và ghi chú cùng lúc.
- **Phương án:**
  - Ô số tiền được focus sẵn, mở bàn phím số.
  - Chỉ hiện 5 danh mục hay dùng nhất, phần còn lại sau nút "Thêm 4".
  - Phương thức nhớ theo lần trước (đã có), hiện thành 1 chip.
  - Ngày mặc định là "Hôm nay".
  - Giờ và ghi chú thu vào mục "Chi tiết".
  - Thêm nút **"Lưu và thêm tiếp"**.
- **Mục tiêu:** ghi một khoản chi trong 3 lần chạm.
- **Phạm vi:**
  - Danh mục hay dùng nên do API trả về, ví dụ `/categories?sort=usage`, để web và mobile giống nhau.
  - Còn lại chỉ sửa `TransactionForm` ở hai app.

### 7. Danh sách giao dịch nhiều chi tiết thừa

- **Hiện tại:**
  - 6 bộ lọc luôn mở chiếm gần nửa màn hình desktop.
  - Hàng nào cũng có sẵn icon sửa/xóa.
  - Tiêu đề nhóm ngày không có tổng tiền.
- **Phương án:**
  - Gom bộ lọc thành một hàng chip, ví dụ "Tháng 10/2026 ✕ · Khoản chi ✕ · + Bộ lọc".
  - Thêm dải tóm tắt Thu / Chi / Chênh lệch của kết quả.
  - Icon sửa/xóa chỉ hiện khi rê chuột qua hàng hoặc focus.
  - Tiêu đề nhóm ngày có **tổng của ngày**, ví dụ "Hôm nay, 14/10 · −97.000đ".
- **Phạm vi:**
  - Tổng theo ngày nên do API trả kèm trang dữ liệu, vì giao diện không tự cộng tiền.
  - Phần còn lại chỉ sửa giao diện.

### 8. Biểu đồ "Chi tiêu theo ngày" bị một khoản lớn làm méo

- **Hiện tại:**
  - Ngày đóng tiền nhà làm các ngày khác chỉ còn vạch rất thấp.
  - Biểu đồ 6 tháng bị lặp giữa Tổng quan và Thống kê.
- **Phương án:**
  - Thêm biểu đồ **nhịp chi tiêu**: đường chi tiêu cộng dồn trong tháng đặt cạnh đường ngân sách tuyến tính.
  - Có đường nét đứt "nếu tiêu ~127.000đ/ngày".
  - Đặt biểu đồ này trên Tổng quan; màn Thống kê bỏ biểu đồ trùng, thay bằng phần so sánh danh mục giữa hai tháng.
- **Phạm vi:** endpoint chuỗi cộng dồn trong `core/` (hoặc tham số `cumulative` cho timeseries), thêm `SeriesChart` dạng đường.

### 9. Ngân sách chỉ cho biết đã tiêu bao nhiêu

- **Phương án:**
  - Thêm dòng "Còn 17 ngày · mỗi ngày còn được tiêu ~127.000đ".
  - Thêm một vạch mốc "nhịp hôm nay" trên thanh tiến độ (ngày 14/31 ≈ 45%).
- **Phạm vi:** tính trong `core/src/lib/budget-progress.ts` (`daysLeft`, `dailyAllowance`, `expectedPercent`) để web và mobile ra cùng một số; viết test trong `budget-progress.test.ts`.

### 10. Web và mobile chưa thống nhất

- **Hiện tại:**
  - Cùng một màn mà tên khác nhau: "Tổng quan" và "Trang chủ".
  - Chip một bên bo 12px, một bên bo tròn hẳn.
  - Xóa giao dịch: web hỏi xác nhận, mobile cho xóa ngay rồi hiện nút Hoàn tác.
  - Mục tiêu tiết kiệm bị đẩy vào mục "Thêm" ở cả hai.
- **Phương án:**
  - Thống nhất tên và bo góc của chip.
  - Dùng **Hoàn tác** cho cả hai khi xóa giao dịch, giữ hộp xác nhận cho thao tác lớn như xóa danh mục hay thay toàn bộ dữ liệu.
  - Thêm thẻ tiến độ mục tiêu trên Tổng quan.
- **Phạm vi:** chỉ giao diện và khóa dịch.

### 11. Lần mở đầu tiên thiếu bước đặt số dư ban đầu

- **Hiện tại:** nếu chưa đặt số dư ban đầu thì "Tổng số dư" sai ngay từ đầu, mà ô này đang nằm sâu trong Cài đặt.
- **Phương án:** thẻ chào mừng thành danh sách 3 bước có đánh dấu, ẩn khi xong cả ba:
  1. Nhập số dư hiện có, ngay trong thẻ.
  2. Ghi giao dịch đầu tiên.
  3. Đặt ngân sách tháng.
- **Phạm vi:** giao diện; trạng thái xong/chưa suy ra từ dữ liệu API (số dư ban đầu, số giao dịch, số ngân sách).

## Thứ tự thực hiện

| Đợt | Hạng mục | Công sức | Đụng tới `core/` |
|---|---|---|---|
| 1. Sửa nhanh | 1, 3, 10, phần giao diện của 7 | 1–2 ngày | Không |
| 2. Trải nghiệm chính | 2, 6, 11, 4 | ~1 tuần | Có (6: danh mục hay dùng; 4: dữ liệu mặc định) |
| 3. Giá trị mới | 8, 9, 5, tổng theo ngày của 7 | 1–2 tuần | Có, kèm test |

Mỗi đợt kết thúc bằng `npm run lint && npm run build && npm test` ở `frontend/`, test của `mobile/`, và `npm run test:ui`: bố cục thay đổi nên phải chạy lại kiểm tra 390–1920px và độ tương phản của các phong cách.

## Bản dựng đề xuất trên canvas

| Artboard | Hạng mục minh họa |
|---|---|
| Đề xuất · Tổng quan | 1, 2, 3, 4, 5, 8, 9, mục tiêu trên Tổng quan |
| Đề xuất · Giao dịch | 7 |
| Đề xuất · Thêm giao dịch nhanh | 6 |
| Đề xuất · Người dùng mới | 11 |
| Đề xuất · Mobile Tổng quan | 1, 2, 9, 10 |
| Đề xuất · Màu & icon | 3, 4, 5 (so sánh trước/sau) |
| Đề xuất · Sidebar | 3 (vạch chọn màu `fg`) |
