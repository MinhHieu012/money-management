---
title: Accounts and Transfers - Plan
type: feat
date: 2026-10-13
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Accounts and Transfers - Plan

## Goal Capsule

- **Objective:** Người dùng biết tiền của mình đang nằm ở đâu: mỗi khoản thu chi thuộc một tài khoản, mỗi tài khoản có số dư riêng, tiền chuyển được giữa các tài khoản, và tiền để dành cho một mục tiêu tiết kiệm là tiền thật nằm trong một tài khoản cụ thể.
- **Means:** Hai loại bản ghi mới và ba trường mới trong `core/` (KTD1), một tài khoản mặc định nhận mọi thứ chưa gán (KTD2), một phép kiểm tra số dư đặt ở một chỗ cho mọi thao tác ghi (KTD4), đóng góp mục tiêu tạo ra lần chuyển tiền (KTD6), sao lưu phiên bản 4 (KTD7).
- **Authority:** Product Contract thắng về hành vi. KTD thắng về cơ chế. `core/CLAUDE.md`, `frontend/CLAUDE.md` và `mobile/CLAUDE.md` thắng mọi unit về quy ước code.
- **Execution profile:** Code, ba lớp (`core/`, `frontend/`, `mobile/`). Không có code native mới. Làm trên nhánh tách từ `feat/savings-goals` (PR #14), song song với việc review PR đó.
- **Stop conditions:**
  - Dừng và hỏi nếu phải sửa một mục trong `core/src/__fixtures__/backend-answers.json` ngoài các câu trả lời về sao lưu và khôi phục (KTD3 nói là không cần).
  - Dừng và hỏi nếu một thay đổi làm tổng thu, tổng chi, thống kê hoặc ngân sách đổi theo lần chuyển tiền (trái R14).
  - Dừng nếu một bản lưu schema 3 hoặc một file sao lưu phiên bản 3 hợp lệ bị từ chối.
  - Dừng và hỏi nếu PR #14 thay đổi hình dạng `goals` hoặc `goalContributions` trong lúc review.
- **Who finishes:** `ce-work` thực hiện U1 đến U7 theo thứ tự. Người dùng xem lại giao diện trên trình duyệt và trên máy ảo Android trước khi gộp.

---

## Product Contract

### Summary

Thêm tài khoản (ngân hàng, ví điện tử, đầu tư, …) vào cả web và mobile. Mỗi tài khoản có tên, loại, số dư ban đầu và số dư hiện tại; một tài khoản là mặc định. Giao dịch có thêm phần chọn tài khoản, tiền chuyển được giữa hai tài khoản, và mỗi lần đóng góp cho một mục tiêu tiết kiệm là một lần chuyển tiền sang tài khoản của mục tiêu đó. Excel, sao lưu và nháp thông báo ngân hàng đều biết về tài khoản.

### Problem Frame

Ứng dụng chỉ có một số dư chung (`settings.openingBalance` cộng thu trừ chi). Người dùng giữ tiền ở nhiều nơi nhưng ứng dụng không phân biệt được, nên không trả lời được "ví còn bao nhiêu" và không ghi được việc rút tiền từ ngân hàng sang ví mà không làm sai thu chi.

Mỗi giao dịch đã có "phương thức thanh toán" (tiền mặt, ngân hàng, ví điện tử, thẻ), nhưng đó là cách trả tiền, không phải nơi giữ tiền: nó không có số dư.

Mục tiêu tiết kiệm (PR #14) ghi đóng góp như bản ghi riêng vì lúc đó tiền không có chỗ nào để "chuyển sang". Có tài khoản thì chỗ đó tồn tại.

### Key Decisions

- **Đóng góp cho mục tiêu có tài khoản là một lần chuyển tiền thật.** (session-settled: user-directed — chosen over chỉ ghi nhãn tài khoản trên mục tiêu, và over lấy số dư tài khoản làm tiến độ: người dùng muốn số dư từng tài khoản đổi theo đóng góp mà vẫn giữ lịch sử đóng góp) Governs R18, R19.
- **Không tự tạo tài khoản nào. Tài khoản mặc định do người dùng đặt, và mọi giao dịch chưa gán tài khoản thuộc về nó.** (session-settled: user-directed — chosen over tự tạo sẵn "Tài khoản chính" khi nâng cấp: tính năng mới nên người dùng tự quyết tài khoản nào nhận dữ liệu cũ) Governs R3, R4, R7.
- **Số dư tài khoản không được âm.** (session-settled: user-directed — chosen over cho phép âm: số dư thật không âm được) Governs R10, R11.
- **Tài khoản đang có giao dịch vẫn xóa được; mọi thứ của nó chuyển về tài khoản mặc định.** (session-settled: user-directed — chosen over chỉ cho lưu trữ như danh mục, over xóa luôn giao dịch, và over bỏ trống tài khoản) Governs R5, R6.
- **Phương thức thanh toán giữ nguyên; tài khoản là trường mới bên cạnh.** (session-settled: user-approved — chosen over thay phương thức thanh toán bằng tài khoản: thay thế buộc phải đổi dữ liệu cũ, file Excel và bộ câu trả lời tham chiếu) Governs R7.
- **Chuyển tiền không phải thu hay chi.** (session-settled: user-approved — chosen over ghi thành một khoản chi và một khoản thu: cặp đó làm phồng thống kê và ngân sách) Governs R13, R14.
- **Mục tiêu và đóng góp đã có không bị đổi.** (session-settled: user-approved — chosen over tự sinh lần chuyển tiền cho đóng góp cũ: không biết tiền cũ đi từ tài khoản nào) Governs R17, R20.
- **Lần chuyển tiền hiện trên trang Tài khoản, không trộn vào danh sách giao dịch.** Khác với bản phạm vi đã trao đổi (ở đó tôi nói sẽ hiện trong danh sách giao dịch như một loại riêng). Trộn hai loại bản ghi vào một danh sách phân trang buộc phải đổi câu trả lời của `GET /transactions`, bộ lọc, sắp xếp và xuất Excel. Governs R15.
- **Xóa một mục tiêu không trả tiền về.** Các lần chuyển tiền của nó ở lại như lần chuyển bình thường, vì tiền đã thật sự nằm ở tài khoản đích. Xóa một lần đóng góp thì xóa lần chuyển của nó, vì đó là sửa một lần nhập sai. Governs R19, R21.

### Requirements

**Tài khoản**

- R1. Người dùng tạo tài khoản với tên, loại (tiền mặt, ngân hàng, ví điện tử, đầu tư, tiết kiệm, khác) và số dư ban đầu (số nguyên VND, từ 0). Hai tài khoản không trùng tên.
- R2. Mỗi tài khoản hiện số dư hiện tại: số dư ban đầu, cộng thu, trừ chi, cộng tiền chuyển đến, trừ tiền chuyển đi. Tổng số dư của ứng dụng là tổng các tài khoản.
- R3. Khi có ít nhất một tài khoản thì có đúng một tài khoản mặc định. Tài khoản đầu tiên tự là mặc định; khi tạo hoặc sửa tài khoản khác, người dùng đặt được nó làm mặc định thay cho cái cũ.
- R4. Khi tài khoản đầu tiên được tạo, mọi giao dịch đã có và số dư ban đầu hiện tại của ứng dụng thuộc về nó, nên tổng số dư không đổi.
- R5. Xóa một tài khoản chuyển giao dịch, lần chuyển tiền, mục tiêu và số dư ban đầu của nó sang tài khoản mặc định, sau một bước xác nhận nói rõ điều đó. Tổng số dư không đổi. Lần chuyển tiền giữa tài khoản bị xóa và tài khoản mặc định thì biến mất.
- R6. Tài khoản mặc định chỉ xóa được khi nó là tài khoản cuối cùng; nếu còn tài khoản khác, người dùng phải đặt một cái khác làm mặc định trước. Xóa tài khoản cuối cùng đưa ứng dụng về trạng thái chưa có tài khoản, tổng số dư không đổi.

**Giao dịch**

- R7. Khi đã có tài khoản, mỗi giao dịch thuộc một tài khoản. Form giao dịch có phần chọn tài khoản, chọn sẵn tài khoản mặc định. Giao dịch đến mà không nói tài khoản (file Excel không có cột, nháp thông báo ngân hàng, file sao lưu cũ) thuộc tài khoản mặc định.
- R8. Danh sách giao dịch hiện tên tài khoản của từng giao dịch và lọc được theo tài khoản.
- R9. Khi chưa có tài khoản nào, ứng dụng hoạt động y như trước: không có phần chọn tài khoản, số dư tính như cũ.

**Số dư không âm**

- R10. Một thao tác ghi bị từ chối, kèm tên tài khoản, khi nó làm số dư của một tài khoản xuống dưới 0. Điều này áp dụng cho thêm, sửa, xóa, khôi phục giao dịch; nhập Excel; lưu hàng loạt nháp ngân hàng; chuyển tiền; đóng góp mục tiêu; và sửa số dư ban đầu.
- R11. Một tài khoản đã âm sẵn (dữ liệu cũ có tổng chi lớn hơn tổng thu) không khóa người dùng: chỉ thao tác làm nó âm thêm mới bị từ chối.

**Chuyển tiền**

- R12. Người dùng chuyển một số tiền (số nguyên VND, lớn hơn 0) từ một tài khoản sang một tài khoản khác, với ngày và ghi chú tùy chọn. Hai tài khoản phải khác nhau.
- R13. Một lần chuyển tiền giảm số dư tài khoản nguồn và tăng số dư tài khoản đích đúng bằng số đó. Tổng số dư không đổi.
- R14. Lần chuyển tiền không vào tổng thu, tổng chi, thống kê hay ngân sách.
- R15. Trang Tài khoản có lịch sử chuyển tiền, mới nhất ở trên, lọc được theo tài khoản. Người dùng sửa và xóa được từng lần chuyển, trừ lần chuyển do đóng góp mục tiêu tạo ra (R19).

**Mục tiêu tiết kiệm**

- R16. Khi đã có tài khoản, mục tiêu mới phải chọn một tài khoản: nơi tiền của mục tiêu nằm. Người dùng đổi được tài khoản của mục tiêu; các lần đóng góp cũ giữ nguyên.
- R17. Mục tiêu đã có từ trước chưa có tài khoản cho đến khi người dùng gán.
- R18. Đóng góp cho mục tiêu có tài khoản phải chọn tài khoản nguồn, khác tài khoản của mục tiêu, và tạo một lần chuyển tiền từ nguồn sang tài khoản của mục tiêu với cùng số tiền và ngày.
- R19. Sửa số tiền hoặc ngày của lần đóng góp thì lần chuyển của nó đổi theo; xóa lần đóng góp thì xóa lần chuyển. Lần chuyển đó chỉ sửa và xóa được qua lần đóng góp.
- R20. Đóng góp cho mục tiêu chưa có tài khoản, và mọi đóng góp đã có từ trước, vẫn là bản ghi riêng không chuyển tiền.
- R21. Xóa một mục tiêu xóa các lần đóng góp của nó nhưng giữ các lần chuyển tiền; tiền ở lại tài khoản đích.

**Dữ liệu và các chỗ liên quan**

- R22. Dữ liệu đã lưu từ phiên bản trước mở lên bình thường, chưa có tài khoản nào.
- R23. File sao lưu chứa tài khoản, lần chuyển tiền và các liên kết mới. Thay thế mang về đúng những gì trong file. Gộp giữ tài khoản đang có khi trùng tên, giữ tài khoản mặc định ở đây, và không nhân đôi lần chuyển giống hệt. File sao lưu của phiên bản trước vẫn khôi phục được.
- R24. Khi đã có tài khoản, file Excel xuất ra có cột tài khoản; lựa chọn *Toàn bộ dữ liệu* có thêm sheet tài khoản và sheet chuyển tiền. File nhập có thể có cột tài khoản, khớp theo tên; tên không có trong ứng dụng là một lỗi của dòng đó.
- R25. Nháp giao dịch từ thông báo ngân hàng chọn được tài khoản trước khi lưu, mặc định là tài khoản mặc định.
- R26. Trang tổng quan hiện số dư từng tài khoản bên cạnh tổng số dư.
- R27. Tính năng có trên web và mobile, bằng tiếng Việt và tiếng Anh, trong mọi theme, cả hai chế độ màu và mọi kích thước màn hình đang hỗ trợ; hai app hiện cùng một con số.

### Acceptance Examples

- AE1. **Covers R3, R4.** Ứng dụng có số dư ban đầu 1.000.000 đ, thu 5.000.000 đ, chi 2.000.000 đ, chưa có tài khoản. Người dùng tạo "Ngân hàng" với số dư ban đầu 0. Nó là mặc định, số dư 4.000.000 đ, mọi giao dịch cũ thuộc về nó, tổng số dư vẫn 4.000.000 đ.
- AE2. **Covers R10.** "Ví" có 300.000 đ. Ghi một khoản chi 500.000 đ vào "Ví" bị từ chối với tên "Ví"; không có gì được lưu.
- AE3. **Covers R10.** "Ví" có 300.000 đ gồm một khoản thu 300.000 đ. Xóa khoản thu đó khi đã có một khoản chi 100.000 đ ở "Ví" bị từ chối.
- AE4. **Covers R11.** Dữ liệu cũ có chi nhiều hơn thu 200.000 đ. Tạo tài khoản đầu tiên: nó có −200.000 đ. Ghi một khoản thu 50.000 đ vào nó được chấp nhận; ghi một khoản chi 10.000 đ bị từ chối.
- AE5. **Covers R12, R13, R14.** "Ngân hàng" 4.000.000 đ, "Ví" 300.000 đ. Chuyển 1.000.000 đ từ "Ngân hàng" sang "Ví": 3.000.000 đ và 1.300.000 đ; tổng số dư, tổng thu, tổng chi của tháng không đổi. Chuyển 5.000.000 đ từ "Ví" bị từ chối.
- AE6. **Covers R5.** "Ví" có 1.300.000 đ và một lần chuyển 1.000.000 đ đến từ "Ngân hàng" (mặc định, 3.000.000 đ). Xóa "Ví": "Ngân hàng" có 4.300.000 đ, lần chuyển đó biến mất, giao dịch của "Ví" thuộc "Ngân hàng".
- AE7. **Covers R18, R19.** Mục tiêu "Du lịch" gắn "Tiết kiệm" (0 đ). Góp 2.000.000 đ từ "Ngân hàng" (3.000.000 đ): "Ngân hàng" 1.000.000 đ, "Tiết kiệm" 2.000.000 đ, mục tiêu đã góp 2.000.000 đ. Sửa lần góp thành 2.500.000 đ: 500.000 đ và 2.500.000 đ. Xóa lần góp: 3.000.000 đ và 0 đ.
- AE8. **Covers R21.** Sau lần góp 2.000.000 đ của AE7, xóa mục tiêu "Du lịch": "Tiết kiệm" vẫn có 2.000.000 đ và lịch sử chuyển tiền vẫn có lần chuyển đó, giờ sửa và xóa được như lần chuyển thường.
- AE9. **Covers R23.** Ở đây có "Ngân hàng" (mặc định). File sao lưu phiên bản 3 có 10 giao dịch, không có tài khoản. Gộp xong: các giao dịch mới thuộc "Ngân hàng".

### Scope Boundaries

Không làm trong kế hoạch này:

- Lãi suất, định giá tài khoản đầu tư, đa tiền tệ, phí chuyển tiền, đồng bộ với ngân hàng.
- Lưu trữ (archive) tài khoản; biểu tượng và màu riêng cho tài khoản.
- Tự tạo tài khoản mới khi nhập Excel gặp tên lạ.
- Thống kê và ngân sách theo từng tài khoản.
- Chuyển đổi đóng góp cũ thành lần chuyển tiền.

Đã cân nhắc và không làm:

- **Kiểm tra số dư theo từng ngày** (không âm ở bất kỳ thời điểm nào trong quá khứ). Chỉ số dư hiện tại được kiểm. Sẽ đổi ý nếu người dùng nhập giao dịch lùi ngày và cần lịch sử số dư đúng từng ngày.
- **Kiểm tra số dư khi khôi phục sao lưu và khi xóa tài khoản.** Hai thao tác đó không đổi tổng số tiền; chặn chúng sẽ nhốt người dùng có dữ liệu cũ đã âm (R11).
- **Nối lại đóng góp với lần chuyển sau khi tài khoản bị xóa.** Khi lần chuyển của một đóng góp biến mất theo R5, lần đóng góp ở lại như bản ghi riêng.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Schema 4: hai collection mới `accounts` và `transfers`, ba trường mới.** `transactions.accountId`, `goals.accountId` và `goalContributions.transferId` đều là số hoặc `null`. Tài khoản mang `isDefault` và `openingBalance`. `upgrade()` thêm hai danh sách rỗng, hai bộ đếm id và đặt ba trường mới thành `null` cho bản lưu schema 1 đến 3. Thực hiện R22.
- KTD2. **Tài khoản mặc định được ghi vào bản ghi, không suy ra lúc đọc.** (session-settled: user-directed — chosen over tự tạo sẵn tài khoản khi nâng cấp: người dùng quyết tài khoản nào nhận dữ liệu cũ) Khi tài khoản đầu tiên được tạo, mọi giao dịch nhận `accountId` của nó và `settings.openingBalance` được cộng vào số dư ban đầu của nó rồi về 0. Từ đó, giao dịch nào đến mà thiếu `accountId` được ghi với id của tài khoản mặc định lúc đó. Bất biến: không có tài khoản thì mọi `accountId` là `null`; có tài khoản thì không `accountId` nào của giao dịch là `null` và có đúng một `isDefault`. Đổi tài khoản mặc định về sau không di chuyển giao dịch nào. Cites R3, R4, R7.
- KTD3. **Ứng dụng chưa có tài khoản trả lời y như trước.** Câu trả lời giao dịch chỉ có trường `account` khi giao dịch có tài khoản; cột Account và hai sheet mới của Excel chỉ xuất hiện khi có tài khoản. Nhờ vậy bộ 468 câu trả lời tham chiếu, vốn không có tài khoản nào, chỉ đổi ở các mục sao lưu và khôi phục. Cites R9.
- KTD4. **Quy tắc số dư không âm nằm ở một chỗ: `core/src/index.ts`, sau khi handler của một route ghi chạy xong trên bản nháp.** (session-settled: user-directed — chosen over cho phép số dư âm: số dư thật không âm được) Nó so số dư từng tài khoản trước và sau; tài khoản nào sau thao tác vừa âm vừa thấp hơn trước thì cả thao tác bị từ chối với 409 và tên tài khoản. Một tài khoản mới tính số dư trước là 0. Route khôi phục sao lưu và route xóa tài khoản được đánh dấu bỏ qua phép kiểm này. Đặt ở một chỗ thì không handler nào quên được, kể cả handler viết sau này. Cites R10, R11.
- KTD5. **Số dư tài khoản là một hàm thuần trong `core/src/lib/account-balance.ts`.** Nó nhận dữ liệu và trả về số dư theo id tài khoản; `GET /accounts`, phép kiểm của KTD4 và trang tổng quan đều dùng nó. `GET /statistics/balance` cộng thêm số dư ban đầu của các tài khoản vào tổng. Cites R2, R13.
- KTD6. **Một lần đóng góp có `transferId` sở hữu lần chuyển đó.** (session-settled: user-directed — chosen over chỉ ghi nhãn tài khoản trên mục tiêu: người dùng muốn số dư tài khoản đổi theo đóng góp) Tạo, sửa và xóa lần đóng góp tạo, sửa và xóa lần chuyển trong cùng một thao tác ghi. Endpoint sửa và xóa lần chuyển từ chối với 409 khi có lần đóng góp trỏ tới nó. Xóa mục tiêu chỉ xóa lần đóng góp. Cites R18, R19, R21.
- KTD7. **File sao lưu lên phiên bản 4.** File phiên bản 1 đến 3 được bổ sung hai danh sách rỗng và ba trường `null` trước khi kiểm tra. `checkRelations` giữ bất biến của KTD2, tên tài khoản không trùng, hai đầu lần chuyển khác nhau và có thật, `transferId` không trùng và có thật. Khi gộp: tài khoản "giống nhau" là trùng tên; lần chuyển "giống nhau" là mọi trường người dùng thấy bằng nhau sau khi đổi id, ghép một đối một; tài khoản mặc định ở đây được giữ; giao dịch trong file thiếu tài khoản vào tài khoản mặc định ở đây; nếu ở đây chưa có tài khoản mà file có, tài khoản mặc định của file nhận các giao dịch ở đây. Thực hiện R23.
- KTD8. **Code tài khoản và chuyển tiền nằm trong `core/src/accounts.ts`.** Theo tiền lệ `goals.ts` và `bank-notifications.ts`.
- KTD9. **Nhánh làm việc tách từ `feat/savings-goals`.** Kế hoạch này đổi `goals` và `goalContributions` do PR #14 tạo ra. PR của nó nhắm vào `main` sau khi #14 gộp, hoặc nhắm vào `feat/savings-goals` nếu cần review sớm hơn.

### High-Level Technical Design

Dữ liệu:

```mermaid
erDiagram
  ACCOUNT ||--o{ TRANSACTION : holds
  ACCOUNT ||--o{ TRANSFER : "from / to"
  ACCOUNT ||--o{ GOAL : "keeps the money of"
  GOAL ||--o{ GOAL_CONTRIBUTION : has
  GOAL_CONTRIBUTION |o--o| TRANSFER : owns
  ACCOUNT {
    int id
    string name
    string type
    int openingBalance
    bool isDefault
  }
  TRANSFER {
    int id
    int fromAccountId
    int toAccountId
    int amount
    string date
    string note
  }
  TRANSACTION {
    int accountId "null only while no account exists"
  }
  GOAL {
    int accountId "null for goals from before accounts"
  }
  GOAL_CONTRIBUTION {
    int transferId "null when no money was moved"
  }
```

Một thao tác ghi đi qua phép kiểm số dư (KTD4):

```mermaid
flowchart TB
  A[Request ghi] --> B[Handler chạy trên bản nháp]
  B --> C{Route được đánh dấu bỏ qua?}
  C -->|có: khôi phục, xóa tài khoản| F[Lưu bản nháp]
  C -->|không| D[Số dư từng tài khoản: trước và sau]
  D --> E{Có tài khoản nào sau < 0 và sau < trước?}
  E -->|có| G[409 kèm tên tài khoản, không lưu gì]
  E -->|không| F
```

Vòng đời của tài khoản mặc định (R3 đến R6):

| Sự kiện | Kết quả |
|---|---|
| Tạo tài khoản đầu tiên | Nó là mặc định; nhận mọi giao dịch và `settings.openingBalance` |
| Tạo hoặc sửa tài khoản với `isDefault: true` | Nó thành mặc định; cái cũ thôi là mặc định; không giao dịch nào di chuyển |
| Sửa tài khoản mặc định với `isDefault: false` | 400: phải chọn tài khoản khác làm mặc định |
| Xóa tài khoản không mặc định | Giao dịch, lần chuyển, mục tiêu, số dư ban đầu sang mặc định; lần chuyển thành mặc định → mặc định bị xóa, đóng góp trỏ tới nó nhận `transferId: null` |
| Xóa tài khoản mặc định khi còn tài khoản khác | 409 |
| Xóa tài khoản cuối cùng | `accountId` của giao dịch và mục tiêu về `null`; số dư ban đầu về `settings.openingBalance`; mọi lần chuyển bị xóa |

Các endpoint mới và đổi:

| Endpoint | Ghi | Ghi chú |
|---|---|---|
| `GET /accounts` | không | mọi tài khoản kèm số dư, mặc định trước |
| `POST /accounts`, `PATCH /accounts/:id` | có | tên, loại, số dư ban đầu, `isDefault` |
| `DELETE /accounts/:id` | có, bỏ qua KTD4 | theo bảng trên |
| `GET /transfers` (`accountId`) | không | mới nhất trước; mỗi dòng cho biết nó có thuộc một lần đóng góp không |
| `POST /transfers`, `PATCH/DELETE /transfers/:id` | có | 409 khi thuộc một lần đóng góp |
| `POST/PATCH /transactions`, `POST /transactions/bulk` | có | nhận `accountId` tùy chọn |
| `GET /transactions` | không | lọc `accountId`; trả `account` khi có |
| `POST/PATCH /goals` | có | nhận `accountId` |
| `POST/PATCH /goals/:id/contributions` | có | nhận `fromAccountId` |
| `POST /data/backup/restore` | có, bỏ qua KTD4 | |

### Risks & Dependencies

- **PR #14 chưa gộp.** Mọi unit dựa trên code của nó. Nếu review PR #14 đổi hình dạng mục tiêu, U1 và U4 phải theo.
- **Hai lần tăng phiên bản sao lưu liên tiếp (3 rồi 4).** Một app mobile chưa cập nhật sẽ từ chối file của web. Nên phát hành hai tính năng trong cùng một bản mobile.
- **Bộ câu trả lời tham chiếu.** Các báo cáo khôi phục có thêm hai khóa `counts`, hai file sao lưu có thêm trường và phiên bản 4, ba câu từ chối đổi số phiên bản. Sửa bằng cách chỉnh đúng các mục đó, không sinh lại cả file.
- **KTD4 chạy sau mọi thao tác ghi.** Nó duyệt mọi giao dịch hai lần mỗi lần ghi. Với dữ liệu một người dùng thì không đáng kể; đây là chỗ đầu tiên phải xem lại nếu ghi chậm.
- **`transactionKey()` quyết định "cùng một giao dịch" khi nhập Excel và gộp sao lưu.** Thêm tài khoản vào khóa làm một dòng Excel không có cột tài khoản khác với giao dịch đã có ở tài khoản không mặc định. U5 phải quyết: khóa có tài khoản, và dòng thiếu tài khoản so bằng tài khoản mặc định.
- **Thời gian chạy E2E.** Thêm `/accounts` vào ba danh sách `PAGES`.

### Sources & Research

- `core/src/store.ts`: `Data`, `COLLECTIONS`, `seed()`, `upgrade()`. `core/src/backup.ts` duyệt `COLLECTIONS`, nên collection mới và phần sao lưu phải vào cùng một commit.
- `core/src/index.ts`: vòng `handle()` chạy handler trên `draftOf(current)` rồi lưu; đây là chỗ đặt KTD4. `route()` nhận cờ `write`.
- `core/src/handlers.ts`: `transactionDto`, `filterFields`, `checkedTransaction`, `insertTransaction`, `updateTransaction`, `restoreTransaction`, `balance()`.
- `core/src/goals.ts`: `createGoal`, `updateGoal`, `removeGoal`, `addContribution`, `updateContribution`, `removeContribution`.
- `core/src/lib/backup-format.ts` và `core/src/backup.ts`: cách PR #14 thêm `goals` và `goalContributions` là mẫu trực tiếp cho `accounts` và `transfers`.
- `core/src/excel.ts`, `core/src/lib/excel-cells.ts` (`COLUMNS`, `REQUIRED_COLUMNS`, `HEADERS`, `ALIASES`), `core/src/lib/transaction-key.ts`.
- `core/src/bank-notifications.ts`: `createTransactions` dùng `checkedTransaction` cho từng dòng.
- `core/src/goals.test.ts`, `core/src/opening-balance.test.ts`: mẫu file test API riêng.
- `frontend/src/features/goals/GoalsPage.tsx`, `mobile/src/components/Goals.tsx` và test của nó: mẫu trang, sheet và test component gần nhất.
- `frontend/src/features/settings/SettingsPage.tsx`, `mobile/src/app/settings.tsx`: ô "số dư ban đầu" hiện tại.

---

## Implementation Units

### U1. Accounts and transfers in the stored data and the backup file

- **Goal:** `Data` và file sao lưu biết tài khoản, lần chuyển tiền và ba trường mới; dữ liệu và file cũ vẫn mở được.
- **Requirements:** R22, R23. Cites KTD1, KTD7.
- **Dependencies:** nhánh `feat/savings-goals`.
- **Files:**
  - `core/src/store.ts`
  - `core/src/lib/constants.ts` (các loại tài khoản)
  - `core/src/lib/backup-format.ts`
  - `core/src/backup.ts`
  - `core/src/lib/i18n.ts` (nếu cần câu từ chối mới)
  - `core/src/accounts.test.ts` (mới)
  - `core/src/lib/data.test.ts`, `core/src/goals.test.ts`, `core/src/opening-balance.test.ts` (phiên bản và hình dạng)
  - `core/src/__fixtures__/backend-answers.json`
  - `frontend/src/api/types.ts`, `frontend/src/i18n/locales/vi.ts`, `frontend/src/i18n/locales/en.ts` (hai entity mới trong báo cáo khôi phục)
  - `mobile/src/app/data.tsx`
  - `e2e/transfer.spec.ts` (số phiên bản)
- **Approach:**
  1. Thêm hai interface bản ghi và ba trường mới cạnh các interface `Backup*`; đưa vào `Data`, `COLLECTIONS`, `seed()`; schema 4; mở rộng `upgrade()`.
  2. Phiên bản sao lưu 4: `ENTITIES`, `FIELDS`, bước nâng cấp cho file cũ, `checkRelations` theo KTD7.
  3. `backup.ts`: `Plan`, `exportBackup`, `planReplace`, `planMerge`, `apply` theo KTD7, gồm ánh xạ id tài khoản và id lần chuyển.
  4. Sửa đúng các mục sao lưu và khôi phục trong fixture.
  5. Hai entity mới trong `RESTORE_ENTITIES`, danh sách cục bộ của mobile và nhãn `data.entity.*`.
- **Execution note:** Bước 1 và bước 3 vào cùng một commit.
- **Patterns to follow:** commit "Keep savings goals in the stored data and the backup file" trên nhánh `feat/savings-goals`.
- **Test scenarios:** (chưa có endpoint, nên dữ liệu được đưa vào bằng cách khôi phục file dựng sẵn)
  - Covers R22. Bản lưu schema 3: mở lên được; file xuất ra có hai danh sách rỗng và các trường mới là `null`.
  - Thay thế bằng file có hai tài khoản, một lần chuyển và giao dịch gắn tài khoản: file xuất lại giống hệt; id giữ nguyên; bộ đếm id lớn hơn mọi id trong file.
  - Gộp cùng một file hai lần: lần hai không thêm gì.
  - Gộp khi trùng tên tài khoản nhưng khác loại: tài khoản ở đây được giữ, một xung đột, giao dịch của file gắn vào tài khoản ở đây.
  - Gộp file có tài khoản mặc định khác: tài khoản mặc định ở đây vẫn là mặc định, vẫn đúng một.
  - Covers AE9. Gộp file phiên bản 3 không có tài khoản vào dữ liệu có tài khoản: giao dịch mới thuộc tài khoản mặc định.
  - Gộp file có tài khoản vào dữ liệu chưa có tài khoản: giao dịch ở đây thuộc tài khoản mặc định của file.
  - Hai lần chuyển giống hệt trong file: gộp xong vẫn là hai.
  - File phiên bản 1, 2 và 3: xem trước và khôi phục thành công.
  - Bị từ chối kèm lý do: hai tài khoản mặc định; có tài khoản mà một giao dịch thiếu `accountId`; không có tài khoản mà một giao dịch có `accountId`; lần chuyển có hai đầu trùng nhau; `transferId` trỏ tới lần chuyển không có; hai đóng góp cùng một `transferId`; file phiên bản 5.
  - Xem trước trả về `counts` cho hai entity mới và không ghi gì.
- **Verification:** `npm test` ở gốc repo xanh; trong fixture chỉ các mục sao lưu và khôi phục đổi. `npm run build` của web, `npm run typecheck` của mobile xanh.

### U2. Accounts, the default account, balances and the no-negative rule

- **Goal:** `core/` phục vụ tài khoản với số dư, gắn giao dịch vào tài khoản, và từ chối thao tác làm số dư âm.
- **Requirements:** R1 đến R11. Cites KTD2, KTD3, KTD4, KTD5, KTD8.
- **Dependencies:** U1.
- **Files:**
  - `core/src/lib/account-balance.ts` (mới)
  - `core/src/lib/account-balance.test.ts` (mới)
  - `core/src/accounts.ts` (mới)
  - `core/src/accounts.test.ts`
  - `core/src/handlers.ts`
  - `core/src/index.ts`
  - `core/src/lib/i18n.ts`
- **Approach:**
  1. Hàm số dư theo KTD5.
  2. `accounts.ts`: liệt kê, tạo, sửa, xóa theo bảng vòng đời; việc gán giao dịch cũ và chuyển `settings.openingBalance` khi tạo tài khoản đầu tiên theo KTD2.
  3. `handlers.ts`: `accountId` tùy chọn trong `transactionFields` và khi sửa; thiếu thì lấy tài khoản mặc định; `account` trong `transactionDto` chỉ khi có (KTD3); lọc `accountId`; `balance()` theo KTD5.
  4. `index.ts`: phép kiểm của KTD4 quanh mọi route ghi, và cờ bỏ qua cho hai route nêu ở đó.
  5. `PATCH /settings` với `openingBalance` bị từ chối khi đã có tài khoản; số dư ban đầu giờ thuộc về từng tài khoản.
  6. Câu từ chối mới bằng cả hai ngôn ngữ.
- **Execution note:** Viết test của hàm số dư và của AE1 đến AE4 trước.
- **Patterns to follow:** `core/src/goals.ts`; `core/src/lib/goal-progress.ts`.
- **Test scenarios:**
  - Covers AE1. Tạo tài khoản đầu tiên trên dữ liệu có sẵn: mặc định, nhận giao dịch và số dư ban đầu, tổng không đổi, `settings.openingBalance` là 0.
  - Tạo tài khoản thứ hai với `isDefault: true`: nó là mặc định, cái đầu thôi, không giao dịch nào đổi tài khoản.
  - Bỏ mặc định của tài khoản mặc định: 400. Tên trùng: 409. Loại không hợp lệ, số dư ban đầu âm hoặc lẻ: 400.
  - Giao dịch mới không có `accountId`: thuộc tài khoản mặc định. Có `accountId` không tồn tại: 400.
  - Covers R9. Chưa có tài khoản: câu trả lời giao dịch không có trường `account`; `accountId` gửi lên bị từ chối.
  - Covers AE2. Khoản chi vượt số dư: 409 kèm tên tài khoản, không lưu gì.
  - Covers AE3. Xóa khoản thu làm tài khoản âm: 409. Khôi phục một khoản chi đã xóa làm tài khoản âm: 409.
  - Sửa giao dịch sang tài khoản khác làm tài khoản cũ âm: 409. Tăng số tiền một khoản chi quá số dư: 409.
  - Hạ số dư ban đầu của tài khoản xuống mức làm nó âm: 409.
  - Covers AE4. Tài khoản đã âm sẵn: khoản thu được nhận, khoản chi bị từ chối.
  - Lưu hàng loạt mà một dòng làm tài khoản âm: không dòng nào được lưu.
  - Covers AE6 (phần giao dịch). Xóa tài khoản không mặc định: giao dịch và số dư ban đầu sang mặc định, tổng không đổi.
  - Xóa tài khoản mặc định khi còn tài khoản khác: 409. Xóa tài khoản cuối cùng: mọi `accountId` về `null`, số dư ban đầu về cài đặt, tổng không đổi.
  - Xóa tài khoản đang âm sẵn: được chấp nhận.
  - Lọc `GET /transactions?accountId=`: chỉ giao dịch của tài khoản đó.
  - `GET /statistics/balance` bằng tổng số dư các tài khoản; `/statistics/summary` không đổi vì tài khoản.
- **Verification:** `npm test` xanh; `core/src/api.test.ts` và fixture không đổi so với sau U1.

### U3. Transfers between accounts

- **Goal:** Tiền chuyển được giữa hai tài khoản mà không chạm vào thu chi.
- **Requirements:** R12 đến R15. Cites KTD4, KTD5, KTD8.
- **Dependencies:** U2.
- **Files:**
  - `core/src/accounts.ts`
  - `core/src/accounts.test.ts`
  - `core/src/index.ts`
  - `core/src/lib/i18n.ts`
- **Approach:**
  1. Liệt kê (lọc theo tài khoản, mới nhất trước), tạo, sửa, xóa lần chuyển; hai đầu phải khác nhau và có thật.
  2. Xóa tài khoản xử lý lần chuyển theo bảng vòng đời.
  3. Bốn dòng mới trong `ROUTES`.
- **Patterns to follow:** phần đóng góp trong `core/src/goals.ts`.
- **Test scenarios:**
  - Covers AE5. Chuyển tiền: hai số dư đổi đúng, tổng số dư và `/statistics/summary` của tháng không đổi, ngân sách tháng không đổi.
  - Chuyển quá số dư nguồn: 409. Cùng một tài khoản ở hai đầu, số tiền 0, tài khoản không tồn tại: 400.
  - Sửa số tiền lần chuyển làm nguồn âm: 409. Xóa lần chuyển làm đích âm (tiền đã bị tiêu): 409.
  - Đổi tài khoản đích của một lần chuyển: ba số dư đúng.
  - Lọc theo tài khoản trả cả lần chuyển đi và đến.
  - Covers AE6 (phần chuyển tiền). Xóa tài khoản: lần chuyển giữa nó và mặc định biến mất; lần chuyển giữa nó và tài khoản thứ ba thành giữa mặc định và tài khoản thứ ba.
  - Xóa tài khoản cuối cùng: không còn lần chuyển nào.
- **Verification:** `npm test` xanh.

### U4. Goals keep their money in an account

- **Goal:** Mục tiêu gắn với tài khoản và đóng góp chuyển tiền thật.
- **Requirements:** R16 đến R21. Cites KTD6.
- **Dependencies:** U3.
- **Files:**
  - `core/src/goals.ts`
  - `core/src/goals.test.ts`
  - `core/src/accounts.ts` (từ chối sửa, xóa lần chuyển thuộc một đóng góp)
  - `core/src/lib/i18n.ts`
- **Approach:**
  1. `accountId` trong tạo và sửa mục tiêu: bắt buộc khi tạo nếu đã có tài khoản, phải `null` nếu chưa; câu trả lời mục tiêu có tài khoản của nó.
  2. `fromAccountId` trong tạo đóng góp: bắt buộc khi mục tiêu có tài khoản, bị từ chối khi không; tạo lần chuyển và ghi `transferId`.
  3. Sửa và xóa đóng góp đồng bộ với lần chuyển theo KTD6; đổi `fromAccountId` đổi nguồn của lần chuyển.
  4. Xóa mục tiêu giữ lần chuyển.
  5. Lịch sử đóng góp cho biết lần nào có chuyển tiền và từ tài khoản nào.
- **Test scenarios:**
  - Covers AE7. Góp, sửa, xóa: số dư hai tài khoản và số đã góp đúng ở từng bước.
  - Góp quá số dư tài khoản nguồn: 409, không có đóng góp và không có lần chuyển nào được lưu.
  - Nguồn trùng tài khoản của mục tiêu: 400. Thiếu `fromAccountId` khi mục tiêu có tài khoản: 400.
  - Covers R20. Mục tiêu chưa có tài khoản: góp không cần nguồn, không lần chuyển nào được tạo, không số dư nào đổi.
  - Covers R17. Gán tài khoản cho mục tiêu cũ: đóng góp cũ vẫn không có lần chuyển; đóng góp mới thì có.
  - Đổi tài khoản của mục tiêu: lần chuyển cũ giữ đích cũ; đóng góp mới vào đích mới.
  - Sửa hoặc xóa trực tiếp lần chuyển của một đóng góp: 409.
  - Covers AE8. Xóa mục tiêu: lần chuyển còn đó và giờ sửa, xóa được.
  - Xóa tài khoản của mục tiêu: mục tiêu sang tài khoản mặc định; đóng góp có lần chuyển vừa biến mất nhận `transferId: null` và vẫn tính vào số đã góp.
  - Mục tiêu mới thiếu tài khoản khi đã có tài khoản: 400.
  - Sao lưu rồi thay thế: liên kết đóng góp và lần chuyển còn nguyên.
- **Verification:** `npm test` xanh; các test mục tiêu của PR #14 vẫn xanh không đổi, trừ chỗ câu trả lời có thêm tài khoản.

### U5. Accounts in Excel and in bank notification drafts

- **Goal:** File Excel và việc lưu hàng loạt nháp ngân hàng mang theo tài khoản.
- **Requirements:** R7, R24, R25. Cites KTD2, KTD3.
- **Dependencies:** U3.
- **Files:**
  - `core/src/lib/excel-cells.ts`
  - `core/src/lib/transaction-key.ts`
  - `core/src/excel.ts`
  - `core/src/backup.ts` (dùng `transactionKey`)
  - `core/src/lib/data.test.ts`, `core/src/accounts.test.ts`
  - `core/src/lib/i18n.ts`
- **Approach:**
  1. Cột `account` tùy chọn, có tên tiếng Việt trong `ALIASES`; không nằm trong `REQUIRED_COLUMNS`.
  2. Xuất: cột Account và hai sheet mới chỉ khi có tài khoản (KTD3).
  3. Nhập: ô trống hoặc thiếu cột là tài khoản mặc định; tên lạ là lỗi của dòng; file có cột tài khoản khi ứng dụng chưa có tài khoản nào thì cột đó là lỗi của dòng có giá trị.
  4. `transactionKey()` thêm tài khoản; mọi nơi gọi nó truyền tài khoản đã quy về id, với giá trị cố định khi chưa có tài khoản.
  5. Nhập Excel đi qua KTD4 như mọi thao tác ghi.
- **Test scenarios:**
  - Chưa có tài khoản: file mẫu và file xuất giống hệt trước (fixture không đổi).
  - Có tài khoản: file xuất có cột Account đúng tên; *Toàn bộ dữ liệu* có hai sheet mới.
  - Nhập file không có cột tài khoản: mọi dòng vào tài khoản mặc định.
  - Nhập file có cột tài khoản: mỗi dòng vào đúng tài khoản; tên lạ bị báo ở đúng dòng và dòng đó không vào.
  - Nhập lại chính file vừa xuất: mọi dòng là trùng, không thêm gì.
  - Cùng một giao dịch ở hai tài khoản khác nhau không bị coi là trùng.
  - Nhập file làm một tài khoản âm: 409, không dòng nào vào.
  - Lưu hàng loạt nháp với `accountId` từng dòng: mỗi dòng vào đúng tài khoản.
- **Verification:** `npm test` xanh; các mục Excel của fixture không đổi.

### U6. Accounts on the web

- **Goal:** Trang Tài khoản, phần chọn tài khoản ở mọi form liên quan, và số dư từng tài khoản trên trang tổng quan.
- **Requirements:** R1 đến R8, R12, R15, R16, R18, R26, R27.
- **Dependencies:** U4, U5.
- **Files:**
  - `frontend/src/features/accounts/AccountsPage.tsx` (mới)
  - `frontend/src/api/types.ts`, `frontend/src/api/hooks.ts`
  - `frontend/src/App.tsx`, `frontend/src/components/AppLayout.tsx`
  - `frontend/src/features/transactions/TransactionForm.tsx`, `TransactionItem.tsx`, `TransactionsPage.tsx`
  - `frontend/src/features/transactions/TransactionForm.test.tsx`
  - `frontend/src/features/goals/GoalsPage.tsx`
  - `frontend/src/features/dashboard/DashboardPage.tsx`
  - `frontend/src/features/settings/SettingsPage.tsx`
  - `frontend/src/i18n/locales/vi.ts`, `frontend/src/i18n/locales/en.ts`
  - `e2e/app.spec.ts`, `e2e/i18n.spec.ts`, `e2e/themes.spec.ts`, `e2e/transfer.spec.ts`
  - `README.md`, `frontend/CLAUDE.md`
- **Approach:**
  1. Trang `/accounts`: danh sách tài khoản với loại, số dư và nhãn mặc định; form tạo và sửa trong `Modal` có ô "Đặt làm mặc định"; xóa qua `useConfirm()` với câu nói rõ mọi thứ sang tài khoản mặc định; nút chuyển tiền mở form chuyển; lịch sử chuyển tiền lọc theo tài khoản, lần chuyển thuộc một đóng góp hiện tên mục tiêu thay cho nút sửa, xóa.
  2. Form giao dịch: ô chọn tài khoản chỉ khi có tài khoản, chọn sẵn mặc định. Dòng giao dịch hiện tên tài khoản. Bộ lọc giao dịch có tài khoản, lưu trong URL như các bộ lọc khác.
  3. Trang mục tiêu: ô tài khoản trong form mục tiêu; ô "Từ tài khoản" trong form đóng góp khi mục tiêu có tài khoản; lịch sử hiện tài khoản nguồn.
  4. Trang tổng quan: thẻ số dư theo tài khoản; ẩn khi chưa có tài khoản.
  5. Cài đặt: ô số dư ban đầu chỉ còn khi chưa có tài khoản; khi đã có thì là một dòng dẫn sang trang Tài khoản.
  6. Lỗi 409 về số dư hiện bằng `toast.error(errorMessage(error))`, form giữ nguyên.
  7. Route, mục menu trong nhóm "Kế hoạch", nhóm khóa `accounts.*`, `/accounts` trong ba danh sách `PAGES` và trong biểu thức tên nhóm của `e2e/i18n.spec.ts`.
  8. Trang không tự tính số dư nào.
- **Patterns to follow:** `frontend/src/features/goals/GoalsPage.tsx`.
- **Test scenarios:**
  - Chưa có tài khoản: trang rỗng với nút tạo; form giao dịch không có ô tài khoản.
  - Tạo tài khoản đầu tiên: nó là mặc định và số dư của nó bằng tổng số dư trước đó.
  - Tạo tài khoản thứ hai và đặt làm mặc định: nhãn mặc định chuyển sang nó.
  - Ghi một khoản chi vào tài khoản thứ hai: số dư của nó giảm; danh sách giao dịch hiện tên tài khoản; lọc theo tài khoản chỉ còn nó.
  - Ghi một khoản chi vượt số dư: thông báo có tên tài khoản, form vẫn mở với số đã nhập.
  - Chuyển tiền: hai số dư đổi; tổng số dư trên trang tổng quan không đổi; lịch sử có một dòng.
  - Chuyển quá số dư: bị từ chối với thông báo.
  - Tạo mục tiêu có tài khoản, góp từ tài khoản khác: hai số dư đổi, lịch sử chuyển tiền hiện tên mục tiêu và không có nút xóa.
  - Xóa tài khoản không mặc định: hộp xác nhận nói mọi thứ sang tài khoản mặc định; xong thì số dư mặc định tăng đúng.
  - Sao lưu, xóa một tài khoản, khôi phục: tài khoản và số dư trở lại.
  - `/accounts` không cuộn ngang và đạt kích thước chạm tối thiểu ở mọi độ rộng, hai ngôn ngữ, mọi theme.
- **Verification:** trong `frontend/`: `npm run lint && npm run build && npm test`; ở gốc repo: `npm run test:ui`. Trang và các form đọc được ở 390px và 1440px, sáng và tối.

### U7. Accounts on mobile

- **Goal:** Cùng hành vi và câu chữ với web trên mobile.
- **Requirements:** R1 đến R8, R12, R15, R16, R18, R25, R26, R27.
- **Dependencies:** U6 (kiểu và câu chữ dùng chung nằm trong `frontend/`).
- **Files:**
  - `mobile/src/app/accounts.tsx` (mới)
  - `mobile/src/components/Accounts.tsx` (mới)
  - `mobile/src/components/Accounts.test.tsx` (mới)
  - `mobile/src/api/hooks.ts`
  - `mobile/src/app/_layout.tsx`, `mobile/src/app/(tabs)/more.tsx`, `mobile/src/app/(tabs)/index.tsx`, `mobile/src/app/(tabs)/transactions.tsx`
  - `mobile/src/components/TransactionForm.tsx`, `mobile/src/components/TransactionForm.test.tsx`, `mobile/src/components/finance.tsx`
  - `mobile/src/components/Goals.tsx`, `mobile/src/components/Goals.test.tsx`
  - `mobile/src/components/BankDrafts.tsx`, `mobile/src/components/BankDrafts.test.tsx`
  - `mobile/src/app/settings.tsx`
  - `mobile/src/components/icons.ts`, `mobile/src/i18n/mobile.vi.ts`, `mobile/src/i18n/mobile.en.ts`
  - `mobile/CLAUDE.md`
- **Approach:**
  1. `components/Accounts.tsx` chứa danh sách, form tài khoản, form chuyển tiền và lịch sử, chạy được không cần navigator; `app/accounts.tsx` chỉ đặt chúng vào `Screen`.
  2. Các form là `Sheet`; lỗi ghi, kể cả 409 về số dư, hiện bằng `ErrorText` trong sheet.
  3. Form giao dịch, dòng giao dịch, bộ lọc giao dịch, form mục tiêu và form đóng góp theo đúng các điểm 2 và 3 của U6, dùng `Chips` cho việc chọn tài khoản.
  4. Sheet "gán danh mục hoặc phương thức" của nháp ngân hàng có thêm tài khoản, chọn sẵn mặc định (R25).
  5. Tab tổng quan có thẻ số dư theo tài khoản; màn hình cài đặt theo điểm 5 của U6.
  6. Mục mới trong tab Thêm và một `Stack.Screen`.
- **Patterns to follow:** `mobile/src/components/Goals.tsx` và `Goals.test.tsx`.
- **Test scenarios:**
  - Chưa có tài khoản: trạng thái rỗng; form giao dịch không có phần chọn tài khoản.
  - Tạo tài khoản đầu tiên: hiện nhãn mặc định và số dư do API trả về.
  - Lưu giao dịch với tài khoản thứ hai được chọn: giao dịch được ghi với tài khoản đó, số dư trên danh sách tài khoản đổi sau khi tải lại.
  - Khoản chi vượt số dư: lý do từ chối có tên tài khoản hiện trong form, form giữ giá trị.
  - Chuyển tiền: hai số dư đổi; chuyển quá số dư hiện lý do trong sheet.
  - Góp cho mục tiêu có tài khoản: phải chọn tài khoản nguồn; lưu xong hai số dư đổi.
  - Xóa tài khoản sau khi xác nhận: số dư mặc định tăng đúng.
  - Nháp ngân hàng: lưu với tài khoản được chọn trong sheet; không chọn thì vào mặc định.
- **Verification:** trong `mobile/`: `npm run typecheck && npm run lint && npm test`. Luồng tạo tài khoản, ghi giao dịch, chuyển tiền, góp mục tiêu chạy được bằng tay trên bản trình duyệt (`npm start`, rồi `w`) hoặc máy ảo Android.

---

## Verification Contract

| Phạm vi | Lệnh | Chạy ở | Áp dụng cho |
|---|---|---|---|
| `core/` và web, test đơn vị | `npm test` | gốc repo | U1 đến U6 |
| Web, lint và build | `npm run lint && npm run build` | `frontend/` | U1, U6 |
| Web, luồng trên trình duyệt | `npm run test:ui` | gốc repo | U1, U6 |
| Mobile | `npm run typecheck && npm run lint && npm test` | `mobile/` | U1, U7 |
| Mobile, kiểm tra tay | `npm start`, rồi `w`, hoặc máy ảo Android | `mobile/` | U7 |

`npm run test:ui` chạy khoảng 17 phút; chạy cả bộ, vì các file dùng chung dữ liệu.

---

## Definition of Done

- R1 đến R27 đúng trên cả web và mobile; AE1 đến AE9 có test tương ứng xanh.
- Mọi lệnh trong Verification Contract xanh.
- `core/src/api.test.ts` xanh; trong fixture chỉ các câu trả lời về sao lưu và khôi phục bị sửa.
- Một bản lưu schema 3 và các file sao lưu phiên bản 1 đến 3 đều mở được.
- Ứng dụng chưa có tài khoản trả lời y như trước ở mọi endpoint ngoài sao lưu.
- Tổng thu, tổng chi, thống kê và ngân sách không đổi khi thêm, sửa, xóa lần chuyển tiền.
- Không thao tác ghi nào ngoài khôi phục sao lưu và xóa tài khoản để lại một tài khoản âm hơn trước.
- Không có câu chữ nào viết thẳng trong component; `vi.ts` và `en.ts` có cùng bộ khóa.
- `README.md` và ba file `CLAUDE.md` mô tả tài khoản, chuyển tiền, tài khoản mặc định và quy tắc số dư không âm.
- Code thử nghiệm của các hướng đã bỏ không còn trong diff.
