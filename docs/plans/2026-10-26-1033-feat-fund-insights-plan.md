---
title: Fund Insights - Plan
type: feat
date: 2026-10-26
topic: fund-insights
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Fund Insights - Plan

## Goal Capsule

- **Objective:** Người giữ chứng chỉ quỹ mở trong Moni Note (web và mobile) tự đánh giá được quỹ mình đang giữ mà không phải mở báo cáo quỹ hay trang web khác: quỹ chạy hơn hay kém VN-Index/VN30, rủi ro tới đâu, và tháng gần nhất quỹ đã mua thêm, bán bớt mã nào, dồn tiền vào ngành nào.
- **Means:** App tải lịch sử NAV (Fmarket), lịch sử chỉ số (KBS, KTD1) và mọi kỳ báo cáo danh mục (digiwealth, KTD3), lưu cạnh dữ liệu trên máy (KTD5), rồi gửi vào ba endpoint chỉ đọc của `core` để tính (KTD4). Phần Phân tích quỹ là một màn riêng trên mỗi app (KTD6).
- **Authority:** Product Contract thắng về hành vi. KTD thắng về cơ chế. `core/CLAUDE.md`, `frontend/CLAUDE.md` và `mobile/CLAUDE.md` thắng mọi unit về quy ước code; U8 sửa đúng những dòng của các file đó mà tính năng này làm thay đổi. Hành vi đã có của tính năng Quỹ (`docs/plans/2026-10-20-1500-feat-open-fund-tracking-plan.md`, `docs/plans/2026-10-22-2153-feat-fund-portfolio-allocation-plan.md`) giữ nguyên, trừ chỗ một R dưới đây nói rõ là đổi.
- **Execution profile:** Code, ba lớp (`core/`, `frontend/`, `mobile/`) cộng `e2e/`. Không thêm package hay code native. Thêm một nguồn mạng HTTPS mới (KBS); app Android cần build lại để thử trên máy.
- **Stop conditions:**
  - Dừng và hỏi nếu phải sửa bất kỳ mục nào trong `core/src/__fixtures__/backend-answers.json`: tính năng này không đổi câu trả lời của endpoint cũ nào, kể cả `POST /funds/allocation`.
  - Dừng và hỏi nếu `Data.schema`, `BACKUP_VERSION` hay file sao lưu phải đổi (trái R23, KTD2, KTD5).
  - Dừng và hỏi nếu KBS, Fmarket hay digiwealth trả về hình dạng khác mô tả ở Dependencies / Assumptions.
- **Who finishes:** `ce-work` làm U1 đến U8 theo thứ tự ở Sequencing. Người dùng xem lại giao diện trên trình duyệt và trên máy Android trước khi gộp.

---

## Product Contract

Product Contract preservation: changed: R6 — mốc mặc định là Tất cả khi lịch sử quỹ ngắn hơn 1 năm, vì 1Y khi đó bị tắt (người dùng đồng ý sau review). Dependencies ghi nguồn chỉ số đã chọn (KTD1). Các câu hỏi Deferred to Planning đã có câu trả lời ở KTD1, KTD4, KTD5, KTD6, KTD7, KTD8 nên được bỏ khỏi Outstanding Questions.

### Summary

Mỗi quỹ trong app có thêm phần Phân tích quỹ gồm ba tab, dựng theo ảnh mẫu `docs/screenshots/reference-fund-insights.png`. Tab Tổng quan có biểu đồ biến động giá của quỹ so với VN-Index và VN30, hoạt động mua bán trong tháng và phân bổ ngành theo tháng. Tab Danh mục nắm giữ là bảng đầy đủ của từng kỳ báo cáo. Tab Chỉ số nâng cao tính lợi nhuận và rủi ro. Dữ liệu lấy từ Fmarket (NAV), digiwealth (danh mục) và một nguồn chỉ số công khai, lưu trên máy để xem được khi mất mạng.

### Problem Frame

Trang Quỹ hiện cho biết người dùng đang giữ bao nhiêu tiền ở mỗi quỹ, lãi lỗ bao nhiêu, và tiền đó nằm ở cổ phiếu nào theo báo cáo tháng gần nhất. Nó không trả lời những câu người giữ quỹ thật sự băn khoăn khi quyết định giữ tiếp, mua thêm hay chuyển quỹ: quỹ này có hơn chỉ số không, hay chỉ đi theo thị trường; lúc thị trường rơi thì quỹ rơi bao nhiêu; người quản lý quỹ đang chuyển hướng ra sao.

Muốn biết những điều đó hiện phải sang digiinvest.vn, trang của công ty quản lý quỹ hoặc tự so báo cáo từng tháng. Các nguồn app đang dùng đã có sẵn gần đủ dữ liệu: Fmarket trả toàn bộ lịch sử NAV (DCDS có 3.699 điểm từ 20/05/2004), và bản digiwealth mà app đang tải có khoảng 20 kỳ báo cáo tháng cho phần lớn quỹ, mỗi dòng có khối lượng, giá trị và ngành. Hiện app chỉ dùng NAV mới nhất và kỳ báo cáo mới nhất.

### Key Decisions

- **Phân tích nằm trong Moni Note, gắn với quỹ người dùng đã thêm vào app, không phải một màn tra cứu mọi quỹ.** Mọi nguồn và bản lưu đã có sẵn ở đây, và câu hỏi của người dùng là về quỹ họ đang giữ. Governs R1.
- **Mua ròng và bán ròng được suy ra từ chênh lệch khối lượng giữa hai kỳ báo cáo.** Không có nguồn nào công bố giao dịch của quỹ. Cách này cho đúng số liệu trong ảnh mẫu (DCDS tháng 9/2026 so với tháng 8, xem AE1). Hạn chế đã biết: cổ tức bằng cổ phiếu hay chia tách cũng hiện thành mua ròng. Governs R11, R12.
- **24 ngành của nguồn được gộp thành 11 nhóm như ảnh mẫu.** Nguồn ghi ngành chi tiết (Ngân hàng, Chứng khoán, BĐS…), còn biểu đồ cột chồng chỉ đọc được với khoảng 11 màu. Governs R17.
- **VN-Index và VN30 lấy từ một nguồn công khai thứ ba, chỉ gửi đi mã chỉ số và khoảng ngày.** Fmarket và digiwealth không có dữ liệu chỉ số. Đây là kết nối mạng thứ ba của app, nên phần quyền riêng tư trong README phải nói rõ. Governs R25, R26.
- **Làm cả web lẫn mobile, mọi phép tính nằm trong `core/`.** Hai tính năng Quỹ trước đều làm cả hai bên, và README cam kết hai app luôn cho cùng số liệu. Governs R28.
- **Không có tab con "Dòng tiền ròng", không có nút 3Y/5Y ở Phân bổ ngành, không có Sharpe.** Không có nguồn dòng tiền vào ra quỹ. Nguồn danh mục mới có khoảng 20 tháng. Sharpe cần lãi suất phi rủi ro mà app không có. Xem Scope Boundaries.

---

### Requirements

**Vào trang và bố cục**

- R1. Mỗi quỹ người dùng đã thêm vào app, kể cả quỹ đã bán hết, có phần Phân tích quỹ mở được từ trang Quỹ trên web và màn Quỹ trên mobile.
- R2. Phân tích quỹ có ba tab: Tổng quan, Danh mục nắm giữ, Chỉ số nâng cao. Tab Tổng quan gồm, từ trên xuống, Biến động giá, Hoạt động trong tháng, Phân bổ ngành, bố trí như ảnh mẫu.
- R3. Những gì trang chi tiết quỹ đang có (lần mua bán, NAV, nhắc nhở) vẫn dùng được như cũ.

**Biểu đồ biến động giá**

- R4. Biểu đồ vẽ NAV theo ngày của quỹ trên toàn bộ lịch sử có được.
- R5. Có hai chế độ. Chế độ % là mặc định: mọi đường tính lợi nhuận so với ngày gốc của khoảng đang xem. Chế độ NAV vẽ giá trị NAV/đơn vị bằng đồng và chỉ vẽ đường của quỹ.
- R6. Có các mốc 1M, 3M, YTD, 1Y, 3Y, 5Y, Tất cả và ô chọn ngày bắt đầu, ngày kết thúc. Mặc định là 1Y, hoặc Tất cả khi lịch sử của quỹ ngắn hơn 1 năm. Mốc dài hơn lịch sử của quỹ bị tắt.
- R7. Ở chế độ %, VN-Index và VN30 là hai đường so sánh bật tắt riêng, mặc định đều bật.
- R8. Ngày gốc là ngày đầu tiên trong khoảng mà mọi đường đang bật đều có giá. Nhãn khoảng ngày trên biểu đồ ghi ngày gốc thật.
- R9. Với mỗi ngày quỹ có NAV, đường chỉ số dùng giá đóng cửa của phiên gần nhất không sau ngày đó, nên quỹ báo NAV theo tuần vẫn so được.
- R10. Rê chuột (web) hay chạm giữ (mobile) hiện đường dọc, ngày và giá trị của từng đường. Mép phải biểu đồ ghi giá trị cuối của từng đường như ảnh mẫu.

**Hoạt động trong tháng**

- R11. Phần này dùng kỳ báo cáo mới nhất của quỹ và ghi rõ tháng ("Tháng 9/2026"). Mua ròng của một mã là khối lượng kỳ này trừ khối lượng kỳ liền trước. Mã mới vào danh mục có khối lượng kỳ trước bằng 0, mã đã rời danh mục có khối lượng kỳ này bằng 0.
- R12. Có ba bảng, mỗi bảng 5 dòng: Top 5 mua ròng (chênh lệch dương lớn nhất), Top 5 bán ròng (chênh lệch âm lớn nhất, hiện trị tuyệt đối), Top 5 cổ phiếu đầu tư nhiều nhất (% NAV kỳ này lớn nhất). Cột gồm Mã, Loại, Khối lượng, Tỷ trọng. Tỷ trọng là % NAV của mã đó ở kỳ này, nên mã đã rời danh mục có tỷ trọng 0,00%. Khối lượng ở bảng mua là xanh, ở bảng bán là đỏ.
- R13. Chỉ những dòng có khối lượng (cổ phiếu, trái phiếu) được xét. Tiền và tài sản khác không vào ba bảng này.
- R14. Khi kỳ liền trước là tháng ngay trước, bảng mua và bán không ghi chú gì thêm. Khi có tháng bị khuyết, so với kỳ gần nhất trước đó và ghi "so với tháng M/YYYY". Khi quỹ chỉ có một kỳ, bảng mua và bán hiện "Chưa đủ dữ liệu để so sánh", còn bảng đầu tư nhiều nhất vẫn hiện.

**Phân bổ ngành**

- R15. Biểu đồ cột chồng, mỗi kỳ báo cáo một cột, tối đa 12 kỳ gần nhất. Mỗi cột chia % NAV theo nhóm ngành và cộng đủ 100%.
- R16. Rê chuột hay chạm vào cột hiện tháng và % của từng nhóm. Chú thích màu nằm dưới biểu đồ.
- R17. Các dòng của báo cáo được gộp vào nhóm theo bảng sau. Một mã không có ngành trong nguồn, hay có ngành chưa có trong bảng, vào nhóm Khác.

| Nhóm | Ngành trong nguồn, hay loại tài sản |
|---|---|
| Tài chính | Ngân hàng, Bảo hiểm, Chứng khoán |
| Bất động sản | BĐS |
| Hàng hóa không thiết yếu | Bán lẻ, Ô tô, Dệt may, Du lịch, Dịch vụ, Tiêu dùng |
| Hàng hóa thiết yếu | Thực phẩm, Đồ uống, Dược phẩm |
| Công nghiệp | Hạ tầng, Xây dựng, Logistics, Vận tải, Sản xuất |
| Nguyên vật liệu | Vật liệu |
| Năng lượng | Dầu khí |
| Tiện ích | Tiện ích, Điện |
| Công nghệ | Công nghệ, Viễn thông |
| Tiền mặt | Tiền và tương đương tiền |
| Khác | Trái phiếu, Tài sản khác, mã không rõ ngành |

**Danh mục nắm giữ**

- R18. Tab này là bảng đầy đủ của một kỳ báo cáo. Cột gồm mã, tên công ty, nhóm ngành, loại, khối lượng, giá trị (đồng), % NAV và thay đổi khối lượng so với kỳ trước. Bảng xếp theo % NAV giảm dần, và % NAV giữ đúng như quỹ báo cáo, không chia lại.
- R19. Mặc định là kỳ mới nhất. Người dùng chọn được kỳ khác trong các kỳ nguồn có.

**Chỉ số nâng cao**

- R20. Tab này là bảng chỉ số của quỹ, VN-Index và VN30 trên ba khung 1Y, 3Y, 5Y tính đến ngày NAV mới nhất. Bảng gồm lợi nhuận cả khung, lợi nhuận năm hóa, độ biến động năm hóa và mức sụt giảm tối đa. Riêng quỹ có thêm beta và hệ số tương quan so với VN-Index.
- R21. Khung dài hơn lịch sử có được hiện "—".
- R22. Mỗi chỉ số có một câu giải thích bằng lời thường, ví dụ "Mức sụt giảm tối đa: nếu mua ở đỉnh tệ nhất trong khung này, bạn từng lỗ nhiều nhất bao nhiêu".

**Dữ liệu, mạng và khi mất mạng**

- R23. Lịch sử NAV, lịch sử chỉ số và mọi kỳ báo cáo danh mục được lưu trên máy, cạnh dữ liệu như bản danh mục hiện nay, và không vào file sao lưu. Mất mạng vẫn xem được bản đã lưu, kèm ngày cập nhật.
- R24. App tự kiểm tra bản mới khi mở Phân tích quỹ, mỗi nguồn tối đa một lần mỗi ngày. Người dùng làm mới được bằng tay (web: nút làm mới, mobile: kéo xuống).
- R25. Yêu cầu tới nguồn chỉ số chỉ mang mã chỉ số và khoảng ngày. Phần quyền riêng tư trong README liệt kê thêm nguồn này.
- R26. Khi nguồn chỉ số lỗi, biểu đồ vẫn vẽ đường của quỹ, ô so sánh bị tắt kèm lý do, và các cột VN-Index, VN30, beta, tương quan hiện "—".
- R27. Khi Fmarket không có quỹ (như VMMF), biểu đồ dùng các NAV đã lưu và nhập tay nếu có ít nhất hai điểm, không thì hiện "Chưa có lịch sử NAV". Khi digiwealth không có quỹ, Hoạt động trong tháng, Phân bổ ngành và Danh mục nắm giữ hiện "Chưa có dữ liệu danh mục".
- R28. Web và mobile cho cùng một con số với cùng dữ liệu. Lợi nhuận, mua bán ròng, phân bổ ngành và chỉ số đều được tính trong `core/`, giao diện chỉ hiển thị.

---

### Acceptance Examples

- AE1. Mua bán ròng khớp ảnh mẫu
  - **Covers R11, R12.**
  - **Given:** DCDS, kỳ 2026-09 so với 2026-08 trong bản digiwealth ngày 24/10/2026.
  - **Then:** Top 5 mua ròng là VPB 6.023.467, NVL 2.888.800, TCB 2.336.600, PVT 1.343.400, PLX 1.100.800. Top 5 bán ròng là VIX 2.907.300, SSI 2.712.800, PDR 2.518.300, MBB 2.281.650, HPG 2.028.600. PDR đã rời danh mục nên có tỷ trọng 0,00%.
- AE2. Ngày gốc khi chỉ số có lịch sử ngắn hơn quỹ
  - **Covers R7, R8.**
  - **Given:** DCDS có NAV từ 20/05/2004, nguồn chỉ số có giá từ 04/01/2016.
  - **When:** Người dùng chọn Tất cả với VN-Index bật.
  - **Then:** Ngày gốc là ngày đầu tiên cả quỹ và VN-Index cùng có giá từ 04/01/2016 trở đi, và nhãn khoảng ngày bắt đầu từ ngày đó. Tắt cả VN-Index lẫn VN30 thì ngày gốc lùi về 20/05/2004.
- AE3. Chế độ NAV
  - **Covers R5, R7.**
  - **When:** Người dùng chuyển sang NAV.
  - **Then:** Chỉ còn đường của quỹ, trục ghi đồng, ô VN-Index/VN30 bị tắt. Quay lại % thì các đường so sánh hiện lại như trước.
- AE4. Thiếu kỳ báo cáo
  - **Covers R14.**
  - **Given:** Quỹ có kỳ 2026-09 và 2026-07 nhưng không có 2026-08.
  - **Then:** Bảng mua và bán so với 2026-07 và ghi "so với tháng 7/2026". Với quỹ chỉ có một kỳ, bảng mua và bán hiện "Chưa đủ dữ liệu để so sánh".
- AE5. Mã không rõ ngành
  - **Covers R17.**
  - **Given:** DCDS kỳ 2026-09 có DMX và DRI, hai mã không có trong danh sách ngành của nguồn.
  - **Then:** Phần % NAV của hai mã đó vào nhóm Khác.
- AE6. Nguồn chỉ số lỗi
  - **Covers R26.**
  - **When:** Nguồn chỉ số không trả lời và máy chưa có bản lưu.
  - **Then:** Biểu đồ chỉ có đường của quỹ, ô so sánh ghi lý do, và tab Chỉ số nâng cao vẫn có đủ các cột của quỹ, trừ beta và tương quan.

### Success Criteria

- Với DCDS, Hoạt động trong tháng và Phân bổ ngành cho cùng con số với ảnh mẫu.
- Mở Phân tích quỹ khi mất mạng sau lần tải đầu vẫn thấy đủ ba tab.

---

### Scope Boundaries

**Deferred for later**

- Tab con "Dòng tiền ròng" (tiền vào ra quỹ): chưa có nguồn.
- Nút 3Y/5Y ở Phân bổ ngành: chỉ có khi nguồn có đủ lịch sử, hoặc khi app tự tích lũy các kỳ qua thời gian.
- Sharpe và Sortino: cần một lãi suất phi rủi ro, có thể là một cài đặt.
- Chọn kỳ khác cho Hoạt động trong tháng (R11 chỉ dùng kỳ mới nhất).
- Điều chỉnh khối lượng theo cổ tức bằng cổ phiếu hay chia tách.

**Outside this product's identity**

- Tra cứu và so sánh những quỹ người dùng không giữ, hay so sánh các quỹ với nhau.
- Thông báo khi quỹ đổi danh mục.
- Server hay tài khoản: mọi thứ vẫn chạy trên máy như phần còn lại của app.

**Considered and not built**

- Nguồn chỉ số dự phòng khi KBS lỗi: R26 đã làm lỗi hiện rõ mà không mất gì của quỹ. Nên thêm nếu KBS lỗi thường xuyên trong thực tế.
- Tải dần (chỉ phần mới) cho lịch sử NAV và chỉ số: tải lại cả chuỗi mỗi ngày chỉ vài trăm KB. Nên làm khi theo dõi rất nhiều quỹ hay khi mạng di động chậm làm việc mở trang chờ lâu.
- Giảm số điểm khi vẽ: khoảng 2.700 điểm mỗi đường vẫn vẽ được. Nên thêm nếu rê chuột trên biểu đồ "Tất cả" bị giật trên máy thật.

---

### Dependencies / Assumptions

Đã kiểm tra trực tiếp ngày 24–26/10/2026. Cả ba nguồn đều là API không công khai, có thể đổi mà không báo trước.

- **Fmarket** `POST https://api.fmarket.vn/res/product/get-nav-history` với `isAllData: 1` trả toàn bộ lịch sử (DCDS, productId 28: 3.699 điểm, 2004-05-20 đến 2026-10-23, mỗi điểm có `nav`, `navDate`). Hiện app chỉ đọc 14 ngày gần nhất (`core/src/lib/fmarket.ts`), qua cùng endpoint và cùng bước tra `productId`.
- **digiwealth** `danhmucquy.json` trong snapshot có tới 20 kỳ cho mỗi quỹ (2025-02 đến 2026-09 với DCDS, DCDE, VESAF, VEOF…; có quỹ chỉ có 2 đến 9 kỳ), tổng cộng khoảng 544 báo cáo cho 35 quỹ. Mỗi dòng là `[loại, mã, khối lượng, giá, giá trị, % NAV]`. Các dòng tiền mặt và tài sản khác có khối lượng 0. `metadata.json` có `[mã, tên, ngành]` cho 183 mã với 24 ngành. Hiện `core/src/lib/digiwealth.ts` chỉ giữ kỳ mới nhất, bỏ ba cột giữa và cột ngành.
- **KBS** (nguồn chỉ số đã chọn, KTD1): `GET https://kbbuddywts.kbsec.com.vn/iis-server/investment/index/{VNINDEX|VN30}/data_day?sdate=DD-MM-YYYY&edate=DD-MM-YYYY` trả `{ symbol, data_day: [{ t: "YYYY-MM-DD HH:mm", o, h, l, c, v }] }`, xếp ngày mới trước, CORS `*`. Một lần gọi từ 01-01-2016 trả về 2.699 phiên (VNINDEX) và 2.697 phiên (VN30), bắt đầu 2016-01-04.
- **Nguồn đã thử và không chọn:** VNDirect `dchart-api` (CORS `*`, chỉ từ 2017-08-24), Entrade `chart-api` (VNINDEX từ 2000 nhưng VN30 chỉ từ 2020-05-11), TCBS (bị Cloudflare chặn), SSI (CORS chỉ cho domain của SSI).
- App mobile không bị ràng buộc CORS.

### Sources / Research

- Ảnh mẫu: `docs/screenshots/reference-fund-insights.png`.
- Tính năng Quỹ hiện có: `core/src/funds.ts` (`allocateFunds`, `fundDto`), `core/src/lib/fmarket.ts`, `core/src/lib/digiwealth.ts`, `core/src/lib/fund-allocation.ts`, `frontend/src/features/funds/FundsPage.tsx`, `frontend/src/features/funds/FundAllocation.tsx`, `frontend/src/api/hooks.ts` (`useFundReports`, `useFundAllocation`), `frontend/src/api/client.ts` (`refreshFundReports`), `frontend/src/api/local.ts` (`holdingsStore`), `mobile/src/lib/persistence.ts` (`holdingsStore`), `mobile/src/app/fund.tsx`, `mobile/src/components/Funds.tsx`.
- Plan trước: `docs/plans/2026-10-20-1500-feat-open-fund-tracking-plan.md`, `docs/plans/2026-10-22-2153-feat-fund-portfolio-allocation-plan.md`.
- README, mục "Quỹ mở" và các đoạn về quyền riêng tư, cần sửa theo R25.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Lịch sử VN-Index và VN30 lấy từ KBS, qua một module mới `core/src/lib/kbs.ts` theo khuôn của `fmarket.ts`: app truyền `fetch` vào, core không tự gọi mạng.** KBS là nguồn duy nhất trong các nguồn đã thử có cả hai chỉ số từ 2016-01-04 và cho gọi từ trình duyệt (xem Dependencies). Một lần gọi cho mỗi chỉ số, từ 01-01-2016 đến hôm nay. Ngày lấy 10 ký tự đầu của `t`, giá là `c`. Một điểm thiếu ngày hay giá không hợp lệ làm cả lần đọc lỗi (`ShapeError`), giống `fmarket.ts`. Governs R7, R25, R26.
- KTD2. **Lịch sử NAV đầy đủ đọc từ Fmarket bằng một hàm mới trong `fmarket.ts` (cùng endpoint, `isAllData: 1`), và không ghi vào `Data.fundNavs`.** Ghi khoảng 3.700 bản ghi mỗi quỹ vào `Data` sẽ làm phình dữ liệu, file sao lưu và mọi lần lưu (core lưu cả `Data` mỗi lần ghi). Lịch sử được lưu cạnh dữ liệu như bản danh mục (KTD5). Khi Fmarket không có quỹ hay chưa tải được, core dùng các NAV đã có trong `Data.fundNavs` (R27). Governs R4, R23, R27.
- KTD3. **Bản danh mục trên máy giữ mọi kỳ của mọi quỹ, kèm khối lượng, giá trị và ngành; `HOLDINGS_CACHE_VERSION` lên 3.** Mua bán ròng, phân bổ ngành theo tháng và chọn kỳ đều cần nhiều kỳ, và nguồn đã nằm sẵn trong file app đang tải. `POST /funds/allocation` vẫn chỉ nhận kỳ mới nhất của mỗi quỹ: một hàm của `digiwealth.ts` chọn kỳ mới nhất, hai app gọi nó trước khi gửi, nên câu trả lời của allocation không đổi. Bản lưu có giới hạn số báo cáo riêng, một hằng số mới trong `digiwealth.ts` đủ cho 35 quỹ × 60 kỳ (khoảng 544 hiện nay). `MAX_REPORTS` hiện có giữ nguyên giá trị và vẫn giới hạn số quỹ trong nguồn cũng như body của endpoint allocation. Hàm chọn kỳ mới nhất cũng trả mỗi dòng về đúng hình dạng cũ (loại tài sản, mã, tên, % NAV), vì `parse()` từ chối trường lạ và allocation sẽ trả 400 nếu nhận khối lượng, giá trị hay ngành. Governs R11, R15, R18, R19.
- KTD4. **Ba endpoint chỉ đọc, nhận dữ liệu trong body như `POST /funds/allocation`: `POST /funds/:id/performance`, `POST /funds/:id/metrics`, `POST /funds/:id/portfolio`.** Phép tính thuần nằm trong `core/src/lib/fund-insights.ts` (lợi nhuận, ngày gốc, căn ngày, mua bán ròng, nhóm ngành, bảng danh mục) và `core/src/lib/fund-metrics.ts` (chỉ số rủi ro). Tách ba endpoint vì mỗi phần đổi theo một thứ khác: biểu đồ theo khoảng và chế độ, chỉ số theo dữ liệu, danh mục theo kỳ. `performance` nhận chuỗi NAV, các chuỗi chỉ số, khoảng (mốc hay ngày tự chọn), chế độ và các đường so sánh đang bật, rồi trả các đường đã tính, ngày gốc thật và các mốc dùng được (R5 đến R9). `metrics` nhận chuỗi NAV và chuỗi chỉ số, rồi trả bảng R20, R21. `portfolio` nhận các kỳ báo cáo của quỹ đó và kỳ đang chọn, rồi trả ba bảng tháng, các cột phân bổ ngành và bảng danh mục (R11 đến R19). Governs R28.
- KTD5. **Lịch sử NAV và lịch sử chỉ số là hai loại bản lưu mới, đặt cạnh `holdingsStore` trong cùng kho của mỗi app (một khóa cho mỗi mã quỹ và một khóa cho cả hai chỉ số), mỗi bản ghi `checkedOn` và các điểm.** Cùng chính sách với bản danh mục: không vào `Data` hay file sao lưu, kiểm tra tối đa một lần mỗi ngày trừ khi người dùng làm mới, đọc lỗi thì giữ bản cũ kèm lý do. Mỗi lần kiểm tra tải lại cả chuỗi (xem Considered and not built). Governs R23, R24.
- KTD6. **Phân tích quỹ là một màn riêng: web `/funds/:id/insights`, mobile màn `fund-insights` nhận `fundId`. Trang chi tiết quỹ trên mỗi app có thêm nút mở màn này.** Ba tab với biểu đồ rộng không vừa trong trang chi tiết vốn đã dài, và một đường dẫn riêng cho phép kiểm tra bố cục bằng Playwright. Phần danh mục từng quỹ hiện có trên trang chi tiết giữ nguyên (R3). Governs R1, R2, R3.
- KTD7. **Cách tính chỉ số (`fund-metrics.ts`).**
  1. Lợi suất từng bước là lợi suất đơn giữa hai ngày NAV liền nhau của quỹ. Chỉ số được căn về đúng các ngày NAV đó theo R9 trước khi tính.
  2. Lợi nhuận năm hóa = (cuối / đầu)^(365 / số ngày lịch) − 1.
  3. Độ biến động năm hóa = độ lệch chuẩn mẫu của lợi suất từng bước × √(số bước trong một năm), với số bước một năm = số bước / số năm của khung. Quỹ báo NAV theo tuần vì vậy vẫn ra số đúng thang.
  4. Mức sụt giảm tối đa tính từ đỉnh cao nhất trước đó, trên chuỗi NAV trong khung.
  5. Beta = hiệp phương sai(quỹ, VN-Index) / phương sai(VN-Index), tương quan theo Pearson, cùng trên các lợi suất đã căn.
  6. Một khung đủ dữ liệu khi chuỗi có giá ở ngày đầu khung hay trước đó trong vòng 7 ngày. Không đủ thì trả `null` và giao diện hiện "—" (R21). Phần trăm làm tròn hai chữ số như mọi số liệu quỹ (`core/CLAUDE.md`).
  Governs R20, R21.
- KTD8. **Biểu đồ: web dùng Recharts đã có (`LineChart`, `BarChart` xếp chồng), mobile vẽ bằng `react-native-svg` đã có trong `mobile/src/components/charts.tsx`. Không giảm số điểm.** Theo quy ước của hai app, mỗi biểu đồ ẩn với trình đọc màn hình và đi kèm một bảng ẩn có cùng dữ liệu. Màu các nhóm ngành và các đường lấy từ token của theme, không dùng mã màu cứng. Governs R10, R15, R16.

### High-Level Technical Design

Dữ liệu đi một chiều: mỗi app tải từ ba nguồn, lưu trên máy, rồi gửi phần của một quỹ vào các endpoint chỉ đọc của core. Giao diện chỉ hiển thị điều core trả về.

```mermaid
flowchart TB
  FM[Fmarket: lịch sử NAV] --> APP
  DW[digiwealth: mọi kỳ báo cáo + ngành] --> APP
  KBS[KBS: VN-Index, VN30] --> APP
  APP[Client của app: fetch qua core/src/lib, tối đa 1 lần/ngày] --> CACHE[(Bản lưu trên máy: IndexedDB / SQLite, ngoài Data và sao lưu)]
  CACHE --> HOOKS[Hooks của app: lấy phần của một quỹ]
  HOOKS --> P[POST /funds/:id/performance]
  HOOKS --> M[POST /funds/:id/metrics]
  HOOKS --> PF[POST /funds/:id/portfolio]
  DATA[(Data.fundNavs: NAV đã lưu và nhập tay)] --> P
  DATA --> M
  P --> UI[Màn Phân tích quỹ: 3 tab]
  M --> UI
  PF --> UI
  CACHE --> ALLOC[Kỳ mới nhất mỗi quỹ] --> A[POST /funds/allocation, không đổi]
```

Cách chọn ngày gốc và căn chuỗi cho biểu đồ ở chế độ % (R8, R9, R27). Đây là hướng thiết kế, không phải code:

```text
navs   = lịch sử Fmarket nếu có ít nhất 2 điểm, không thì Data.fundNavs của quỹ
[from, to] = theo mốc tính từ ngày NAV mới nhất, hay ngày tự chọn
base   = ngày NAV đầu tiên >= from sao cho mọi đường đang bật có giá ở phiên <= base
với mỗi ngày NAV d trong [base, to]:
  quỹ(d)     = nav(d) / nav(base) - 1
  chỉ số(d)  = close(phiên gần nhất <= d) / close(phiên gần nhất <= base) - 1
```

### Implementation Constraints

- Core không gọi mạng. Mọi `fetch` do app truyền vào, như `fetchFundNavs` và `refreshFundReports` trong `frontend/src/api/client.ts`.
- Các endpoint mới chỉ đọc và kiểm tra body bằng `parse()` của `core/src/http.ts`. Giới hạn số điểm và số kỳ được kiểm tra ở đó (chuỗi NAV tới 10.000 điểm, mỗi chỉ số tới 10.000 phiên, mỗi quỹ tới 60 kỳ).
- Kịch bản test mới nằm trong file test mới (`core/src/fund-insights.test.ts`), không chèn vào `api.test.ts`.
- Mọi chữ hiện cho người dùng có ở cả tiếng Việt và tiếng Anh.

### Sequencing

U1 → U2 → U3 → U4 → U5 → U6 → U7 → U8. U1 và U2 không phụ thuộc nhau và có thể làm song song. U3 cần kiểu dữ liệu của U1, U2. U6 cần U4, U5. U7 cần U4 và lặp lại phần của U5 trên mobile. U8 làm cuối, khi hành vi đã ổn định.

---

## Implementation Units

### U1. Đọc lịch sử NAV và lịch sử chỉ số

- **Goal:** Có hai hàm thuần đọc được toàn bộ lịch sử NAV của một quỹ từ Fmarket và lịch sử VN-Index, VN30 từ KBS, với `fetch` do app truyền vào.
- **Requirements:** R4, R7, R25, R26, R27; KTD1, KTD2.
- **Dependencies:** Không có.
- **Files:**
  - `core/src/lib/fmarket.ts` (thêm hàm đọc lịch sử đầy đủ)
  - `core/src/lib/kbs.ts` (mới)
  - `core/src/lib/fmarket.test.ts`, `core/src/lib/kbs.test.ts` (thêm hoặc tạo)
- **Approach:**
  1. Trong `fmarket.ts`, tách bước tra `productId` mà `fetchFmarketNavs` đang dùng để hàm mới dùng lại. Hàm mới trả các điểm `{ date, nav }` xếp theo ngày tăng dần, hoặc báo quỹ không có trên Fmarket, hoặc báo lỗi kèm lý do, cùng kiểu kết quả với `FmarketResult`.
  2. `kbs.ts` đọc hai chỉ số với một khoảng ngày, kiểm tra hình dạng và trả chuỗi `{ date, close }` tăng dần cho mỗi mã. Request chỉ mang mã chỉ số và khoảng ngày (R25). Có timeout như `digiwealth.ts`.
  3. Cả hai không bao giờ throw ra ngoài: lỗi trả về trong trường `error`.
- **Patterns to follow:** `core/src/lib/fmarket.ts` (`post`, `ShapeError`, chỉ trả kết quả trọn vẹn), `core/src/lib/digiwealth.ts` (`get` với timeout).
- **Test scenarios:**
  - Fmarket trả 3 điểm không theo thứ tự thì hàm trả 3 điểm tăng dần, NAV làm tròn hai chữ số.
  - Mã quỹ không có trong danh sách sản phẩm Fmarket thì kết quả báo quỹ không có, không có lỗi.
  - Fmarket trả một điểm có `navDate` sai định dạng thì kết quả có `error`, không có điểm nào.
  - KBS trả `data_day` ngày mới trước với `t` là `"2026-10-23 07:00"` thì chuỗi trả về tăng dần với ngày `2026-10-23` và giá là `c`.
  - KBS trả HTTP 500 cho VN30 thì kết quả có `error`, không trả nửa chừng.
  - URL gửi tới KBS chỉ chứa mã chỉ số và `sdate`, `edate`.
- **Verification:** Hai hàm qua test với `fetch` giả. Chưa có giao diện nào gọi chúng.

### U2. Bản danh mục giữ mọi kỳ

- **Goal:** Bản digiwealth trên máy giữ mọi kỳ của mọi quỹ kèm khối lượng, giá trị và ngành, trong khi phần Phân bổ danh mục hiện có cho đúng kết quả như trước.
- **Requirements:** R11, R15, R17, R18, R19, R23; KTD3.
- **Dependencies:** Không có.
- **Files:**
  - `core/src/lib/digiwealth.ts`
  - `core/src/lib/digiwealth.test.ts` (thêm hoặc tạo)
  - `frontend/src/api/hooks.ts`, `mobile/src/api/hooks.ts` (`useFundAllocation` gửi kỳ mới nhất)
  - `frontend/src/features/funds/FundsPage.test.tsx`, `mobile/src/components/Funds.test.tsx` (dữ liệu giả có nhiều kỳ)
- **Approach:**
  1. `Holding` có thêm khối lượng, giá trị và ngành (ngành chỉ với cổ phiếu, lấy cột thứ ba của `metadata.json`). Hàm đọc tên mã hiện có trả thêm ngành.
  2. Thay việc chỉ giữ kỳ mới nhất bằng việc giữ mọi kỳ, mỗi cặp (quỹ, kỳ) một báo cáo. Số báo cáo được kiểm tra bằng hằng số riêng của bản lưu (KTD3). `MAX_REPORTS` không đổi.
  3. Thêm một hàm thuần chọn kỳ mới nhất của mỗi quỹ và trả mỗi dòng về hình dạng cũ (KTD3). `useFundAllocation` của hai app gọi nó trước khi lọc theo quỹ đang giữ.
  4. Tăng `HOLDINGS_CACHE_VERSION` lên 3 để bản cũ được tải lại.
- **Patterns to follow:** Cách `refreshFundHoldings` coi bản khác phiên bản là không có bản.
- **Test scenarios:**
  - Snapshot có DCDS hai kỳ 2026-08 và 2026-09 thì bản lưu có hai báo cáo DCDS, mỗi dòng có khối lượng, giá trị và % NAV đúng như nguồn.
  - Cổ phiếu ACB có ngành "Ngân hàng" trong `metadata.json` thì dòng ACB có ngành đó. Dòng trái phiếu không có ngành.
  - `metadata.json` lỗi thì báo cáo vẫn đọc được, không có tên và ngành.
  - Hàm chọn kỳ mới nhất trên DCDS (08, 09) và VESAF (09) trả đúng hai báo cáo kỳ 09, mỗi dòng chỉ có loại tài sản, mã, tên và % NAV.
  - Integration: gửi kết quả của hàm đó vào `POST /funds/allocation` thì được câu trả lời như trước, không bị 400.
  - Snapshot có 36 quỹ (nhiều hơn `MAX_REPORTS` không đổi) thì vẫn báo lỗi hình dạng như trước. Snapshot có 600 báo cáo cho 35 quỹ thì đọc được.
  - Bản lưu phiên bản 2 thì bị tải lại dù đã kiểm tra hôm nay.
  - Integration: trang Quỹ web với dữ liệu giả có hai kỳ cho một quỹ hiện Phân bổ danh mục theo kỳ mới nhất, đúng như trước.
- **Verification:** Test allocation hiện có trên web và mobile vẫn qua. Bản lưu mới có nhiều kỳ.

### U3. Logic phân tích thuần

- **Goal:** Mọi phép tính của Phân tích quỹ có trong hai module thuần, có test, không phụ thuộc endpoint hay giao diện.
- **Requirements:** R5, R6, R8, R9, R11, R12, R13, R14, R15, R17, R18, R20, R21, R27; KTD4, KTD7.
- **Dependencies:** U1, U2.
- **Files:**
  - `core/src/lib/fund-insights.ts`, `core/src/lib/fund-insights.test.ts` (mới)
  - `core/src/lib/fund-metrics.ts`, `core/src/lib/fund-metrics.test.ts` (mới)
  - `core/src/lib/__fixtures__/dcds-2026-08-09.json` (mới: hai kỳ DCDS thật cắt từ snapshot ngày 24/10/2026, đủ cho AE1 và AE5)
- **Approach:**
  1. `fund-insights.ts`:
     - khoảng ngày theo mốc tính từ ngày NAV mới nhất, và các mốc dùng được (R6)
     - ngày gốc và chuỗi lợi nhuận theo phần thiết kế ở trên (R8, R9)
     - chuỗi NAV theo đồng cho chế độ NAV (R5)
     - mua bán ròng với cách chọn kỳ so sánh của R14
     - ba bảng top 5 (R12, R13)
     - bảng nhóm ngành của R17 làm hằng số, các cột phân bổ tối đa 12 kỳ, mỗi cột cộng 100% (R15)
     - bảng danh mục một kỳ (R18)
  2. `fund-metrics.ts` theo KTD7.
  3. Phần trăm dùng `percentOf()` hai chữ số. Ngày dùng `lib/date.util.ts`.
- **Execution note:** Viết test với fixture DCDS thật trước, rồi mới viết phần mua bán ròng.
- **Test scenarios:**
  - Covers AE1. Hai kỳ DCDS 2026-08 và 2026-09 cho đúng top 5 mua ròng và top 5 bán ròng như AE1. PDR có tỷ trọng 0.
  - Top 5 đầu tư nhiều nhất xếp theo % NAV kỳ 09 và không có dòng tiền mặt hay tài sản khác.
  - Covers AE4. Kỳ 09 và 07 không có 08 thì kỳ so sánh là 07 và kết quả mang tháng so sánh.
  - Covers AE4. Quỹ chỉ có một kỳ thì không có bảng mua bán, vẫn có bảng đầu tư nhiều nhất.
  - Covers AE5. DMX và DRI không có ngành thì phần % NAV của chúng vào nhóm Khác.
  - Một cột phân bổ có tổng % NAV báo cáo là 99,6% thì các nhóm vẫn cộng đủ 100%.
  - 14 kỳ báo cáo thì phân bổ ngành chỉ có 12 cột mới nhất.
  - Covers AE2. NAV từ 2004-05-20, VN-Index từ 2016-01-04, mốc Tất cả, VN-Index bật thì ngày gốc là ngày NAV đầu tiên từ 2016-01-04. Tắt cả hai chỉ số thì ngày gốc là 2004-05-20.
  - NAV theo tuần (thứ sáu) và chỉ số theo ngày thì mỗi điểm chỉ số dùng giá đóng cửa của phiên gần nhất không sau thứ sáu đó.
  - Ngày NAV rơi vào ngày nghỉ của sàn thì chỉ số dùng phiên trước đó.
  - Quỹ có lịch sử 2 năm thì 3Y và 5Y không dùng được.
  - Quỹ có lịch sử khoảng 6 tháng thì 1Y, 3Y, 5Y không dùng được và mốc mặc định là Tất cả. Quỹ có lịch sử 2 năm thì mốc mặc định là 1Y.
  - Chỉ số: chuỗi tăng đều 10% một năm trong 3 năm cho lợi nhuận năm hóa 10,00% và sụt giảm tối đa 0.
  - Chỉ số: chuỗi 100 → 80 → 120 cho sụt giảm tối đa −20,00%.
  - Chỉ số: quỹ trùng hệt VN-Index thì beta 1,00, tương quan 1,00.
  - Chỉ số: lịch sử 1,5 năm thì khung 3Y và 5Y là `null`.
  - Chỉ số: không có chuỗi VN-Index thì beta, tương quan và cột chỉ số là `null`, cột quỹ vẫn đủ.
- **Verification:** Hai module qua test, số AE1 khớp ảnh mẫu.

### U4. Ba endpoint phân tích

- **Goal:** Hai app gọi được phần tính toán của U3 qua API, với body được kiểm tra.
- **Requirements:** R27, R28; KTD2, KTD4.
- **Dependencies:** U3.
- **Files:**
  - `core/src/funds.ts` (ba handler)
  - `core/src/index.ts` (ba dòng trong `ROUTES`)
  - `core/src/lib/i18n.ts` (thông báo lỗi mới nếu cần)
  - `core/src/fund-insights.test.ts` (mới)
- **Approach:**
  1. Mỗi handler tìm quỹ theo id (404 như `findFund`), kiểm tra body bằng `parse()` với giới hạn ở Implementation Constraints, rồi gọi U3.
  2. Khi chuỗi NAV gửi lên có ít hơn hai điểm, `performance` và `metrics` dùng `Data.fundNavs` của quỹ (R27). Vẫn dưới hai điểm thì trả một trạng thái "chưa có lịch sử NAV" để giao diện hiện đúng câu.
  3. Đăng ký bằng `route('POST', …)` như `/funds/allocation`, vì endpoint chỉ đọc.
- **Patterns to follow:** `allocateFunds` trong `core/src/funds.ts`, các rule `listOf`, `shape`, `month` trong `core/src/http.ts`.
- **Test scenarios:**
  - `performance` cho một quỹ có sẵn trong `Data`, chuỗi NAV và hai chỉ số, mốc 1Y, chế độ % thì trả ba đường và ngày gốc thật.
  - `performance` chế độ NAV thì chỉ trả đường của quỹ (AE3).
  - `performance` với chuỗi NAV rỗng, quỹ có 3 NAV nhập tay trong `Data` thì đường quỹ dựng từ 3 NAV đó.
  - `performance` với chuỗi NAV rỗng, quỹ không có NAV nào thì trả trạng thái chưa có lịch sử NAV.
  - `metrics` không có chuỗi chỉ số thì cột chỉ số, beta, tương quan là `null` (AE6).
  - `portfolio` với hai kỳ DCDS thì trả ba bảng, các cột phân bổ và bảng danh mục kỳ mới nhất. Chọn kỳ 08 thì bảng danh mục là kỳ 08.
  - `portfolio` với danh sách kỳ rỗng thì trả trạng thái chưa có dữ liệu danh mục.
  - Quỹ id không tồn tại thì 404. Body có trường lạ hay vượt giới hạn số điểm thì 400.
  - Integration: `api.test.ts` và `backend-answers.json` không đổi và vẫn qua.
- **Verification:** Ba endpoint qua test mới và bộ test tham chiếu vẫn xanh.

### U5. Bản lưu và tải dữ liệu trên web

- **Goal:** Web tải, lưu và làm mới lịch sử NAV, lịch sử chỉ số và các kỳ danh mục, rồi có hook cho từng phần của màn Phân tích quỹ.
- **Requirements:** R23, R24, R26, R27; KTD5.
- **Dependencies:** U1, U2, U4.
- **Files:**
  - `frontend/src/api/local.ts` (hai bản lưu mới cạnh `holdingsStore`)
  - `frontend/src/api/client.ts` (làm mới lịch sử NAV một quỹ, làm mới lịch sử chỉ số)
  - `frontend/src/api/hooks.ts` (hook tải và ba hook gọi endpoint)
  - `frontend/src/api/types.ts` (kiểu câu trả lời mới)
  - `frontend/src/api/history.test.ts` (mới)
- **Approach:**
  1. Hai bản lưu mới dùng chung object store với `holdingsStore` và khóa riêng.
  2. Hai hàm làm mới theo đúng hành vi của `refreshFundReports`: giữ bản đã kiểm tra hôm nay trừ khi bị ép, đọc lỗi thì trả bản cũ kèm lý do, lưu lỗi thì vẫn trả bản mới.
  3. Hook tải không chạy khi có mutation, như `useFundNavFetch`. Ba hook gọi endpoint có khóa bắt đầu bằng `funds` để một lần ghi tính lại.
- **Patterns to follow:** `refreshFundReports`, `useFundReports` (biến `forceReports`), `useFundAllocation`.
- **Test scenarios:**
  - Lần đầu mở thì gọi Fmarket và KBS, lưu cả hai bản. Mở lại cùng ngày thì không gọi lại.
  - Làm mới bằng tay cùng ngày thì gọi lại cả hai nguồn.
  - KBS lỗi khi đã có bản lưu hôm qua thì trả bản hôm qua kèm lý do.
  - KBS lỗi khi chưa có bản lưu thì hook chỉ số báo lỗi, còn hook NAV vẫn có dữ liệu (AE6).
  - Bản lưu hôm qua, mất mạng thì vẫn trả bản hôm qua và ngày kiểm tra cũ (R23).
- **Verification:** Test qua với IndexedDB giả (`fake-indexeddb`) và `fetch` giả.

### U6. Màn Phân tích quỹ trên web

- **Goal:** Người dùng mở được Phân tích quỹ từ trang chi tiết quỹ trên web và thấy đủ ba tab như ảnh mẫu, ở mọi độ rộng màn hình.
- **Requirements:** R1, R2, R3, R5, R6, R7, R10, R12, R14, R15, R16, R18, R19, R20, R21, R22, R23, R24, R26, R27; KTD6, KTD8.
- **Dependencies:** U4, U5.
- **Files:**
  - `frontend/src/App.tsx` (route `funds/:id/insights`)
  - `frontend/src/features/funds/FundInsightsPage.tsx` (mới)
  - `frontend/src/features/funds/FundInsightsCharts.tsx` (mới: biểu đồ giá, cột phân bổ ngành)
  - `frontend/src/features/funds/FundsPage.tsx` (nút mở trong `FundDetail`)
  - `frontend/src/i18n/locales/vi.ts`, `frontend/src/i18n/locales/en.ts`
  - `frontend/src/themes.css`, `frontend/src/index.css` (token màu cho 11 nhóm ngành và các đường, nếu token hiện có không đủ)
  - `frontend/src/features/funds/FundInsightsPage.test.tsx` (mới)
  - `e2e/app.spec.ts` (mở màn mới trong luồng quỹ và kiểm tra bố cục)
- **Approach:**
  1. Ba tab là `Segmented` hay radio như các trang khác. Ngay dưới thanh tab là một dòng chung cho cả ba tab: ngày cập nhật cũ nhất trong các nguồn tab đó dùng, lý do của nguồn đang lỗi nếu có (R23, R26), và nút làm mới (R24). Mốc khoảng là chip, ngày tự chọn là `<input type="date">`. NAV và % là một `Segmented`.
  2. Biểu đồ giá: `LineChart`, đường dọc và tooltip khi rê chuột, nhãn giá trị cuối ở mép phải (R10). Ô so sánh bị tắt kèm lý do khi hook chỉ số lỗi (R26).
  3. Ba bảng tháng xếp ba cột từ `lg`, một cột trên điện thoại. Cột phân bổ ngành là `BarChart` xếp chồng, chú thích dưới biểu đồ.
  4. Tab Chỉ số nâng cao: một `Segmented` chọn khung 1Y, 3Y, 5Y. Bên dưới là một bảng, mỗi chỉ số một dòng, ba cột Quỹ, VN-Index, VN30. Dòng beta và tương quan hiện "—" ở hai cột chỉ số. Câu giải thích của R22 nằm dưới tên chỉ số. Tab Danh mục nắm giữ có ô chọn kỳ (R19).
  5. Trên điện thoại, bảng danh mục và bảng chỉ số cuộn ngang trong khung riêng bên trong thẻ, cột mã đứng yên. Trang không cuộn ngang.
  6. Mỗi biểu đồ có bảng ẩn đi kèm. Mọi phần dùng `QueryView` cho ba trạng thái.
- **Patterns to follow:** `frontend/src/components/charts.tsx` (`SeriesChart`, bảng ẩn trong hộp `sr-only`), `FundAllocation.tsx` (`ShortTable`, `Asset`), quy tắc bố cục và token trong `frontend/CLAUDE.md`.
- **Test scenarios:**
  - Covers AE1. Với dữ liệu giả DCDS hai kỳ, tab Tổng quan hiện "Tháng 9/2026" và VPB đứng đầu bảng mua ròng với 6.023.467.
  - Covers AE3. Chuyển sang NAV thì ô VN-Index, VN30 bị tắt. Quay lại % thì chúng bật lại.
  - Covers AE6. KBS lỗi, chưa có bản lưu thì ô so sánh ghi lý do và tab Chỉ số nâng cao hiện "—" ở cột VN-Index.
  - Quỹ không có trong digiwealth thì ba phần danh mục hiện "Chưa có dữ liệu danh mục".
  - Quỹ không có trên Fmarket và không có NAV đã lưu thì biểu đồ hiện "Chưa có lịch sử NAV".
  - Mốc 5Y bị tắt khi lịch sử NAV ngắn hơn 5 năm.
  - Quỹ có khoảng 6 tháng NAV thì mở màn với chip Tất cả được chọn, 1Y, 3Y, 5Y bị tắt.
  - Tab Danh mục nắm giữ đổi sang kỳ 2026-08 thì bảng đổi theo.
  - Nút trên trang chi tiết quỹ mở đúng đường dẫn của quỹ đó. Trang chi tiết vẫn có lần mua bán, NAV và nhắc nhở.
  - Hai ngôn ngữ có đủ khóa (test i18n hiện có).
  - Mất mạng sau lần tải đầu thì dòng cập nhật ghi ngày của bản lưu và cả ba tab vẫn có dữ liệu.
  - E2E: màn mới với nguồn giả (`page.route` cho Fmarket, digiwealth, KBS) không làm trang cuộn ngang ở 390, 768, 1280 và 1920px (bảng cuộn trong thẻ là đúng), và các nút chạm cao ít nhất 44px trên điện thoại.
- **Verification:** `FundInsightsPage.test.tsx` và luồng quỹ trong `e2e/app.spec.ts` qua. Xem bằng mắt ở trình duyệt với DCDS thật, đối chiếu ảnh mẫu.

### U7. Màn Phân tích quỹ trên mobile

- **Goal:** Mobile có cùng màn Phân tích quỹ với cùng số liệu, mở từ màn chi tiết quỹ.
- **Requirements:** R1, R2, R3, R5, R6, R7, R10, R12, R14, R15, R16, R18, R19, R20, R21, R22, R23, R24, R26, R27, R28; KTD5, KTD6, KTD8.
- **Dependencies:** U4, U5 (làm theo cùng khuôn).
- **Files:**
  - `mobile/src/lib/persistence.ts`, `mobile/src/lib/persistence.web.ts` (hai bản lưu mới)
  - `mobile/src/api/client.ts`, `mobile/src/api/hooks.ts`
  - `mobile/src/app/fund-insights.tsx` (mới), `mobile/src/app/_layout.tsx` (khai báo màn và tiêu đề)
  - `mobile/src/components/FundInsights.tsx` (mới)
  - `mobile/src/components/charts.tsx` (biểu đồ đường và cột xếp chồng bằng `react-native-svg`)
  - `mobile/src/components/Funds.tsx` (nút mở trong `FundDetail`)
  - `mobile/src/components/icons.ts` (icon mới, nếu cần)
  - `mobile/src/i18n/mobile.vi.ts`, `mobile/src/i18n/mobile.en.ts`
  - `mobile/src/components/FundInsights.test.tsx` (mới)
- **Approach:**
  1. Bản lưu, hàm làm mới và hook làm đúng như U5, trên `storage` của SQLite.
  2. Màn đặt trong `Screen` với `refresh` để kéo xuống làm mới (R24). Dòng ngày cập nhật và lý do nguồn lỗi nằm trên thanh tab, như U6 bước 1.
  3. Biểu đồ đường: chạm giữ và kéo để xem ngày, giá trị (R10). Ba bảng tháng xếp dọc. Tab Chỉ số nâng cao có cùng cấu trúc với U6 bước 4. Bảng danh mục và bảng chỉ số cuộn ngang bên trong thẻ khi không vừa.
- **Patterns to follow:** `mobile/src/components/FundAllocation.tsx`, `mobile/src/components/charts.tsx` (`SeriesBars`, `PaceLines`), `mobile/src/app/fund.tsx` (nhận `fundId`), các quy tắc trong `mobile/CLAUDE.md`.
- **Test scenarios:**
  - Covers AE1. Với dữ liệu giả DCDS hai kỳ, VPB đứng đầu bảng mua ròng với 6.023.467.
  - Covers AE6. KBS lỗi, chưa có bản lưu thì ô so sánh ghi lý do và cột VN-Index hiện "—".
  - Kéo xuống làm mới thì gọi lại Fmarket, digiwealth và KBS dù đã kiểm tra hôm nay.
  - Quỹ không có trong digiwealth thì ba phần danh mục hiện "Chưa có dữ liệu danh mục".
  - Nút trên màn chi tiết quỹ mở màn mới với đúng `fundId`.
- **Verification:** `npm run typecheck`, lint và test của mobile qua. Xem trên máy Android với DCDS thật, số liệu trùng với web.

### U8. Tài liệu và quyền riêng tư

- **Goal:** README và ba file `CLAUDE.md` nói đúng điều app làm, kể cả kết nối mạng mới.
- **Requirements:** R25; KTD1, KTD3, KTD5.
- **Dependencies:** U1 đến U7.
- **Files:**
  - `README.md` (mục "Quỹ mở", các đoạn quyền riêng tư liệt kê KBS, cấu trúc thư mục)
  - `core/CLAUDE.md` (layout của `lib/`, quy tắc Funds về bản lưu nhiều kỳ và lịch sử)
  - `frontend/CLAUDE.md` (bản lưu thứ hai và thứ ba cạnh `holdingsStore`)
  - `mobile/CLAUDE.md` (câu "the only network requests" thêm KBS)
- **Approach:** Sửa đúng các câu mà tính năng này làm sai. Không viết lại phần khác.
- **Test expectation:** none -- chỉ là tài liệu.
- **Verification:** Mọi chỗ trong README và ba file `CLAUDE.md` liệt kê kết nối mạng đều nói tới KBS và chỉ gửi mã chỉ số, khoảng ngày.

---

## Verification Contract

| Lệnh | Chạy ở | Chứng minh | Units |
|---|---|---|---|
| `npm test` | gốc repo | Test của `core/` (U1–U4) và web (U2, U5, U6), gồm `api.test.ts` không đổi | U1–U6 |
| `npm run lint && npm run build` | `frontend/` | oxlint, `tsc -b` (kể cả khóa dịch), build Vite | U2, U5, U6 |
| `npm run test:ui` | gốc repo | Luồng quỹ và bố cục màn mới ở mọi độ rộng, theme và ngôn ngữ | U6 |
| `npm run typecheck && npm run lint && npm test` | `mobile/` | Kiểu (kể cả khóa dịch và `core/`), lint, test mobile | U2, U7 |

Không có test nào gọi mạng thật. Mọi test dùng `fetch` giả hay `page.route`.

---

## Definition of Done

- Mọi lệnh trong Verification Contract qua.
- `core/src/__fixtures__/backend-answers.json`, `Data.schema` và `BACKUP_VERSION` không đổi.
- Với DCDS thật, web và mobile cho cùng các số ở AE1 và cùng ngày gốc ở AE2.
- Mở Phân tích quỹ khi mất mạng sau lần tải đầu vẫn thấy đủ ba tab, kèm ngày cập nhật.
- README và ba file `CLAUDE.md` liệt kê KBS (U8).
- Không còn code thử nghiệm hay hướng làm đã bỏ trong diff.
- Per unit: mỗi unit đạt Verification của mình.
