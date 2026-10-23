---
title: Fund Portfolio Allocation - Plan
type: feat
date: 2026-10-22
topic: fund-portfolio-allocation
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Fund Portfolio Allocation - Plan

## Goal Capsule

- **Objective:** Người đang giữ chứng chỉ quỹ mở nhìn trong Moni Note (web và mobile) biết tiền của mình thực chất đang nằm ở những cổ phiếu nào, bao nhiêu tiền và bao nhiêu phần trăm, gộp qua mọi quỹ đang giữ.
- **Means:** App tải báo cáo danh mục hằng tháng công khai mà digiinvest.vn dùng (`congcu.digiwealth.vn`) qua một module dùng chung trong `core/src/lib/` (KTD1), lưu bản mới nhất cạnh dữ liệu trên máy (KTD3), và gửi vào một endpoint chỉ đọc của `core` để tính phân bổ (KTD2).
- **Authority:** Product Contract thắng về hành vi. KTD thắng về cơ chế. `core/CLAUDE.md`, `frontend/CLAUDE.md` và `mobile/CLAUDE.md` thắng mọi unit về quy ước code; U7 sửa đúng những dòng của các file đó mà R14, R18 làm thay đổi. Hành vi đã có của tính năng Quỹ (`docs/plans/2026-10-20-1500-feat-open-fund-tracking-plan.md`) giữ nguyên.
- **Execution profile:** Code, ba lớp (`core/`, `frontend/`, `mobile/`) cộng `e2e/`. Không thêm package hay code native. Thêm một nguồn mạng HTTPS mới; app Android cần build lại để thử trên máy.
- **Stop conditions:**
  - Dừng và hỏi nếu phải sửa bất kỳ mục nào trong `core/src/__fixtures__/backend-answers.json`: tính năng này không đổi câu trả lời của endpoint cũ nào.
  - Dừng và hỏi nếu `Data.schema`, `BACKUP_VERSION` hay file sao lưu phải đổi (trái R17, KTD3).
  - Dừng và hỏi nếu `danhmucquy.json` hay `manifest.json` có hình dạng khác mô tả ở Dependencies / Assumptions.
- **Who finishes:** `ce-work` làm U1 đến U7 theo thứ tự ở Sequencing. Người dùng xem lại giao diện trên trình duyệt và trên máy Android trước khi gộp.

---

## Product Contract

Product Contract preservation: restructured, no scope change. AE2 ghi 33,33% thay cho 33,3% để khớp hai chữ số thập phân của KTD5. Hai câu hỏi Deferred to Planning đã có câu trả lời ở KTD3 và KTD6.

### Summary

Trang Quỹ có thêm phần "Phân bổ danh mục" dưới danh sách quỹ: tỷ trọng theo loại tài sản và bảng các mã gộp từ mọi quỹ, mỗi mã có số tiền và % trên tổng tiền trong quỹ của người dùng. Trang chi tiết từng quỹ có danh mục riêng của quỹ đó. Dữ liệu là báo cáo tháng gần nhất của mỗi quỹ, lưu trên máy để xem được khi mất mạng.

### Problem Frame

Người dùng mua nhiều quỹ qua Mio và chỉ biết mỗi quỹ đang đáng bao nhiêu tiền. Các quỹ cổ phiếu thường cùng nắm một nhóm mã lớn (VEOF, VMEEF và DCDS đều có MBB, CTG, HPG, VCB trong nhóm đầu), nên tổng tiền dồn vào vài mã hay một nhóm ngân hàng có thể lớn hơn người dùng nghĩ. Muốn biết điều đó hiện phải mở từng báo cáo quỹ rồi tự nhân, cộng. Câu hỏi "mình đang thực sự sở hữu gì" chưa có câu trả lời ở đâu.

---

### Requirements

**Phân bổ gộp (trang Quỹ)**

- R1. Phần "Phân bổ danh mục" nằm trên trang Quỹ, dưới danh sách quỹ, trên cả web và mobile.
- R2. Mỗi mã cổ phiếu là một dòng, gồm số tiền và % trên tổng giá trị các quỹ người dùng đang giữ. Số tiền của một mã là tổng, qua mọi quỹ, của giá trị quỹ nhân tỷ trọng mã đó trong quỹ.
- R3. Tiền và tương đương tiền, trái phiếu, tài sản khác mỗi loại một dòng, không liệt kê từng mã.
- R4. Có tỷ trọng theo loại tài sản (cổ phiếu / tiền / trái phiếu / tài sản khác / chưa có dữ liệu), dạng vòng tròn.
- R5. Bảng xếp theo số tiền giảm dần.
- R6. Giá trị quỹ dùng để quy đổi là giá trị app đang hiện cho quỹ đó: theo NAV mới nhất, hoặc theo vốn khi quỹ chưa có NAV.
- R7. Chỉ tính quỹ còn đơn vị. Quỹ đã bán hết không góp vào phân bổ.
- R8. Phần tiền ở quỹ không có báo cáo danh mục gộp thành một dòng "Chưa có dữ liệu danh mục", nên tổng các dòng luôn bằng 100% tiền trong quỹ.
- R9. Khi tổng tỷ trọng một quỹ báo cáo khác 100%, phần gộp chia lại theo tỷ lệ để phần của quỹ đó đúng bằng giá trị quỹ.

**Danh mục từng quỹ (trang chi tiết quỹ)**

- R10. Trang chi tiết quỹ hiện danh mục của quỹ đó: mỗi dòng là loại tài sản, mã và % NAV đúng như quỹ báo cáo, xếp theo tỷ trọng giảm dần. Tỷ trọng không được chia lại.
- R11. Quỹ không có báo cáo thì hiện "Chưa có dữ liệu danh mục" thay cho bảng.

**Nguồn và độ mới của dữ liệu**

- R12. Một quỹ được ghép với báo cáo theo mã quỹ (không phân biệt hoa thường). Quỹ có mã không khớp được coi là không có báo cáo (R8, R11).
- R13. Mỗi quỹ dùng báo cáo của tháng gần nhất. Tháng báo cáo luôn được ghi kèm, cả ở phần gộp (khi các quỹ khác tháng thì ghi từng tháng) lẫn ở từng quỹ.
- R14. Báo cáo của các quỹ người dùng đang có được lưu trên máy: SQLite trên mobile, bộ lưu trữ của trình duyệt trên web. Khi mất mạng, app hiện bản đã lưu kèm tháng báo cáo.
- R15. App kiểm tra bản mới khi mở trang Quỹ, tối đa một lần mỗi ngày. Có cách để người dùng làm mới bằng tay.
- R16. Nếu không tải được và trên máy chưa có bản nào, phần này hiện thông báo lỗi kèm nút thử lại. Phần còn lại của trang Quỹ không bị ảnh hưởng.
- R17. Báo cáo danh mục không nằm trong file sao lưu, và khôi phục sao lưu không động tới nó.
- R18. Request tới nguồn danh mục không mang mã quỹ hay dữ liệu nào của người dùng. README và phần Bảo mật của mobile ghi thêm nguồn mạng này.

---

### Key Decisions

- **Con số chính là % trên tiền của người dùng, có thêm danh mục riêng của từng quỹ.** Lấy "mình đang ở đâu" làm câu hỏi chính, giữ góc nhìn theo quỹ giống digiinvest làm phần phụ. Governs R2, R10. (session-settled: user-approved — chosen over chỉ gộp hoặc chỉ từng quỹ: trả lời được cả rủi ro tổng lẫn từng quỹ)
- **Ngoài cổ phiếu thì gộp theo loại.** Quỹ trái phiếu liệt kê hàng chục mã trái phiếu, sẽ làm loãng câu hỏi về cổ phiếu. Governs R3, R4. (session-settled: user-approved — chosen over liệt kê mọi mã hoặc bỏ hẳn phần ngoài cổ phiếu: vẫn thấy được tỷ trọng tiền và trái phiếu)
- **Chỉ báo cáo mới nhất.** Đủ để trả lời câu hỏi đang phân bổ vào đâu. Governs R13. (session-settled: user-approved — chosen over so với tháng trước hoặc chọn tháng bất kỳ: giữ phạm vi nhỏ)
- **Đặt trên trang Quỹ.** Người dùng vào đó khi nghĩ về quỹ. Governs R1, R10. (session-settled: user-approved — chosen over một trang riêng hoặc trang Thống kê: không thêm mục điều hướng)
- **Lưu báo cáo trên máy.** Báo cáo chỉ đổi mỗi tháng một lần và file nguồn khoảng 1,15 MB, nên không nên tải lại mỗi lần mở. Governs R14, R15. (session-settled: user-directed — chosen over tải mỗi lần mở, không lưu: người dùng chọn lưu vào SQLite)
- **Báo cáo không vào file sao lưu.** Đây là dữ liệu công khai tải lại được, không phải dữ liệu của người dùng. Governs R17.

---

### Acceptance Examples

- AE1. **Covers R2, R6.** Given người dùng có VESAF đáng 2.000.000 (ACB 4,22%) và VEOF đáng 3.000.000 (không có ACB). When mở trang Quỹ. Then dòng ACB là 84.400, tức 1,69% của 5.000.000.
- AE2. **Covers R8.** Given người dùng có VESAF đáng 2.000.000 và VMMF đáng 1.000.000 (nguồn không có VMMF). Then có dòng "Chưa có dữ liệu danh mục" 1.000.000 (33,33%), và các dòng của VESAF cộng lại đúng 2.000.000.
- AE3. **Covers R9, R10.** Given người dùng có MBAM, quỹ báo cáo tổng 125,9%. Then ở phần gộp các dòng của MBAM cộng lại đúng bằng giá trị quỹ, còn trang chi tiết MBAM vẫn hiện tỷ trọng như báo cáo.
- AE4. **Covers R14, R16.** Given hôm qua đã tải báo cáo 09/2026 và hôm nay máy mất mạng. When mở trang Quỹ. Then phần phân bổ hiện bản 09/2026, không báo lỗi. Given máy chưa từng tải được báo cáo và đang mất mạng. Then hiện lỗi kèm nút thử lại, danh sách quỹ vẫn hiện bình thường.
- AE5. **Covers R13.** Given VESAF có báo cáo 09/2026 còn một quỹ khác mới có 08/2026. Then phần gộp ghi rõ quỹ nào theo tháng nào.

---

### Scope Boundaries

**Deferred for later**

- Phân loại theo ngành (ngân hàng, bất động sản…). Nguồn hiện không có dữ liệu ngành.
- Xem lịch sử danh mục qua các tháng, chọn tháng, so với tháng trước, đánh dấu mã mới mua hay bán hết.
- Liệt kê từng mã trái phiếu trong phần gộp.
- Bấm vào một mã để xem quỹ nào đang nắm mã đó.

**Outside this work**

- Lấy NAV từ nguồn này thay cho Fmarket.
- Nhập danh mục bằng tay cho quỹ không có trong nguồn.

**Considered and not built**

- Báo cho người dùng khi lần kiểm tra bản mới thất bại nhưng trên máy đã có bản cũ. Tháng báo cáo luôn hiện (R13), nên bản cũ tự lộ ra khi đã quá một tháng. Sẽ làm nếu người dùng thấy khó nhận ra.
- Tự kiểm tra bản mới ở nền khi không mở trang Quỹ. Báo cáo đổi mỗi tháng, R15 chỉ cần kiểm tra khi mở trang.

---

### Dependencies / Assumptions

- Nguồn là các file JSON công khai, không có tài liệu hay cam kết nào: `https://congcu.digiwealth.vn/data/manifest.json` trỏ tới thư mục snapshot hiện hành (`base`, dạng `/data/snapshots/<id>/`, và `revision`), trong đó có `danhmucquy.json`. Kiểm tra ngày 2026-10-22: CORS mở (`*`), 35 quỹ, 544 báo cáo từ 02/2025 đến 09/2026. Mỗi bản ghi là `{ id, data: { kyBaoCao: "YYYY-MM", quyName, danhSachCoPhieu } }`. Mỗi phần tử của `danhSachCoPhieu` là một chuỗi JSON của mảng `[loại tài sản, mã, khối lượng, giá, giá trị, % NAV]`. Loại tài sản là một trong `Cổ phiếu`, `Trái phiếu`, `Tiền và tương đương tiền`, `Tài sản khác`. Tiền mặt là mã `CASH`. Nếu nguồn đổi hình dạng hay ngừng hoạt động, app giữ bản đã lưu (R14).
- Quỹ VinaCapital có trong nguồn: VESAF, VEOF, VMEEF, VDEF, VFF, VIBF. Không có: VMMF, VLBF.
- Ba quỹ có tổng tỷ trọng khác 100% (BMFF 114%, MBAM 126%, MBBOND 102%). Đây là lý do có R9.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Một module đọc nguồn trong `core/src/lib/digiwealth.ts`, theo mẫu `fmarket.ts`.** App truyền `fetch` của mình vào, nên `core` vẫn không tự gọi mạng. Module đọc `manifest.json` (vài trăm byte), và chỉ khi `revision` khác bản đã lưu mới tải `danhmucquy.json`, rồi rút về báo cáo tháng mới nhất của từng quỹ. Nó không bao giờ ném lỗi: lỗi trả về trong `error`, như `fetchFmarketNavs`. `base` phải khớp `/data/snapshots/<id>/`, nếu không thì coi là lỗi hình dạng, để app không bao giờ đi theo một đường dẫn tùy ý. Timeout là 30 giây vì file lớn. Một nhãn loại tài sản lạ được xếp vào "tài sản khác" thay vì làm hỏng cả lần đọc; một dòng sai hình dạng (không phải mảng 6 phần tử, % không phải số hữu hạn) làm hỏng cả lần đọc, giống `fmarket.ts`. Covers R12, R13, R18.
- KTD2. **Phân bổ được tính trong `core`, qua endpoint chỉ đọc `POST /funds/allocation`.** App gửi các báo cáo đã lưu trong body; `core` ghép với quỹ, giá trị và số đơn vị nó đang có, rồi trả về phần gộp và danh mục từng quỹ, không ghi gì. Đây là mẫu của `POST /payment-qr/preview` và `POST /bank-notifications/preview`. Nó giữ quy tắc của hai app: con số do API trả về, giao diện chỉ định dạng và hiển thị. Phép tính thuần nằm ở `core/src/lib/fund-allocation.ts`. Covers R2–R11.
- KTD3. **Báo cáo được lưu cạnh dữ liệu chính, không nằm trong `Data`.** Bản lưu là `{ revision, checkedOn, reports }`: `checkedOn` là ngày kiểm tra gần nhất (`YYYY-MM-DD`), còn `reports` là báo cáo tháng mới nhất của **mọi** quỹ trong nguồn, khoảng vài chục KB, để một quỹ thêm sau vẫn có danh mục khi mất mạng.
  - Web: một khóa riêng (`fund-holdings`) trong object store đã có của `frontend/src/api/local.ts`. Đây vẫn là file duy nhất biết dữ liệu nằm ở đâu.
  - Mobile: một khóa riêng (`fundHoldings`) trong `SQLiteStorage` của `mobile/src/lib/persistence.ts`.
  - `Data`, `Data.schema` và file sao lưu không đổi, nên R17 đúng mà không cần gì thêm. Mẫu này giống hộp thư thông báo ngân hàng, vốn nằm ngoài dữ liệu tiền. Governs R14, R17. (session-settled: user-directed — chosen over tải mỗi lần mở, không lưu: người dùng chọn lưu vào SQLite)
- KTD4. **Quyết định có tải lại hay không nằm trong `core/src/lib/digiwealth.ts`, dùng chung cho hai app.** Một hàm nhận bản đã lưu, ngày hôm nay và cờ làm mới bằng tay, rồi trả về bản lưu mới và lỗi nếu có:
  - Đã kiểm tra hôm nay và không làm mới bằng tay: dùng bản đã lưu, không gọi mạng.
  - Ngược lại: đọc manifest. Cùng `revision` thì chỉ cập nhật `checkedOn`. Khác thì tải và thay `reports`.
  - Lỗi khi đã có bản lưu: trả về bản lưu cũ kèm `error`; app hiện bản cũ (AE4). Lỗi khi chưa có bản lưu: app báo lỗi kèm nút thử lại (R16).

  Governs R15, R16.
- KTD5. **Các con số của phân bổ gộp.**
  - Giá trị của mỗi quỹ lấy từ cùng chỗ với `value` trong `GET /funds` (R6). Chỉ tính quỹ có `units > 0` (R7).
  - Với mỗi quỹ có báo cáo, tỷ trọng từng dòng được chia cho tổng tỷ trọng của báo cáo đó trước khi nhân với giá trị quỹ. Luôn chia lại, kể cả khi tổng gần đúng 100%, nên phần của mỗi quỹ cộng lại đúng giá trị quỹ (R9).
  - Số tiền được cộng dồn theo số thực rồi làm tròn về đồng ở từng dòng. Tổng các dòng có thể lệch tổng giá trị vài đồng vì làm tròn; tổng hiển thị là tổng giá trị quỹ.
  - % giữ hai chữ số thập phân. `percentOf()` trong `core/src/lib/money.util.ts` có thêm tham số số chữ số thập phân, mặc định 1, nên các chỗ gọi cũ và `backend-answers.json` không đổi; phân bổ gọi nó với 2. U7 ghi điều này vào quy tắc Money của `core/CLAUDE.md`.
  - Covers AE1–AE3.
- KTD6. **Bảng gộp hiện 10 dòng có số tiền lớn nhất và nút "Xem tất cả"**, trên cả hai app, để phần này không đẩy cả trang dài ra trên điện thoại. "Xem tất cả" mở rộng bảng ngay tại chỗ và đổi thành "Thu gọn". Danh mục từng quỹ dùng cùng cách, với các cột loại tài sản, mã, % NAV và tháng báo cáo ở tiêu đề. Covers R5, R10.
- KTD7. **Vòng tròn dùng lại `CategoryDonut` của mỗi app**, tách thành một vòng tròn nhận danh sách lát (tên, giá trị hoặc %, màu) kèm nhãn ở giữa; `CategoryDonut` gọi lại nó. Màu theo token theme: cổ phiếu `accent`, tiền `income`, trái phiếu `warning`, tài sản khác `muted`, chưa có dữ liệu `line`. Vòng tròn vẫn ẩn với trình đọc màn hình và đi kèm danh sách chữ cùng số liệu, đúng quy tắc của hai app. Covers R4.
- KTD8. **Làm mới bằng tay:** trên web là một nút trong phần Phân bổ danh mục; trên mobile là kéo để làm mới trang Quỹ, vốn đã làm mới NAV (`Screen refresh`). Cả hai gọi KTD4 với cờ làm mới. Covers R15.

### High-Level Technical Design

Luồng dữ liệu, giống nhau trên web và mobile:

```mermaid
flowchart TB
  P[Mở trang Quỹ / làm mới] --> H[Hook trong api/hooks.ts]
  H --> C[(Bản lưu: IndexedDB / SQLite)]
  H --> R["digiwealth.ts: refresh(cached, today, force)"]
  R -->|cần kiểm tra| M[manifest.json]
  M -->|revision mới| D[danhmucquy.json]
  R --> C
  H --> A["POST /funds/allocation { reports }"]
  A --> L["lib/fund-allocation.ts + quỹ, NAV, đơn vị trong Data"]
  L --> U[Phân bổ gộp + danh mục từng quỹ]
```

Hình dạng câu trả lời của `POST /funds/allocation` (định hướng, tên trường do người làm chọn):

```text
total            tổng giá trị các quỹ còn đơn vị
classes[]        { assetClass: STOCK|CASH|BOND|OTHER|MISSING, amount, percent }
rows[]           { kind: STOCK|CASH|BOND|OTHER|MISSING, ticker?, amount, percent }   xếp theo amount giảm dần
periods[]        { code, period }   cho từng quỹ đã góp vào phần gộp
funds[]          { fundId, code, period | null, holdings[] { assetClass, ticker, percent } }   mọi quỹ, % như báo cáo
```

### Sequencing

U1 → U2 → U3. U4 độc lập. U5 cần U3 và U4; U6 cần U3 và U4. U7 sau cùng.

---

## Implementation Units

### U1. Đọc nguồn danh mục trong core

- **Goal:** Tải và rút gọn báo cáo danh mục mới nhất của mọi quỹ, và quyết định khi nào cần tải lại.
- **Requirements:** R12, R13, R15, R16, R18; KTD1, KTD4.
- **Dependencies:** none.
- **Files:**
  - `core/src/lib/digiwealth.ts` (new)
  - `core/src/lib/digiwealth.test.ts` (new)
- **Approach:**
  1. Đọc manifest, kiểm tra `revision` và `base`.
  2. Khi cần, tải `danhmucquy.json`, giữ báo cáo có `kyBaoCao` lớn nhất cho mỗi `quyName` (mã được chuẩn hóa bằng `normalizeFundCode` của `fmarket.ts`), rồi đọc các dòng thành `{ assetClass, ticker, percent }`.
  3. Hàm làm mới theo KTD4.
- **Patterns to follow:** `core/src/lib/fmarket.ts` (fetch được truyền vào, `ShapeError`, timeout bằng `AbortController`, không ném lỗi) và `fmarket.test.ts` (fetch giả).
- **Test scenarios:**
  - Một quỹ có báo cáo 2026-08 và 2026-09 thì giữ 2026-09, bất kể thứ tự trong file.
  - Bốn nhãn loại tài sản được ánh xạ đúng; một nhãn lạ thành tài sản khác.
  - Mã quỹ được chuẩn hóa (`vesaf` khớp `VESAF`).
  - Cùng `revision` với bản đã lưu thì không tải `danhmucquy.json`, chỉ cập nhật `checkedOn`.
  - Đã kiểm tra hôm nay thì không gọi `fetch` lần nào; làm mới bằng tay thì vẫn gọi.
  - `base` không khớp `/data/snapshots/<id>/` thì là lỗi, không tải gì.
  - Một dòng không phải mảng 6 phần tử, hay % không phải số, thì cả lần đọc là lỗi.
  - Snapshot có nhiều báo cáo hơn, hay một báo cáo nhiều dòng hơn, giới hạn dùng chung với U2 thì là lỗi và bản lưu cũ được giữ.
  - Lỗi mạng hay HTTP 500 khi đã có bản lưu: trả về bản lưu cũ kèm `error`. Khi chưa có bản lưu: không có `reports`, có `error`.
  - Request không mang mã quỹ hay dữ liệu người dùng: các URL được gọi chỉ là manifest và file snapshot (R18).
- **Verification:** Các test trên qua với `fetch` giả; không có code nào trong `core` tự gọi mạng.

### U2. Endpoint phân bổ danh mục

- **Goal:** `core` trả về phân bổ gộp và danh mục từng quỹ từ các báo cáo app gửi vào.
- **Requirements:** R2–R11, R13; KTD2, KTD5; AE1, AE2, AE3, AE5.
- **Dependencies:** U1 (kiểu của báo cáo).
- **Files:**
  - `core/src/lib/fund-allocation.ts` (new): phép tính thuần.
  - `core/src/lib/fund-allocation.test.ts` (new)
  - `core/src/funds.ts`: handler, kiểm tra body bằng `parse()`.
  - `core/src/lib/money.util.ts`: tham số số chữ số thập phân của `percentOf()` (KTD5).
  - `core/src/index.ts`: một dòng `route('POST', '/funds/allocation', …)`, không phải `write`.
  - `core/src/http.ts`: thêm một rule cho đối tượng lồng nhau nếu `listOf` hiện có chưa đủ.
  - `core/src/fund-allocation.test.ts` (new): qua `createLocalApi`, không đụng `api.test.ts`.
  - `frontend/src/api/types.ts`: kiểu câu trả lời.
- **Approach:** Body chứa danh sách báo cáo. Giới hạn số báo cáo và số dòng mỗi báo cáo là một hằng số dùng chung trong `core`, và U1 cũng kiểm tra chính giới hạn đó khi đọc nguồn: một snapshot vượt giới hạn là lỗi hình dạng, nên bản lưu cũ được giữ thay vì bị thay bằng một bản mà endpoint sẽ từ chối. Rule của body nhận % là số hữu hạn bất kỳ (báo cáo có % như `0.10581988865427348`) và mã dài tới vài chục ký tự; không dùng `decimal(2, …)`. Giá trị và số đơn vị của quỹ lấy từ cùng hàm mà `fundDto` dùng, để không có cách tính thứ hai.
- **Patterns to follow:** `previewPaymentQr` (POST chỉ đọc), `listFunds` trong `core/src/funds.ts`, `percent` trong `core/src/lib/fund-ledger.ts`.
- **Test scenarios:**
  - Covers AE1. VESAF 2.000.000 với ACB 4,22%, VEOF 3.000.000 không có ACB: dòng ACB là 84.400, 1,69%.
  - Covers AE2. VMMF không có báo cáo: một dòng chưa có dữ liệu 1.000.000, 33,33%; các dòng của VESAF cộng lại 2.000.000 trong phạm vi làm tròn.
  - Covers AE3. Báo cáo tổng 125,9%: phần của quỹ trong phần gộp bằng giá trị quỹ, còn `funds[]` giữ nguyên % như báo cáo.
  - Covers AE5. Hai quỹ có tháng báo cáo khác nhau: `periods` có cả hai.
  - Một mã có trong hai quỹ được cộng thành một dòng.
  - Tiền, trái phiếu, tài sản khác thành mỗi loại một dòng; `classes` cộng lại 100%.
  - Quỹ đã bán hết không góp vào phần gộp nhưng vẫn có trong `funds[]` (R7, R10).
  - Quỹ chưa có NAV được tính theo vốn (R6).
  - Không có quỹ nào, hoặc tổng giá trị là 0: câu trả lời rỗng, không chia cho 0.
  - `rows` xếp theo số tiền giảm dần.
  - Body có trường lạ, % không phải số hay quá nhiều báo cáo: 400.
  - Gọi endpoint không thay đổi dữ liệu đã lưu.
- **Verification:** Các test mới qua; `api.test.ts` qua mà không sửa fixture.

### U3. Lưu và nạp báo cáo trên máy, và các hook

- **Goal:** Mỗi app giữ bản báo cáo trên máy và đưa phân bổ tới giao diện qua hook.
- **Requirements:** R14, R15, R16, R17; KTD3, KTD4, KTD8.
- **Dependencies:** U1, U2.
- **Files:**
  - `frontend/src/api/local.ts`: đọc và ghi khóa `fund-holdings`.
  - `frontend/src/api/client.ts`: gọi `digiwealth.ts` với `window.fetch` và bản lưu.
  - `frontend/src/api/hooks.ts`: hook báo cáo và hook phân bổ.
  - `mobile/src/lib/persistence.ts`, `mobile/src/lib/persistence.web.ts`: khóa `fundHoldings`.
  - `mobile/src/api/client.ts`, `mobile/src/api/hooks.ts`: tương tự web.
  - `mobile/src/api/client.test.ts`: lưu và nạp lại bản báo cáo.
- **Approach:**
  1. Hook báo cáo chạy khi mở trang Quỹ và chỉ khi có ít nhất một quỹ, giống `useFundNavFetch`. Khóa của nó được loại khỏi phần làm mới sau mỗi lần ghi của `useApiMutation`, cùng chỗ với khóa lấy NAV, để một giao dịch không kéo theo request tới nguồn.
  2. Hook báo cáo có một hàm `refresh()` bật cờ làm mới (KTD4, KTD8) rồi gọi `refetch()`; queryFn đọc cờ rồi tắt nó. Nút làm mới trên web và `Screen refresh` trên mobile gọi `refresh()` thay cho `refetch()`.
  3. Hook phân bổ có khóa bắt đầu bằng `'funds'` (ví dụ `['funds', 'allocation', revision]`), để lần làm mới `['funds']` sẵn có sau khi lấy NAV mới, và sau mỗi lần ghi, cũng tính lại phân bổ (R6).
  4. Hook phân bổ chỉ gửi báo cáo của các quỹ người dùng có (so mã đã chuẩn hóa), không gửi cả bản lưu.
  5. Khôi phục sao lưu không đụng khóa lưu báo cáo.
- **Patterns to follow:** `useFundNavFetch` ở cả hai app; `run()` trong `frontend/src/api/local.ts`; `SQLiteStorage` trong `mobile/src/lib/persistence.ts`.
- **Test scenarios:**
  - Covers AE4. Bản lưu có từ hôm qua và `fetch` lỗi: hook trả về bản lưu, không có lỗi hiển thị.
  - Không có bản lưu và `fetch` lỗi: hook ở trạng thái lỗi.
  - Sau khi tải xong, bản lưu nằm trong storage với `checkedOn` là hôm nay; mở lại cùng ngày không gọi `fetch`.
  - Khôi phục một file sao lưu không xóa bản lưu báo cáo.
  - Sau khi lấy NAV ghi một NAV mới, tổng của phân bổ bằng tổng giá trị các quỹ trong danh sách.
  - Gọi `refresh()` trong cùng ngày đã kiểm tra thì vẫn đọc manifest; mở lại trang thì không.
  - Ghi một giao dịch không gây request nào tới nguồn danh mục.
- **Verification:** Test của hai app qua; kiểm tra bằng tay trên trình duyệt rằng lần mở thứ hai trong cùng ngày không có request nào tới nguồn danh mục.

### U4. Vòng tròn dùng chung

- **Goal:** Vòng tròn của trang Thống kê nhận được danh sách lát bất kỳ.
- **Requirements:** R4; KTD7.
- **Dependencies:** none.
- **Files:**
  - `frontend/src/components/charts.tsx`
  - `mobile/src/components/charts.tsx`
- **Approach:** Tách phần vẽ ra một component nhận lát và nhãn ở giữa; `CategoryDonut` giữ nguyên props và gọi lại nó.
- **Test expectation:** none -- tách code, không đổi hành vi; các test hiện có của trang Thống kê ở hai app phải qua nguyên.
- **Verification:** Trang Thống kê trông như trước trên cả hai app.

### U5. Giao diện web

- **Goal:** Phần Phân bổ danh mục trên trang Quỹ và danh mục trong chi tiết quỹ của web.
- **Requirements:** R1–R5, R8, R10, R11, R13, R15, R16; KTD6, KTD7, KTD8; AE4.
- **Dependencies:** U3, U4.
- **Files:**
  - `frontend/src/features/funds/FundsPage.tsx`
  - `frontend/src/i18n/locales/vi.ts`, `frontend/src/i18n/locales/en.ts`
  - `frontend/src/features/funds/FundsPage.test.tsx`
- **Approach:**
  1. Một `Card` dưới danh sách quỹ, gồm vòng tròn theo loại tài sản kèm danh sách chữ, bảng các dòng (KTD6), dòng tháng báo cáo, và nút làm mới.
  2. Danh mục trong `FundDetail` lấy từ `funds[]` của cùng câu trả lời.
  3. Dùng `QueryView` cho trạng thái tải và lỗi kèm thử lại (R16).
  4. Định dạng bằng `formatMoney` và `formatPercent(…, 2)`; ẩn phần này khi chưa có quỹ nào.
- **Patterns to follow:** `FundSummary` và `Gain` trong `FundsPage.tsx`; danh sách cạnh vòng tròn ở `frontend/src/features/statistics/StatisticsPage.tsx`.
- **Test scenarios:**
  - Với một quỹ và báo cáo giả, phần phân bổ hiện dòng mã, số tiền, % và tháng báo cáo.
  - Có hơn 10 dòng thì chỉ hiện 10 dòng; bấm "Xem tất cả" thì hiện hết.
  - Covers AE4. Không có bản lưu và `fetch` lỗi: hiện lỗi và nút thử lại, danh sách quỹ vẫn hiện.
  - Mở chi tiết một quỹ không có trong nguồn: hiện "Chưa có dữ liệu danh mục".
  - Bấm làm mới thì gọi lại nguồn dù đã kiểm tra hôm nay.
- **Verification:** Test qua; trang Quỹ không cuộn ngang ở các độ rộng mà `e2e/app.spec.ts` kiểm tra.

### U6. Giao diện mobile

- **Goal:** Cùng phần đó trên điện thoại.
- **Requirements:** R1–R5, R8, R10, R11, R13, R15, R16; KTD6, KTD7, KTD8; AE4.
- **Dependencies:** U3, U4.
- **Files:**
  - `mobile/src/components/Funds.tsx`: phần phân bổ dưới `FundList`, danh mục trong `FundDetail`.
  - `mobile/src/app/funds.tsx`: thêm hook báo cáo vào `Screen refresh`.
  - `mobile/src/i18n/mobile.vi.ts`, `mobile/src/i18n/mobile.en.ts`: chỉ khi có câu chỉ mobile dùng.
  - `mobile/src/components/Funds.test.tsx`
- **Approach:** Dùng `QueryView`, primitives trong `ui.tsx`, màu từ `useTheme()`. Câu chữ dùng chung với web lấy từ `frontend/src/i18n/locales`.
- **Patterns to follow:** `FundAssets` và `FundList` trong `mobile/src/components/Funds.tsx`; `CategoryStatList` cạnh vòng tròn.
- **Test scenarios:**
  - Với một quỹ và báo cáo giả, phần phân bổ hiện dòng mã, số tiền, %, tháng báo cáo.
  - "Xem tất cả" hiện đủ các dòng.
  - Covers AE4. Bản lưu cũ và mất mạng: hiện bản lưu, không lỗi. Không có bản lưu: lỗi kèm thử lại.
  - Chi tiết quỹ không có trong nguồn hiện "Chưa có dữ liệu danh mục".
- **Verification:** `typecheck`, `lint` và Jest của mobile qua; xem bằng tay trên máy Android sau khi build lại.

### U7. Luồng e2e và tài liệu

- **Goal:** Luồng thật trên trình duyệt được kiểm tra mà không gọi mạng, và tài liệu nói đúng về nguồn mạng mới.
- **Requirements:** R14, R17, R18.
- **Dependencies:** U5, U6.
- **Files:**
  - `e2e/app.spec.ts`: giả lập `https://congcu.digiwealth.vn/**` trong test quỹ hiện có, kiểm tra phần phân bổ.
  - `README.md`: mục Quỹ mở, Dữ liệu, Dữ liệu của mobile, Bảo mật.
  - `core/CLAUDE.md`: thêm `digiwealth.ts`, `fund-allocation.ts` vào Layout; mục Funds ghi rằng báo cáo danh mục không nằm trong `Data`; mục Money ghi dạng hai chữ số thập phân của `percentOf()` (KTD5).
  - `frontend/CLAUDE.md`: ghi rằng `local.ts` giữ thêm khóa báo cáo danh mục.
  - `mobile/CLAUDE.md`: quy tắc mạng (hiện chỉ cho phép Fmarket) và mục `persistence.ts`.
- **Approach:** Test e2e mở rộng test quỹ hiện có: giả lập manifest và một `danhmucquy.json` nhỏ có VESAF, rồi kiểm tra một dòng mã với số tiền. Test kiểm tra bố cục các trang không cần quỹ nên không đổi.
- **Test scenarios:**
  - Có VESAF với NAV giả và báo cáo giả: trang Quỹ hiện dòng của mã đầu tiên với đúng số tiền và %.
  - Sao lưu rồi khôi phục: phần phân bổ vẫn hiện, file sao lưu không có báo cáo.
- **Verification:** `npm run test:ui` qua; README không còn câu nói Fmarket là kết nối mạng duy nhất.

---

## Verification Contract

| Lệnh | Khi nào | Chứng minh |
|---|---|---|
| `npm test` (thư mục gốc) | Sau U1, U2, U3, U4, U5 | Test của `core` và web, gồm `api.test.ts` không đổi fixture |
| `npm run lint`, `npm run build` (thư mục gốc) | Sau U3, U4, U5 | Type và lint của web và `core` |
| `npm run typecheck`, `npm run lint`, `npm test` (trong `mobile/`) | Sau U3, U4, U6 | Type, lint, Jest của mobile |
| `npm run test:ui` (thư mục gốc) | Sau U7 | Luồng e2e và độ rộng các trang |
| Build Android (`gradlew assembleRelease` trong `mobile/android`, rồi `adb install`) | Trước khi gộp | Phần phân bổ trên máy thật, có và không có mạng |

---

## Definition of Done

- R1–R18 đúng trên web và mobile; AE1–AE5 có test tương ứng.
- Mọi lệnh ở Verification Contract qua.
- `core/src/__fixtures__/backend-answers.json`, `Data.schema` và `BACKUP_VERSION` không đổi.
- Không có request nào ngoài manifest, file snapshot và Fmarket.
- README và ba file `CLAUDE.md` mô tả đúng nguồn mạng mới và chỗ lưu báo cáo.
- Không còn code thử nghiệm hay hướng làm đã bỏ trong diff.
