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
| Backend | NestJS 11, TypeScript, Prisma 6, SQLite, class-validator, Swagger |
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
│   │   ├── app.setup.ts     pipe, filter, prefix dùng chung cho server và e2e test
│   │   └── main.ts
│   └── test/                e2e test của API
├── frontend/
│   └── src/
│       ├── api/             client fetch, kiểu dữ liệu, hook TanStack Query
│       ├── components/      ui, Modal, charts, AppLayout
│       ├── features/        dashboard, transactions, statistics, budgets, categories, reminders, settings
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
| `npm test -w backend` | Unit test: tiện ích ngày/tiền, tiến độ ngân sách, logic thông báo |
| `npm run test:e2e -w backend` | 45 test gọi API thật trên một SQLite mới tạo từ migration |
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

Quy ước:

- Danh sách trả `{ data, meta: { page, pageSize, total } }`.
- Lỗi trả `{ statusCode, message, error }`. `400` khi dữ liệu không hợp lệ, `404` khi không tìm thấy, `409` khi trùng hoặc đang được sử dụng.
- Xóa danh mục còn giao dịch trả `409` kèm `transactionCount`. Client chọn lưu trữ danh mục, hoặc gọi lại với `reassignTo` để chuyển giao dịch sang danh mục khác rồi xóa.

## Nhắc nhở và thông báo

Thông báo được tính tại thời điểm gọi `GET /notifications` từ nhắc nhở, ngân sách và giao dịch, nên backend không cần tác vụ chạy nền. Web hỏi lại mỗi phút và hiển thị ở biểu tượng chuông. Người dùng có thể bật thêm thông báo của trình duyệt, nhưng chỉ nhận được khi app đang mở trong một tab. Nhận thông báo khi đã đóng tab cần Web Push (service worker, khóa VAPID, HTTPS) và nằm trong roadmap.

## Roadmap

- Đăng nhập và nhiều người dùng (thay `@CurrentUserId()`, thêm guard).
- App mobile React Native dùng chung API.
- Web Push và push trên mobile cho nhắc nhở.
- Người dùng tự tạo phương thức thanh toán.
- Giao dịch định kỳ tự ghi, thay vì chỉ nhắc.
- Nhập/xuất dữ liệu (CSV), sao lưu.
- Nhiều loại tiền tệ.
