# Prompt: làm lại UI/UX app mobile

> Dán nguyên phần dưới vào Claude Code, chạy từ thư mục `mobile/`. Nên bật skill `evon:ui-ux` (gõ `/evon:ui-ux` rồi dán prompt).

---

Làm lại UI/UX app mobile (`mobile/`, Expo + React Native) với ba mục tiêu:

1. **Người dùng thấy được mọi chức năng app có**, không phải mò vào tab "Thêm".
2. **Thống kê đa dạng hơn và dễ đọc hơn**: mỗi con số trả lời được một câu hỏi về tiền của họ.
3. **Thứ bậc thị giác rõ ràng**: nhìn một màn biết ngay cái gì quan trọng nhất, cái gì cần làm tiếp.

## Bối cảnh: app hiện có gì

Đọc `mobile/CLAUDE.md` trước, các quy tắc trong đó là ràng buộc cứng.

- **5 tab**: Tổng quan (`(tabs)/index.tsx`), Giao dịch, Thống kê, Ngân sách, Thêm.
- **Bị giấu trong tab "Thêm"** (một danh sách dọc 9 dòng, cùng một kiểu): Quét QR thanh toán, Danh mục, Tài khoản & chuyển khoản, Mục tiêu tiết kiệm, Chứng chỉ quỹ (NAV từ Fmarket), Nhắc nhở, Thông báo ngân hàng (chỉ Android), Dữ liệu (Excel, sao lưu/khôi phục), Cài đặt.
- **Thống kê hiện tại** (`(tabs)/statistics.tsx`): chip khoảng thời gian, 3 tổng (thu/chi/chênh lệch), donut + danh sách theo danh mục, bảng so sánh với kỳ trước, biểu đồ cột theo ngày/tháng.
- **Dữ liệu API đã trả nhưng UI chưa khai thác hết**:
  - `Summary.change`: % thay đổi thu/chi/số dư so với kỳ trước, `Summary.previous`.
  - `CategoryStatItem.count` và `.percent`.
  - `/statistics/pace` (`PaceLines`): đang chỉ có ở Tổng quan, Thống kê không có.
  - `/statistics/balance`, số dư từng tài khoản, tiến độ mục tiêu, giá trị và lãi/lỗ quỹ (`Fund.value`, `.unrealized`, `.percent`, `.realized`).
- Component có sẵn: `components/ui.tsx` (Card, CardTitle, Segmented, Chip(s), ProgressBar, MonthSwitcher, EmptyState, QueryView, Skeleton, SignedAmount, Fab…), `components/charts.tsx` (SeriesBars, PaceLines, CategoryDonut), `components/finance.tsx` (TransactionRow, BudgetRow, CategoryStatList…).

## Ràng buộc (không được phá)

- **Không tính số ở client.** Tổng, %, trạng thái ngân sách, tiến độ… đều do API (`core/`) trả. Thống kê mới (tỉ lệ tiết kiệm, chi trung bình/ngày, chi theo thứ trong tuần, top giao dịch lớn, cơ cấu tài sản…) thì **thêm endpoint hoặc trường trong `core/`** kèm test trong `core/src/*.test.ts`, kiểu mới thêm vào `frontend/src/api/types.ts`, hook mới thêm vào `api/hooks.ts`. Screen chỉ định dạng và hiển thị.
- Màu và bo góc lấy từ `useTheme()` (`c`, `r`), không viết màu cứng. Phải đẹp ở **cả 5 theme × sáng/tối**.
- Mọi khối dữ liệu có đủ 3 trạng thái: skeleton, lỗi + thử lại, rỗng có bước tiếp theo.
- Icon chỉ import từ `components/icons.ts`. Chữ hiển thị thêm vào cả `mobile.vi.ts` và `mobile.en.ts` (prefix `m.`), hoặc dùng key đã có của web.
- Accessibility: vùng chạm ≥ 44px, nút chỉ có icon thì dùng `IconButton` có `label`, thu/chi phân biệt bằng dấu chứ không chỉ bằng màu, biểu đồ có nhãn đọc được và giá trị được chọn thì viết ra thành chữ, animation tôn trọng reduce-motion.
- Không thêm thư viện biểu đồ hay UI kit. Vẽ bằng `react-native-svg` đã có, theo cách `charts.tsx` đang làm. Muốn thêm package thì hỏi tôi trước.
- Không thêm network request nào ngoài Fmarket.

## Việc cần làm

### Bước 0: Khảo sát (chưa sửa code)

Chạy app trên emulator Android `pixel` (`npx expo run:android`, đừng dùng Expo Go) với dữ liệu mẫu đủ nhiều (dùng file Excel mẫu ở màn Dữ liệu, hoặc tạo vài chục giao dịch qua 3 tháng). Chụp từng màn ở theme mặc định, cả sáng lẫn tối. Liệt kê các vấn đề, mỗi vấn đề ghi kèm màn và lý do: thứ bậc, mật độ, chức năng khó tìm, số khó đọc, biểu đồ thiếu ngữ cảnh.

### Bước 1: Kiến trúc thông tin (đưa 2–3 phương án wireframe ASCII để tôi chọn)

- **Thanh tab**: cân nhắc nút "+" Thêm giao dịch ở giữa thanh tab, hoặc giữ FAB, rồi chọn lại 4–5 tab đáng giữ nhất. Gợi ý một hướng: Tổng quan · Giao dịch · (+) · Thống kê · Tài sản/Thêm.
- **Tổng quan**: thêm hàng **thao tác nhanh** (Thêm thu/chi, Quét QR, Chuyển khoản, Góp mục tiêu). Mỗi chức năng phụ có một "lối vào" ngữ cảnh: thẻ tài khoản dẫn tới Tài khoản, thẻ mục tiêu dẫn tới Mục tiêu, thêm thẻ **Đầu tư** (tổng giá trị quỹ, lãi/lỗ) dẫn tới Quỹ, và nhắc nhở sắp tới. Giữ `SetupGuide` cho người mới, mở rộng để giới thiệu cả chức năng chưa dùng.
- **Màn "Thêm"**: đổi danh sách 9 dòng thành **lưới ô theo nhóm**: *Ghi chép* (QR, Thông báo ngân hàng, Nhắc nhở), *Tài sản* (Tài khoản, Mục tiêu, Quỹ), *Thiết lập* (Danh mục, Dữ liệu, Cài đặt). Ô nào có trạng thái thì hiện badge, ví dụ số thông báo ngân hàng chờ duyệt hay nhắc nhở đến hạn.
- Cân nhắc thêm một **màn "Tài sản ròng"**: số dư tài khoản + giá trị quỹ + tiền trong mục tiêu, gom trong một chỗ.

### Bước 2: Thống kê (đưa wireframe trước khi dựng)

Chia màn Thống kê thành các phần, có thể dùng `Segmented` ở đầu màn hoặc các section cuộn có tiêu đề dính. Bộ lọc thời gian dùng chung cho tất cả.

1. **Tổng quan kỳ**: 3–4 thẻ KPI (Thu, Chi, Chênh lệch, Tỉ lệ tiết kiệm). Mỗi thẻ có **% thay đổi so với kỳ trước** (`Summary.change`), mũi tên và dấu, màu tốt/xấu đúng chiều (chi tăng là xấu). Trường `change` null thì ghi "chưa có kỳ trước", không hiện 0%.
2. **Xu hướng**: cột thu/chi theo thời gian (đã có), thêm đường số dư tích lũy hoặc đường trung bình. Chạm vào cột thì hiện chi tiết.
3. **Nhịp chi tiêu tháng**: đưa `PaceLines` vào đây với câu tóm tắt, ví dụ "Bạn đang chi nhanh hơn ngân sách 12%".
4. **Cơ cấu**: donut + danh sách danh mục có thanh %, số giao dịch (`count`), chạm vào một danh mục thì mở danh sách giao dịch đã lọc theo danh mục đó trong khoảng thời gian đang xem.
5. **So sánh kỳ trước**: thay bảng 3 cột bằng thanh đôi hoặc cột chênh lệch có dấu (+/−) và sắp theo mức chênh lớn nhất.
6. **Thói quen** (cần endpoint mới trong `core/`): chi theo thứ trong tuần, chi trung bình/ngày, top 5 giao dịch lớn nhất, phương thức thanh toán dùng nhiều nhất.
7. **Tài sản & đầu tư**: phân bổ theo tài khoản, quỹ, mục tiêu; lãi/lỗ quỹ.

Mỗi biểu đồ có một **câu kết luận bằng chữ** ở trên (insight do API trả hoặc tạo từ số API trả, không tính thêm), để người dùng không phải tự đọc biểu đồ.

### Bước 3: Ngôn ngữ thị giác

- Thứ bậc chữ rõ: số chính lớn và đậm, `tabular`; nhãn nhỏ màu `muted`. Số tiền dài dùng `formatCompact` trong biểu đồ và `formatMoney` ở chỗ cần chính xác.
- Khoảng cách giữa các khối đều nhau, thẻ không nhồi nhét: mỗi thẻ một ý, một hành động chính.
- Trạng thái ngân sách/mục tiêu dùng `ProgressBar` có chữ đi kèm.
- Kiểm tra cỡ chữ hệ thống lớn (font scale 1.3) không vỡ layout, số tiền hàng tỉ không tràn.

### Bước 4: Dựng theo từng phần nhỏ

Làm lần lượt: (a) kiến trúc thông tin + màn Thêm, (b) Tổng quan, (c) Thống kê, (d) endpoint mới trong `core/` + phần Thói quen/Tài sản. Mỗi phần:

- `npm run typecheck && npm run lint && npm test` trong `mobile/`, và test `core/` nếu có sửa.
- Chụp màn hình trên emulator (sáng + tối, ít nhất 2 theme) để tôi duyệt trước khi sang phần tiếp theo.
- Cập nhật `mobile/CLAUDE.md` nếu đổi layout hoặc quy ước.

## Tiêu chí hoàn thành

- [ ] Từ Tổng quan, mọi chức năng đến được trong ≤ 2 lần chạm. Không chức năng nào chỉ tìm được bằng cách đọc danh sách chữ.
- [ ] Thống kê trả lời được: *tháng này tôi chi nhiều hay ít hơn tháng trước, vì danh mục nào, có kịp ngân sách không, tiền tôi đang nằm ở đâu.*
- [ ] Không con số nào được tính ở `mobile/`; số mới đều có test trong `core/`.
- [ ] Đúng ở 5 theme × 2 chế độ, tiếng Việt và tiếng Anh, font scale lớn, TalkBack đọc được biểu đồ.
- [ ] typecheck, lint, test đều xanh.

Bắt đầu bằng Bước 0 và Bước 1, rồi dừng lại cho tôi chọn phương án.
