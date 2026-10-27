# Moni Note

Ứng dụng web và di động quản lý thu chi cá nhân: ghi giao dịch, xem tổng quan theo tháng, thống kê bằng biểu đồ, đặt ngân sách, quản lý nhiều tài khoản và chuyển tiền giữa chúng, theo dõi mục tiêu tiết kiệm và các quỹ mở đang đầu tư, nhận nhắc nhở, và trên điện thoại thì quét QR để chuyển khoản rồi ghi lại khoản chi.

Không có server. Web lưu dữ liệu ngay trong trình duyệt, app mobile lưu trong SQLite trên điện thoại, và dữ liệu của bạn không được gửi ra ngoài. Có ba ngoại lệ, đều cho quỹ mở: để lấy giá NAV và lịch sử NAV, cả hai app gửi mã quỹ (cùng mã số của quỹ trên Fmarket và khoảng ngày cần lấy) tới Fmarket; để biết quỹ đang nắm cổ phiếu nào, chúng tải báo cáo danh mục công khai từ `congcu.digiwealth.vn` mà không gửi gì của bạn; để so quỹ với thị trường, chúng tải giá đóng cửa VN-Index và VN30 từ KBS (`kbbuddywts.kbsec.com.vn`), chỉ gửi mã chỉ số và khoảng ngày. Mỗi thiết bị giữ dữ liệu riêng; chuyển qua lại bằng file sao lưu JSON.

## Giao diện

Ảnh chụp với dữ liệu mẫu.

**Web**

| Tổng quan | Giao dịch |
|---|---|
| ![Tổng quan trên web](docs/screenshots/web-dashboard.png) | ![Giao dịch trên web](docs/screenshots/web-transactions.png) |
| **Thống kê** | **Ngân sách** |
| ![Thống kê trên web](docs/screenshots/web-statistics.png) | ![Ngân sách trên web](docs/screenshots/web-budgets.png) |

**Mobile (Android)**

| Tổng quan | Giao dịch | Thống kê | Ngân sách |
|---|---|---|---|
| ![Tổng quan trên điện thoại](docs/screenshots/mobile-dashboard.png) | ![Giao dịch trên điện thoại](docs/screenshots/mobile-transactions.png) | ![Thống kê trên điện thoại](docs/screenshots/mobile-statistics.png) | ![Ngân sách trên điện thoại](docs/screenshots/mobile-budgets.png) |

## Kiến trúc

```text
React Web (frontend/)                React Native (mobile/)
        │                                     │
        └────────── api('/transactions') ─────┘
                        │
              API trên thiết bị (core/)
                        │
        IndexedDB (web)   /   SQLite (mobile)
```

- Giao diện chỉ định dạng và hiển thị. Mọi phép tính về tiền (tổng, phần trăm, tiến độ ngân sách, thông báo đến hạn) nằm trong `core/`, dùng chung cho cả hai app nên hai bên luôn cho cùng số liệu.
- `core/` có hình dạng của một REST API (đường dẫn, JSON, mã lỗi) nhưng chạy ngay trong app: không có HTTP, không có tiến trình nào khác. Hai app chỉ gọi nó qua một hàm `api()`; phía trên hàm đó, code được viết như client của một API và không đụng tới nơi lưu dữ liệu.
- Ứng dụng từng có một backend NestJS + Prisma. `core/` được viết để trả lời giống hệt backend đó, và trước khi backend bị gỡ, 468 câu trả lời của nó cho một kịch bản đầy đủ (giao dịch, thống kê, ngân sách, nhắc nhở, danh mục, Excel, sao lưu, cả các trường hợp bị từ chối) đã được ghi lại. `core/src/api.test.ts` chạy lại kịch bản đó và so từng câu trả lời.
- API không gắn với màn hình nào: Dashboard của web và của mobile được ghép từ cùng ba endpoint thống kê.
- Một người dùng trên mỗi thiết bị, không có đăng nhập.

## Tech stack

| Phần | Công nghệ |
|---|---|
| Lõi (`core/`) | TypeScript thuần, không phụ thuộc Node, DOM hay React Native; ExcelJS được app nạp khi cần |
| Web | React 19, TypeScript, Vite 8, Tailwind CSS 4, TanStack Query, React Router, react-hook-form + zod, Recharts, sonner, IndexedDB |
| Mobile | Expo SDK 57, React Native 0.86, TypeScript, Expo Router, TanStack Query, react-hook-form + zod, i18next, react-native-svg, lucide, expo-sqlite |
| Test | Vitest + Testing Library (core, web), Playwright (trình duyệt), jest-expo + Testing Library (mobile) |

## Cấu trúc thư mục

```text
money-management/
├── core/                    API chạy trên thiết bị, dùng chung cho web và mobile
│   └── src/
│       ├── index.ts         createLocalApi: bảng định tuyến, hàng đợi request
│       ├── store.ts         hình dạng dữ liệu, dữ liệu mặc định lần đầu, interface lưu trữ
│       ├── handlers.ts      giao dịch, danh mục, ngân sách, thống kê, nhắc nhở, thông báo, cài đặt
│       ├── goals.ts         mục tiêu tiết kiệm và các lần đóng góp
│       ├── funds.ts         quỹ mở: lần mua bán, giá NAV, định giá, chuyển quỹ giữa tài khoản
│       ├── accounts.ts      tài khoản, tài khoản mặc định, chuyển tiền, quy tắc số dư không âm
│       ├── payment-qr.ts    đọc mã QR thanh toán VietQR
│       ├── excel.ts         nhập/xuất Excel
│       ├── backup.ts        sao lưu và khôi phục JSON
│       ├── http.ts          lỗi và kiểm tra dữ liệu đầu vào
│       ├── lib/             logic thuần: ngày, tiền, câu chữ, tiến độ ngân sách, tiến độ mục tiêu, số dư tài khoản, sổ cái quỹ, đọc NAV và lịch sử NAV từ Fmarket, đọc VN-Index và VN30 từ KBS, đọc và gộp danh mục quỹ, phân tích quỹ và chỉ số rủi ro, thông báo đến hạn, định dạng file
│       └── __fixtures__/    câu trả lời đã ghi của backend cũ, dùng làm chuẩn cho test
├── frontend/
│   └── src/
│       ├── api/             client (gọi core/), lưu IndexedDB, kiểu dữ liệu, hook TanStack Query
│       ├── components/      ui, Modal, charts, AppLayout
│       ├── features/        dashboard, transactions, statistics, budgets, accounts, goals, categories, reminders, settings, data
│       ├── lib/             định dạng tiền, ngày, theme (danh sách theme, ThemeProvider)
│       └── themes.css       design token của từng theme, cho cả chế độ sáng và tối
├── mobile/                  app React Native (Expo), project npm độc lập, xem "Ứng dụng di động"
│   └── src/
│       ├── app/             màn hình (Expo Router): 5 tab và các màn hình con
│       ├── api/             client (gọi core/), hook TanStack Query
│       ├── components/      ui, overlay (sheet, xác nhận, toast), biểu đồ, form giao dịch
│       ├── i18n/            chuỗi riêng của mobile; phần còn lại dùng chung file của web
│       └── lib/             định dạng tiền, ngày, theme, lưu cài đặt, lưu dữ liệu (SQLite), tệp, thông báo
├── e2e/                     Playwright test cho các luồng chính, ngôn ngữ và theme của web
└── playwright.config.ts
```

## Cài đặt

Cần Node.js 22 trở lên.

```bash
npm install          # cài cho frontend (npm workspace)
npm run dev          # Web: http://localhost:5173
```

Không có gì để cấu hình: không file `.env`, không database phải tạo. Lần đầu mở, app tự tạo 13 danh mục, 5 phương thức thanh toán và một nhắc nhở hằng ngày.

App mobile cài và chạy riêng, xem "Ứng dụng di động".

## Lệnh phát triển

| Lệnh (chạy ở thư mục gốc) | Tác dụng |
|---|---|
| `npm run dev` | Chạy web, tự nạp lại khi sửa code |
| `npm run mobile` | Chạy Expo cho app mobile (cần `npm install` trong `mobile/` trước) |
| `npm run lint` | oxlint cho frontend |
| `npm run build` | Build web thành các file tĩnh trong `frontend/dist` |
| `npm run preview -w frontend` | Xem thử bản build của web |

Bản build của web là file tĩnh: đặt lên bất kỳ dịch vụ host tĩnh nào là chạy. Nó phải được mở qua `http(s)://`, không mở trực tiếp bằng `file://`.

## Test

| Lệnh | Phạm vi |
|---|---|
| `npm test` | Vitest: `core/` (468 câu trả lời đối chiếu với backend cũ; tiện ích ngày/tiền, tiến độ ngân sách, logic thông báo, đọc ô Excel, kiểm tra file sao lưu) và web (định dạng tiền/ngày, form giao dịch chạy trên API thật, bản dịch, token và độ tương phản của từng theme) |
| `npm run test:ui` | Playwright: các luồng chính, hai ngôn ngữ, từng theme ở mọi kích thước màn hình, sao lưu/khôi phục và Excel, trên web thật với dữ liệu trong trình duyệt |
| `npm test` trong `mobile/` | Xem "Ứng dụng di động" |

`npm run test:ui` tự khởi động một Vite riêng (cổng 5174). Mỗi test chạy trong một profile trình duyệt mới; dữ liệu app đã lưu được chuyển từ test trước sang test sau (`e2e/fixtures.ts`), vì các luồng nối tiếp nhau. Mỗi lần chạy bắt đầu từ dữ liệu của lần mở đầu tiên. Cấu hình đang dùng Chrome cài sẵn trên máy; nếu muốn dùng Chromium của Playwright thì chạy `npx playwright install chromium` và bỏ dòng `channel` trong `playwright.config.ts`.

## Dữ liệu

- **Ở đâu.** Web: IndexedDB của trình duyệt trên máy đó (database `money-management`). Mobile: một database SQLite trong vùng lưu trữ riêng của app. Dữ liệu không được gửi ra ngoài; chỉ mã quỹ được gửi tới Fmarket để lấy NAV, và mã chỉ số cùng khoảng ngày tới KBS. Báo cáo danh mục quỹ, lịch sử NAV và lịch sử chỉ số được lưu cạnh dữ liệu (các khóa riêng trong IndexedDB hay SQLite) nhưng không nằm trong file sao lưu, vì tải lại được.
- **Hình dạng.** Tiền là số nguyên VND, không dùng số thực; mỗi khoản tối đa 999.999.999.999đ nên mọi tổng đều nằm trong vùng số nguyên an toàn của JavaScript. Ngày giao dịch là chuỗi `YYYY-MM-DD` và giờ là `HH:mm` theo giờ người dùng nhập, nên gom theo ngày/tháng không phụ thuộc múi giờ. Giao dịch bị xóa được đánh dấu chứ không mất ngay (hoàn tác được); danh mục có thể lưu trữ thay vì xóa.
- **Mỗi thiết bị một bộ dữ liệu.** Không có đồng bộ. Muốn chuyển dữ liệu: *Xuất bản sao lưu* ở máy này, *Khôi phục từ bản sao lưu* ở máy kia (thay thế toàn bộ dữ liệu ở máy đó). Web và mobile dùng chung một định dạng file.
- **Có thể mất dữ liệu khi:** xóa dữ liệu trang web của trình duyệt, dùng cửa sổ ẩn danh, trình duyệt tự dọn khi đầy ổ (app có xin trình duyệt giữ lại, nhưng trình duyệt có quyền từ chối), hoặc gỡ app trên điện thoại. Hãy xuất bản sao lưu thường xuyên.
- **Ghi an toàn.** Mỗi thao tác ghi làm trên một bản nháp, lưu xuống máy xong mới được coi là thành công; nếu lưu thất bại thì dữ liệu cũ còn nguyên và app báo lỗi. Nhập Excel và khôi phục cũng vậy: ghi tất cả hoặc không ghi gì.
- **Giới hạn.** Toàn bộ dữ liệu nằm trong bộ nhớ và được lưu lại thành một khối sau mỗi lần ghi. Cách này gọn và đủ nhanh cho dữ liệu của một người (vài chục nghìn giao dịch); vượt quá mức đó thì cần chuyển các bảng sang lưu trữ có truy vấn (xem ghi chú `ponytail:` trong `core/src/store.ts`).
- **Dữ liệu từ backend cũ.** Nếu trước đây bạn dùng bản có backend, dữ liệu của nó đã được xuất ra `legacy/backup-from-backend.json` (thư mục `legacy/` không được commit). Vào *Cài đặt → Khôi phục từ bản sao lưu* và chọn file đó.

## Giao diện (theme)

Trong **Cài đặt → Giao diện** có hai lựa chọn độc lập, lưu riêng trên từng trình duyệt:

- **Phong cách**: Mặc định, Terminal (monospace, viền rõ, không bóng), Tối giản, Kính mờ (nền mờ trong suốt), Nhẹ nhàng (màu dịu, bo tròn).
- **Chế độ màu**: Sáng, Tối hoặc Theo hệ thống. Theme nào cũng có đủ hai chế độ.

Theme chỉ đổi cách hiển thị: mỗi theme là một bộ CSS variable trong `frontend/src/themes.css`, được chọn bằng thuộc tính `data-theme` trên `<html>`. Component không biết theme nào đang bật, và dữ liệu, phép tính, API không liên quan tới theme. Cách thêm theme mới và danh sách token nằm trong `frontend/CLAUDE.md`, mục **Themes**.

## API

`core/` trả lời các đường dẫn dưới đây. App gọi qua `api(path, { method, params, body, file })`; không có HTTP ở giữa.

| Tài nguyên | Endpoint |
|---|---|
| Giao dịch | `GET /transactions` (`page`, `pageSize`, `from`, `to`, `type`, `categoryId`, `paymentMethodId`, `q`, `sort`), `POST /transactions`, `GET/PATCH/DELETE /transactions/:id`, `POST /transactions/:id/restore`, `POST /transactions/bulk` (`items`: nhiều giao dịch, ghi tất cả hoặc không ghi gì) |
| Thông báo ngân hàng | `POST /bank-notifications/preview` (`items`: các thông báo thô; trả bản nháp giao dịch kèm cờ `duplicate`, không ghi gì) |
| Mã QR thanh toán | `POST /payment-qr/preview` (`code`: chuỗi đọc từ mã; trả ngân hàng, số tài khoản, và số tiền, tên, nội dung nếu mã có), `POST /payment-qr/transfer` (`code`, `amount`, `note`; trả mã dựng lại với số tiền đó, giữ nội dung của mã hoặc dùng ghi chú khi mã không có). Mã không phải VietQR chuyển khoản bị từ chối với 400; cả hai không ghi gì |
| Danh mục | `GET /categories` (`type`, `includeArchived`), `POST /categories`, `PATCH /categories/:id`, `DELETE /categories/:id` (`reassignTo`), `POST /categories/:id/archive`, `POST /categories/:id/restore` |
| Phương thức | `GET /payment-methods` |
| Ngân sách | `GET /budgets?month=YYYY-MM`, `POST /budgets`, `PATCH/DELETE /budgets/:id`, `POST /budgets/copy` |
| Tài khoản | `GET /accounts` (kèm số dư), `POST /accounts`, `PATCH/DELETE /accounts/:id`. Tài khoản đầu tiên nhận mọi giao dịch và số dư ban đầu đã có và là mặc định; xóa một tài khoản chuyển những gì nó giữ sang tài khoản mặc định. Giao dịch nhận `accountId` tùy chọn (thiếu thì vào tài khoản mặc định) và lọc được theo `accountId`. Mọi thao tác ghi làm một tài khoản xuống dưới 0 bị từ chối (409) |
| Chuyển tiền | `GET /transfers` (`accountId`), `POST /transfers`, `PATCH/DELETE /transfers/:id`. Không phải thu hay chi: không vào thống kê hay ngân sách |
| Mục tiêu tiết kiệm | `GET /goals` (`date`), `POST /goals`, `GET /goals/:id` (`date`; kèm lịch sử đóng góp), `PATCH/DELETE /goals/:id`, `POST /goals/:id/contributions`, `PATCH/DELETE /goals/:id/contributions/:id`. Đóng góp không phải giao dịch và không làm đổi tổng số dư; khi mục tiêu có tài khoản (`accountId`), mỗi lần đóng góp nhận `fromAccountId` và là một lần chuyển tiền sang tài khoản đó |
| Thống kê | `GET /statistics/summary`, `GET /statistics/categories` (`type`), `GET /statistics/timeseries` (`granularity=day\|month`); tất cả nhận `from`, `to` |
| Nhắc nhở | `GET/POST /reminders`, `PATCH/DELETE /reminders/:id` |
| Thông báo | `GET /notifications` (`date`, `time`), `POST /notifications/dismiss` |
| Cài đặt | `GET/PATCH /settings` |
| Excel | `GET /data/excel/template`, `GET /data/excel/export` (`scope=transactions\|all` và các bộ lọc của `GET /transactions`), `POST /data/excel/preview`, `POST /data/excel/import`, `POST /data/excel/errors` (`createMissing`, `importDuplicates`) |
| Sao lưu | `GET /data/backup`, `POST /data/backup/preview?mode=replace`, `POST /data/backup/restore?mode=replace`. Hai app chỉ dùng `replace`; `merge` chỉ còn cho bộ câu trả lời tham chiếu |

Quy ước:

- Danh sách trả `{ data, meta: { page, pageSize, total } }`.
- Lỗi trả `{ statusCode, message, error }`. `400` khi dữ liệu không hợp lệ, `404` khi không tìm thấy, `409` khi trùng hoặc đang được sử dụng.
- Các endpoint `POST /data/...` nhận nội dung file. `preview` không ghi gì; `import` / `restore` nhận lại cùng file và kiểm tra lại từ đầu. File sao lưu không hợp lệ trả `400` kèm `errors: string[]`.
- `POST /transactions/bulk` có dòng không hợp lệ trả `400` kèm `rows: [{ row, messages }]` (dòng đếm từ 1), và không dòng nào được ghi.
- Xóa danh mục còn giao dịch trả `409` kèm `transactionCount`. Client chọn lưu trữ danh mục, hoặc gọi lại với `reassignTo` để chuyển giao dịch sang danh mục khác rồi xóa.

## Nhập, xuất và sao lưu dữ liệu

Tất cả nằm trong **Cài đặt**, ở hai nhóm *Excel* và *Sao lưu & khôi phục*. Trang Giao dịch có thêm nút **Xuất Excel** cho bộ lọc đang xem. Mọi kiểm tra và mọi thao tác ghi đều nằm trong `core/`, chạy ngay trên thiết bị; màn hình chỉ đưa file vào và hiển thị kết quả.

Dùng cái nào:

| Nhu cầu | Dùng |
|---|---|
| Chuyển toàn bộ dữ liệu sang máy khác, hoặc quay về một thời điểm cũ | Sao lưu JSON |
| Xem, lọc, phân tích dữ liệu trong Excel | Xuất Excel |
| Đưa nhiều giao dịch từ bảng tính vào ứng dụng | Nhập Excel |

### Excel

**File mẫu.** *Tải file mẫu* (trong nhóm Excel của Cài đặt, và ngay trong hộp thoại Nhập Excel ở bước chọn file) trả về `transactions-template.xlsx` gồm sheet `Transactions` (chỉ có dòng tiêu đề), `Categories` và `Payment Methods` (các tên đang có trong ứng dụng) và `Instructions`.

**Sheet `Transactions`.** Dòng 1 là tiêu đề. Cột được nhận theo tên tiêu đề (không phân biệt hoa thường, chấp nhận cả tên tiếng Việt), nên thứ tự cột tùy ý và cột lạ được bỏ qua. Nếu file không có sheet tên `Transactions` thì sheet đầu tiên được dùng.

| Cột | Tên tiếng Việt | Bắt buộc | Giá trị hợp lệ |
|---|---|---|---|
| `Type` | Loại | có | `EXPENSE` hoặc `INCOME` (cũng nhận `Chi` / `Thu`) |
| `Amount` | Số tiền | có | Số nguyên VND từ 1 đến 999.999.999.999. Chữ số có thể nhóm hàng nghìn bằng một loại dấu (`50.000` hoặc `50,000`). Số lẻ bị từ chối, không làm tròn |
| `Category` | Danh mục | có | Tên một danh mục cùng loại với giao dịch và chưa bị lưu trữ |
| `Date` | Ngày | có | `YYYY-MM-DD`, `DD/MM/YYYY` (luôn là ngày trước, tháng sau) hoặc ô ngày của Excel |
| `Time` | Giờ | không | `HH:mm` hoặc ô giờ của Excel |
| `Payment Method` | Phương thức thanh toán | có | Tên một phương thức thanh toán |
| `Note` | Ghi chú | không | Tối đa 255 ký tự |

Giới hạn: file `.xlsx` tối đa 5 MB và 10.000 dòng dữ liệu mỗi lần nhập. Dòng trống được bỏ qua.

**Quy trình nhập.** Nhập Excel **thay thế toàn bộ giao dịch**: mọi giao dịch đang có (kể cả giao dịch đã xóa tạm) bị xóa, chỉ còn các dòng của file. Danh mục, phương thức, tài khoản, lần chuyển tiền, ngân sách, nhắc nhở và mục tiêu giữ nguyên. Chọn file → app đọc và đưa ra bản xem trước (tổng số dòng, số dòng hợp lệ, lỗi, trùng lặp, lý do của từng dòng kèm số dòng, vài dòng đầu sẽ được nhập, số giao dịch đang có sẽ bị xóa, và tài khoản nào sẽ bị âm nếu có, khi đó không nhập được) → người dùng bấm *Nhập N giao dịch* và xác nhận thêm một lần → kết quả. Bước xem trước không ghi gì. Bước nhập đọc lại cùng file, kiểm tra lại từ đầu rồi ghi các dòng hợp lệ trong **một** lần lưu: hoặc ghi hết, hoặc không ghi gì.

- **Dòng lỗi** không bao giờ được nhập và không được tự sửa thành giá trị mặc định. Sau khi nhập có thể tải `transactions-errors.xlsx`: các dòng lỗi kèm cột `Error`, sửa xong nhập lại chính file đó.
- **Dòng trùng lặp** là dòng có cùng loại, số tiền, ngày, giờ, danh mục, phương thức, ghi chú và tài khoản với một dòng phía trên trong cùng file. Mặc định chúng bị bỏ qua. Tùy chọn *Nhập cả các dòng trùng với dòng khác trong file* dành cho trường hợp chúng thật sự là hai giao dịch.
- **File đã lọc khi xuất** (một tháng, một danh mục) chỉ chứa phần đã lọc: nhập lại nó sẽ xóa mọi giao dịch ngoài phạm vi đó. Hộp xác nhận ghi rõ số giao dịch bị xóa và số được nhập.
- **Danh mục / phương thức chưa có** là lỗi của dòng đó. Giao dịch không bao giờ bị gán sang danh mục khác. Tùy chọn *Tạo danh mục và phương thức thanh toán chưa có* cho phép tạo mới (biểu tượng mặc định, sửa lại ở trang Danh mục); bản xem trước liệt kê những gì sẽ được tạo. Tên được so khớp chính xác trước, sau đó mới bỏ qua hoa thường khi chỉ có đúng một kết quả.

**Xuất.** Nút ở trang Giao dịch xuất **toàn bộ** giao dịch khớp bộ lọc đang xem (kể cả ô tìm kiếm và thứ tự sắp xếp), không chỉ trang đang hiển thị. Hộp thoại trong Cài đặt cho chọn loại, tháng, khoảng ngày, danh mục, phương thức, hoặc *Toàn bộ dữ liệu*: một file có các sheet `Transactions`, `Categories`, `Payment Methods`, `Budgets`, `Reminders`. Tên file: `transactions-2026-10.xlsx` (đúng một tháng), `transactions-<từ>_<đến>.xlsx`, `transactions-all-<ngày>.xlsx`, `money-management-<ngày>.xlsx`.

Số tiền được ghi là số nguyên (định dạng hiển thị `#,##0`, giá trị không đổi). Ngày và giờ được ghi dạng chữ `YYYY-MM-DD` và `HH:mm`, đúng như lưu trong database. File xuất dùng cùng các cột với file mẫu nên nhập lại được ngay.

**Ngày giờ và múi giờ.** Ngày giao dịch là ngày theo lịch mà người dùng đã nhập, không phải một thời điểm, nên không có phép đổi múi giờ nào trên đường đi. Ô ngày của Excel được đọc bằng các thành phần UTC của nó, tức đúng ngày giờ Excel hiển thị, dù thiết bị ở múi giờ nào.

### Sao lưu JSON

*Xuất bản sao lưu* tải về `money-management-backup-<ngày>-<giờ>.json`:

```json
{
  "format": "money-management-backup",
  "version": 1,
  "exportedAt": "2026-10-11T05:00:00.000Z",
  "data": {
    "settings": { "currency": "VND", "budgetThresholds": [80, 100] },
    "categories": [{ "id": 1, "name": "Ăn uống", "type": "EXPENSE", "icon": "🍜", "color": "#F97316", "archivedAt": null, "createdAt": "…", "updatedAt": "…" }],
    "paymentMethods": [{ "id": 1, "name": "Tiền mặt", "icon": "💵", "archivedAt": null, "createdAt": "…", "updatedAt": "…" }],
    "transactions": [{ "id": 7, "type": "EXPENSE", "amount": 50000, "categoryId": 1, "paymentMethodId": 1, "date": "2026-10-10", "time": "12:30", "note": "Ăn trưa", "createdAt": "…", "updatedAt": "…" }],
    "budgets": [{ "id": 3, "month": "2026-10", "categoryId": null, "amount": 5000000, "createdAt": "…", "updatedAt": "…" }],
    "reminders": [{ "id": 1, "type": "DAILY", "title": "…", "time": "21:00", "amount": null, "dayOfMonth": null, "categoryId": null, "enabled": true, "createdAt": "…", "updatedAt": "…" }],
    "notificationDismissals": [{ "key": "budget:3:80", "createdAt": "…" }]
  }
}
```

- Quan hệ được giữ bằng `id` (`categoryId`, `paymentMethodId`), không dựa vào thứ tự phần tử. `categoryId: null` ở ngân sách nghĩa là ngân sách tổng của tháng.
- `amount` là số nguyên VND. `date` / `time` / `month` là chuỗi theo lịch (`YYYY-MM-DD`, `HH:mm`, `YYYY-MM`). Các mốc thời gian (`exportedAt`, `createdAt`, `updatedAt`, `archivedAt`) là ISO 8601 theo UTC.
- Không có trong file: giao dịch đã xóa, `userId`, cột tìm kiếm và `scope` của ngân sách (hai cái sau được tính lại khi khôi phục).

**Phiên bản.** `version` tăng mỗi khi cấu trúc thay đổi. File có phiên bản mới hơn ứng dụng đang chạy bị từ chối, không khôi phục một phần. Khi có phiên bản 2, file phiên bản 1 sẽ được nâng lên bằng một bước chuyển đổi `1 → 2` chạy trước bước kiểm tra (xem `core/src/lib/backup-format.ts`).

**Kiểm tra trước khi ghi.** JSON hợp lệ, đúng `format`, `version` được hỗ trợ, đủ mọi nhóm dữ liệu, đúng kiểu từng trường, không có trường lạ, số tiền là số nguyên trong giới hạn, ngày có thật, `id` không trùng trong một nhóm, các khóa duy nhất không trùng (tên danh mục theo loại, tên phương thức, ngân sách theo tháng), mọi tham chiếu đều trỏ tới bản ghi có trong file và đúng loại. File tối đa 20 MB và 200.000 bản ghi. Chỉ cần một lỗi là cả file bị từ chối kèm danh sách lý do, và không có gì được ghi.

**Quy trình khôi phục.** Chọn file → app kiểm tra và đưa ra bản xem trước (thời điểm sao lưu, phiên bản, số bản ghi từng loại sẽ thêm / bỏ qua / xóa) → xác nhận → kết quả. Khôi phục luôn **thay thế toàn bộ**: xóa toàn bộ dữ liệu hiện tại rồi ghi lại đúng bản sao lưu, giữ nguyên `id` và các mốc thời gian. Có hộp thoại xác nhận và nút sao lưu dữ liệu hiện tại trước. Sau khi khôi phục, mọi trang tự tải lại dữ liệu, không cần tải lại trình duyệt.


**An toàn.** Khôi phục chạy trong một transaction của database. Nếu có lỗi ở bất kỳ bước nào, mọi thay đổi được hoàn tác và dữ liệu cũ còn nguyên; API chỉ trả về một thông báo chung, không lộ chi tiết nội bộ.

**Chuyển sang thiết bị khác.** Trên máy A: Cài đặt → *Xuất bản sao lưu*. Chép file sang máy B, cài và chạy ứng dụng. Trên máy B: Cài đặt → *Khôi phục từ bản sao lưu* → chọn file → xem bản xem trước → *Thay thế toàn bộ* → xác nhận.

## Quỹ mở

Mỗi quỹ nằm trong một tài khoản loại Đầu tư (ví dụ "Mio"). Lần mua và lần bán được ghi sau khi lệnh khớp, bằng số tiền và số đơn vị, và nói rõ tiền đi đâu: từ hoặc về một tài khoản khác (kèm một lần chuyển tiền, tính là tiền để dành trong ngân sách như mọi lần chuyển vào tài khoản Đầu tư), dùng tiền đang nằm sẵn trong tài khoản Đầu tư, hoặc với lần mua từ trước khi dùng app thì từ bên ngoài. Số đơn vị, vốn và lãi/lỗ được tính lại theo giá vốn bình quân mỗi lần đọc (`core/src/lib/fund-ledger.ts`). Lãi đã chốt và lần mua từ trước khi dùng app cộng vào số dư tài khoản Đầu tư nhưng không phải thu nhập. Trang Tổng quan có thêm Tổng tài sản = số dư + lãi/lỗ chưa chốt.

Giá NAV được lấy từ API của Fmarket (`core/src/lib/fmarket.ts`, app truyền `fetch` vào) mỗi khi mở trang Quỹ hoặc làm mới, và luôn nhập tay được. Đây là API không công khai; khi nó lỗi hay không có quỹ (như VMMF), app giữ NAV cũ kèm ngày và cho nhập tay.

Phần Phân bổ danh mục ở cuối trang Quỹ cho biết tiền trong quỹ đang nằm ở cổ phiếu nào, bao nhiêu tiền và bao nhiêu phần trăm. Mỗi quỹ dùng báo cáo danh mục tháng gần nhất, đọc từ các file công khai mà digiinvest.vn dùng (`core/src/lib/digiwealth.ts`); tỷ trọng của từng quỹ được nhân với giá trị quỹ bạn đang giữ rồi cộng dồn qua các quỹ (`core/src/lib/fund-allocation.ts`, `POST /funds/allocation`). Tiền mặt, trái phiếu và tài sản khác gộp mỗi loại một dòng; quỹ không có trong nguồn (như VMMF, VLBF) gộp thành dòng "Chưa có dữ liệu danh mục". Mỗi quỹ cũng có danh mục riêng như quỹ báo cáo. App kiểm tra bản mới khi mở trang Quỹ, tối đa một lần mỗi ngày, hoặc khi bấm Cập nhật danh mục (mobile: kéo để làm mới); mất mạng thì hiện bản đã lưu kèm tháng báo cáo.

Nút Phân tích quỹ trong chi tiết mỗi quỹ mở một màn ba tab. Tổng quan có biểu đồ biến động giá của quỹ so với VN-Index và VN30 (theo % hoặc theo NAV, các mốc 1M đến Tất cả hoặc ngày tự chọn), hoạt động trong tháng (top 5 mua ròng, bán ròng, suy ra từ chênh lệch khối lượng giữa hai kỳ báo cáo, và top 5 mã nắm nhiều nhất) và phân bổ ngành của 12 kỳ gần nhất. Danh mục nắm giữ là bảng đầy đủ của một kỳ. Chỉ số nâng cao có lợi nhuận, độ biến động, mức sụt giảm tối đa, beta và tương quan trên 1, 3 và 5 năm. Lịch sử NAV lấy từ Fmarket, giá đóng cửa chỉ số từ KBS và mọi kỳ báo cáo từ digiwealth, lưu trên máy và kiểm tra tối đa một lần mỗi ngày (web: nút Làm mới, mobile: kéo xuống). Mọi phép tính nằm trong `core/src/lib/fund-insights.ts` và `fund-metrics.ts`. Fmarket ghi ngày NAV là ngày công bố, sau phiên định giá, nên mỗi NAV được so với giá đóng cửa của phiên trước ngày đó.

## Nhắc nhở và thông báo

Thông báo được tính tại thời điểm gọi `GET /notifications` từ nhắc nhở, ngân sách và giao dịch, nên không cần tác vụ chạy nền. Web hỏi lại mỗi phút và hiển thị ở biểu tượng chuông. Người dùng có thể bật thêm thông báo của trình duyệt, nhưng chỉ nhận được khi app đang mở trong một tab. Nhận thông báo khi đã đóng tab cần Web Push (service worker, khóa VAPID, HTTPS) và nằm trong roadmap.

## Ứng dụng di động

`mobile/` là app React Native (Expo) cho Android và iOS. Nó tự chạy trên điện thoại, không cần server, với cùng số liệu và cùng quy tắc nghiệp vụ như web vì dùng chung `core/`.

`mobile/` là một project npm riêng, không nằm trong npm workspaces: nó có `package-lock.json` của mình (Expo ghim phiên bản React khác với web), nên cài đặt, lint và test của web không đổi.

### Chạy

```bash
cd mobile
npm install                  # lần đầu
npm start                    # Metro + mã QR; nhấn a (Android), i (iOS, cần macOS), w (trình duyệt)
```

Hoặc `npm run mobile` ở thư mục gốc. Trên điện thoại thật, cài **Expo Go** rồi quét mã QR. Máy tính chỉ cần để nạp code lúc phát triển; bản build cài lên máy chạy độc lập.

### Tính năng

- 5 tab: Trang chủ (số dư, thu, chi, so với tháng trước, ngân sách, giao dịch gần đây, biểu đồ), Giao dịch, Thống kê, Ngân sách, Thêm (Danh mục, Nhắc nhở, Quản lý dữ liệu, Cài đặt).
- Giao dịch: danh sách nhóm theo ngày, cuộn để tải thêm, tìm kiếm, bộ lọc trong bottom sheet (loại, khoảng ngày, danh mục, phương thức, sắp xếp); thêm/sửa với bàn phím số, chip danh mục và phương thức, bộ chọn ngày giờ của hệ điều hành; xóa có xác nhận và hoàn tác.
- Danh mục (tạo, sửa, lưu trữ, chuyển giao dịch rồi xóa), ngân sách (tổng và theo danh mục, sao chép từ tháng trước), thống kê theo khoảng thời gian, nhắc nhở, thông báo đến hạn, ngưỡng cảnh báo.
- Phương thức thanh toán: chỉ hiển thị và chọn, vì API hiện chỉ có `GET /payment-methods` (nhập Excel có thể tạo thêm phương thức mới).
- Nhập/xuất Excel và sao lưu/khôi phục JSON, xử lý ngay trên máy: chọn tệp bằng trình chọn tệp của hệ thống, xem trước rồi mới xác nhận; tệp tải về được đưa qua share sheet (lưu vào Files, Drive…), không cần quyền truy cập bộ nhớ.
- 5 theme và chế độ sáng/tối/theo hệ thống của web, tiếng Việt và tiếng Anh. Lựa chọn lưu trên máy (AsyncStorage). Trên mobile, Glass dùng nền đặc thay cho hiệu ứng mờ, Terminal dùng font monospace của hệ thống.

### Dùng chung với web

- Kiểu dữ liệu của API: `mobile/src/api/types.ts` chỉ `export type` từ `frontend/src/api/types.ts`.
- Bản dịch: mobile nạp `frontend/src/i18n/locales/{vi,en}.ts` (object thuần) và chỉ thêm chuỗi riêng trong `mobile/src/i18n/mobile.*.ts`. Sửa một khóa ở web thì `npm run typecheck` của mobile sẽ báo nếu mobile đang dùng khóa đó.
- API trên thiết bị: `core/src`, cùng mã với web. Metro được phép đọc thư mục đó qua `metro.config.js`.
- Không dùng chung component hay code phụ thuộc DOM; `lib/money.ts` và `lib/date.ts` là bản sao của web vì bản gốc gắn với i18n của trình duyệt.

### Dữ liệu

- App chỉ dùng mạng cho quỹ mở: lấy giá NAV và lịch sử NAV từ Fmarket (gửi mã quỹ), tải báo cáo danh mục công khai từ `congcu.digiwealth.vn` (không gửi gì) và giá đóng cửa VN-Index, VN30 từ KBS (gửi mã chỉ số và khoảng ngày); mọi thứ khác chạy không cần mạng. Dữ liệu nghiệp vụ nằm trong SQLite trên máy; các cài đặt giao diện nằm trong AsyncStorage. Xem mục "Dữ liệu" ở trên về sao lưu và giới hạn.
- Lỗi duy nhất có thể gặp khi ghi là không lưu được xuống máy; khi đó app báo lỗi và dữ liệu cũ còn nguyên.
- Thao tác ghi không bao giờ tự chạy lại và nút lưu bị khóa trong lúc chờ, nên không tạo giao dịch trùng. Giao diện chỉ đổi sau khi việc ghi đã xong (không optimistic update).

### Nhắc nhở trên thiết bị

Ba phần tách biệt: nhắc nhở được lưu cùng dữ liệu trên máy; danh sách đến hạn do API tính và hiện trong app (biểu tượng chuông); và, khi người dùng bật *Thông báo trên thiết bị này*, điện thoại tự hẹn thông báo cục bộ theo các nhắc nhở đã tải. App chỉ xin quyền thông báo khi bật mục này.

Giới hạn: lịch thông báo được đặt lại mỗi khi mở app và mỗi khi nhắc nhở thay đổi; nhắc hằng ngày vẫn báo dù hôm đó đã ghi giao dịch; nhắc hằng tháng báo lúc 09:00 và bị bỏ qua ở tháng không có ngày đó (ví dụ ngày 31). Trên Android nên thử thông báo bằng development build: Expo Go không còn hỗ trợ đầy đủ `expo-notifications`.

### Thông báo ngân hàng (chỉ Android)

*Thêm → Thông báo ngân hàng* biến thông báo biến động số dư của các app ngân hàng thành giao dịch, để không phải gõ lại.

- **Bật.** Cấp *quyền truy cập thông báo* cho ứng dụng trong cài đặt hệ thống (màn hình có nút mở), rồi bật các app ngân hàng muốn theo dõi. Với bản cài từ file APK, Android 13 trở lên chặn quyền này cho tới khi bạn vào *Thông tin ứng dụng → menu góc trên → Cho phép cài đặt bị hạn chế*.
- **Ghi lại.** Một service native (`mobile/modules/bank-notifications`) giữ thông báo của đúng các app đã bật, kể cả khi ứng dụng đang đóng. Thông báo của app khác không bao giờ được lưu. Chỉ thông báo đến **sau** khi bật mới được ghi: Android không cho đọc lại thông báo cũ.
- **Duyệt.** Chọn khoảng ngày → mỗi thông báo hiện thành một bản nháp (thu hay chi, số tiền, ngày giờ, nội dung) do `core/` tách ra. Trường nào thông báo không ghi rõ thì để trống, không đoán. Sửa từng dòng, gán danh mục và phương thức cho nhiều dòng cùng lúc, bỏ dòng không cần (mã OTP, quảng cáo).
- **Lưu.** Mọi dòng đã chọn được ghi trong một lần: hoặc tất cả, hoặc không dòng nào, kèm lý do của từng dòng bị từ chối. Dòng trùng loại, số tiền, ngày và giờ với một giao dịch đã có được đánh dấu *Đã ghi rồi* và mặc định không chọn.
- **Nơi lưu.** Thông báo chưa xử lý nằm trong một database riêng ở vùng không sao lưu của Android, không thuộc dữ liệu thu chi: chúng không tính vào số dư, không có trong file sao lưu, và không được gửi đi đâu.

**Android 15 trở lên** che nội dung những thông báo hệ thống cho là mã dùng một lần trước khi ứng dụng đọc được, và một thông báo biến động số dư có số tài khoản ngắn có thể bị xếp vào loại đó. Khi ấy bản nháp chỉ có dòng chữ báo nội dung bị ẩn. Để ứng dụng đọc được, nối điện thoại với máy tính và chạy một lần, rồi tắt và bật lại quyền truy cập thông báo:

```bash
adb shell appops set com.hieucoconut02.moneymanagement RECEIVE_SENSITIVE_NOTIFICATIONS allow
```

Bộ tách hiện nhận các mẫu chung (dấu `+`/`-` đi kèm số tiền, `VND`/`đ`, ngày giờ, phần sau `ND:`/`Nội dung:`, bỏ qua số dư). Quy tắc riêng cho một ngân hàng chỉ được thêm khi có thông báo thật của ngân hàng đó làm mẫu test (`core/src/lib/bank-notification.test.ts`).

### Quét QR thanh toán

Nút quét ở đầu màn hình *Tổng quan* (hoặc *Thêm → Quét QR thanh toán*) mở camera để đọc mã VietQR, rồi điền sẵn một khoản chi.

- **Cài đặt.** *Cài đặt → Thanh toán QR* chọn app ngân hàng và tài khoản dùng mặc định. Đây là lựa chọn của điện thoại, không nằm trong dữ liệu thu chi hay file sao lưu. Chưa chọn app thì chọn ngay khi trả.
- **Xác nhận.** Màn hình hiện ngân hàng và số tài khoản người nhận, và điền sẵn số tiền, nội dung, tài khoản và phương thức *Ngân hàng*. Bạn chọn danh mục và sửa được mọi trường. Mã không đọc được (mã MoMo, ZaloPay, mã hỏng) có thể quét lại hoặc tự nhập.
- **Chuyển khoản.** Không ngân hàng nào cho app khác mở thẳng màn chuyển tiền đã điền sẵn (đường dẫn của VietQR bỏ hết thông tin trên Android). Vì vậy nút *Chuyển khoản* lưu ảnh mã QR của khoản này vào thư viện ảnh, dựng lại với số tiền trong form, rồi mở app ngân hàng. Trong app ngân hàng, chọn *Quét QR*, chọn ảnh vừa lưu: người nhận, số tiền và nội dung đã đủ, chỉ cần xác nhận. Nội dung chuyển khoản là nội dung của mã, hoặc ghi chú bạn nhập (bỏ dấu, tối đa 25 ký tự) khi mã không có. Khoản nhập tay không có mã nên chỉ mở app ngân hàng.
- **Lưu.** App ngân hàng không báo lại kết quả, nên khi bạn quay về, app hỏi đã chuyển xong chưa. Chỉ khi bạn trả lời *Đã chuyển* thì khoản chi mới được lưu. Nếu Android tắt app trong lúc bạn ở app ngân hàng, hãy quét lại mã.

### Bảo mật

Dữ liệu không rời điện thoại. Chỉ có ba kết nối mạng: tới Fmarket để lấy giá NAV, chỉ mang mã quỹ, tới `congcu.digiwealth.vn` để tải báo cáo danh mục quỹ công khai, không mang gì của bạn, và tới KBS để lấy giá VN-Index, VN30, chỉ mang mã chỉ số và khoảng ngày; *Chuyển khoản* mở thẳng app ngân hàng, không qua máy chủ nào. Ảnh mã QR được lưu vào thư viện ảnh của máy (chỉ xin quyền thêm ảnh, không xin quyền đọc ảnh). Nó nằm trong vùng lưu trữ riêng của app và không được mã hóa thêm ngoài cơ chế của hệ điều hành: ai mở khóa được máy và mở app là xem được. File sao lưu là JSON đọc được, nên hãy giữ nó ở nơi bạn tin tưởng.

### Kiểm tra

Chạy trong `mobile/`:

| Lệnh | Phạm vi |
|---|---|
| `npm run typecheck` | TypeScript, gồm cả khóa bản dịch |
| `npm run lint` | ESLint (`eslint-config-expo`) |
| `npm test` | 28 test: định dạng và đọc số tiền, ngày, kiểm tra tệp, lịch thông báo; API client trên `core/` thật (dữ liệu mặc định, ghi, thống kê, yêu cầu bị từ chối, sao lưu, lưu thất bại); form giao dịch (validation, giá trị được lưu, làm mới cache, lưu bị từ chối) |
| `npx expo export --platform android --platform ios` | Metro bundle cho hai nền tảng |
| `npx expo-doctor` | Kiểm tra cấu hình và phiên bản dependency |

Chưa có test E2E tự động trên thiết bị (Maestro cần emulator).

### Build và phát hành

Dùng EAS Build (không cần Android Studio hay Xcode trên máy):

```bash
cd mobile
npx eas-cli@latest login
npx eas-cli@latest build:configure                                 # tạo eas.json, gắn project với tài khoản Expo
npx eas-cli@latest build --platform android --profile preview      # APK cài thử (đặt distribution: internal, buildType: apk trong eas.json)
npx eas-cli@latest build --platform android --profile production   # AAB cho Google Play
npx eas-cli@latest build --platform ios --profile production       # cần tài khoản Apple Developer
npx eas-cli@latest submit --platform android                       # hoặc ios
```

Trước khi build: không có biến môi trường nào phải đặt; đổi `android.package` và `ios.bundleIdentifier` trong `mobile/app.json` nếu cần; thay icon và splash trong `mobile/assets/` (hiện là ảnh mẫu của Expo). Development build để thử thông báo trên Android: `npx eas-cli@latest build --profile development --platform android`, hoặc `npx expo run:android` nếu máy có Android SDK.

#### Build trên máy và cài qua cáp USB (Android)

Không tốn lượt build của EAS. Cần Android SDK (đặt `ANDROID_HOME`, có `platform-tools/adb`) và JDK 17.

1. Trên điện thoại: bật *Tùy chọn nhà phát triển* → *Gỡ lỗi USB*, cắm cáp, chấp nhận máy tính. `adb devices` phải hiện máy ở trạng thái `device`.
2. Lấy keystore của EAS để bản build cài đè lên bản đang có mà giữ nguyên dữ liệu (Android chỉ cho cài đè khi cùng chữ ký):

   ```bash
   cd mobile
   npx eas-cli@latest credentials --platform android   # chọn production → Keystore → Download, lưu file .jks trong mobile/
   ```

   **Chưa từng build bằng EAS** (lần đầu cài qua cáp luôn)? Tự tạo keystore bằng `keytool` (có sẵn trong JDK):

   ```bash
   cd mobile
   keytool -genkeypair -v -storetype JKS -keystore moni-note.jks -alias moni-note -keyalg RSA -keysize 2048 -validity 10000
   ```

   Lệnh hỏi mật khẩu và vài thông tin tên/tổ chức (điền gì cũng được). Cất file `.jks` và mật khẩu ở nơi an toàn ngoài repo: mất nó thì không cài đè được nữa, phải gỡ app (mất dữ liệu). Sau này muốn build bằng EAS mà vẫn cài đè được, đưa chính keystore này lên EAS: `npx eas-cli@latest credentials --platform android` → production → Keystore → *Set up a new keystore* → *upload*, nhập đúng alias và mật khẩu. Nếu để EAS tự tạo keystore mới thì bản EAS và bản build trên máy sẽ không cài đè lên nhau được.

   File `.jks` đã nằm trong `.gitignore`. Mật khẩu và alias để ngoài repo, trong `~/.gradle/gradle.properties`:

   ```properties
   MM_RELEASE_STORE_FILE=E:/duong-dan/toi/mobile/ten-file.jks
   MM_RELEASE_STORE_PASSWORD=...
   MM_RELEASE_KEY_ALIAS=...
   MM_RELEASE_KEY_PASSWORD=...
   ```

3. Tạo thư mục native (nằm trong `.gitignore`, tạo lại khi đổi `app.json` hoặc thêm module native):

   ```bash
   CI=1 npx expo prebuild -p android --clean --no-install
   git checkout package.json   # prebuild sửa script ios, bỏ thay đổi đó
   ```

   `prebuild --clean` xóa `android/`, nên mỗi lần chạy lại phải thêm chữ ký vào `android/app/build.gradle`:

   ```groovy
   signingConfigs {
       debug { ... }
       if (findProperty('MM_RELEASE_STORE_FILE')) {
           release {
               storeFile file(findProperty('MM_RELEASE_STORE_FILE'))
               storePassword findProperty('MM_RELEASE_STORE_PASSWORD')
               keyAlias findProperty('MM_RELEASE_KEY_ALIAS')
               keyPassword findProperty('MM_RELEASE_KEY_PASSWORD')
           }
       }
   }
   buildTypes {
       release {
           signingConfig findProperty('MM_RELEASE_STORE_FILE') ? signingConfigs.release : signingConfigs.debug
           ...
       }
   }
   ```

   Không có keystore thì bản build ký bằng khóa debug: vẫn cài được, nhưng phải gỡ bản cũ trước (mất dữ liệu, nhớ sao lưu).

4. Build và cài:

   ```bash
   cd android
   ./gradlew assembleRelease                                  # Windows: gradlew.bat assembleRelease
   adb install -r app/build/outputs/apk/release/app-release.apk
   ```

   `-r` cài đè và giữ dữ liệu. Lỗi `INSTALL_FAILED_UPDATE_INCOMPATIBLE` nghĩa là chữ ký khác bản đang cài (xem bước 2). Nhớ tăng `version` và `android.versionCode` trong `app.json` trước khi build bản phát hành.

## Roadmap

- Đồng bộ dữ liệu giữa các thiết bị (hiện chuyển bằng file sao lưu); cần một nơi lưu chung, ví dụ tài khoản đám mây của người dùng.
- Thông báo của web khi đã đóng tab.
- Test E2E trên thiết bị cho mobile (Maestro).
- Người dùng tự tạo phương thức thanh toán.
- Giao dịch định kỳ tự ghi, thay vì chỉ nhắc.
- Nhập danh mục, ngân sách từ Excel; ánh xạ tên chưa khớp ngay trong bản xem trước.
- Sao lưu tự động theo lịch.
- Nhiều loại tiền tệ.
