---
title: Open Fund Tracking - Plan
type: feat
date: 2026-10-20
topic: open-fund-tracking
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
deepened: 2026-10-20
---

# Open Fund Tracking - Plan

## Goal Capsule

- **Objective:** Người đang mua chứng chỉ quỹ mở qua app Mio của VinaCapital thấy ngay trong Moni Note, trên web và mobile, mình đang giữ bao nhiêu đơn vị của từng quỹ, đã bỏ vào bao nhiêu, hiện đáng bao nhiêu, lãi lỗ ra sao và tổng tài sản thật là bao nhiêu, mà không phải mở Mio.
- **Means:** Ba loại bản ghi mới trong `core/` (KTD1). Lãi/lỗ được tính lại từ lịch sử mỗi lần đọc bằng một hàm thuần (KTD3). Ảnh hưởng tới số dư đi qua một helper dùng chung (KTD4). NAV lấy từ Fmarket bằng một module dùng chung cho hai app (KTD7). Thêm trang Quỹ trên web và mobile.
- **Authority:** Product Contract thắng về hành vi. KTD thắng về cơ chế. `core/CLAUDE.md`, `frontend/CLAUDE.md` và `mobile/CLAUDE.md` thắng mọi unit về quy ước code; U8 sửa đúng hai dòng của `mobile/CLAUDE.md` mà R25 thay đổi.
- **Execution profile:** Code, ba lớp (`core/`, `frontend/`, `mobile/`) cộng `e2e/`. Không có package hay code native mới. App Android vẫn cần build lại để thử, vì đây là lần đầu app gọi mạng.
- **Stop conditions:**
  - Dừng và hỏi nếu phải sửa một mục trong `core/src/__fixtures__/backend-answers.json` ngoài các câu trả lời về sao lưu và khôi phục (phiên bản, danh sách bản ghi, số đếm khi xem trước).
  - Dừng và hỏi nếu một thay đổi làm Thống kê thu chi đổi theo lần mua hay bán quỹ (trái R10, R12).
  - Dừng nếu một file sao lưu phiên bản 5 hợp lệ bị từ chối sau thay đổi.
  - Dừng và hỏi nếu Fmarket trả về dữ liệu khác hẳn hình dạng mô tả ở KTD7, khiến không đọc được NAV hay ngày của NAV.
- **Who finishes:** `ce-work` làm U1 đến U9 theo thứ tự phụ thuộc ở mục Sequencing. Người dùng xem lại giao diện trên trình duyệt và trên máy ảo Android trước khi gộp.

---

## Product Contract

Product Contract preservation: đã đổi R14, R16, R25 và Scope Boundaries. R29 nới khoảng tự ẩn ra cả mấy ngày lời nhắc đã hiện trước hạn, để khớp AE7 khi người dùng mua sớm. Người dùng yêu cầu web cũng tự lấy NAV sau khi nghiên cứu cho thấy Fmarket cho phép trình duyệt gọi. Thêm R26 đến R30 từ phân tích trường hợp biên; người dùng đã xác nhận trong bản tóm tắt phạm vi. Các Outstanding Questions cũ đã có câu trả lời ở KTD7, KTD8 và U6.

### Summary

Thêm trang Quỹ vào web và mobile. Mỗi quỹ nằm trong một tài khoản Đầu tư, có các lần mua và bán được ghi sau khi khớp lệnh, và có lịch sử NAV. NAV do app tự lấy từ Fmarket hoặc do người dùng nhập. App tính số đơn vị, vốn, giá trị, lãi/lỗ chưa chốt và đã chốt; trang Tổng quan có thêm dòng Tổng tài sản. Mỗi quỹ có thể có lời nhắc mua hằng tháng, bấm vào là mở form ghi lần mua đã điền sẵn.

### Problem Frame

Người dùng mua quỹ VinaCapital qua app Mio và chưa ghi lại ở đâu. Moni Note biết tiền trong ngân hàng và ví, nhưng không biết tiền trong quỹ, nên không trả lời được câu "mình đang có tổng cộng bao nhiêu". Muốn biết đã bỏ vào bao nhiêu hay đang lãi lỗ thế nào, người dùng phải mở Mio, mà Mio lại không biết gì về phần tiền còn lại.

App hiện chỉ có loại tài khoản "Đầu tư" (`core/src/lib/constants.ts`). Tiền chuyển vào đó được tính là tiền để dành trong ngân sách (`setAsideInRange` trong `core/src/handlers.ts`), và số dư của nó là số tiền đã chuyển vào, không phải giá trị thị trường. Kế hoạch tài khoản trước đây đã để việc định giá tài khoản đầu tư ra ngoài phạm vi (`docs/plans/2026-10-13-1818-feat-accounts-and-transfers-plan.md`).

### Key Decisions

- **Quỹ là một mục riêng nằm trong một tài khoản Đầu tư; mỗi lần mua hoặc bán có đầu kia là một tài khoản khác đi kèm một lần chuyển tiền thật** (lần mua cũ ở R6 và lần mua bán với chính tài khoản Đầu tư ở R26, R9 thì không). (session-settled: user-approved — chosen over mỗi tài khoản Đầu tư là một quỹ, có số dư bằng số đơn vị × NAV: cách đó trộn tiền thật với giá trị ước tính trong cùng một số dư và buộc mỗi quỹ một tài khoản) Governs R1, R5, R9.
- **Lần mua trừ tiền tài khoản nguồn qua chuyển tiền, không phải khoản chi.** (session-settled: user-approved — chosen over ghi thành một khoản chi, và over ghi sổ quỹ tách hẳn khỏi số dư: khoản chi làm phồng thống kê; sổ tách rời dễ tính hai lần hoặc quên ghi) Governs R5, R12.
- **Ghi lần mua sau khi khớp, bằng số tiền đã trả và số đơn vị nhận được.** (session-settled: user-approved — chosen over ghi lệnh chờ rồi bổ sung, và over nhập số tiền cộng NAV: lệnh chờ thêm một trạng thái phải theo dõi; tự tính đơn vị lệch với Mio do làm tròn và phí) Governs R4.
- **Cả web và điện thoại tự lấy NAV; khi không lấy được thì nhập tay.** (session-settled: user-directed — chosen over chỉ nhập tay, và over chỉ điện thoại tự lấy: người dùng chấp nhận việc app gửi mã quỹ ra ngoài để khỏi nhập NAV mỗi lần, và Fmarket cho phép cả trình duyệt gọi) Governs R14, R15, R16, R25.
- **Lần mua cũ được ghi lại từng lần, không có tài khoản nguồn, và cộng vào số dư của tài khoản Đầu tư.** (session-settled: user-directed — chosen over nhập một số dư đầu cho mỗi quỹ: người dùng muốn có lịch sử đầy đủ) Governs R6.
- **Trang Tổng quan thêm dòng Tổng tài sản, giữ nguyên Số dư.** (session-settled: user-approved — chosen over cộng thẳng giá trị quỹ vào Số dư, và over chỉ hiện ở trang Quỹ: Số dư vẫn là tiền thật theo vốn, còn biến động thị trường nằm riêng một dòng) Governs R18.
- **Lời nhắc mua hằng tháng mở form điền sẵn, không tự ghi lần mua.** (session-settled: user-approved — chosen over chỉ nhắc chung chung, và over tự tạo lần mua: lần mua chỉ ghi được sau khi khớp và cần số đơn vị thật) Governs R20, R21, R29.
- **Chuyển quỹ sang tài khoản khác thì chuyển cả lịch sử.** (session-settled: user-approved — chosen over chỉ cho đổi tài khoản khi quỹ chưa có giao dịch: giữ đúng R2 mà không để tiền nằm lệch giữa hai tài khoản) Governs R28.
- **Lãi/lỗ tính theo giá vốn bình quân; lãi đã chốt không phải thu nhập.** Đây là cách Mio và phần lớn app quỹ hiển thị lãi/lỗ, và nó giữ Thống kê đúng là thu chi thật. Governs R8, R10, R11.

### Requirements

**Quỹ**

- R1. Người dùng thêm quỹ với mã quỹ (ví dụ VESAF), tên hiển thị và tài khoản Đầu tư chứa nó. Một tài khoản Đầu tư chứa được nhiều quỹ. Hai quỹ không trùng mã.
- R2. Người dùng sửa tên, mã và tài khoản chứa của quỹ.
- R3. Xoá một quỹ cần xác nhận, và xoá luôn mọi lần mua, lần bán, lần chuyển tiền đi kèm, lịch sử NAV và lời nhắc mua của nó. Một tài khoản Đầu tư đang chứa quỹ thì không xoá được.
- R27. Không đổi được loại của một tài khoản đang chứa quỹ sang loại khác Đầu tư.
- R28. Khi chuyển quỹ sang tài khoản Đầu tư khác, mọi lần mua, lần bán và lần chuyển tiền đi kèm được tính như thể quỹ luôn nằm ở tài khoản mới. App từ chối nếu việc đó làm một tài khoản bị âm.
- R30. App từ chối xoá quỹ nếu việc xoá làm một tài khoản bị âm (ví dụ tiền bán quỹ đã về Ngân hàng và đã tiêu), và báo tên tài khoản đó.

**Mua và bán**

- R4. Một lần mua gồm: ngày khớp, số tiền đã trả (đã gồm phí), số đơn vị nhận được, phí (tuỳ chọn, mặc định 0), tài khoản nguồn (tuỳ chọn) và ghi chú. App hiển thị NAV khớp = (số tiền đã trả − phí) ÷ số đơn vị.
- R5. Lần mua có tài khoản nguồn tạo một lần chuyển tiền cùng số tiền, cùng ngày, từ tài khoản nguồn sang tài khoản Đầu tư chứa quỹ. Lần chuyển tiền đó thuộc về lần mua: sửa lần mua thì nó đổi theo, xoá lần mua thì nó mất theo.
- R6. Lần mua không có tài khoản nguồn (lần mua từ trước khi dùng app) làm tăng số dư tài khoản Đầu tư chứa quỹ đúng bằng số tiền đã trả, không đụng tới tài khoản nào khác, và không tính vào ngân sách.
- R26. Tài khoản nguồn của lần mua có thể là chính tài khoản Đầu tư chứa quỹ (dùng tiền đang nằm sẵn ở đó). Khi đó không có lần chuyển tiền nào và không số dư nào đổi.
- R7. Một lần bán gồm: ngày khớp, số đơn vị bán, số tiền nhận về (sau phí), phí (tuỳ chọn), tài khoản nhận và ghi chú. Tài khoản nhận có thể là chính tài khoản Đầu tư chứa quỹ.
- R8. Khi bán, phần vốn được rút ra = vốn đang giữ × (số đơn vị bán ÷ số đơn vị đang giữ), và lãi đã chốt = số tiền nhận về − phần vốn đó.
- R9. Lần bán chuyển số tiền nhận về từ tài khoản Đầu tư sang tài khoản nhận, theo cùng quy tắc sở hữu với R5. Khi tài khoản nhận là chính tài khoản Đầu tư thì không có lần chuyển tiền nào.
- R10. Lãi (hoặc lỗ) đã chốt của lần bán làm tăng (hoặc giảm) số dư tài khoản Đầu tư chứa quỹ. Nó không phải khoản thu hay khoản chi, và không xuất hiện trong Thống kê hay ngân sách.
- R11. Không ghi, sửa hay xoá được một lần mua hoặc bán nếu sau đó, ở bất kỳ ngày nào, số đơn vị đang giữ bị âm. Quy tắc số dư tài khoản không âm hiện có vẫn áp dụng cho mọi lần mua và bán.
- R12. Ngân sách giữ nguyên quy tắc tiền để dành hiện có: lần chuyển tiền của R5 tính là tiền để dành, lần chuyển tiền của R9 trừ lại phần đó (không xuống dưới 0). Thống kê thu chi không đổi khi mua hay bán quỹ.

**NAV và định giá**

- R13. Mỗi quỹ có lịch sử NAV: mỗi mục gồm ngày, giá NAV một đơn vị và nguồn (tự lấy hoặc nhập tay). NAV hiện tại của quỹ là mục có ngày mới nhất.
- R14. Trên web và điện thoại, NAV của mọi quỹ được tự lấy khi mở trang Quỹ và khi người dùng làm mới (kéo để làm mới trên điện thoại, nút làm mới trên web). Việc này không chạy ngầm, và request gửi đi chỉ chứa mã quỹ, mã số của quỹ trên Fmarket và khoảng ngày cần lấy.
- R15. Khi không lấy được NAV, app báo lỗi ngắn, vẫn hiện NAV gần nhất kèm ngày của nó, và cho nhập tay. Quỹ mà nguồn không có (như VMMF) được đánh dấu là cần nhập tay, không báo lỗi mỗi lần mở.
- R16. Trên web và trên điện thoại, người dùng luôn nhập tay được NAV cho một ngày bất kỳ.
- R17. Mỗi quỹ hiện: số đơn vị đang giữ, vốn đang giữ, NAV hiện tại và ngày của nó, giá trị hiện tại = số đơn vị × NAV, lãi/lỗ chưa chốt = giá trị − vốn (số tiền và phần trăm trên vốn), cùng tổng lãi đã chốt. Trang Quỹ hiện các tổng đó cho cả danh mục.
- R18. Khi có ít nhất một quỹ, trang Tổng quan hiện thêm Tổng tài sản = Số dư + tổng lãi/lỗ chưa chốt, kèm lãi/lỗ chưa chốt của danh mục. Số dư giữ đúng ý nghĩa hiện tại.
- R19. Quỹ chưa có NAV nào thì được định giá theo vốn (lãi/lỗ chưa chốt bằng 0), và được đánh dấu là chưa có giá.

**Nhắc mua định kỳ**

- R20. Mỗi quỹ có thể đặt một lời nhắc mua hằng tháng: ngày trong tháng, số tiền và tài khoản nguồn mặc định. Lời nhắc bật tắt được.
- R21. Lời nhắc hiện trong danh sách thông báo hiện có, theo cùng cách các khoản thanh toán định kỳ đang hiện. Bấm vào thì mở form ghi lần mua đã điền quỹ, số tiền và tài khoản nguồn; người dùng nhập thêm số đơn vị và phí rồi lưu.
- R29. Lời nhắc của tháng tự ẩn khi quỹ đã có lần mua ghi từ ngày lời nhắc bắt đầu hiện (3 ngày trước ngày đến hạn) trở đi. Form mở từ lời nhắc điền sẵn ngày hôm nay.

**Dữ liệu và quyền riêng tư**

- R22. Quỹ, lần mua, lần bán, lịch sử NAV và lời nhắc mua đi theo file sao lưu JSON. File sao lưu cũ vẫn khôi phục được.
- R23. Lịch sử của một quỹ hiện các lần mua và bán theo ngày. Mỗi lần có NAV khớp và có thể sửa, xoá.
- R24. Các lần chuyển tiền của R5 và R9 hiện trong lịch sử chuyển tiền trên trang Tài khoản như mọi lần chuyển tiền khác, và có nhãn cho biết thuộc lần mua hay bán của quỹ nào.
- R25. README và `mobile/CLAUDE.md` sửa câu "không có gì được gửi ra ngoài" để nói rõ ngoại lệ: cả hai app gửi mã quỹ tới Fmarket để lấy NAV.

### Acceptance Examples

Các ví dụ dùng tài khoản Ngân hàng (thường ngày) và Mio (Đầu tư), quỹ VESAF nằm trong Mio.

- AE1. **Covers R4, R5, R12.** Cho Ngân hàng có 5.000.000. Khi ghi lần mua VESAF: 2.000.000 đã trả, phí 0, 100 đơn vị, nguồn Ngân hàng. Thì NAV khớp là 20.000; Ngân hàng còn 3.000.000; Mio tăng 2.000.000; ngân sách tháng đó tính thêm 2.000.000 tiền để dành; Thống kê chi tiêu không đổi.
- AE2. **Covers R13, R17, R18.** Tiếp AE1. Khi NAV ngày mới là 22.000, thì giá trị là 2.200.000, lãi chưa chốt là 200.000 (10%), và Tổng tài sản bằng Số dư cộng 200.000.
- AE3. **Covers R7, R8, R9, R10, R12.** Tiếp AE2. Khi bán 50 đơn vị, nhận về 1.100.000 vào Ngân hàng. Thì phần vốn rút ra là 1.000.000 và lãi đã chốt là 100.000. Mio còn 2.000.000 + 100.000 − 1.100.000 = 1.000.000, Ngân hàng tăng 1.100.000, Số dư tăng 100.000, và Thống kê thu nhập không đổi.
- AE4. **Covers R6.** Khi ghi lần mua cũ: 10.000.000, 600 đơn vị, không có tài khoản nguồn. Thì Mio tăng 10.000.000, Số dư tăng 10.000.000, không tài khoản nào khác đổi, và ngân sách không đổi.
- AE5. **Covers R11.** Cho VESAF đang có 100 đơn vị. Khi ghi bán 150 đơn vị, hoặc xoá lần mua cũ mà một lần bán sau đó đã dựa vào, thì app từ chối và không có gì thay đổi.
- AE6. **Covers R14, R15.** Khi mở trang Quỹ mà Fmarket không trả lời, app báo không lấy được giá, vẫn hiện NAV ngày gần nhất, và người dùng nhập NAV tay được.
- AE7. **Covers R20, R21, R29.** Cho VESAF có lời nhắc ngày 5, 2.000.000, nguồn Ngân hàng. Khi lời nhắc hiện trong danh sách thông báo và người dùng bấm vào, form ghi lần mua mở với VESAF, 2.000.000, Ngân hàng và ngày hôm nay đã điền sẵn. Sau khi lưu lần mua đó, lời nhắc tháng này biến mất.
- AE8. **Covers R26.** Tiếp AE3, nhưng lần bán nhận về chính Mio. Khi ghi lần mua VEOF 1.000.000 với nguồn là Mio, thì không có lần chuyển tiền nào và không số dư nào đổi.
- AE9. **Covers R28.** Tiếp AE3. Khi chuyển VESAF từ Mio sang tài khoản Đầu tư "Fmarket", thì Mio về 0, Fmarket có 1.000.000, và lần chuyển tiền của lần mua và lần bán giờ nối Ngân hàng với Fmarket.

### Success Criteria

- Với cùng các lần mua, bán và NAV, số đơn vị, vốn và lãi/lỗ trong Moni Note khớp với Mio, chỉ lệch do làm tròn tới đồng.
- Web và mobile cho cùng một con số cho mọi quỹ và cho Tổng tài sản, vì phép tính nằm trong `core/`.

### Scope Boundaries

- Mua định kỳ tự động (app tự ghi lần mua), lệnh chờ khớp.
- Thuế thu nhập từ chuyển nhượng, phí bán thay đổi theo thời gian nắm giữ, tính lãi theo FIFO.
- Cổ phiếu, trái phiếu, vàng, crypto và các loại tài sản khác.
- Biểu đồ hiệu suất, biểu đồ NAV theo thời gian. Lịch sử NAV đã được lưu nên làm sau không phải đổi dữ liệu.
- Đồng bộ hay nhập dữ liệu từ Mio; lấy NAV chạy ngầm.
- Quỹ và lần mua/bán trong file Excel.
- Dùng NAV khớp của lần mua/bán làm một mục trong lịch sử NAV.
- Hiện giá trị thị trường cạnh số dư tài khoản Đầu tư trên trang Tài khoản; số dư ở đó vẫn là vốn.
- Bấm vào thông báo hệ thống của điện thoại để mở thẳng form ghi lần mua; hiện tại nó chỉ mở app, như mọi nhắc nhở khác.
- Đánh dấu NAV "cũ" sau một số ngày. Ngày của NAV luôn hiện, và VFF vốn chỉ cập nhật khoảng hai lần mỗi tuần.

### Dependencies / Assumptions

- Fmarket (`api.fmarket.vn`) là nguồn NAV, không cần khoá và cho phép trình duyệt gọi (đã gọi thử ngày 2026-10-20). Đây là API không công khai, không có điều khoản; nó có thể đổi bất cứ lúc nào, và R15, R16 là đường lui. Bản release Android chỉ cho HTTPS, mà Fmarket dùng HTTPS.
- Số dư hiện bao gồm tiền nằm trong tài khoản Đầu tư (`balance` trong `core/src/handlers.ts`); R18 dựa vào điều này.

### Sources / Research

- `core/src/goals.ts`: lần đóng góp cho mục tiêu sở hữu một lần chuyển tiền và xoá nó khi bị xoá. Đây là mẫu cho R5 và R9.
- `core/src/handlers.ts` (`setAsideInRange`, `balance`): quy tắc ngân sách cho tiền để dành, và Số dư gồm mọi tài khoản.
- `core/src/accounts.ts` (`assertNoOverdraft`, `assertOwnsItself`, `transferDto`, `removeAccount`) và `core/src/index.ts`: quy tắc số dư không âm chạy sau mọi lần ghi; lần chuyển tiền có chủ.
- `core/src/lib/backup-format.ts` và `core/src/store.ts`: sao lưu từ chối trường lạ; thêm bản ghi mới cần nâng `BACKUP_VERSION` và `schema` kèm bước nâng cấp. Commit `dd956eb` là mẫu cho lần nâng phiên bản.
- `docs/plans/2026-10-13-1818-feat-accounts-and-transfers-plan.md`, `docs/plans/2026-10-13-1200-feat-savings-goals-plan.md`: các quyết định trước về tài khoản, chuyển tiền và mục tiêu.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Ba collection mới và hai trường mới trên nhắc nhở.** `funds` (mã, tên, `accountId`), `fundTrades` (một bảng cho cả mua và bán: `kind` BUY/SELL, ngày, số đơn vị, số tiền, phí, `via`, `accountId` của đầu kia, `transferId`, ghi chú) và `fundNavs` (quỹ, ngày, NAV, nguồn AUTO/MANUAL, duy nhất theo quỹ và ngày). `via` ghi rõ tiền đi đâu: `ACCOUNT` (có lần chuyển tiền), `SELF` (chính tài khoản Đầu tư, R26 và R9) hoặc `OUTSIDE` (chỉ cho lần mua, R6). Không suy `OUTSIDE` từ việc thiếu `transferId`: khi xoá một tài khoản, lần chuyển tiền có thể bị gộp mất, và lúc đó lần mua sẽ bị đếm hai lần. `Data.schema` lên 6, `BACKUP_VERSION` lên 6. Governs R1, R4–R9, R13, R26.
- KTD2. **Số đơn vị và NAV là số thập phân có giới hạn; mọi phép tính chạy trên số nguyên đã nhân.** API và file sao lưu giữ số đơn vị (tối đa 4 chữ số thập phân) và NAV (tối đa 2 chữ số) dưới dạng số JSON, để file sao lưu vẫn đọc được. Một quy tắc `decimal` mới được thêm vào `core/src/http.ts` và `core/src/lib/backup-format.ts`. Ở mọi chỗ khác, giá trị được đổi sang số nguyên (đơn vị × 10⁴, NAV × 10²) trước khi cộng trừ, nên không có sai số dấu phẩy động. Tiền vẫn là số nguyên VND. Mỗi kết quả tiền (phần vốn rút ra, giá trị) được làm tròn bằng `Math.round` ngay tại chỗ tính. Governs R4, R8, R17.
- KTD3. **Một sổ cái thuần tính lại từ đầu mỗi lần đọc và ghi; không lưu gì đã suy ra.** `core/src/lib/fund-ledger.ts` duyệt các lần mua bán của một quỹ theo ngày. Cùng ngày thì mua trước bán sau, rồi theo id. Kết quả gồm: số đơn vị, vốn đang giữ, phần vốn rút ra và lãi đã chốt của từng lần bán, và ngày đầu tiên số đơn vị bị âm. Mỗi lần bán rút ra `round(vốn × đơn vị bán ÷ đơn vị đang giữ)`. Bán hết thì rút ra đúng toàn bộ vốn còn lại, nên không còn tiền lẻ sót. Hàm này phục vụ R8, R11, R17, phần kiểm tra khi khôi phục, và số dư tài khoản. Đây là cùng cách làm với `goal-progress.ts`. Governs R8, R10, R11, R17, R19.
- KTD4. **Một helper cho phần số dư không đến từ giao dịch hay chuyển tiền.** `fundBalanceEffects(data)` trả về, cho mỗi tài khoản Đầu tư, tổng các lần mua `OUTSIDE` cộng lãi đã chốt. `accountBalances` (`core/src/lib/account-balance.ts`) cộng phần này vào từng tài khoản. `balance` (`core/src/handlers.ts`) cộng tổng của nó vào Số dư. Không làm vậy thì Số dư và tổng số dư các tài khoản sẽ lệch nhau, vì `balance` không đọc `accountBalances`. `setAsideInRange` giữ nguyên: nó chỉ đọc chuyển tiền, nên R12 đúng sẵn. Kiểm tra số dư không âm ở `index.ts` cũng nhận phần này qua `accountBalances`. Governs R6, R10, R12, R18.
- KTD5. **Lần mua bán là chủ thứ hai của chuyển tiền, theo mẫu của mục tiêu.** Lần mua bán `ACCOUNT` sở hữu đúng một lần chuyển tiền: lần mua chuyển từ tài khoản nguồn sang tài khoản Đầu tư, lần bán chuyển theo chiều ngược lại. `assertOwnsItself` và `transferDto` trong `core/src/accounts.ts` biết cả hai loại chủ. DTO chuyển tiền có thêm `fund: { id, code, kind } | null`. Khi xoá một tài khoản, `removeAccount` chuyển đầu kia của lần mua bán về tài khoản mặc định. Nếu tài khoản mặc định chính là tài khoản Đầu tư của quỹ thì lần chuyển tiền bị xoá và `via` thành `SELF`, không bao giờ thành `OUTSIDE`. Governs R5, R9, R24.
- KTD6. **Các ràng buộc giữa quỹ và tài khoản viết trong handler, chạy trước kiểm tra số dư.** Có bốn ràng buộc.
  - Từ chối (409) khi xoá tài khoản đang chứa quỹ, hoặc đổi loại của nó khỏi Đầu tư (R3, R27).
  - Chuyển quỹ sang tài khoản khác (R28) thì trỏ đầu Đầu tư của mọi lần chuyển tiền có chủ sang tài khoản mới. Lần chuyển tiền nào có đầu kia trùng tài khoản mới thì bị xoá và `via` thành `SELF`. Ngược lại, mỗi lần mua bán `SELF` thành `ACCOUNT` với đầu kia là tài khoản cũ, kèm một lần chuyển tiền có chủ (mua: từ tài khoản cũ sang tài khoản mới; bán: chiều ngược lại), để tiền mặt đã dùng không nằm lại ở tài khoản cũ.
  - Xoá quỹ thì xoá theo các lần mua bán, chuyển tiền của chúng, NAV và lời nhắc (R3).
  - Các route này là route ghi bình thường, không `unchecked`, nên `assertNoOverdraft` tự từ chối khi một tài khoản bị âm (R28, R30). Thông báo hiện có `accountBalanceNegative` đã nêu tên tài khoản.

  Governs R3, R27, R28, R30.
- KTD7. **Đọc Fmarket bằng một module thuần trong `core/src/lib`, nhận `fetch` từ app; ghi NAV qua một route upsert.** `core/src/lib/fmarket.ts` không có phụ thuộc và nhận hàm `fetch` làm tham số, giống cách ExcelJS được truyền qua `loadExcel`. Nhờ vậy `core/` vẫn không tự gọi mạng, còn cả hai app dùng chung một cách đọc. Các bước:
  1. Gọi một lần `POST https://api.fmarket.vn/res/products/filter` với body `{"types":["NEW_FUND","TRADING_FUND"]}` (body rỗng trả về 400). Các quỹ nằm ở `data.rows`. So mã bằng `code` hoặc `shortName` (VMEEF có `code` là "VMPF") để biết `id`.
  2. Với mỗi quỹ khớp, gọi một lần `POST https://api.fmarket.vn/res/product/get-nav-history` với body `{"isAllData":0,"productId":<id>,"fromDate":"YYYYMMDD","toDate":"YYYYMMDD"}` cho 14 ngày gần nhất. Ngày bắt buộc ở dạng `YYYYMMDD`: nếu dùng `YYYY-MM-DD`, Fmarket vẫn trả 200 nhưng với một NAV từ năm trước. Kết quả nằm ở `data`, xếp tăng dần; lấy mục cuối, gồm `nav` và `navDate`.
  3. Kiểm hình dạng: `nav` phải là số dương hữu hạn, `navDate` phải đúng `YYYY-MM-DD` và nằm trong khoảng ngày đã hỏi. Sai thì coi là lỗi.

  Kết quả gồm các NAV đọc được, các mã nguồn không có, và lỗi nếu có. App gửi các NAV đọc được tới `POST /funds/navs`. Route này upsert theo quỹ và ngày, không ghi đè mục MANUAL, và trả về số mục đã đổi. Ở phía app, việc lấy NAV là một query TanStack riêng (khoá `fundNavFetch`) với `staleTime: 0`, nên chạy mỗi lần trang Quỹ mở và khi người dùng làm mới. Query chỉ làm mới dữ liệu quỹ khi có mục đổi. `useApiMutation` của cả hai app hiện gọi `invalidateQueries()` không lọc (`frontend/src/api/hooks.ts`, `mobile/src/api/hooks.ts`). Nó phải bỏ qua khoá `fundNavFetch`, nếu không thì mỗi lần ghi khi trang Quỹ đang mở lại gọi Fmarket (trái R14). Mã nguồn không có sẽ làm hiện dấu "nhập tay" (R15). Governs R13–R16, R25.
- KTD8. **Lời nhắc mua là một loại nhắc nhở mới trong `reminders`, không phải trường trên quỹ.** `REMINDER_TYPES` có thêm `FUND_PURCHASE`, và nhắc nhở có thêm `fundId` và `accountId` (cả hai nullable; `null` với hai loại cũ). DTO của nhắc nhở chỉ có hai trường này khi loại là `FUND_PURCHASE`. Như vậy câu trả lời cho hai loại cũ giữ nguyên từng byte, khớp với các câu trả lời đã ghi trong `api.test.ts`. Cách này giúp điện thoại tự lên lịch thông báo hệ thống (`mobile/src/lib/notifications.ts` đọc `/reminders`), và trang Nhắc nhở tự liệt kê nó. Đi kèm các thay đổi sau:
  - `core/src/lib/due.ts` sinh thông báo `FUND_PURCHASE`, có khoá `fundbuy:<reminderId>:<tháng>`. Thông báo không hiện khi quỹ đã có lần mua từ ngày đến hạn trừ `UPCOMING_DAYS` trở đi, trong lần đến hạn đó (R29). Handler truyền vào ngày mua gần nhất của từng quỹ, giống cách `hasTransactionToday` được truyền.
  - Xoá quỹ thì xoá nhắc nhở của nó. Xoá tài khoản nguồn thì nhắc nhở trỏ về tài khoản mặc định.
  - Màn hình nhắc nhở có thể bật/tắt và xoá nhắc nhở này. Còn ngày, số tiền và tài khoản thì sửa ở trang quỹ.

  Governs R20, R21, R29.
- KTD9. **Tổng tài sản do `GET /funds` trả về, không thêm vào `/statistics/balance`.** `GET /funds` trả về danh sách quỹ (vị thế từ KTD3, NAV hiện tại, giá trị, lãi/lỗ) cùng một khối `totals` (vốn, giá trị, lãi/lỗ chưa chốt, lãi đã chốt, `totalAssets` = Số dư + lãi/lỗ chưa chốt). Sửa `/statistics/balance` sẽ đổi các câu trả lời đã ghi trong `api.test.ts`. Giao diện chỉ hiển thị các số này, không tự tính. Governs R17, R18.
- KTD10. **Mỗi app có thêm một ô nhập số thập phân.** Web và mobile chưa có ô nhập nào nhận số lẻ (`MoneyInput` chỉ nhận số nguyên). Mỗi app thêm một `DecimalInput` cạnh `MoneyInput` và một hàm `parseDecimalInput` trong `money.ts`. Hàm này nhận cả dấu phẩy lẫn dấu chấm thập phân. Hai bản `money.ts` được đổi cùng nhau, theo `mobile/CLAUDE.md`. Governs R4, R7, R16.

### High-Level Technical Design

Tiền của một lần mua hay bán đi vào số dư theo hai đường. Lần chuyển tiền thuộc về lần mua bán thì đi qua các bộ đọc chuyển tiền hiện có. Lần mua `OUTSIDE` và lãi đã chốt thì đi qua helper mới của KTD4.

```mermaid
flowchart TB
  T[fundTrades] -->|via ACCOUNT| X[transfers có chủ]
  T -->|replay theo ngày| L[fund-ledger: đơn vị, vốn, lãi đã chốt]
  T -->|via OUTSIDE| E[fundBalanceEffects]
  L -->|lãi đã chốt| E
  X --> AB[accountBalances]
  E --> AB
  E --> B[balance: Số dư]
  X --> SA[setAsideInRange: ngân sách]
  AB --> OD[assertNoOverdraft sau mọi lần ghi]
  L --> F[GET /funds: vị thế, giá trị, totals]
  N[fundNavs: NAV mới nhất] --> F
  B --> F
```

NAV đi từ Fmarket vào `core` qua app, không phải qua `core`:

```mermaid
sequenceDiagram
  participant UI as Trang Quỹ (web hoặc mobile)
  participant FM as core/src/lib/fmarket.ts
  participant API as Fmarket
  participant C as core (POST /funds/navs)
  UI->>FM: mã các quỹ, fetch của app
  FM->>API: POST products/filter (một lần)
  FM->>API: POST get-nav-history (mỗi quỹ khớp)
  FM-->>UI: NAV + ngày, mã không có, lỗi
  UI->>C: các NAV đọc được (nguồn AUTO)
  C-->>UI: số mục đã đổi
  Note over UI: chỉ làm mới dữ liệu quỹ khi có mục đổi
```

### Assumptions

- Mio hiển thị số đơn vị với tối đa 2 chữ số thập phân. Giới hạn 4 chữ số (KTD2) đủ dư nếu không đúng như vậy.
- Một người dùng giữ vài quỹ, nên một lần lấy NAV chỉ gồm một vài request. Không cần giới hạn tốc độ gọi.

### Sequencing

U1 là phép tính, chưa phụ thuộc gì. U2 thêm dữ liệu và sao lưu, U3 thêm API quỹ, U9 dạy phần tài khoản về quỹ, U4 thêm lời nhắc. U5 không phụ thuộc gì và làm được song song với U1 đến U4. Hai app (U6, U7) chạy được song song sau U4 và U5. U8 cuối cùng.

```mermaid
flowchart TB
  U1 --> U2 --> U3 --> U9 --> U4
  U4 --> U6
  U5 --> U6
  U4 --> U7
  U5 --> U7
  U6 --> U8
  U7 --> U8
```

---

## Implementation Units

### U1. Sổ cái quỹ và quy tắc số thập phân

- **Goal:** Có một hàm thuần tính vị thế, phần vốn rút ra và lãi đã chốt từ lịch sử mua bán của một quỹ, cùng quy tắc kiểm số thập phân cho request và file sao lưu.
- **Requirements:** R4, R8, R11, R17, R19; KTD2, KTD3.
- **Dependencies:** Không có.
- **Files:**
  - `core/src/lib/fund-ledger.ts` (mới)
  - `core/src/lib/fund-ledger.test.ts` (mới)
  - `core/src/http.ts` (quy tắc `decimal`)
  - `core/src/lib/util.test.ts` (test cho `decimal`)
- **Approach:**
  1. Đầu vào là các lần mua bán của một quỹ (kind, ngày, id, số đơn vị, số tiền) và NAV hiện tại nếu có. Đầu ra là số đơn vị, vốn, giá trị, lãi/lỗ chưa chốt, lãi đã chốt theo từng lần bán và tổng, cùng ngày đầu tiên số đơn vị bị âm (hoặc không có).
  2. Thứ tự duyệt, phép làm tròn và trường hợp bán hết theo KTD3. Phần trăm dùng `percentOf`.
  3. NAV khớp (R4) là một hàm nhỏ riêng, chỉ để hiển thị.
  4. `decimal(places, min, max)` nhận số hoặc chuỗi số và từ chối khi quá số chữ số thập phân cho phép. File trong `src/lib` giữ định dạng NestJS (dấu chấm phẩy, 80 cột).
- **Patterns to follow:** `core/src/lib/goal-progress.ts` và test của nó; `int()` trong `core/src/http.ts`.
- **Test scenarios:**
  - Covers AE1. Một lần mua 2.000.000, 100 đơn vị: vị thế 100 đơn vị, vốn 2.000.000, NAV khớp 20.000.
  - Covers AE2. Với NAV 22.000: giá trị 2.200.000, lãi chưa chốt 200.000, 10%.
  - Covers AE3. Bán 50 đơn vị nhận 1.100.000: vốn rút 1.000.000, lãi đã chốt 100.000, vốn còn 1.000.000.
  - Ba lần mua có số đơn vị lẻ (33,3333 mỗi lần) rồi bán hết: vốn về đúng 0, không sót đồng lẻ nào.
  - Bán hết rồi mua lại: giá vốn bình quân bắt đầu lại từ lần mua mới.
  - Một lần mua ghi lùi ngày, trước một lần bán: lãi đã chốt của lần bán đó thay đổi.
  - Mua và bán cùng ngày, lần bán có id nhỏ hơn: không bị coi là âm.
  - Covers AE5. Bán 150 khi đang giữ 100: trả về ngày bị âm.
  - Không có NAV: giá trị bằng vốn, lãi chưa chốt 0, có cờ chưa có giá (R19).
  - Bán với số tiền nhận về 0: lỗ đã chốt đúng bằng phần vốn rút ra.
  - `decimal(4)` nhận `100.25` và `"100.25"`, từ chối `"100,25"` (dấu phẩy được đổi ở `parseDecimalInput` phía app), `0.12345`, số âm và `NaN`.
- **Verification:** Test của `fund-ledger` và `http` chạy qua. Hàm không import gì ngoài `src/lib`.

### U2. Dữ liệu lưu trữ và sao lưu phiên bản 6

- **Goal:** Dữ liệu có ba collection quỹ và hai trường mới trên nhắc nhở. Sao lưu và khôi phục mang theo chúng. File sao lưu cũ vẫn khôi phục được.
- **Requirements:** R22; KTD1, KTD2, KTD8.
- **Dependencies:** U1.
- **Files:**
  - `core/src/store.ts`
  - `core/src/lib/backup-format.ts`
  - `core/src/backup.ts`
  - `core/src/lib/constants.ts` (`FUND_TRADE_KINDS`, `FUND_TRADE_VIA`, `NAV_SOURCES`, `REMINDER_TYPES` thêm `FUND_PURCHASE`)
  - `core/src/__fixtures__/backend-answers.json` (chỉ các câu trả lời về sao lưu và khôi phục)
  - `core/src/lib/data.test.ts`, `core/src/goals.test.ts`, `core/src/accounts.test.ts`, `core/src/opening-balance.test.ts` (các chỗ khẳng định `schema: 5` / `version: 5`)
  - `core/src/funds.test.ts` (mới; khối "dữ liệu lưu và file sao lưu")
  - `frontend/src/api/types.ts` (`RESTORE_ENTITIES`), `mobile/src/app/data.tsx` (bản sao của nó), các file ngôn ngữ (nhãn bản ghi)
- **Approach:**
  1. Thêm `funds`, `fundTrades`, `fundNavs` vào `COLLECTIONS`, `Data`, `seed()`. `upgrade()` đặt mảng rỗng và `fundId`, `accountId` của nhắc nhở thành `null`. `schema` lên 6.
  2. Thêm interface và `FIELDS` cho ba bản ghi, và hai trường mới cho `reminders`. Số đơn vị và NAV dùng kiểm tra `decimal` của U1. Bước nâng cấp `< 6` thêm mảng rỗng và đặt hai trường nhắc nhở thành `null`.
  3. Kiểm tra liên kết khi khôi phục:
     - Quỹ trỏ tới một tài khoản loại Đầu tư, và mã quỹ không trùng.
     - Lần mua bán trỏ tới quỹ có thật.
     - `via` khớp với việc có hay không `transferId` (`OUTSIDE` chỉ dùng cho lần mua).
     - Lần chuyển tiền có chủ tồn tại, và đầu Đầu tư của nó là tài khoản của quỹ.
     - Một lần chuyển tiền có nhiều nhất một chủ, tính chung đóng góp mục tiêu và lần mua bán (mở rộng `repeated(owned)`).
     - NAV không trùng theo quỹ và ngày.
     - Nhắc nhở `FUND_PURCHASE` trỏ tới quỹ có thật.
     - Chạy sổ cái U1 cho từng quỹ và từ chối nếu số đơn vị bị âm.
  4. `exportBackup`, `planReplace`, `apply` (ánh xạ id cho quỹ, lần mua bán, NAV, và trường `fundId` của nhắc nhở). `planMerge` từ chối file có quỹ, vì không màn hình nào gọi merge (core/CLAUDE.md).
  5. Sửa tay các câu trả lời đã ghi giống commit `dd956eb`: số phiên bản, các mảng rỗng mới trong dữ liệu xuất, các khối đếm bằng 0 khi xem trước, và câu "hỗ trợ tới phiên bản 6".
- **Patterns to follow:** commit `dd956eb`. Các bước `< 4` và `< 5` trong `backup-format.ts`. Bộ helper `exported`, `fileWith`, `restore` trong `core/src/goals.test.ts`.
- **Test scenarios:**
  - Dữ liệu schema 5 đã lưu được nâng lên 6 với ba mảng rỗng, và nhắc nhở cũ có `fundId: null`.
  - File sao lưu phiên bản 5 khôi phục được và cho ra dữ liệu không có quỹ.
  - Xuất rồi khôi phục một bộ có quỹ, lần mua `ACCOUNT`/`OUTSIDE`/`SELF`, lần bán, NAV và lời nhắc: id được ánh xạ, các liên kết còn nguyên, số dư không đổi.
  - Từ chối file có quỹ trỏ tới một tài khoản không phải Đầu tư.
  - Từ chối file có lần mua `ACCOUNT` không có `transferId`, hoặc lần mua `OUTSIDE` có `transferId`.
  - Từ chối file có một lần chuyển tiền thuộc về cả một đóng góp mục tiêu lẫn một lần mua.
  - Từ chối file có số đơn vị 5 chữ số thập phân.
  - Từ chối file sửa tay khiến một quỹ bị âm đơn vị.
  - Từ chối file có hai NAV cùng quỹ, cùng ngày.
- **Verification:** `api.test.ts` chạy qua sau khi sửa tay đúng các mục sao lưu/khôi phục. Các test schema và phiên bản cập nhật chạy qua.

### U3. API quỹ, lần mua bán, NAV và ảnh hưởng tới số dư

- **Goal:** Có các endpoint cho quỹ, lần mua bán và NAV. Mua bán làm số dư và ngân sách thay đổi đúng như R5–R12.
- **Requirements:** R1–R13, R16–R19, R23, R26, R28, R30; KTD1, KTD3, KTD4, KTD6, KTD9.
- **Dependencies:** U2.
- **Files:**
  - `core/src/funds.ts` (mới)
  - `core/src/index.ts` (route)
  - `core/src/accounts.ts` (chỉ mở `insertTransfer` cho `funds.ts` nếu cần; phần còn lại ở U9)
  - `core/src/lib/account-balance.ts`
  - `core/src/handlers.ts` (`balance`)
  - `core/src/lib/i18n.ts`
  - `core/src/funds.test.ts`
  - `core/src/lib/account-balance.test.ts`
- **Approach:**
  1. Các route:
     - `GET /funds` (KTD9) và `GET /funds/:id`, cái sau trả về cả lịch sử mua bán kèm NAV khớp và lịch sử NAV.
     - `POST/PATCH/DELETE /funds`.
     - `POST /funds/:id/trades`, `PATCH/DELETE /funds/:id/trades/:tradeId`.
     - `POST /funds/navs` (upsert theo KTD7, nhận nhiều mục, mỗi mục có `fundId`, ngày, NAV, nguồn).
     - `DELETE /funds/:id/navs/:navId`.

     Mọi route ghi đều là `write`, không có route nào `unchecked`.
  2. Mã quỹ được cắt khoảng trắng và viết hoa trước khi kiểm tra trùng (409).
  3. Lần mua bán `ACCOUNT` tạo lần chuyển tiền qua `insertTransfer` và giữ `transferId`. Khi sửa, lần chuyển tiền được đồng bộ, kể cả khi `via` đổi qua lại giữa `ACCOUNT` và `SELF`/`OUTSIDE`. Khi xoá, lần chuyển tiền bị xoá theo. Tài khoản nguồn bằng chính tài khoản Đầu tư nghĩa là `SELF` (R26).
  4. Sau mỗi lần ghi mua bán, chạy sổ cái U1 cho quỹ đó. Nếu số đơn vị bị âm thì trả 409 (R11).
  5. Áp dụng KTD4 trong `account-balance.ts` và `balance`. Kiểu `Money` thêm các trường quỹ. Sửa các chỗ đang dựng `Money` bằng tay (`createAccount` dựng `transfers: []`).
  6. Chuyển quỹ (R28) và xoá quỹ (R3, R30) theo KTD6, trong `funds.ts`.
  7. Thêm thông báo lỗi tiếng Việt và tiếng Anh: `fundNotFound`, `fundExists`, `fundTradeNotFound`, `fundUnitsNegative`, `fundAccountNotInvestment`.
- **Patterns to follow:** `core/src/goals.ts` (DTO, đồng bộ lần chuyển tiền có chủ, con chỉ truy cập qua cha). `accountDefaultInUse` cho lỗi 409. Kịch bản mới để trong `funds.test.ts`, không chèn vào `api.test.ts`.
- **Test scenarios:**
  - Covers AE1. Mua từ Ngân hàng: Ngân hàng −2.000.000, Mio +2.000.000, ngân sách tháng có thêm 2.000.000 tiền để dành, `/statistics` không đổi.
  - Covers AE2. Thêm NAV 22.000: `GET /funds` trả về giá trị 2.200.000 và lãi chưa chốt 200.000. `totals.totalAssets` bằng `/statistics/balance` cộng 200.000.
  - Covers AE3. Bán 50 đơn vị về Ngân hàng: Mio còn 1.000.000, Ngân hàng +1.100.000, Số dư +100.000, thu nhập trong Thống kê không đổi, ngân sách tháng trừ 1.100.000 nhưng không xuống dưới 0.
  - Covers AE4. Lần mua `OUTSIDE` 10.000.000: Mio và Số dư +10.000.000, ngân sách không đổi.
  - Covers AE5. Bán vượt số đang giữ, hoặc xoá một lần mua mà lần bán sau dựa vào: 409, dữ liệu không đổi.
  - Covers AE8. Mua với nguồn là Mio: không có lần chuyển tiền, không số dư nào đổi.
  - Covers AE9. Chuyển quỹ sang tài khoản Đầu tư khác: các lần chuyển tiền đổi đầu, số dư hai tài khoản đúng như ví dụ.
  - Chuyển quỹ sang một tài khoản đã là nguồn của một lần mua: lần chuyển tiền đó bị xoá và lần mua thành `SELF`.
  - Chuyển quỹ làm tài khoản cũ bị âm (tiền bán nhận vào Mio đã được chuyển đi): 409 `accountBalanceNegative`.
  - Covers AE8. Sau AE8, chuyển VEOF sang tài khoản Đầu tư khác: lần mua `SELF` thành `ACCOUNT` từ Mio, Mio giảm 1.000.000, tài khoản mới tăng 1.000.000.
  - Xoá quỹ: các lần mua bán, chuyển tiền, NAV và nhắc nhở của nó biến mất, và số dư quay về như trước khi có quỹ.
  - Xoá quỹ khi tiền bán đã về Ngân hàng và đã tiêu: 409 nêu tên Ngân hàng (R30).
  - Thêm quỹ "vesaf" khi đã có "VESAF": 409. Thêm quỹ vào tài khoản Ngân hàng: 400.
  - Upsert NAV: một mục AUTO mới được thêm. Một AUTO cùng ngày với MANUAL thì không ghi đè. Một AUTO giống hệt mục đang có thì trả về 0 mục đổi.
  - Lần mua với phí lớn hơn số tiền đã trả, hoặc số đơn vị bằng 0: 400.
- **Verification:** `funds.test.ts`, `goals.test.ts` và `api.test.ts` chạy qua, không phải sửa thêm mục nào trong `backend-answers.json`.

### U9. Tài khoản biết về quỹ

- **Goal:** Trang và API Tài khoản nhận ra lần chuyển tiền thuộc quỹ, và không để xoá hay đổi loại một tài khoản làm hỏng quỹ.
- **Requirements:** R3, R24, R27; KTD5, KTD6.
- **Dependencies:** U3.
- **Files:**
  - `core/src/accounts.ts` (`assertOwnsItself`, `transferDto`, `removeAccount`, `updateAccount`)
  - `core/src/lib/i18n.ts` (`accountHoldsFunds`, `transferOwnedByFund`)
  - `core/src/accounts.test.ts`
  - `core/src/funds.test.ts`
- **Approach:**
  1. `assertOwnsItself` từ chối sửa hay xoá trực tiếp lần chuyển tiền thuộc một lần mua bán, như với đóng góp mục tiêu.
  2. `transferDto` thêm `fund` (KTD5). Trường `goal` giữ nguyên, nên các câu trả lời đã ghi không đổi.
  3. `removeAccount` từ chối khi tài khoản đang chứa quỹ. Với các lần mua bán có đầu kia là tài khoản bị xoá, nó áp dụng KTD5.
  4. `updateAccount` từ chối đổi loại khỏi Đầu tư khi tài khoản đang chứa quỹ (R27).
- **Patterns to follow:** cách `removeAccount` đang xử lý `goalContributions.transferId`; lỗi `accountDefaultInUse`.
- **Test scenarios:**
  - Xoá Ngân hàng khi Mio là mặc định: lần mua thành `SELF`, Số dư không đổi.
  - Xoá Ngân hàng khi tài khoản mặc định là Ví: lần chuyển tiền của lần mua giờ đi từ Ví, Số dư không đổi.
  - Xoá tài khoản đang chứa quỹ: 409 `accountHoldsFunds`.
  - Đổi Mio sang loại Tiết kiệm khi nó chứa quỹ: 409. Đổi tên Mio vẫn được.
  - Sửa hay xoá trực tiếp một lần chuyển tiền thuộc lần mua: 409 `transferOwnedByFund`.
  - `GET /transfers` gắn `fund` cho lần chuyển tiền đó, và `fund: null` cho các lần khác (R24).
- **Verification:** `accounts.test.ts`, `funds.test.ts` và `api.test.ts` chạy qua.

### U4. Lời nhắc mua quỹ hằng tháng

- **Goal:** Mỗi quỹ có thể có một lời nhắc mua. Lời nhắc hiện trong danh sách thông báo, mang theo đủ dữ liệu để mở form điền sẵn, và tự ẩn khi đã mua trong tháng.
- **Requirements:** R20, R21, R29; KTD8.
- **Dependencies:** U9.
- **Files:**
  - `core/src/handlers.ts` (`normalizeReminder`, `listNotifications`)
  - `core/src/lib/due.ts`
  - `core/src/lib/due.test.ts`
  - `core/src/funds.ts` (xoá nhắc nhở theo quỹ)
  - `core/src/accounts.ts` (xoá tài khoản nguồn thì nhắc nhở trỏ về tài khoản mặc định)
  - `core/src/funds.test.ts`
  - `frontend/src/api/types.ts` (`AppNotification` thêm `FUND_PURCHASE`)
- **Approach:**
  1. `normalizeReminder` và DTO theo KTD8 (hai trường mới chỉ có ở loại `FUND_PURCHASE`). Loại `FUND_PURCHASE` bắt buộc có `fundId`, `dayOfMonth` và `amount`. `accountId` là tuỳ chọn, `categoryId` phải là `null`. Hai loại cũ phải có `fundId` và `accountId` bằng `null`. Mỗi quỹ có nhiều nhất một lời nhắc (409 nếu thêm cái thứ hai).
  2. `due.ts` sinh thông báo loại `FUND_PURCHASE`, theo cùng cách tính ngày và cùng khoảng `UPCOMING_DAYS` như `RECURRING_PAYMENT`. Thông báo mang `data: { reminderId, fundId, amount, accountId, dueDate }` và có khoá riêng.
  3. `listNotifications` truyền vào ngày mua gần nhất của mỗi quỹ. Thông báo bị bỏ khi ngày đó nằm từ ngày đến hạn trừ `UPCOMING_DAYS` trở đi (R29).
- **Patterns to follow:** nhánh `RECURRING_PAYMENT` trong `core/src/lib/due.ts`; cách truyền `hasTransactionToday`.
- **Test scenarios:**
  - Covers AE7. Lời nhắc ngày 5, hôm nay là ngày 3: có thông báo `FUND_PURCHASE` với số tiền và tài khoản đúng.
  - Covers AE7. Có lần mua ngày 3 hoặc ngày 5: thông báo biến mất. Lần mua ngày 1 (trước khi lời nhắc bắt đầu hiện) thì không làm nó biến mất.
  - `GET /reminders` cho một nhắc nhở `DAILY` hay `RECURRING_PAYMENT` không có khoá `fundId` hay `accountId`.
  - Ngày 31 ở tháng 2: đến hạn vào ngày cuối tháng.
  - Lời nhắc bị tắt: không có thông báo.
  - Thêm lời nhắc thứ hai cho cùng quỹ: 409. Lời nhắc `FUND_PURCHASE` có `categoryId`: 400.
  - Xoá quỹ thì lời nhắc biến mất. Xoá tài khoản nguồn thì lời nhắc trỏ về tài khoản mặc định.
  - Một lời nhắc `RECURRING_PAYMENT` cũ vẫn ra đúng thông báo như trước (không đổi câu trả lời đã ghi nào).
- **Verification:** `due.test.ts`, `funds.test.ts` và `api.test.ts` chạy qua.

### U5. Đọc NAV từ Fmarket

- **Goal:** Có một module dùng chung, từ danh sách mã quỹ trả về NAV và ngày của nó, các mã nguồn không có, hoặc lỗi.
- **Requirements:** R14, R15, R25; KTD7.
- **Dependencies:** Không có. Module không gọi `core`; việc ghi kết quả qua `POST /funds/navs` (U3) nằm ở U6, U7.
- **Files:**
  - `core/src/lib/fmarket.ts` (mới)
  - `core/src/lib/fmarket.test.ts` (mới)
- **Approach:**
  1. Hàm nhận `fetch` (theo kiểu của `fetch` toàn cục) cùng danh sách mã quỹ. Hàm không đọc gì toàn cục, để test truyền vào một `fetch` giả.
  2. Request, cách so mã, khoảng ngày và cách kiểm hình dạng theo KTD7. NAV được làm tròn tới 2 chữ số thập phân theo KTD2.
  3. Lỗi mạng, lỗi HTTP hay sai hình dạng đều trả về một lỗi duy nhất, và không có NAV nào bị trả về một nửa.
  4. Header: chỉ `Content-Type: application/json`. Request chỉ chứa mã quỹ, id và khoảng ngày (R14).
- **Patterns to follow:** cách `excel.ts` nhận `loadExcel` từ app; `core/src/lib/vietqr.ts` cho một parser thuần có test.
- **Test scenarios:**
  - Danh sách trả về VESAF id 23. Lịch sử trả về ba mục, mục cuối ngày 2026-10-19 có NAV 21234,56: kết quả là VESAF, ngày 2026-10-19, NAV 21234,56.
  - VMEEF khớp qua `shortName` dù `code` là "VMPF".
  - VMMF không có trong danh sách: nằm trong danh sách mã nguồn không có, không phải lỗi.
  - Mã viết thường "vesaf" vẫn khớp.
  - Lịch sử rỗng cho một quỹ: quỹ đó không có NAV mới, không làm hỏng các quỹ khác.
  - `fetch` ném lỗi hoặc trả về HTTP 500: kết quả là lỗi.
  - `nav` là chuỗi hoặc số âm: kết quả là lỗi.
  - Mục lịch sử có `navDate` nằm ngoài khoảng 14 ngày đã hỏi: kết quả là lỗi, không phải NAV.
  - Body gửi đi đúng như KTD7: `types` cho danh sách, và `fromDate`/`toDate` dạng `YYYYMMDD` cho lịch sử.
  - Không có mã nào: không gọi `fetch`.
- **Verification:** `fmarket.test.ts` chạy qua mà không gọi mạng thật.

### U6. Trang Quỹ trên web

- **Goal:** Người dùng web quản lý quỹ, ghi mua bán, xem và nhập NAV, xem Tổng tài sản trên Tổng quan, và mở form mua từ lời nhắc.
- **Requirements:** R1–R4, R7, R13–R21, R23, R24, R26, R28, R29; KTD7, KTD9, KTD10.
- **Dependencies:** U4, U5.
- **Files:**
  - `frontend/src/features/funds/FundsPage.tsx` (mới; danh sách, tổng danh mục, form quỹ, chi tiết quỹ, form mua bán, nhập NAV, lời nhắc mua)
  - `frontend/src/features/funds/FundsPage.test.tsx` (mới; theo mẫu `frontend/src/features/transactions/TransactionForm.test.tsx`)
  - `frontend/src/lib/lib.test.ts` (`parseDecimalInput`)
  - `frontend/src/api/hooks.ts`, `frontend/src/api/types.ts`, `frontend/src/api/client.ts` (gọi `fmarket.ts` với `fetch` của trình duyệt)
  - `frontend/src/components/ui.tsx` (`DecimalInput`)
  - `frontend/src/lib/money.ts` (`parseDecimalInput`, định dạng số đơn vị)
  - `frontend/src/App.tsx`, `frontend/src/components/AppLayout.tsx`
  - `frontend/src/features/dashboard/DashboardPage.tsx`
  - `frontend/src/features/accounts/AccountsPage.tsx` (nhãn chuyển tiền của quỹ)
  - `frontend/src/features/reminders/NotificationBell.tsx` (`NotificationAction` cho `FUND_PURCHASE`)
  - `frontend/src/features/reminders/RemindersPage.tsx` (hiện loại mới, chỉ bật/tắt và xoá)
  - `frontend/src/i18n/locales/vi.ts`, `frontend/src/i18n/locales/en.ts`
- **Approach:**
  1. Trang Quỹ theo bố cục của trang Mục tiêu.
     - Danh sách hiện mã, tên, số đơn vị, NAV kèm ngày, giá trị, lãi/lỗ (số và %), lãi đã chốt, và một dòng tổng danh mục.
     - Chi tiết quỹ mở trong `Modal`, gồm lịch sử mua bán (R23), lịch sử NAV, ô nhập NAV và phần lời nhắc mua.
     - Form mua có lựa chọn nguồn: một tài khoản, "chính tài khoản Đầu tư" hoặc "từ trước khi dùng app".
     - Form bán có tài khoản nhận.
     - Trang trống khi chưa có tài khoản Đầu tư thì hướng người dùng sang trang Tài khoản. Khi đã có tài khoản Đầu tư mà chưa có quỹ, trang trống có nút mở form thêm quỹ.
  2. Lấy NAV khi mở trang, và qua một nút làm mới (KTD7). Trong lúc đang lấy, NAV cũ và ngày của nó vẫn hiện, còn nút làm mới ở trạng thái bận. Kết quả lấy được một phần thì cập nhật các quỹ đọc được và chỉ đánh dấu "nhập tay" cho mã nguồn không có, không báo lỗi. Lỗi ngắn chỉ hiện khi cả lượt lấy thất bại (R15). Sửa `useApiMutation` theo KTD7 để mọi lần ghi không gọi lại Fmarket.
  3. Thêm `/funds` vào điều hướng nhóm "Kế hoạch" cạnh Tài khoản và Mục tiêu. Sửa `NAV_GROUPS` để không còn cắt theo chỉ số: mỗi mục gán nhóm của nó, để thêm một mục không làm xê dịch mục khác.
  4. Tổng quan hiện Tổng tài sản và lãi/lỗ chưa chốt dưới thẻ số dư, chỉ khi có quỹ (R18).
  5. `NotificationAction` của `FUND_PURCHASE` mở form mua đã điền sẵn và tắt thông báo đó sau khi lưu, như nhánh thanh toán định kỳ.
- **Patterns to follow:** `frontend/src/features/goals/GoalsPage.tsx`; `ContributionForm` (chọn tài khoản, mặc định là tài khoản mặc định); `useApiMutation`; nhánh `RECURRING_PAYMENT` trong `NotificationBell.tsx`; `frontend/CLAUDE.md`.
- **Test scenarios:**
  - Covers AE1. Ghi lần mua qua form: danh sách hiện 100 đơn vị và vốn 2.000.000.
  - Covers AE6. `fetch` của Fmarket bị ném lỗi: trang hiện lỗi ngắn, vẫn hiện NAV gần nhất và ngày của nó, và nhập NAV tay được.
  - Ghi một lần mua khi trang Quỹ đang mở không gọi lại `fetch` của Fmarket.
  - `DecimalInput` nhận "100,25" và "100.25" là cùng một số. Ô báo sai khi có 5 chữ số thập phân.
  - Covers AE7. Bấm thông báo `FUND_PURCHASE`: form mua mở với quỹ, số tiền, tài khoản và ngày hôm nay đã điền.
  - Tổng quan không có dòng Tổng tài sản khi chưa có quỹ, và có khi đã có.
  - Trang Tài khoản gắn nhãn "Mua VESAF" cho lần chuyển tiền của lần mua và không cho sửa nó.
  - Điều hướng: "Kế hoạch" có Ngân sách, Tài khoản, Mục tiêu, Quỹ; "Cài đặt" giữ nguyên các mục cũ.
  - Hai bản ngôn ngữ có đủ khoá như nhau (`i18n.test.tsx`).
- **Verification:** `npm test`, `npm run build`, `npm run lint` ở thư mục gốc chạy qua. Người dùng kiểm tra trang trên trình duyệt với dữ liệu thật của Fmarket.

### U7. Màn hình Quỹ trên mobile

- **Goal:** Người dùng điện thoại làm được mọi việc như ở U6. NAV được lấy khi mở màn hình và khi kéo để làm mới.
- **Requirements:** R1–R4, R7, R13–R21, R23, R24, R26, R28, R29; KTD7, KTD9, KTD10.
- **Dependencies:** U4, U5.
- **Files:**
  - `mobile/src/app/funds.tsx`, `mobile/src/app/fund.tsx` (mới; chỉ đặt component)
  - `mobile/src/components/Funds.tsx` (mới)
  - `mobile/src/components/Funds.test.tsx` (mới)
  - `mobile/src/app/_layout.tsx` (đăng ký màn hình), `mobile/src/app/(tabs)/more.tsx` (mục Quỹ)
  - `mobile/src/app/(tabs)/index.tsx` (Tổng tài sản)
  - `mobile/src/components/Accounts.tsx` (nhãn chuyển tiền của quỹ)
  - `mobile/src/components/finance.tsx` (`NotificationAction` cho `FUND_PURCHASE`)
  - `mobile/src/api/hooks.ts`, `mobile/src/api/client.ts`
  - `mobile/src/components/ui.tsx` (`DecimalInput`), `mobile/src/lib/money.ts`
  - `mobile/src/components/icons.ts` (biểu tượng cho mục Quỹ)
  - `mobile/src/lib/notifications.ts` (tiêu đề thông báo hệ thống cho `FUND_PURCHASE`)
  - `mobile/src/app/reminders.tsx` (nhắc nhở `FUND_PURCHASE` có nhãn mua quỹ, chỉ bật/tắt và xoá)
  - `mobile/src/i18n/mobile.vi.ts`, `mobile/src/i18n/mobile.en.ts`
- **Approach:**
  1. Bố cục theo màn hình Mục tiêu: danh sách, chi tiết, các `Sheet` cho form. Trang trống giống U6: chưa có tài khoản Đầu tư thì dẫn sang Tài khoản; có tài khoản mà chưa có quỹ thì mở form thêm quỹ.
  2. Query lấy NAV được truyền vào `Screen refresh`, nên kéo để làm mới gọi lại nó (KTD7). Trạng thái đang lấy, kết quả một phần và lỗi giống U6. Dùng `fetch` toàn cục của React Native, không thêm package. Sửa `useApiMutation` theo KTD7.
  3. Tổng tài sản và lãi/lỗ chưa chốt nằm ngay dưới thẻ số dư trên Tổng quan, như U6.
  4. Màn hình Nhắc nhở cho nhắc nhở `FUND_PURCHASE` chỉ bật/tắt và xoá, không mở form sửa số tiền, ngày hay danh mục (KTD8).
  5. Bấm thông báo `FUND_PURCHASE` thì mở màn hình quỹ với tham số `fundId`, `amount`, `accountId`, `dismissKey`. Form mua mở sẵn trong `Sheet` và dùng ngày hôm nay.
  6. `syncReminderNotifications` đã đọc `/reminders`. Chỉ cần đặt tiêu đề và nội dung cho loại mới.
- **Patterns to follow:** `mobile/src/components/Goals.tsx`; `mobile/src/app/goal.tsx`; nhánh thanh toán định kỳ trong `finance.tsx` và cách `transaction.tsx` đọc tham số; `mobile/CLAUDE.md` (biểu tượng từ `@/components/icons`, văn bản riêng của mobile nằm dưới `m.`).
- **Test scenarios:**
  - Covers AE1. Ghi lần mua qua `Sheet`: danh sách hiện 100 đơn vị và vốn 2.000.000.
  - Covers AE6. `fetch` giả ném lỗi: màn hình hiện lỗi ngắn, NAV gần nhất và ngày của nó, và nhập NAV tay được.
  - Kéo để làm mới gọi lại `fetch`. Ghi một lần mua thì không gọi lại.
  - Màn hình Nhắc nhở mở một nhắc nhở `FUND_PURCHASE` không hiện ô số tiền hay danh mục.
  - Covers AE7. Mở màn hình quỹ với tham số từ thông báo: form mua mở với quỹ, số tiền, tài khoản và ngày hôm nay đã điền.
  - Màn hình Tổng quan hiện Tổng tài sản khi có quỹ.
  - `DecimalInput` nhận "100,25".
- **Verification:**
  - `npm run typecheck`, `npm test` và `npm run lint` trong `mobile/` chạy qua.
  - Người dùng build bằng `npx expo run:android` trên máy ảo `pixel` (Expo Go không chạy được) và thấy NAV thật được lấy về trên bản build.

### U8. Tài liệu và luồng trình duyệt

- **Goal:** Tài liệu nói đúng việc app giờ gửi mã quỹ ra ngoài. Bộ test trình duyệt đi qua trang Quỹ và giữ được sao lưu phiên bản 6.
- **Requirements:** R22, R25.
- **Dependencies:** U6, U7.
- **Files:**
  - `README.md` (hai câu về quyền riêng tư; mô tả tính năng; cây thư mục `core/src` thêm `funds.ts`, `fund-ledger.ts`, `fmarket.ts`)
  - `mobile/CLAUDE.md` (dòng 3 và dòng về việc không gửi request)
  - `core/CLAUDE.md` (Layout và Rules: quỹ, chủ thứ hai của chuyển tiền, `fmarket.ts` nhận `fetch`)
  - `e2e/app.spec.ts`, `e2e/i18n.spec.ts`, `e2e/themes.spec.ts` (thêm `/funds` vào danh sách trang)
  - `e2e/transfer.spec.ts` (phiên bản 6; tạo quỹ và lần mua trước khi sao lưu và khôi phục)
  - `e2e/app.spec.ts` (một luồng quỹ)
- **Approach:**
  1. Trong luồng e2e, chặn mọi request tới `api.fmarket.vn` bằng `page.route` và trả về một phản hồi cố định, để test không phụ thuộc mạng.
  2. Luồng: tạo tài khoản Mio loại Đầu tư, thêm VESAF, ghi một lần mua từ tài khoản mặc định, thấy NAV được lấy về, thấy Tổng tài sản trên Tổng quan, bán một nửa, rồi kiểm tra số dư hai tài khoản.
- **Patterns to follow:** `e2e/app.spec.ts:278` (luồng tài khoản và mục tiêu); `e2e/helpers.ts` (`api`, `backupNow`).
- **Test scenarios:**
  - Covers AE1, AE2, AE3. Luồng quỹ ở trên cho đúng các con số trong ví dụ.
  - Sao lưu rồi khôi phục giữ nguyên quỹ, lần mua bán và NAV. File ghi `version: 6`.
  - Trang `/funds` không bị tràn ngang ở mọi giao diện và cả hai ngôn ngữ.
- **Verification:** `npm run test:ui` chạy qua. README và `mobile/CLAUDE.md` không còn câu nào nói app không gửi gì ra ngoài.

---

## Verification Contract

| Lệnh | Chạy ở | Chứng minh | Units |
|---|---|---|---|
| `npm test` | thư mục gốc | test của `core/` (gồm `api.test.ts`) và web | U1–U6 |
| `npm run build` | thư mục gốc | kiểu dữ liệu của `core/` và web | U1–U6 |
| `npm run lint` | thư mục gốc | quy tắc oxlint của web | U6 |
| `npm run typecheck` | `mobile/` | kiểu dữ liệu, kể cả khoá ngôn ngữ, của mobile và `core/` | U2–U5, U7 |
| `npm test` | `mobile/` | test component mobile chạy trên `core` thật | U7 |
| `npm run lint` | `mobile/` | ESLint của Expo | U7 |
| `npm run test:ui` | thư mục gốc | luồng trình duyệt, bố cục, sao lưu | U8 |
| `npx expo run:android` (thủ công) | `mobile/` | lấy NAV thật trên bản build Android | U7 |

`backend-answers.json` chỉ được sửa ở các mục sao lưu và khôi phục (U2). Mọi kịch bản mới nằm trong file test mới.

---

## Definition of Done

- Mọi lệnh trong Verification Contract chạy qua.
- AE1 đến AE9 đều có ít nhất một test tự động khẳng định chúng.
- Một file sao lưu phiên bản 5 có thật vẫn khôi phục được, và một file phiên bản 6 có quỹ khôi phục ra đúng các số dư.
- Trên trình duyệt và trên máy ảo Android, mở trang Quỹ lấy được NAV thật của VESAF kèm ngày. Khi tắt mạng, app vẫn hiện NAV cũ và cho nhập tay.
- README, `core/CLAUDE.md` và `mobile/CLAUDE.md` mô tả đúng việc lấy NAV.
- Không còn code thử nghiệm, nhánh bỏ dở hay `console.log` từ các hướng làm không dùng tới.
- Từng unit: các test scenario của nó có test tương ứng và chạy qua; phần Verification của nó đúng.
