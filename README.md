# Money Management

Ứng dụng web quản lý thu chi cá nhân: ghi giao dịch, xem tổng quan theo tháng, thống kê bằng biểu đồ, đặt ngân sách và nhận nhắc nhở. Ứng dụng chạy cục bộ cho một người dùng, dữ liệu nằm trong một tệp SQLite trên máy.

## Kiến trúc

```text
React Web (frontend/)          React Native (sau này)
        │                              │
        └──────────── REST ────────────┘
                       │
              NestJS API (backend/)   /api/v1
                       │
                Prisma → SQLite
```

- Backend làm toàn bộ phép tính về tiền (tổng, phần trăm, tiến độ ngân sách, thông báo đến hạn). Frontend chỉ định dạng và hiển thị.
- API không gắn với màn hình nào: Dashboard của web được ghép từ ba endpoint thống kê dùng chung, app mobile có thể gọi lại đúng các endpoint đó.
- Chưa có đăng nhập. Mọi bảng dữ liệu đã có `userId`, và backend lấy người dùng hiện tại qua một decorator duy nhất (`@CurrentUserId()`), nên thêm xác thực sau này không phải sửa service.

## Tech stack

| Phần | Công nghệ |
|---|---|
| Backend | NestJS 11, TypeScript, Prisma 6, SQLite, class-validator, Swagger, ExcelJS |
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS 4, TanStack Query, React Router, react-hook-form + zod, Recharts, sonner |
| Test | Jest + supertest (backend), Vitest + Testing Library (frontend), Playwright (trình duyệt) |

## Cấu trúc thư mục

```text
money-management/
├── backend/
│   ├── prisma/              schema.prisma, migrations/
│   ├── src/
│   │   ├── common/          tiện ích ngày, tiền, validator, filter lỗi, @CurrentUserId
│   │   ├── prisma/          PrismaService, SeedService (tạo dữ liệu mặc định lần đầu)
│   │   ├── transactions/    categories/  payment-methods/  budgets/
│   │   ├── statistics/      reminders/   notifications/    settings/
│   │   ├── data/            nhập/xuất Excel, sao lưu và khôi phục JSON
│   │   ├── app.setup.ts     pipe, filter, prefix dùng chung cho server và e2e test
│   │   └── main.ts
│   └── test/                e2e test của API
├── frontend/
│   └── src/
│       ├── api/             client fetch, kiểu dữ liệu, hook TanStack Query
│       ├── components/      ui, Modal, charts, AppLayout
│       ├── features/        dashboard, transactions, statistics, budgets, categories, reminders, settings, data
│       ├── lib/             định dạng tiền, ngày, theme (danh sách theme, ThemeProvider)
│       └── themes.css       design token của từng theme, cho cả chế độ sáng và tối
├── e2e/                     Playwright test cho các luồng chính, ngôn ngữ và theme
└── playwright.config.ts
```

## Cài đặt

Cần Node.js 22 trở lên.

```bash
npm install                                  # cài cho cả backend và frontend (npm workspaces)
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env       # không bắt buộc, giá trị mặc định đã chạy được
npm run db:deploy -w backend                 # tạo database từ migration
npm run dev                                  # API: http://localhost:3000, Web: http://localhost:5173
```

Lần đầu khởi động trên database trống, backend tự tạo người dùng cục bộ, 13 danh mục, 5 phương thức thanh toán và một nhắc nhở hằng ngày.

## Biến môi trường

`backend/.env`

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `DATABASE_URL` | `file:./dev.db` | Tệp SQLite, đường dẫn tính từ `backend/prisma/` |
| `PORT` | `3000` | Cổng của API |
| `CORS_ORIGIN` | `http://localhost:5173` | Các origin được phép, cách nhau bằng dấu phẩy; `*` cho phép tất cả |

`frontend/.env`

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `VITE_API_PROXY_TARGET` | `http://localhost:3000` | Nơi Vite dev server chuyển tiếp `/api` |
| `VITE_API_URL` | `/api/v1` | URL gốc mà app gọi; đặt URL đầy đủ khi API ở origin khác |

## Database

- Schema: `backend/prisma/schema.prisma`.
- Tiền lưu bằng số nguyên VND (`BIGINT`), không dùng số thực. Mỗi khoản tối đa 999.999.999.999đ nên mọi tổng đều nằm trong vùng số nguyên an toàn của JavaScript.
- Ngày giao dịch lưu dạng `YYYY-MM-DD` và giờ dạng `HH:mm` theo giờ người dùng nhập, nên gom theo ngày/tháng không phụ thuộc múi giờ. `createdAt`/`updatedAt` là UTC.
- Giao dịch dùng soft delete (`deletedAt`), danh mục dùng lưu trữ (`archivedAt`).
- Các ràng buộc `CHECK` (số tiền > 0, loại hợp lệ, ngày trong tháng 1–31) được thêm tay vào SQL của migration vì Prisma không sinh ra chúng. Nếu một migration sau này dựng lại bảng, cần thêm lại các `CHECK` đó.

```bash
npm run db:migrate -w backend    # tạo và áp dụng migration mới khi sửa schema (dev)
npm run db:deploy  -w backend    # áp dụng các migration đã có
npm run db:studio  -w backend    # mở Prisma Studio để xem dữ liệu
```

Chuyển sang PostgreSQL: đổi `provider` trong `schema.prisma`, đổi `DATABASE_URL`, tạo lại migration. Code không dùng SQL riêng của SQLite.

## Lệnh phát triển

| Lệnh (chạy ở thư mục gốc) | Tác dụng |
|---|---|
| `npm run dev` | Chạy API và web cùng lúc, tự nạp lại khi sửa code |
| `npm run lint` | ESLint cho backend, oxlint cho frontend |
| `npm run build` | Build backend (`backend/dist`) và frontend (`frontend/dist`) |
| `npm run start:prod -w backend` | Chạy API đã build |
| `npm run preview -w frontend` | Xem thử bản build của web |

## Test

| Lệnh | Phạm vi |
|---|---|
| `npm test -w backend` | Unit test: tiện ích ngày/tiền, tiến độ ngân sách, logic thông báo, đọc ô Excel, kiểm tra file sao lưu |
| `npm run test:e2e -w backend` | 64 test gọi API thật trên một SQLite mới tạo từ migration, gồm nhập/xuất Excel, khôi phục và rollback |
| `npm test -w frontend` | Định dạng tiền/ngày, form giao dịch, bản dịch, token và độ tương phản của từng theme |
| `npm test` | Cả ba nhóm trên |
| `npm run test:ui` | Playwright: các luồng chính, hai ngôn ngữ và từng theme ở mọi kích thước màn hình |

`npm run test:ui` tự khởi động một API riêng (cổng 3100, `backend/prisma/e2e.db`) và một Vite riêng (cổng 5174), không đụng tới database dev. Cấu hình đang dùng Chrome cài sẵn trên máy; nếu muốn dùng Chromium của Playwright thì chạy `npx playwright install chromium` và bỏ dòng `channel` trong `playwright.config.ts`.

## Giao diện (theme)

Trong **Cài đặt → Giao diện** có hai lựa chọn độc lập, lưu riêng trên từng trình duyệt:

- **Phong cách**: Mặc định, Terminal (monospace, viền rõ, không bóng), Tối giản, Kính mờ (nền mờ trong suốt), Nhẹ nhàng (màu dịu, bo tròn).
- **Chế độ màu**: Sáng, Tối hoặc Theo hệ thống. Theme nào cũng có đủ hai chế độ.

Theme chỉ đổi cách hiển thị: mỗi theme là một bộ CSS variable trong `frontend/src/themes.css`, được chọn bằng thuộc tính `data-theme` trên `<html>`. Component không biết theme nào đang bật, và dữ liệu, phép tính, API không liên quan tới theme. Cách thêm theme mới và danh sách token nằm trong `frontend/CLAUDE.md`, mục **Themes**.

## API

Tài liệu Swagger: <http://localhost:3000/api/docs> (JSON ở `/api/docs-json`). Mọi đường dẫn bắt đầu bằng `/api/v1`.

| Tài nguyên | Endpoint |
|---|---|
| Giao dịch | `GET /transactions` (`page`, `pageSize`, `from`, `to`, `type`, `categoryId`, `paymentMethodId`, `q`, `sort`), `POST /transactions`, `GET/PATCH/DELETE /transactions/:id`, `POST /transactions/:id/restore` |
| Danh mục | `GET /categories` (`type`, `includeArchived`), `POST /categories`, `PATCH /categories/:id`, `DELETE /categories/:id` (`reassignTo`), `POST /categories/:id/archive`, `POST /categories/:id/restore` |
| Phương thức | `GET /payment-methods` |
| Ngân sách | `GET /budgets?month=YYYY-MM`, `POST /budgets`, `PATCH/DELETE /budgets/:id`, `POST /budgets/copy` |
| Thống kê | `GET /statistics/summary`, `GET /statistics/categories` (`type`), `GET /statistics/timeseries` (`granularity=day\|month`); tất cả nhận `from`, `to` |
| Nhắc nhở | `GET/POST /reminders`, `PATCH/DELETE /reminders/:id` |
| Thông báo | `GET /notifications` (`date`, `time`), `POST /notifications/dismiss` |
| Cài đặt | `GET/PATCH /settings` |
| Excel | `GET /data/excel/template`, `GET /data/excel/export` (`scope=transactions\|all` và các bộ lọc của `GET /transactions`), `POST /data/excel/preview`, `POST /data/excel/import`, `POST /data/excel/errors` (`createMissing`, `importDuplicates`) |
| Sao lưu | `GET /data/backup`, `POST /data/backup/preview?mode=replace\|merge`, `POST /data/backup/restore?mode=replace\|merge` |

Quy ước:

- Danh sách trả `{ data, meta: { page, pageSize, total } }`.
- Lỗi trả `{ statusCode, message, error }`. `400` khi dữ liệu không hợp lệ, `404` khi không tìm thấy, `409` khi trùng hoặc đang được sử dụng.
- Các endpoint `POST /data/...` nhận file ở trường multipart `file`. `preview` không ghi gì; `import` / `restore` nhận lại cùng file và kiểm tra lại từ đầu. File sao lưu không hợp lệ trả `400` kèm `errors: string[]`.
- Xóa danh mục còn giao dịch trả `409` kèm `transactionCount`. Client chọn lưu trữ danh mục, hoặc gọi lại với `reassignTo` để chuyển giao dịch sang danh mục khác rồi xóa.

## Nhập, xuất và sao lưu dữ liệu

Tất cả nằm trong **Cài đặt**, ở hai nhóm *Excel* và *Sao lưu & khôi phục*. Trang Giao dịch có thêm nút **Xuất Excel** cho bộ lọc đang xem. Mọi kiểm tra và mọi thao tác ghi đều chạy ở backend; trình duyệt chỉ gửi file và hiển thị kết quả.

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

**Quy trình nhập.** Chọn file → backend đọc và trả về bản xem trước (tổng số dòng, số dòng hợp lệ, lỗi, trùng lặp, lý do của từng dòng kèm số dòng, vài dòng đầu sẽ được nhập) → người dùng bấm *Nhập N giao dịch* → kết quả. Bước xem trước không ghi gì. Bước nhập gửi lại cùng file, backend kiểm tra lại từ đầu rồi ghi các dòng hợp lệ trong **một** transaction của database: hoặc ghi hết, hoặc không ghi gì.

- **Dòng lỗi** không bao giờ được nhập và không được tự sửa thành giá trị mặc định. Sau khi nhập có thể tải `transactions-errors.xlsx`: các dòng lỗi kèm cột `Error`, sửa xong nhập lại chính file đó.
- **Dòng trùng lặp** là dòng có cùng loại, số tiền, ngày, giờ, danh mục, phương thức và ghi chú với một giao dịch đang có, hoặc với một dòng phía trên trong cùng file. Mặc định chúng bị bỏ qua, nên nhập lại cùng một file không tạo thêm giao dịch. Tùy chọn *Nhập cả các dòng trùng lặp* dành cho trường hợp chúng thật sự là hai giao dịch.
- **Danh mục / phương thức chưa có** là lỗi của dòng đó. Giao dịch không bao giờ bị gán sang danh mục khác. Tùy chọn *Tạo danh mục và phương thức thanh toán chưa có* cho phép tạo mới (biểu tượng mặc định, sửa lại ở trang Danh mục); bản xem trước liệt kê những gì sẽ được tạo. Tên được so khớp chính xác trước, sau đó mới bỏ qua hoa thường khi chỉ có đúng một kết quả.

**Xuất.** Nút ở trang Giao dịch xuất **toàn bộ** giao dịch khớp bộ lọc đang xem (kể cả ô tìm kiếm và thứ tự sắp xếp), không chỉ trang đang hiển thị. Hộp thoại trong Cài đặt cho chọn loại, tháng, khoảng ngày, danh mục, phương thức, hoặc *Toàn bộ dữ liệu*: một file có các sheet `Transactions`, `Categories`, `Payment Methods`, `Budgets`, `Reminders`. Tên file: `transactions-2026-10.xlsx` (đúng một tháng), `transactions-<từ>_<đến>.xlsx`, `transactions-all-<ngày>.xlsx`, `money-management-<ngày>.xlsx`.

Số tiền được ghi là số nguyên (định dạng hiển thị `#,##0`, giá trị không đổi). Ngày và giờ được ghi dạng chữ `YYYY-MM-DD` và `HH:mm`, đúng như lưu trong database. File xuất dùng cùng các cột với file mẫu nên nhập lại được ngay.

**Ngày giờ và múi giờ.** Ngày giao dịch là ngày theo lịch mà người dùng đã nhập, không phải một thời điểm, nên không có phép đổi múi giờ nào trên đường đi. Ô ngày của Excel được đọc bằng các thành phần UTC của nó, tức đúng ngày giờ Excel hiển thị, dù server ở múi giờ nào.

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

**Phiên bản.** `version` tăng mỗi khi cấu trúc thay đổi. File có phiên bản mới hơn ứng dụng đang chạy bị từ chối, không khôi phục một phần. Khi có phiên bản 2, file phiên bản 1 sẽ được nâng lên bằng một bước chuyển đổi `1 → 2` chạy trước bước kiểm tra (xem `backend/src/data/backup.ts`).

**Kiểm tra trước khi ghi.** JSON hợp lệ, đúng `format`, `version` được hỗ trợ, đủ mọi nhóm dữ liệu, đúng kiểu từng trường, không có trường lạ, số tiền là số nguyên trong giới hạn, ngày có thật, `id` không trùng trong một nhóm, các khóa duy nhất không trùng (tên danh mục theo loại, tên phương thức, ngân sách theo tháng), mọi tham chiếu đều trỏ tới bản ghi có trong file và đúng loại. File tối đa 20 MB và 200.000 bản ghi. Chỉ cần một lỗi là cả file bị từ chối kèm danh sách lý do, và không có gì được ghi.

**Quy trình khôi phục.** Chọn file → backend kiểm tra và trả về bản xem trước (thời điểm sao lưu, phiên bản, số bản ghi từng loại sẽ thêm / bỏ qua / xóa) → chọn chế độ → xác nhận → kết quả. Sau khi khôi phục, mọi trang tự tải lại dữ liệu, không cần tải lại trình duyệt.

| Chế độ | Việc được làm | Dùng khi |
|---|---|---|
| **Thay thế toàn bộ** | Xóa toàn bộ dữ liệu hiện tại rồi ghi lại đúng bản sao lưu, giữ nguyên `id` và các mốc thời gian. Có hộp thoại xác nhận và nút sao lưu dữ liệu hiện tại trước | Chuyển sang thiết bị mới, quay về trạng thái cũ |
| **Hợp nhất** | Chỉ thêm những gì chưa có. Không sửa, không xóa gì đang có. Bản ghi thêm vào nhận `id` mới và các tham chiếu được ánh xạ lại | Gộp dữ liệu của hai máy |

Quy tắc nhận diện bản ghi khi hợp nhất:

- Danh mục: cùng loại và tên. Phương thức thanh toán: cùng tên. Ngân sách: cùng tháng và danh mục. Bản đang có được giữ nguyên; nếu chi tiết khác nhau (biểu tượng, màu, số tiền) thì được đếm là *khác biệt* trong bản xem trước, không bị ghi đè.
- Giao dịch và nhắc nhở: mọi trường đều giống nhau. Các bản ghi giống nhau được ghép từng cặp một, nên hai lần mua giống hệt nhau trong file vẫn là hai giao dịch, và hợp nhất lại cùng một file không thêm gì.
- Cài đặt và các thông báo đã bỏ qua chỉ được khôi phục ở chế độ *Thay thế toàn bộ*.

**An toàn.** Cả hai chế độ chạy trong một transaction của database. Nếu có lỗi ở bất kỳ bước nào, mọi thay đổi được hoàn tác và dữ liệu cũ còn nguyên; API chỉ trả về một thông báo chung, không lộ chi tiết nội bộ.

**Chuyển sang thiết bị khác.** Trên máy A: Cài đặt → *Xuất bản sao lưu*. Chép file sang máy B, cài và chạy ứng dụng. Trên máy B: Cài đặt → *Khôi phục từ bản sao lưu* → chọn file → xem bản xem trước → *Thay thế toàn bộ* → xác nhận.

## Nhắc nhở và thông báo

Thông báo được tính tại thời điểm gọi `GET /notifications` từ nhắc nhở, ngân sách và giao dịch, nên backend không cần tác vụ chạy nền. Web hỏi lại mỗi phút và hiển thị ở biểu tượng chuông. Người dùng có thể bật thêm thông báo của trình duyệt, nhưng chỉ nhận được khi app đang mở trong một tab. Nhận thông báo khi đã đóng tab cần Web Push (service worker, khóa VAPID, HTTPS) và nằm trong roadmap.

## Roadmap

- Đăng nhập và nhiều người dùng (thay `@CurrentUserId()`, thêm guard).
- App mobile React Native dùng chung API.
- Web Push và push trên mobile cho nhắc nhở.
- Người dùng tự tạo phương thức thanh toán.
- Giao dịch định kỳ tự ghi, thay vì chỉ nhắc.
- Nhập danh mục, ngân sách từ Excel; ánh xạ tên chưa khớp ngay trong bản xem trước.
- Sao lưu tự động theo lịch.
- Nhiều loại tiền tệ.
