---
title: Savings Goals - Plan
type: feat
date: 2026-10-13
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Savings Goals - Plan

## Goal Capsule

- **Objective:** Người dùng đặt được một mục tiêu tiết kiệm có số tiền và thời hạn, biết mỗi tháng phải để ra bao nhiêu để kịp hạn, và xem được mình đã góp tới đâu, trên cả web và mobile với cùng một con số.
- **Means:** Hai loại bản ghi mới trong `core/` (KTD1), tiến độ tính lúc đọc bằng một hàm thuần (KTD2, KTD4), sao lưu phiên bản 3 (KTD5), một trang web và hai màn hình mobile (KTD7).
- **Authority:** Product Contract thắng về hành vi. KTD thắng về cơ chế. `core/CLAUDE.md`, `frontend/CLAUDE.md` và `mobile/CLAUDE.md` thắng mọi unit về quy ước code.
- **Execution profile:** Code, ba lớp (`core/`, `frontend/`, `mobile/`). Không có code native mới, nên không cần build lại Android.
- **Stop conditions:**
  - Dừng và hỏi nếu phải sửa một mục trong `core/src/__fixtures__/backend-answers.json` ngoài các câu trả lời về sao lưu và khôi phục (xem U1).
  - Dừng và hỏi nếu một thay đổi làm số dư, thống kê hoặc ngân sách đổi theo đóng góp (trái R7).
  - Dừng nếu một file sao lưu phiên bản 2 hợp lệ bị từ chối sau thay đổi.
- **Who finishes:** `ce-work` thực hiện U1 đến U4 theo thứ tự. Người dùng xem lại giao diện trên trình duyệt và trên máy ảo Android trước khi gộp.

---

## Product Contract

### Summary

Thêm mục "Mục tiêu tiết kiệm" vào cả web và mobile. Người dùng tạo mục tiêu với tên, số tiền cần đạt và thời hạn, rồi ghi từng lần đóng góp. Ứng dụng hiện số đã góp, số còn thiếu, phần trăm, trạng thái và số tiền cần tiết kiệm mỗi tháng. Mục tiêu và đóng góp đi theo file sao lưu.

### Problem Frame

Ứng dụng hiện trả lời câu hỏi "tiền đã đi đâu": giao dịch, ngân sách theo tháng, thống kê. Nó chưa giúp người dùng để dành cho một việc cụ thể như quỹ dự phòng, mua điện thoại hay một chuyến du lịch. Người dùng phải tự nhẩm mỗi tháng cần để ra bao nhiêu và tự nhớ mình đã góp được bao nhiêu.

Ứng dụng chỉ có một số dư chung, không có tài khoản hay ví riêng (`core/src/store.ts`). Vì vậy tiền dành cho mục tiêu không có chỗ nào để "chuyển sang", và mọi cách ghi đóng góp đều phải chọn giữa hai hướng: tách khỏi giao dịch, hoặc giả làm một khoản chi.

### Key Decisions

- **Đóng góp là bản ghi riêng, không phải giao dịch.** (session-settled: user-approved — chosen over ghi mỗi lần góp thành một khoản chi: khoản chi giả làm lệch báo cáo chi tiêu và ngân sách vì ứng dụng chỉ có một số dư chung) Governs R7.
- **Thời hạn là bắt buộc.** Không có thời hạn thì không tính được số tiền mỗi tháng, là thứ người dùng yêu cầu. Governs R1, R10.
- **Số tiền mỗi tháng tự tính lại theo phần còn thiếu.** Góp thiếu tháng này thì các tháng sau tăng lên, không có lịch góp cố định. Governs R10.
- **Không có thao tác rút tiền.** Muốn giảm thì sửa hoặc xóa lần đóng góp đã ghi. Governs R4, R5.
- **Mục tiêu đủ tiền vẫn ở lại danh sách với lịch sử của nó.** Trạng thái "hoàn thành" suy ra từ số đã góp, không cần người dùng bấm. Governs R9.
- **Tên mục tiêu không trùng nhau.** Nhờ vậy khi gộp một file sao lưu, "cùng một mục tiêu" có nghĩa rõ ràng. Governs R2, R13.

### Requirements

**Mục tiêu**

- R1. Người dùng tạo mục tiêu với tên, số tiền cần đạt (số nguyên VND, lớn hơn 0) và thời hạn (một ngày).
- R2. Hai mục tiêu không được trùng tên; tạo hoặc đổi tên thành tên đã có bị từ chối kèm lý do.
- R3. Người dùng sửa được tên, số tiền cần đạt và thời hạn bất cứ lúc nào. Xóa mục tiêu sẽ xóa luôn các lần đóng góp của nó, sau một bước xác nhận có nêu số lần đóng góp sẽ mất.

**Đóng góp**

- R4. Người dùng ghi một lần đóng góp cho một mục tiêu với số tiền (số nguyên VND, lớn hơn 0), ngày, và ghi chú tùy chọn.
- R5. Người dùng sửa và xóa được từng lần đóng góp.
- R6. Mỗi mục tiêu có lịch sử đóng góp, lần mới nhất ở trên.
- R7. Đóng góp không tạo giao dịch và không làm đổi số dư, thống kê hay ngân sách.

**Tiến độ**

- R8. Mỗi mục tiêu hiện số đã góp, số còn thiếu, phần trăm và thời hạn. Số còn thiếu không bao giờ âm; góp vượt mức thì phần trăm vượt 100.
- R9. Mỗi mục tiêu có đúng một trạng thái, luôn được viết ra bằng chữ: *hoàn thành* khi số đã góp đạt số cần đạt; *quá hạn* khi chưa đạt và thời hạn đã qua; *đang tiết kiệm* trong các trường hợp còn lại. Đúng ngày hết hạn vẫn là đang tiết kiệm.
- R10. Mục tiêu đang tiết kiệm hiện số tiền cần tiết kiệm mỗi tháng: số còn thiếu chia cho số tháng còn lại, làm tròn lên đến đồng. Số tháng còn lại đếm theo tháng lịch, tính cả tháng hiện tại và tháng có thời hạn. Mục tiêu hoàn thành hoặc quá hạn không hiện con số này.
- R11. Web và mobile hiện cùng một con số cho cùng một dữ liệu.

**Dữ liệu**

- R12. Dữ liệu đã lưu từ phiên bản trước mở lên bình thường, với danh sách mục tiêu rỗng.
- R13. File sao lưu chứa mục tiêu và đóng góp. Khôi phục kiểu thay thế mang về đúng những gì trong file. Khôi phục kiểu gộp giữ mục tiêu đang có khi trùng tên và không nhân đôi lần đóng góp giống hệt. File sao lưu của phiên bản trước vẫn khôi phục được.

**Giao diện**

- R14. Tính năng có trên web và mobile, bằng tiếng Việt và tiếng Anh, trong mọi theme, cả hai chế độ màu và mọi kích thước màn hình ứng dụng đang hỗ trợ.

### Acceptance Examples

- AE1. **Covers R10.** Hôm nay là 2026-10-13. Mục tiêu 12.000.000 đ, đã góp 2.000.000 đ, thời hạn 2027-02-28. Số tháng còn lại là 5 (tháng 10 đến tháng 2). Số tiền mỗi tháng là 2.000.000 đ.
- AE2. **Covers R10.** Còn thiếu 1.000.000 đ, còn 3 tháng. Số tiền mỗi tháng là 333.334 đ.
- AE3. **Covers R9, R10.** Thời hạn 2026-10-31, hôm nay 2026-10-13, còn thiếu 500.000 đ. Trạng thái đang tiết kiệm, còn 1 tháng, số tiền mỗi tháng là 500.000 đ.
- AE4. **Covers R9, R10.** Thời hạn 2026-10-12, hôm nay 2026-10-13, còn thiếu 500.000 đ. Trạng thái quá hạn, hiện số còn thiếu, không hiện số tiền mỗi tháng.
- AE5. **Covers R8, R9.** Mục tiêu 5.000.000 đ, đã góp 5.500.000 đ, thời hạn đã qua. Trạng thái hoàn thành, còn thiếu 0 đ, phần trăm 110.
- AE6. **Covers R13.** Ở đây có mục tiêu "Du lịch" 10.000.000 đ với một lần góp 1.000.000 đ ngày 2026-09-01. File sao lưu có "Du lịch" 8.000.000 đ với đúng lần góp đó và thêm một lần 2.000.000 đ ngày 2026-10-01. Gộp xong: vẫn một mục tiêu "Du lịch" 10.000.000 đ, hai lần góp, báo cáo ghi một xung đột ở mục tiêu.

### Scope Boundaries

Không làm trong kế hoạch này:

- Nhắc nhở hoặc thông báo cho mục tiêu.
- Tự động trích tiền định kỳ, lãi suất.
- Sheet mục tiêu trong file Excel, kể cả lựa chọn *Toàn bộ dữ liệu*. File sao lưu JSON là cách mang mục tiêu đi.
- Thẻ mục tiêu trên trang tổng quan.
- Biểu tượng, màu, hoặc lưu trữ (archive) cho mục tiêu.

Đã cân nhắc và không làm:

- **Từ chối thời hạn ở quá khứ khi tạo.** Mục tiêu như vậy hiện "quá hạn" ngay, người dùng thấy và sửa được. Sẽ đổi ý nếu người dùng thật hay nhập nhầm năm.
- **Chặn đóng góp vượt số cần đạt.** Góp dư là chuyện có thật; R8 đã nói cách hiển thị.
- **Chặn ngày đóng góp ở tương lai.** Không gây sai số nào ngoài chính con số người dùng nhập.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Hai collection mới trong `Data`: `goals` và `goalContributions`, schema 3.** Mỗi bản ghi có hình dạng của file sao lưu và lấy id từ `nextId`, như mọi collection khác. `upgrade()` thêm hai danh sách rỗng và hai bộ đếm id cho dữ liệu schema 1 và 2. Không lồng đóng góp vào trong mục tiêu, vì khi gộp sao lưu chúng cần được ghép từng cái một như giao dịch. Thực hiện R7, R12.
- KTD2. **Tiến độ được tính lúc đọc và không được lưu.** Một hàm thuần trong `core/src/lib/goal-progress.ts` nhận số cần đạt, tổng đã góp, thời hạn và ngày hôm nay, trả về đã góp, còn thiếu, phần trăm, trạng thái, số tháng còn lại và số tiền mỗi tháng. Trạng thái không phải một trường lưu trữ, nên không bao giờ lệch khỏi các lần đóng góp. Thực hiện R8 đến R11.
- KTD3. **"Hôm nay" đến từ request.** `GET /goals` và `GET /goals/:id` nhận `date` trong query và chỉ dùng đồng hồ khi thiếu, đúng quy tắc của `/notifications` trong `core/CLAUDE.md`. Hai app gửi `today()` như hook thông báo đang làm.
- KTD4. **Số tháng còn lại đếm theo tháng lịch, gồm cả hai đầu, tối thiểu 1.** So sánh trạng thái trên số nguyên và chuỗi ngày, không trên phần trăm đã làm tròn. Phần trăm lấy từ `percentOf()`. Số tiền mỗi tháng làm tròn lên để góp đủ từng tháng thì chắc chắn đạt. Cách đếm này không xét người dùng đã góp trong tháng hiện tại hay chưa; đó là cái giá của một quy tắc giải thích được trong một câu.
- KTD5. **File sao lưu lên phiên bản 3.** File phiên bản 1 và 2 được bổ sung hai danh sách rỗng trước khi kiểm tra, như cách phiên bản 1 được bổ sung `openingBalance`. Khi gộp: mục tiêu "giống nhau" là trùng tên (bản ở đây được giữ, tính là xung đột khi số cần đạt hoặc thời hạn khác); đóng góp "giống nhau" là mọi trường người dùng thấy đều bằng nhau sau khi đổi `goalId` sang mục tiêu ở đây, ghép một đối một. Đây là đúng cặp quy tắc danh mục và giao dịch trong `planMerge`. Thực hiện R13.
- KTD6. **Code mục tiêu nằm trong file riêng `core/src/goals.ts`.** Theo tiền lệ `core/src/bank-notifications.ts`; `handlers.ts` đã gần 600 dòng.
- KTD7. **Web: chi tiết mục tiêu mở trong `Modal` trên trang `/goals`. Mobile: chi tiết là một màn hình đẩy lên stack, `/goal?id=`.** Web giữ một route để các bộ kiểm tra bố cục theo trang chỉ thêm một dòng. Trên mobile, lịch sử dài cuộn tốt hơn trong một màn hình, và `/transaction` đã là tiền lệ cho màn hình nhận `id`.

### High-Level Technical Design

Dữ liệu:

```mermaid
erDiagram
  GOAL ||--o{ GOAL_CONTRIBUTION : has
  GOAL {
    int id
    string name
    int targetAmount
    string deadline
    string createdAt
    string updatedAt
  }
  GOAL_CONTRIBUTION {
    int id
    int goalId
    int amount
    string date
    string note
    string createdAt
    string updatedAt
  }
```

Quy tắc trạng thái (R9, R10), xét theo thứ tự từ trên xuống:

| Điều kiện | Trạng thái | Số tháng còn lại | Số tiền mỗi tháng |
|---|---|---|---|
| đã góp >= cần đạt | `completed` | không có | không có |
| thời hạn < hôm nay | `overdue` | không có | không có |
| còn lại | `active` | số tháng lịch từ tháng này đến tháng hết hạn, gồm cả hai | làm tròn lên (còn thiếu / số tháng) |

Các endpoint:

| Endpoint | Ghi | Trả về |
|---|---|---|
| `GET /goals?date=` | không | mọi mục tiêu kèm tiến độ và số lần đóng góp; chưa hoàn thành xếp trước theo thời hạn tăng dần, hoàn thành xếp sau |
| `GET /goals/:id?date=` | không | một mục tiêu kèm tiến độ và các lần đóng góp, mới nhất trước (ngày giảm dần, rồi id giảm dần) |
| `POST /goals` | có | mục tiêu vừa tạo kèm tiến độ |
| `PATCH /goals/:id` | có | mục tiêu sau khi sửa |
| `DELETE /goals/:id` | có | 204; xóa cả đóng góp của nó |
| `POST /goals/:id/contributions` | có | lần đóng góp vừa tạo |
| `PATCH /goals/:id/contributions/:id` | có | lần đóng góp sau khi sửa |
| `DELETE /goals/:id/contributions/:id` | có | 204 |

Một lần đóng góp chỉ được tìm thấy qua đúng mục tiêu của nó; sai mục tiêu là 404.

### Risks & Dependencies

- **Bộ câu trả lời tham chiếu.** `core/src/__fixtures__/backend-answers.json` có 9 báo cáo khôi phục chứa `counts`. Thêm hai collection làm các báo cáo đó có thêm hai khóa, và `version` của file sao lưu đổi thành 3. Các mục này phải sửa tay từng cái, không sinh lại cả file (`core/CLAUDE.md`).
- **Kiểm tra phiên bản trong E2E.** `e2e/transfer.spec.ts` đang mong `version: 2` và dùng `version: 3` làm "file mới hơn"; cả hai phải tăng lên một.
- **Thời gian chạy E2E.** Thêm `/goals` vào ba danh sách `PAGES` làm ba bài kiểm tra bố cục dài hơn; các `setTimeout` của chúng có thể phải nới.
- **Bản sao `lib/date.ts`.** `mobile/src/lib/date.ts` là bản sao của web. Nếu cần thêm một hàm định dạng ngày, thêm ở cả hai.

### Sources & Research

- `core/src/store.ts`: `Data`, `COLLECTIONS`, `seed()`, `upgrade()`, `nextId()`.
- `core/src/lib/backup-format.ts`: `ENTITIES`, `FIELDS`, `checkRelations()`, bước nâng cấp phiên bản 1.
- `core/src/backup.ts`: `Plan`, `planReplace`, `planMerge`, `apply`; cặp danh mục và giao dịch là mẫu cho cặp mục tiêu và đóng góp.
- `core/src/lib/budget-progress.ts` và test của nó: mẫu cho hàm tiến độ thuần.
- `core/src/opening-balance.test.ts`, `core/src/bank-notifications.test.ts`: mẫu cho file test API riêng, gồm cả nâng cấp dữ liệu cũ và sao lưu.
- `core/src/handlers.ts` (phần ngân sách và nhắc nhở), `core/src/index.ts` (`ROUTES`), `core/src/http.ts` (`parse`, `localDate`, `text`, `optional`, `blankToNull`).
- `frontend/src/features/budgets/`, `frontend/src/features/reminders/RemindersPage.tsx`: mẫu trang web có danh sách, form trong `Modal`, xác nhận xóa.
- `mobile/src/app/reminders.tsx`, `mobile/src/components/BankDrafts.tsx` và test của nó: mẫu màn hình mobile và test component trên `core/` thật.

---

## Implementation Units

### U1. Goal records in the stored data and the backup file

- **Goal:** `Data` và file sao lưu biết hai loại bản ghi mới; dữ liệu và file cũ vẫn mở được; khôi phục theo cả hai kiểu xử lý đúng mục tiêu và đóng góp.
- **Requirements:** R12, R13. Cites KTD1, KTD5.
- **Dependencies:** không có.
- **Files:**
  - `core/src/store.ts`
  - `core/src/lib/backup-format.ts`
  - `core/src/backup.ts`
  - `core/src/lib/i18n.ts` (nếu cần câu từ chối mới)
  - `core/src/goals.test.ts` (mới)
  - `core/src/__fixtures__/backend-answers.json`
  - `frontend/src/api/types.ts`
  - `frontend/src/i18n/locales/vi.ts`, `frontend/src/i18n/locales/en.ts`
  - `mobile/src/app/data.tsx`
  - `e2e/transfer.spec.ts`
- **Approach:**
  1. Khai báo hai interface bản ghi cạnh các interface `Backup*`, rồi đưa chúng vào `Data`, `COLLECTIONS` và `seed()` theo KTD1. Đổi `Data.schema` thành 3 và mở rộng `upgrade()`.
  2. Tăng `BACKUP_VERSION` lên 3. Thêm hai entity vào `ENTITIES`, `FIELDS` và `BackupData`. Bổ sung hai danh sách rỗng cho file phiên bản thấp hơn 3 trước vòng kiểm tra, và ghi bước 2 -> 3 vào chú thích đầu file.
  3. Trong `checkRelations`: id trùng, tên mục tiêu trùng, `goalId` trỏ tới mục tiêu không có trong file.
  4. Trong `backup.ts`: thêm hai danh sách và một bảng ánh xạ id mục tiêu vào `Plan`; mở rộng `exportBackup`, `planReplace`, `planMerge` và `apply` theo KTD5. Thay thế thì xóa sạch hai danh sách hiện có trước khi ghi.
  5. Sửa tay các báo cáo khôi phục và nội dung sao lưu trong fixture cho khớp hai khóa `counts` mới và phiên bản 3. Đọc cách `api.test.ts` so sánh trước khi sửa.
  6. Thêm hai entity vào `RESTORE_ENTITIES` của web, danh sách cục bộ trong `mobile/src/app/data.tsx`, và nhãn `data.entity.goals`, `data.entity.goalContributions` trong hai file ngôn ngữ.
  7. Trong `e2e/transfer.spec.ts`: phiên bản mong đợi thành 3, file "mới hơn" thành 4.
- **Execution note:** Bước 1 và bước 4 phải vào cùng một commit. `backup.ts` duyệt `COLLECTIONS`, nên thêm collection mà chưa sửa `backup.ts` sẽ làm hỏng khôi phục.
- **Patterns to follow:** bước nâng cấp phiên bản 1 trong `parseBackup`; cặp danh mục và giao dịch trong `planMerge` và `apply`; bài "travels in a backup" và "reads a save from before it existed" trong `core/src/opening-balance.test.ts`.
- **Test scenarios:** (chưa có endpoint, nên dữ liệu mục tiêu được đưa vào bằng cách khôi phục một file dựng sẵn)
  - Covers R12. Một bản lưu schema 2 không có hai danh sách mới: mở lên được, file sao lưu xuất ra có hai danh sách rỗng.
  - File xuất ra có phiên bản 3; sau khi thay thế bằng một file có mục tiêu, file xuất lại chứa đúng các mục tiêu và đóng góp đó.
  - Thay thế: id giữ nguyên; bộ đếm id của hai collection lớn hơn mọi id trong file.
  - Thay thế bằng file thứ hai không có một mục tiêu của file thứ nhất: mục tiêu đó và đóng góp của nó biến mất, báo cáo đếm đúng số bị xóa.
  - Gộp cùng một file hai lần: lần thứ hai không thêm gì.
  - Covers AE6. Gộp khi trùng tên nhưng khác số cần đạt: mục tiêu ở đây được giữ, một xung đột, lần đóng góp giống hệt bị bỏ qua, lần đóng góp mới gắn vào mục tiêu ở đây.
  - File có hai lần đóng góp giống hệt nhau cho một mục tiêu mới: gộp xong vẫn là hai.
  - File phiên bản 2 không có hai danh sách: xem trước và khôi phục thành công; thay thế cho ra danh sách mục tiêu rỗng; gộp giữ nguyên mục tiêu ở đây.
  - Bị từ chối kèm lý do: đóng góp trỏ tới mục tiêu không có trong file; hai mục tiêu trùng tên; trường lạ trong một mục tiêu; file phiên bản 4.
  - Xem trước trả về `counts` cho cả hai entity mới và không ghi gì.
- **Verification:** `npm test` ở gốc repo xanh với fixture đã sửa đúng các mục sao lưu và khôi phục, không mục nào khác. Hộp thoại khôi phục của cả hai app hiện hai dòng mới với nhãn đã dịch. `npm run build` của web, `npm run typecheck` của mobile và `npm run test:ui` xanh.

### U2. Goal progress and endpoints in core

- **Goal:** `core/` tính tiến độ và phục vụ tám endpoint của mục tiêu và đóng góp.
- **Requirements:** R1 đến R11. Cites KTD2, KTD3, KTD4, KTD6.
- **Dependencies:** U1.
- **Files:**
  - `core/src/lib/goal-progress.ts` (mới)
  - `core/src/lib/goal-progress.test.ts` (mới)
  - `core/src/goals.ts` (mới)
  - `core/src/goals.test.ts`
  - `core/src/index.ts`
  - `core/src/lib/i18n.ts`
  - `core/CLAUDE.md`
- **Approach:**
  1. Viết hàm tiến độ theo KTD2 và KTD4, dùng `monthOf` và các hàm sẵn có trong `lib/date.util.ts`.
  2. Viết các handler trong `core/src/goals.ts`; mọi body và query đi qua `parse()`. Tên được cắt khoảng trắng hai đầu, 1 đến 50 ký tự; ghi chú tối đa 255 ký tự, để trống thành `null`. Các giới hạn này khớp với `FIELDS` của U1.
  3. Thêm tám dòng vào `ROUTES` theo bảng endpoint.
  4. Thêm các câu từ chối (không tìm thấy mục tiêu, không tìm thấy đóng góp, tên đã tồn tại) vào `lib/i18n.ts` bằng cả hai ngôn ngữ.
  5. Ghi `goals.ts` và `lib/goal-progress.ts` vào phần Layout của `core/CLAUDE.md`, và quy tắc "xóa mục tiêu xóa đóng góp" vào phần Data.
- **Execution note:** Viết test của hàm tiến độ trước, từ AE1 đến AE5.
- **Patterns to follow:** `core/src/lib/budget-progress.ts`; `createBudget` cho kiểm tra trùng và 409; `removeReminder` cho 404; `core/src/bank-notifications.ts` cho một nhóm handler trong file riêng.
- **Test scenarios:**
  - Covers AE1. 12.000.000 cần đạt, 2.000.000 đã góp, hạn 2027-02-28, hôm nay 2026-10-13: 5 tháng, 2.000.000 mỗi tháng, trạng thái `active`.
  - Covers AE2. Còn thiếu 1.000.000 trong 3 tháng: 333.334 mỗi tháng.
  - Covers AE3. Hạn trong tháng hiện tại: 1 tháng, số tiền mỗi tháng bằng số còn thiếu.
  - Hạn đúng hôm nay: `active`, không phải `overdue`.
  - Covers AE4. Hạn hôm qua, chưa đủ: `overdue`, số tháng và số tiền mỗi tháng là `null`.
  - Covers AE5. Góp vượt mức, hạn đã qua: `completed`, còn thiếu 0, phần trăm 110.
  - Đã góp đúng bằng số cần đạt: `completed`.
  - Chưa có đóng góp: đã góp 0, phần trăm 0.
  - Hạn sang năm sau (hôm nay tháng 12, hạn tháng 1): 2 tháng.
  - Tạo mục tiêu đầu tiên trên dữ liệu mới: nhận id 1; `GET /goals` trả về nó kèm tiến độ và 0 lần đóng góp.
  - Tạo tên trùng, tên trùng sau khi cắt khoảng trắng, đổi tên thành tên của mục tiêu khác: 409. Sửa mục tiêu mà giữ nguyên tên của chính nó: thành công.
  - Số tiền 0, số lẻ, vượt `MAX_AMOUNT`, ngày 2026-02-30, trường lạ trong body: 400.
  - Thêm ba lần đóng góp khác ngày: tổng đã góp đúng, `GET /goals/:id` trả về theo ngày giảm dần.
  - Sửa số tiền một lần đóng góp, rồi xóa nó: tổng đã góp đổi theo từng bước.
  - Đóng góp cho mục tiêu không tồn tại: 404. Sửa một lần đóng góp qua id của mục tiêu khác: 404.
  - Xóa mục tiêu: các đóng góp của nó biến mất; mục tiêu tạo sau đó nhận id mới, không dùng lại id cũ.
  - Covers R7. `/statistics/balance` và `/statistics/summary` trả về như cũ trước và sau khi thêm đóng góp.
  - Cùng một mục tiêu với `date` trước hạn là `active`, với `date` sau hạn là `overdue`.
  - Mục tiêu và đóng góp tạo qua API xuất hiện trong file sao lưu, và thay thế bằng file đó cho lại đúng tiến độ cũ.
- **Verification:** `npm test` ở gốc repo xanh; `core/src/api.test.ts` và fixture không đổi so với sau U1.

### U3. Goals page on the web

- **Goal:** Trang `/goals` cho tạo, sửa, xóa mục tiêu, ghi và sửa đóng góp, xem tiến độ và lịch sử.
- **Requirements:** R1 đến R6, R8 đến R11, R14. Cites KTD3, KTD7.
- **Dependencies:** U1, U2.
- **Files:**
  - `frontend/src/features/goals/GoalsPage.tsx` (mới)
  - `frontend/src/api/types.ts`
  - `frontend/src/api/hooks.ts`
  - `frontend/src/App.tsx`
  - `frontend/src/components/AppLayout.tsx`
  - `frontend/src/i18n/locales/vi.ts`, `frontend/src/i18n/locales/en.ts`
  - `e2e/app.spec.ts`, `e2e/i18n.spec.ts`, `e2e/themes.spec.ts`, `e2e/transfer.spec.ts`
  - `README.md`
- **Approach:**
  1. Thêm kiểu trả về và kiểu body của mục tiêu và đóng góp vào `api/types.ts`, và các hook vào `api/hooks.ts`; hai hook đọc gửi `date: today()` theo KTD3.
  2. Trang là danh sách thẻ, mỗi thẻ có tên, trạng thái bằng chữ, `ProgressBar`, đã góp trên cần đạt, thời hạn, và dòng số tiền mỗi tháng khi API trả về nó. Trang không tự tính con số nào.
  3. `ProgressBar` nhận trạng thái của ngân sách: dùng màu `ok` cho đang tiết kiệm và hoàn thành, `exceeded` cho quá hạn. Trạng thái luôn có chữ đi kèm, không chỉ màu.
  4. Bấm một thẻ mở `Modal` chi tiết theo KTD7: tóm tắt tiến độ, form đóng góp (`MoneyInput`, `Input type="date"` mặc định hôm nay, ghi chú) và lịch sử với sửa, xóa từng dòng.
  5. Form mục tiêu trong `Modal` riêng, dùng `useState` với lỗi hiện sau lần gửi đầu, các ô bọc trong `Field`. Xóa đi qua `useConfirm()` và nêu số lần đóng góp sẽ mất.
  6. Danh sách rỗng hiện `EmptyState` với nút tạo mục tiêu; truy vấn bọc trong `QueryView`; lỗi ghi báo bằng `toast.error(errorMessage(error))`.
  7. Thêm route `goals` vào `App.tsx` và mục `nav.goals` vào `AppLayout.tsx`. Trên điện thoại, mục này nằm trong sheet "thêm", không chiếm chỗ trên thanh dưới.
  8. Thêm nhóm khóa `goals.*` và `nav.goals` vào hai file ngôn ngữ; thêm `goals` vào biểu thức tên nhóm trong `e2e/i18n.spec.ts`.
  9. Thêm `/goals` vào `PAGES` của ba file E2E và nới `setTimeout` nếu cần. Thêm một mục tiêu với một lần đóng góp vào kịch bản sao lưu, thay đổi, khôi phục của `e2e/transfer.spec.ts`.
  10. Cập nhật `README.md`: dòng mô tả tính năng, bảng API, cây thư mục.
- **Patterns to follow:** `frontend/src/features/reminders/RemindersPage.tsx` cho danh sách, form trong `Modal` và xóa; `frontend/src/features/budgets/BudgetRow.tsx` cho hàng có `ProgressBar` và trạng thái bằng chữ.
- **Test scenarios:**
  - Trang mới mở: trạng thái rỗng với nút tạo mục tiêu.
  - Tạo mục tiêu 12.000.000 đ với hạn cách vài tháng: thẻ xuất hiện với 0%, trạng thái đang tiết kiệm và một dòng số tiền mỗi tháng.
  - Gửi form mục tiêu thiếu tên hoặc số tiền: lỗi hiện dưới ô, không có request nào được ghi.
  - Tạo mục tiêu trùng tên: thông báo lỗi của API hiện lên, form vẫn mở.
  - Thêm một lần đóng góp: số đã góp và phần trăm trên thẻ đổi, lịch sử có một dòng.
  - Sửa số tiền lần đóng góp, rồi xóa nó: thẻ đổi theo từng bước.
  - Góp đủ số cần đạt: trạng thái thành hoàn thành, dòng số tiền mỗi tháng biến mất.
  - Xóa mục tiêu: hộp xác nhận nêu số lần đóng góp; xác nhận xong thẻ biến mất.
  - Sau khi thêm đóng góp, số dư trên trang tổng quan không đổi.
  - Sao lưu, xóa mục tiêu, khôi phục: trang `/goals` hiện lại mục tiêu với đúng số đã góp.
  - `/goals` không cuộn ngang và đạt kích thước chạm tối thiểu ở mọi độ rộng trong `e2e/app.spec.ts`, ở cả hai ngôn ngữ và mọi theme.
- **Verification:** trong `frontend/`: `npm run lint && npm run build && npm test` xanh; ở gốc repo: `npm run test:ui` xanh. Trang đọc được ở 390px và 1440px, sáng và tối.

### U4. Goals screens on mobile

- **Goal:** Màn hình danh sách và màn hình chi tiết mục tiêu trên mobile, cùng hành vi và cùng câu chữ với web.
- **Requirements:** R1 đến R6, R8 đến R11, R14. Cites KTD3, KTD7.
- **Dependencies:** U2, U3 (kiểu và câu chữ dùng chung nằm trong `frontend/`).
- **Files:**
  - `mobile/src/app/goals.tsx` (mới)
  - `mobile/src/app/goal.tsx` (mới)
  - `mobile/src/components/Goals.tsx` (mới)
  - `mobile/src/components/Goals.test.tsx` (mới)
  - `mobile/src/api/hooks.ts`
  - `mobile/src/app/_layout.tsx`
  - `mobile/src/app/(tabs)/more.tsx`
  - `mobile/src/components/icons.ts`
  - `mobile/src/i18n/mobile.vi.ts`, `mobile/src/i18n/mobile.en.ts` (chỉ khi có câu riêng của mobile)
  - `mobile/CLAUDE.md`
- **Approach:**
  1. Thêm các hook vào `mobile/src/api/hooks.ts`, giống web.
  2. Đặt thẻ mục tiêu, form mục tiêu và form đóng góp trong `components/Goals.tsx` với props dữ liệu thuần, để test được không cần navigator; hai file trong `app/` chỉ là màn hình.
  3. Màn hình `/goals`: danh sách thẻ trong `Screen` với `Fab` để tạo; bấm thẻ thì `router.push` sang `/goal` với `id`.
  4. Màn hình `/goal`: tóm tắt tiến độ, lịch sử, nút thêm đóng góp, sửa và xóa mục tiêu ở đầu màn hình.
  5. Hai form là `Sheet`; lỗi ghi hiện bằng `ErrorText` trong sheet để form còn nguyên. Ngày dùng `DateField`, số tiền dùng `MoneyInput`. Xóa đi qua `useConfirm()`.
  6. Đăng ký hai `Stack.Screen` trong `_layout.tsx` và thêm một dòng vào `more.tsx`. Biểu tượng mới đi qua `components/icons.ts`.
  7. Màu và bo góc lấy từ `useTheme()`; câu chữ dùng lại nhóm `goals.*` của web.
  8. Ghi hai màn hình và test mới vào `mobile/CLAUDE.md`.
- **Patterns to follow:** `mobile/src/app/reminders.tsx` cho màn hình có danh sách và form trong `Sheet`; `mobile/src/components/BankDrafts.tsx` và `BankDrafts.test.tsx` cho component test trên `core/` thật; `mobile/src/app/transaction.tsx` cho màn hình nhận `id`.
- **Test scenarios:**
  - Chưa có mục tiêu: trạng thái rỗng với nút tạo.
  - Lưu form mục tiêu hợp lệ: mục tiêu được ghi vào `core/`, danh sách tải lại và hiện thẻ mới với số tiền mỗi tháng do API trả về.
  - Form mục tiêu thiếu tên: lỗi hiện ở ô, không ghi gì.
  - Tên trùng: lý do từ chối của API hiện trong sheet, form giữ nguyên giá trị đã nhập.
  - Lưu một lần đóng góp: số đã góp và phần trăm đổi sau khi tải lại, lịch sử có một dòng.
  - Xóa một lần đóng góp sau khi xác nhận: số đã góp giảm đúng bằng số đó.
  - Mục tiêu quá hạn: trạng thái viết bằng chữ, không có dòng số tiền mỗi tháng.
- **Verification:** trong `mobile/`: `npm run typecheck && npm run lint && npm test` xanh. Luồng tạo mục tiêu, góp, sửa, xóa chạy được bằng tay trên bản trình duyệt (`npm start`, rồi `w`) hoặc máy ảo Android, ở cả hai ngôn ngữ.

---

## Verification Contract

| Phạm vi | Lệnh | Chạy ở | Áp dụng cho |
|---|---|---|---|
| `core/` và web, test đơn vị | `npm test` | gốc repo | U1, U2, U3 |
| Web, lint và build | `npm run lint && npm run build` | `frontend/` | U1, U3 |
| Web, luồng trên trình duyệt | `npm run test:ui` | gốc repo | U1, U3 |
| Mobile | `npm run typecheck && npm run lint && npm test` | `mobile/` | U1, U4 |
| Mobile, kiểm tra tay | `npm start`, rồi `w`, hoặc máy ảo Android | `mobile/` | U4 |

`npx expo export` không cần chạy: không có thay đổi nào ở dependency, `app.json` hay `metro.config.js`.

---

## Definition of Done

- Mọi requirement R1 đến R14 đúng trên cả web và mobile, và AE1 đến AE6 có test tương ứng xanh.
- Mọi lệnh trong Verification Contract xanh.
- `core/src/api.test.ts` xanh; trong fixture chỉ các câu trả lời về sao lưu và khôi phục bị sửa.
- Một bản lưu schema 2 và một file sao lưu phiên bản 2 đều mở được.
- Số dư, thống kê và ngân sách không đổi khi thêm, sửa, xóa đóng góp.
- Không có câu chữ nào viết thẳng trong component; `vi.ts` và `en.ts` có cùng bộ khóa.
- `README.md`, `core/CLAUDE.md` và `mobile/CLAUDE.md` mô tả tính năng mới.
- Code thử nghiệm của các hướng đã bỏ không còn trong diff.
