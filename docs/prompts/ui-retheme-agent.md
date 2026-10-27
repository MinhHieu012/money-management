# Nhiệm vụ: retheme giao diện Moni Note bằng skill ui-ux-pro-max

Tài liệu này dành cho agent (Claude Code) tự chạy từ đầu đến cuối, không cần hỏi lại người dùng giữa chừng. Chỉ dừng lại khi gặp một trong các điều kiện ở mục "Điều kiện dừng".

## Mục tiêu

Cải thiện giao diện web (`frontend/`) rồi mobile (`mobile/`) theo design system do skill `ui-ux-pro-max` đề xuất, nhưng **giữ nguyên** cấu trúc component, hành vi và logic nghiệp vụ. Kết quả cần: contrast đạt chuẩn, focus bàn phím rõ, responsive tốt, số tiền dễ đọc, hai chế độ sáng/tối và mọi theme hiện có vẫn hoạt động.

## Điều kiện tiên quyết (kiểm tra trước, không tự cài phần mềm)

1. `python3 --version` chạy được. Nếu không, dừng và báo người dùng tự cài Python 3.
2. Skill đã có tại `.claude/skills/ui-ux-pro-max/`. Nếu chưa, dừng và nhắc người dùng chạy `npx ui-ux-pro-max-cli init --ai claude` rồi mở lại phiên. Không tự cài.
3. `git branch --show-current` không phải `main`. Nếu đang ở `main`, tạo nhánh `feat/ui-retheme`. Hook `guard-bash.mjs` chặn commit/push trên `main`.
4. `npm install` ở thư mục gốc đã chạy xong và `npm test` đang xanh trước khi sửa (ghi lại kết quả làm mốc).

## Quy tắc bắt buộc (đọc trước khi làm)

Đọc `CLAUDE.md`, `frontend/CLAUDE.md`, `mobile/CLAUDE.md`, rồi tuân thủ:

- Style chỉ dùng token ngữ nghĩa: `bg-surface`, `text-muted`, `border-line`, `text-income`, `text-expense`, `bg-accent`... Không dùng màu, shadow, font thô trong component. Giá trị token đổi ở `frontend/src/themes.css`; ánh xạ sang Tailwind ở `frontend/src/index.css`.
- Mọi theme (đăng ký trong `frontend/src/lib/theme.ts`) và cả chế độ sáng/tối phải còn hoạt động. Mỗi thay đổi token phải xét cho tất cả theme.
- Không viết chữ cứng trong component. Thêm vào cả `i18n/locales/vi.ts` và `en.ts`.
- Dùng lại primitive trong `components/ui.tsx`. Không tạo hệ theme song song.
- Không tính lại tiền/phần trăm ở UI; dùng `lib/money.ts` và `lib/date.ts`.
- Giữ a11y hiện có: thu/chi phân biệt bằng dấu và icon chứ không chỉ màu; biểu đồ `aria-hidden` kèm dữ liệu dạng chữ; icon-only dùng `IconButton` có `label`.
- Mỗi view dữ liệu giữ đủ ba trạng thái (loading/error/empty qua `QueryView` và `EmptyState`).
- Mobile là dự án npm riêng; theme ở `mobile/src/lib/theme.ts`. Icon mới chỉ thêm qua `mobile/src/components/icons.ts`. Trước khi dùng API Expo, kiểm tra typings trong `node_modules`.
- Không đụng: `legacy/`, `mobile/*.jks`, `mobile/android/`, `backend-answers.json`. Không đổi package Android `com.hieucoconut02.moneymanagement`.
- Không chạy `eas` ngoài `mobile/`. Không commit file khóa hay dữ liệu cá nhân.
- Không cài phần mềm hệ thống. Không thêm dependency mới nếu không thật sự cần; nếu cần, ghi rõ lý do trong báo cáo cuối.

## Quy trình

Làm lần lượt, hoàn thành và commit từng pha trước khi sang pha sau. Dùng task list để theo dõi.

### Pha 0: Làm quen và audit (chỉ đọc, chưa sửa code)

1. Đọc `frontend/src/themes.css`, `index.css`, `components/ui.tsx`, `charts.tsx`, `AppLayout.tsx`, `lib/theme.ts`, và các trang trong `frontend/src/features/`.
2. Dùng skill `ui-ux-pro-max` để audit web theo: contrast ở từng theme (sáng/tối), focus bàn phím, responsive 375/768/1024/1440, hiển thị số tiền (căn lề phải, chữ số đều), biểu đồ Recharts, trạng thái loading/empty/error, các style hard-code còn sót.
3. Tìm hard-code: `grep` các mẫu như `bg-\[`, `text-\[#`, `#[0-9a-fA-F]{3,6}`, `style=\{\{` trong `frontend/src` và `mobile/src`.
4. Ghi kết quả vào `docs/plans/2026-10-27-1115-chore-ui-retheme-audit-plan.md`: danh sách vấn đề theo mức ưu tiên (P0 hỏng/khó dùng, P1 nên sửa, P2 trau chuốt) và kế hoạch từng lô. Commit: `Add the UI retheme audit plan`.

### Pha 1: Design system

1. Chạy:
   ```bash
   python3 .claude/skills/ui-ux-pro-max/scripts/search.py "personal finance expense tracker dashboard" --design-system --persist -p "MoniNote"
   ```
   Kết quả nằm ở `design-system/morninote/MASTER.md` (kiểm tra tên thư mục thực tế do script tạo ra, vì nó lấy slug từ tên dự án).
2. Đối chiếu đề xuất với `themes.css` hiện có. Chọn những phần phù hợp (palette, cặp font, spacing, radius, shadow, hiệu ứng) và loại phần xung đột với quy tắc ở trên. Ghi các quyết định và lý do vào cuối `MASTER.md`.
3. Nếu cần ghi đè cho trang cụ thể, tạo thêm `--page "<tên>"`.
4. Commit: `Add the Moni Note design system`.

### Pha 2: Token và primitive (web)

1. Cập nhật giá trị token trong `themes.css` cho từng theme, cả sáng và tối. Thiếu token thì thêm ở `themes.css` và ánh xạ ở `index.css`.
2. Cập nhật `components/ui.tsx` (Button, Input, Select, MoneyInput, Field, Segmented, Card, states) cho đúng design system.
3. Kiểm tra: `npm run lint && npm run build && npm test`. Sửa đến khi xanh. Commit riêng.

### Pha 3: Trang web, từng lô nhỏ

Thứ tự: `AppLayout` → Dashboard (Tổng quan) → Giao dịch → Thống kê/biểu đồ → Ngân sách → Tài khoản/mục tiêu/quỹ → Cài đặt.
Với mỗi lô:
1. Thay style hard-code bằng token; chỉnh bố cục theo design system.
2. Kiểm tra contrast và focus, responsive, cả hai chế độ màu.
3. Chạy `npm run lint && npm run build && npm test`. Nếu bố cục hoặc luồng người dùng đổi, chạy thêm `npm run test:ui`.
4. Commit riêng, ví dụ `Restyle the dashboard cards with the new tokens`.

### Pha 4: Mobile

1. Đọc `mobile/CLAUDE.md`, `mobile/src/lib/theme.ts`; dùng skill `mobile-parity` nếu có.
2. Chuyển cùng design system sang mobile theo từng màn hình (Tổng quan, Giao dịch, Thống kê, Tài sản, Ngân sách, Thêm giao dịch).
3. Sau mỗi lô: `cd mobile && npm run typecheck && npm run lint && npm test`. Nếu đụng `app.json`, `metro.config.js` hoặc dependency thì chạy thêm `npx expo export --platform android --platform ios`.
4. Commit riêng từng lô.

### Pha 5: Kiểm tra cuối

1. Chạy skill `verify`.
2. Chạy agent `rules-reviewer` trên nhánh; sửa mọi vấn đề nó nêu, rồi chạy lại cho đến khi sạch.
3. Chạy toàn bộ: `npm run lint && npm run build && npm test` ở gốc, `npm run test:ui`, và các lệnh kiểm tra của `mobile/`. Nếu thay đổi chạm `core/` (không nên), chạy cả hai bộ.
4. Rà soát hard-code còn sót bằng `grep` như pha 0 và liệt kê phần còn lại.

## Định dạng commit

Câu mệnh lệnh, viết hoa chữ đầu, không có tiền tố kiểu `feat:`. Ví dụ: `Raise the contrast of muted text in the dark themes`. Không push lên `main`. Không tự mở PR trừ khi người dùng yêu cầu; nếu có mở thì nhánh phải là `feat/ui-retheme`.

## Điều kiện dừng (báo người dùng, không đoán)

- Thiếu Python hoặc chưa cài skill (xem điều kiện tiên quyết).
- Một thay đổi buộc phải sửa `core/`, đổi kiểu dữ liệu API hoặc đổi cấu trúc component.
- Test đỏ không sửa được sau hai lần thử hợp lý.
- Cần thêm dependency lớn hoặc đổi cấu hình build.
- Design system đề xuất xung đột trực tiếp với quy tắc trong `CLAUDE.md` mà không có cách dung hòa.

## Báo cáo cuối (ngắn gọn)

- Những gì đã đổi theo pha (kèm danh sách commit).
- Kết quả từng lệnh kiểm tra.
- Phần còn hard-code hoặc chưa làm, và lý do.
- Một bước tiếp theo đề xuất.
