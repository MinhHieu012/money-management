---
title: QR Payment Scan - Plan
type: feat
date: 2026-10-14
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# QR Payment Scan - Plan

## Goal Capsule

- **Objective:** Người dùng trả tiền bằng mã VietQR mà không phải gõ lại gì: quét mã, kiểm tra người nhận và số tiền, chọn danh mục, sang app ngân hàng chuyển khoản, quay lại xác nhận là có ngay giao dịch chi tiêu đúng số tiền, đúng tài khoản.
- **Means:** Đọc mã VietQR trong `core/` (KTD1), chuyển sang app ngân hàng bằng deeplink `dl.vietqr.io` (KTD2), lưu giao dịch sau khi người dùng xác nhận lúc quay lại app (KTD3), app ngân hàng và tài khoản mặc định là cài đặt trên máy (KTD4).
- **Authority:** Product Contract thắng về hành vi. KTD thắng về cơ chế. `core/CLAUDE.md` và `mobile/CLAUDE.md` thắng mọi unit về quy ước code.
- **Execution profile:** Code, hai lớp (`core/`, `mobile/`). Thêm một package native (`expo-camera`), nên cần build native mới. Không đụng `frontend/` ngoài `frontend/src/api/types.ts`.
- **Stop conditions:**
  - Dừng và hỏi nếu phải sửa một mục trong `core/src/__fixtures__/backend-answers.json`.
  - Dừng và hỏi nếu phải đổi `Data.schema` hoặc định dạng file sao lưu: tính năng này không thêm dữ liệu tiền mới.
  - Dừng và hỏi nếu app phải tự gửi request mạng (ví dụ gọi API của vietqr.io). Chỉ được mở link bằng hệ điều hành.
- **Who finishes:** `ce-work` làm U1 đến U5 theo thứ tự. Người dùng thử trên điện thoại thật có app ngân hàng trước khi gộp, vì emulator không có camera thật lẫn app ngân hàng.

---

## Product Contract

### Summary

Thêm luồng "Quét QR thanh toán" vào app mobile. Cài đặt có thêm phần chọn app ngân hàng và tài khoản mặc định. Sau khi quét, một màn hình hiện ngân hàng và số tài khoản người nhận, kèm form giao dịch đã điền sẵn số tiền, nội dung, tài khoản và phương thức "Ngân hàng". Nút "Chuyển khoản" mở app ngân hàng (5 app tự điền được thông tin). Khi người dùng quay lại, app hỏi đã chuyển xong chưa rồi mới lưu giao dịch.

### Problem Frame

Trả tiền bằng QR hiện là hai việc tách rời: chuyển khoản trong app ngân hàng, rồi mở app này để ghi lại bằng tay. Bước thứ hai hay bị quên hoặc ghi sai số tiền, nên số liệu chi tiêu lệch dần với thực tế.

Mã VietQR đã chứa ngân hàng, số tài khoản người nhận và thường cả số tiền và nội dung. App có thể đọc thẳng từ mã thay vì bắt người dùng nhập lại.

Không ngân hàng Việt Nam nào có cách công khai để app khác điền sẵn thông tin chuyển khoản hay nhận lại kết quả chuyển. VietQR chỉ có deeplink qua máy chủ của họ, và theo danh sách của VietQR thì chỉ VietinBank, BIDV, OCB, ACB và MB tự điền được. Kế hoạch này đi theo giới hạn đó.

### Requirements

**Cài đặt**

- R1. Cài đặt có phần "Thanh toán QR" để chọn một app ngân hàng mặc định và một tài khoản mặc định. Cả hai đều có thể bỏ trống.
- R2. Danh sách app ngân hàng ghi rõ app nào tự điền được thông tin chuyển khoản và app nào chỉ mở được app.

**Quét mã**

- R3. Có lối vào "Quét QR" từ màn hình chính và từ tab Thêm. Lối vào mở camera để quét mã.
- R4. Khi chưa có quyền camera, màn hình giải thích lý do và cho xin quyền. Nếu quyền đã bị từ chối hẳn, màn hình có nút mở cài đặt hệ thống.
- R5. Khi không đọc được người nhận từ mã (mã không phải VietQR chuyển khoản, hoặc mã hỏng), màn hình nói lý do và cho chọn: quét lại, hoặc nhập tay. Nhập tay mở màn xác nhận không có thông tin người nhận, và người dùng tự nhập số tiền, chọn app ngân hàng, danh mục và phương thức thanh toán.

**Xác nhận**

- R6. Khi đọc được người nhận, màn xác nhận hiện ngân hàng và số tài khoản người nhận, kèm tên người nhận nếu mã có. Khi nhập tay (R5), màn hình không có thẻ người nhận.
- R7. Form giao dịch được điền sẵn như sau: loại là chi tiêu, số tiền và ghi chú lấy từ mã nếu có, tài khoản lấy từ R1, phương thức là "Ngân hàng". Người dùng chọn danh mục và sửa được mọi trường.
- R8. Khi R1 chưa được thiết lập, người dùng chọn app ngân hàng ngay trên màn xác nhận. Tài khoản khi đó lấy tài khoản mặc định của app như form giao dịch hiện nay.

**Chuyển khoản và lưu**

- R9. "Chuyển khoản" mở app ngân hàng đã chọn, với người nhận lấy từ mã và số tiền lấy từ form. Nội dung chuyển khoản là nội dung trong mã nếu mã có, kể cả khi người dùng đã sửa ghi chú trong form. Nếu mã không có nội dung, ghi chú người dùng nhập trong form được dùng làm nội dung chuyển khoản. Với app không tự điền được, và khi không có người nhận (nhập tay ở R5, hoặc BIN lạ), link chỉ mở app ngân hàng. Màn hình nói trước rằng người dùng phải nhập lại hoặc quét lại trong app ngân hàng. Bước xác nhận và lưu ở R10 vẫn chạy như thường.
- R10. Giao dịch chỉ được lưu sau khi người dùng quay lại app và xác nhận đã chuyển xong. Nếu người dùng chọn "chưa", không có gì được lưu và form vẫn giữ nguyên để thử lại.
- R11. Nếu không mở được app ngân hàng, app báo lỗi và không lưu gì.

### Key Decisions

- **Không tự quay về app sau khi chuyển.** App ngân hàng không gọi lại app khác. Người dùng tự quay lại, và việc xác nhận khi quay lại thay cho bước tự động. Governs R10.
- **Nội dung chuyển khoản ưu tiên lấy từ mã.** Mã của cửa hàng thường mang mã đơn hàng trong nội dung, và nội dung đó phải đi nguyên vẹn sang ngân hàng. Khi mã không có nội dung, ghi chú của app được dùng làm nội dung. Governs R9.
- **Chấp nhận deeplink qua `dl.vietqr.io`.** Đó là cách duy nhất để tự điền được thông tin. Đổi lại, số tài khoản, số tiền và ghi chú đi qua máy chủ của VietQR. Governs R9.

### Scope Boundaries

- Chỉ đọc mã VietQR chuyển khoản (chuẩn EMVCo của NAPAS). Mã MoMo, ZaloPay, VNPay và mã thanh toán thẻ không được đọc. Với các mã đó, người dùng đi theo lối nhập tay (R5).
- Không tra tên chủ tài khoản qua mạng. Tên người nhận chỉ hiện khi chính mã có tên.
- Web app (`frontend/`) không có tính năng này.
- Không quét mã từ ảnh trong thư viện.
- Đã cân nhắc nhưng không làm: tự xác nhận chuyển khoản bằng cách khớp với thông báo ngân hàng đã bắt được (`/bank-notifications`). Tính năng đó chỉ chạy trên Android, chỉ với ngân hàng người dùng đã chọn, và ghép hai giao dịch là nguồn lỗi riêng. Nên làm khi có người phàn nàn vì quên bấm xác nhận.
- Đã cân nhắc nhưng không làm: giữ lại lần quét đang dở khi Android tắt app trong lúc người dùng ở app ngân hàng. Khi đó người dùng quét lại mã là đủ, và không có gì bị lưu sai.

#### Deferred to Follow-Up Work

- Cập nhật danh sách app trong `mobile/src/lib/bankApps.ts` khi VietQR thêm ngân hàng tự điền được.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Đọc mã VietQR trong `core/`, qua `POST /payment-qr/preview`.** Việc kiểm tra mã (cấu trúc TLV, CRC, đúng loại chuyển khoản) là một quy tắc, và `mobile/CLAUDE.md` yêu cầu quy tắc nằm sau API, giống `POST /bank-notifications/preview`. Route chỉ đọc, không ghi dữ liệu. Mã sai trả 400 với lý do lấy từ `lib/i18n.ts`.
- KTD2. **Mở app ngân hàng bằng `Linking.openURL` với `https://dl.vietqr.io/pay?app=<appId>&ba=<số tài khoản>@<mã ngân hàng>&am=<số tiền>&tn=<ghi chú>`.** Định dạng lấy từ trang deeplink của VietQR. App không tự gửi request: hệ điều hành mở link. Danh sách app (`appId`, tên, có tự điền hay không) là một bảng tĩnh lấy từ `api.vietqr.io/v2/android-app-deeplinks`, không tải lúc chạy.
- KTD3. **Lưu sau khi xác nhận, thông qua một bước chặn trước khi lưu trong `TransactionForm`.** Form nhận thêm một callback tuỳ chọn, chạy sau khi kiểm tra hợp lệ và trước khi lưu. Callback trả về có lưu hay không. Màn QR dùng callback này để: mở link, chờ `AppState` về `active`, rồi hỏi bằng `useConfirm()`. Cách này dùng lại toàn bộ form (danh mục, ngày giờ, tài khoản, kiểm tra hợp lệ, lỗi) thay vì viết form thứ hai.
- KTD4. **App ngân hàng và tài khoản mặc định là cài đặt trên máy (`lib/storage.ts`, khoá `qrBankApp` và `qrAccountId`).** Đây là lựa chọn giao diện giống `lastPaymentMethodId`, không phải dữ liệu tiền: không đổi schema, không vào file sao lưu. Nếu tài khoản đã lưu bị xoá, form quay về tài khoản mặc định của app.
- KTD5. **Phương thức "Ngân hàng" được nhận ra theo biểu tượng `🏦`, sau đó theo tên `Ngân hàng`.** Phương thức thanh toán do người dùng sửa được. Nếu không tìm thấy, form dùng mặc định hiện có (phương thức dùng lần cuối).
- KTD6. **Quét bằng `expo-camera` (`CameraView` với `barcodeScannerSettings: { barcodeTypes: ['qr'] }`, `onBarcodeScanned`, `useCameraPermissions`).** Đây là package chính thức của Expo SDK 57, và config plugin của nó thêm quyền camera. Bỏ qua các lần quét tiếp theo khi một mã đang được đọc, vì callback bắn liên tục.

### High-Level Technical Design

```mermaid
sequenceDiagram
  participant U as Người dùng
  participant S as Màn quét QR
  participant C as core (preview)
  participant F as TransactionForm
  participant B as App ngân hàng
  U->>S: Quét mã
  S->>C: POST /payment-qr/preview {code}
  C-->>S: người nhận, số tiền?, ghi chú? (hoặc 400)
  S->>F: điền sẵn (R7)
  U->>F: chọn danh mục, bấm Chuyển khoản
  F->>S: callback trước khi lưu (KTD3)
  S->>B: Linking.openURL(dl.vietqr.io/pay?...)
  U->>B: chuyển khoản
  U->>S: quay lại app (AppState active)
  S->>U: Đã chuyển xong?
  alt Có
    S-->>F: lưu
    F->>C: POST /transactions
  else Chưa
    S-->>F: không lưu, giữ form
  end
```

---

## Implementation Units

### U1. Đọc mã VietQR trong core

- **Goal:** Biến chuỗi đọc được từ mã QR thành thông tin người nhận, hoặc từ chối với lý do.
- **Requirements:** R5, R6, R7
- **Dependencies:** Không có
- **Files:**
  - `core/src/lib/vietqr.ts` (mới): đọc TLV, kiểm tra CRC16-CCITT ở tag 63, lấy BIN và số tài khoản trong tag 38, số tiền ở tag 54, tên ở tag 59, nội dung ở tag 62/08. Có bảng BIN sang tên ngân hàng và mã ngân hàng.
  - `core/src/payment-qr.ts` (mới): handler cho `POST /payment-qr/preview`.
  - `core/src/index.ts`: thêm một dòng vào `ROUTES`.
  - `core/src/lib/i18n.ts`: lý do từ chối, cả tiếng Việt và tiếng Anh.
  - `frontend/src/api/types.ts`: kiểu kết quả preview.
  - `core/src/lib/vietqr.test.ts`, `core/src/payment-qr.test.ts` (mới)
- **Approach:**
  1. Kiểm tra body bằng `parse()` từ `http.ts`, chỉ có trường `code` là chuỗi.
  2. Kết quả trả về gồm BIN, tên ngân hàng, mã ngân hàng (cho deeplink), số tài khoản, số tiền (hoặc null), tên người nhận (hoặc null), nội dung (hoặc null).
  3. Số tiền phải là số nguyên dương không quá `MAX_AMOUNT`. Số tiền sai làm cả mã bị từ chối, không được sửa lại cho đúng (đúng quy tắc "never repair a value" trong `core/CLAUDE.md`).
  4. BIN không có trong bảng thì vẫn nhận mã, chỉ hiện BIN thay cho tên ngân hàng.
  5. BIN phải đúng 6 chữ số, và số tài khoản chỉ gồm chữ và số (tối đa 19 ký tự). Nếu sai, mã bị từ chối. Như vậy một mã giả không thể nhét thêm tham số vào link chuyển khoản.
- **Patterns to follow:** `core/src/bank-notifications.ts` và route `POST /bank-notifications/preview`. Phong cách của `core/src/lib/` (dấu chấm phẩy, 80 cột).
- **Test scenarios:**
  - Một mã VietQR tĩnh thật (không có số tiền) trả về đúng BIN, số tài khoản, tên ngân hàng và `amount: null`.
  - Một mã động có tag 54 = `50000` và tag 62/08 = `Tra tien` trả về số tiền 50000 và nội dung đó.
  - Đổi một ký tự trong mã hợp lệ làm sai CRC, nên kết quả là 400.
  - Mã thanh toán không phải NAPAS (không có GUID `A000000727` trong tag 38) bị từ chối với 400.
  - Một chuỗi không phải EMVCo (ví dụ một URL) bị từ chối với 400.
  - Số tiền `12.5` hoặc vượt `MAX_AMOUNT` bị từ chối.
  - Số tài khoản chứa `&` hoặc `@` (ví dụ `123@mb&am=5000000`) bị từ chối với 400.
  - BIN không có trong bảng vẫn trả về số tài khoản, với tên ngân hàng là BIN.
  - Body có trường lạ trả về 400 (quy tắc chung của `parse()`).
- **Verification:** Test của core chạy qua bằng `npm test` ở thư mục gốc. Không có mục nào trong `backend-answers.json` bị đổi.

### U2. Danh sách app ngân hàng, deeplink và cài đặt

- **Goal:** Có bảng app ngân hàng, hàm dựng link, và hai cài đặt trên máy.
- **Requirements:** R1, R2, R9
- **Dependencies:** U1 (kiểu dữ liệu preview)
- **Files:**
  - `mobile/src/lib/bankApps.ts` (mới): 37 app từ danh sách của VietQR (`appId`, tên, tự điền được hay không), và hàm dựng link `dl.vietqr.io` từ người nhận cùng số tiền và ghi chú.
  - `mobile/src/lib/storage.ts`: thêm `qrBankApp`, `qrAccountId` vào `KEYS`.
  - `mobile/src/app/settings.tsx`: thêm thẻ "Thanh toán QR" với `Chips` chọn app ngân hàng và tài khoản. App tự điền được có nhãn riêng.
  - `mobile/src/i18n/mobile.en.ts`, `mobile/src/i18n/mobile.vi.ts`: chữ dưới `m.qr.*`.
  - `mobile/src/lib/lib.test.ts`
- **Approach:** Link bỏ `am` khi không có số tiền. Mọi tham số (`app`, `ba`, `am`, `tn`) đều được mã hoá bằng `encodeURIComponent`. Mã ngân hàng trong `ba` viết thường như ví dụ của VietQR (`113366668888@vcb`). Nếu BIN không có trong bảng thì không có mã ngân hàng: link bỏ `ba`, `am` và `tn`, chỉ mở app, và màn hình nói như với app không tự điền được. Danh sách tài khoản trong cài đặt lấy từ `useAccounts()`. Khi chưa có tài khoản nào, phần chọn tài khoản bị ẩn.
- **Patterns to follow:** `BANKS` trong `mobile/src/lib/bankNotifications.ts`. Đó là một bảng khác: nó chứa package Android dùng cho thông báo, không phải `appId` của VietQR, nên không gộp hai bảng. Thẻ cài đặt theo các `Card` có sẵn trong `settings.tsx`.
- **Test scenarios:**
  - Có số tiền và ghi chú: link chứa `app`, `ba=<số tài khoản>@<mã>`, `am` và `tn` đã mã hoá (ghi chú có dấu cách và dấu tiếng Việt).
  - Không có số tiền: link không có `am`.
  - Ghi chú rỗng: link không có `tn`.
  - Người nhận không có mã ngân hàng (BIN lạ): link chỉ có `app`.
  - Mỗi `appId` trong bảng là duy nhất, và đúng 5 app (`icb`, `bidv`, `ocb`, `acb`, `mb`) có cờ tự điền.
- **Verification:** Cài đặt lưu và hiện lại lựa chọn sau khi mở lại app.

### U3. Bước chặn trước khi lưu trong TransactionForm

- **Goal:** Cho màn khác chạy một bước trước khi form lưu, và quyết định có lưu hay không.
- **Requirements:** R10, R11
- **Dependencies:** Không có
- **Files:**
  - `mobile/src/components/TransactionForm.tsx`: thêm callback tuỳ chọn chạy trước khi lưu, nhãn tuỳ chọn cho nút lưu, và prop tuỳ chọn để khoá nút lưu.
  - `mobile/src/components/TransactionForm.test.tsx`
- **Approach:** Callback chạy trong `submit`, sau khi kiểm tra hợp lệ và trước `mutateAsync`. Nút ở trạng thái `loading` trong lúc callback chạy, để không bấm hai lần được. Không có callback thì form chạy như hiện nay (KTD3).
- **Test scenarios:**
  - Callback trả về `false`: không có giao dịch nào được lưu, `onSaved` không được gọi, các trường giữ nguyên.
  - Callback trả về `true`: giao dịch được lưu như khi không có callback.
  - Form không hợp lệ (thiếu danh mục): callback không được gọi.
  - Không truyền callback: các test hiện có vẫn chạy qua.
  - Prop khoá nút được bật: bấm nút không chạy callback và không lưu.
- **Verification:** Các test hiện có của `TransactionForm` không đổi và vẫn chạy qua.

### U4. Màn quét và màn xác nhận

- **Goal:** Toàn bộ luồng từ quét mã đến lưu giao dịch.
- **Requirements:** R3, R4, R5, R6, R7, R8, R9, R10, R11
- **Dependencies:** U1, U2, U3
- **Files:**
  - `mobile/package.json`, `mobile/package-lock.json`: thêm `expo-camera` bằng `npx expo install expo-camera`.
  - `mobile/app.json`: plugin `expo-camera` với lời giải thích quyền camera (`cameraPermission`). Tắt quyền micro, vì không ghi âm.
  - `mobile/src/app/pay-qr.tsx` (mới): chỉ đặt component lên màn hình.
  - `mobile/src/components/PayQr.tsx` (mới): bước quét (quyền, camera, đọc mã) rồi bước xác nhận (thẻ người nhận, chọn app ngân hàng khi R1 trống, `TransactionForm` với giá trị điền sẵn và callback của U3).
  - `mobile/src/api/hooks.ts`: hook cho `POST /payment-qr/preview`, dùng `useMutation` thường như các preview Excel và sao lưu, vì nó không ghi gì nên không cần refetch.
  - `mobile/src/app/(tabs)/index.tsx`, `mobile/src/app/(tabs)/more.tsx`: lối vào "Quét QR".
  - `mobile/src/components/icons.ts`: biểu tượng `ScanQrCode`.
  - `mobile/jest.setup.ts`: mock `expo-camera`.
  - `mobile/src/i18n/mobile.en.ts`, `mobile/src/i18n/mobile.vi.ts`
  - `mobile/src/components/PayQr.test.tsx` (mới)
- **Approach:**
  1. Quét được một mã thì dừng nhận mã mới và gọi preview. Lỗi 400 hiện bằng `<ErrorText>` cùng hai nút: quét lại, và nhập tay (R5). Nhập tay mở cùng màn xác nhận nhưng không có người nhận: không có thẻ người nhận, form không điền sẵn số tiền hay ghi chú, và link chỉ có `app` (dùng chung nhánh "không có mã ngân hàng" của U2).
  2. Giá trị điền sẵn đi qua `defaults` của `TransactionForm`, gồm `type`, `amount`, `note`, `accountId` và `paymentMethodId`. `accountId` lấy từ `qrAccountId` nếu tài khoản còn tồn tại (KTD4). `paymentMethodId` theo KTD5.
  3. Callback trước khi lưu dựng link từ người nhận, số tiền trong form, và nội dung chuyển khoản theo R9. Sau đó nó gọi `Linking.openURL`. Nếu mở lỗi, nó báo `toast.error` và trả về `false` (R11). Nếu mở được, nó chờ lần `AppState` chuyển sang `active` tiếp theo, rồi hỏi bằng `useConfirm()` (R10).
  4. Khi người dùng đã trả lời "Đã chuyển", màn hình ghi nhớ điều đó cho lần quét này. Từ đó callback trả về `true` ngay, không mở link và không hỏi lại, và nút trở về nhãn lưu thường. Nhờ vậy, nếu core từ chối lưu (ví dụ 409 `accountBalanceNegative` vì tài khoản trong app không đủ tiền), người dùng đổi tài khoản rồi lưu lại mà không bị đưa sang app ngân hàng lần nữa.
  5. Khi chưa chọn app ngân hàng, nút bị khoá qua prop khoá nút của U3. Phần chọn app nằm ngay trên nút, kèm một dòng nhắc chọn app.
  6. App không tự điền được có một dòng ghi chú trên nút Chuyển khoản (R9).
  7. Lưu xong thì về màn hình chính, như form giao dịch hiện nay.
- **Patterns to follow:** Nghe `AppState` như `mobile/src/app/bank-notifications.tsx`. Nút "mở cài đặt" dùng `Linking.openSettings()` như ở đó. Test trên `core/` thật như `mobile/src/components/BankDrafts.test.tsx`.
- **Test scenarios:**
  - Một mã có số tiền 50000 được đưa qua bản mock camera: màn xác nhận hiện tên ngân hàng và số tài khoản, ô số tiền là 50000, loại là chi tiêu, phương thức là "Ngân hàng".
  - `qrAccountId` trỏ tới một tài khoản đang có: form chọn sẵn tài khoản đó. Nếu tài khoản đó đã bị xoá, form chọn tài khoản mặc định.
  - `qrBankApp` trống: màn xác nhận hiện phần chọn app ngân hàng, và nút Chuyển khoản bị khoá cho tới khi chọn.
  - Chọn danh mục, sửa số tiền thành 60000 rồi bấm Chuyển khoản: `Linking.openURL` nhận link có `am=60000`.
  - Mã có nội dung `DH123`, người dùng sửa ghi chú thành `Cà phê`: link có `tn=DH123`, còn giao dịch được lưu với ghi chú `Cà phê`.
  - Mã không có nội dung, người dùng nhập ghi chú `Tiền điện`: link có `tn` là `Tiền điện` đã mã hoá, và giao dịch được lưu với cùng ghi chú đó.
  - Sau khi mở link, `AppState` chuyển sang `active`, người dùng chọn "Đã chuyển": giao dịch chi tiêu 60000 được lưu với đúng tài khoản và phương thức.
  - Cũng luồng đó nhưng chọn "Chưa": không có giao dịch nào được lưu, form giữ nguyên.
  - `Linking.openURL` bị lỗi: có toast lỗi và không có gì được lưu.
  - Người dùng xác nhận "Đã chuyển", core từ chối lưu vì tài khoản không đủ tiền. Người dùng đổi tài khoản rồi bấm lại: `Linking.openURL` không được gọi lần hai và đúng một giao dịch được lưu.
  - Mã sai CRC: hiện lý do từ API, chưa hiện form, nút quét lại đưa về camera.
  - Mã không phải VietQR, người dùng chọn nhập tay: màn xác nhận không có thẻ người nhận, ô số tiền trống, phương thức là "Ngân hàng". Nhập 30000, chọn app và danh mục rồi bấm Chuyển khoản: link chỉ có `app`. Xác nhận "Đã chuyển" thì một giao dịch chi tiêu 30000 được lưu.
  - Quyền camera chưa được cấp: hiện lời giải thích và nút xin quyền.
- **Verification:** `npx expo export --platform android --platform ios` build được sau khi thêm package. Trên điện thoại thật: quét mã VietQR của một tài khoản MB hoặc BIDV thì app ngân hàng mở ra với thông tin đã điền, và giao dịch được lưu sau khi xác nhận.

### U5. Ghi chú cho người làm sau

- **Goal:** `mobile/CLAUDE.md` và `core/CLAUDE.md` mô tả tính năng mới để người sau không phá các quy tắc của nó.
- **Requirements:** Không có R riêng. Giữ đúng R9 và R10 về lâu dài.
- **Dependencies:** U4
- **Files:** `mobile/CLAUDE.md`, `core/CLAUDE.md`, `README.md` nếu README có liệt kê tính năng.
- **Approach:** Ghi vào phần Layout và Platform của mobile: `PayQr.tsx`, `bankApps.ts`, deeplink đi qua `dl.vietqr.io`, giao dịch chỉ lưu sau khi xác nhận, và `expo-camera` cần build native. Ghi vào phần Tests: `PayQr.test.tsx`. Ghi vào phần Layout của core: `payment-qr.ts` và `lib/vietqr.ts`.
- **Test expectation:** none -- chỉ là tài liệu.
- **Verification:** Các file ghi chú nhắc đúng tên file đang có.

---

## Risks & Dependencies

| Rủi ro | Cách xử lý |
|---|---|
| `dl.vietqr.io` đổi định dạng, ngừng hoạt động, hoặc ngân hàng bỏ hỗ trợ tự điền | Link chỉ là bước mở app. Giao dịch vẫn được lưu sau xác nhận. Bảng app nằm trong một file (`bankApps.ts`). |
| Thông tin người nhận, số tiền và ghi chú đi qua máy chủ bên thứ ba | Đã chấp nhận (Key Decisions). Ghi rõ trong `mobile/CLAUDE.md`. |
| Android tắt app khi người dùng ở app ngân hàng, nên mất bước xác nhận | Không có gì bị lưu sai. Người dùng quét lại mã (Scope Boundaries). |
| Chưa biết chắc `dl.vietqr.io` mở thẳng app hay đi qua trình duyệt trên Android | Kiểm tra trên điện thoại thật ở U4. Không thay đổi thiết kế. |
| Không có máy iOS để thử | Camera và `Linking` đều chạy trên iOS. Chỉ kiểm tra trên Android, và ghi điều đó trong PR. |

### Deferred to Implementation

- Mã ngân hàng trong `ba` viết thường hay viết hoa: ví dụ của VietQR viết thường. Kiểm tra với một app tự điền được.
- Bảng BIN: lấy những ngân hàng có trong danh sách app của VietQR, cộng thêm các BIN hay gặp. Danh sách đầy đủ có 75 ngân hàng ở `api.vietqr.io/v2/banks`.

### Sources

- Deeplink VietQR, định dạng và tham số: https://www.vietqr.io/danh-sach-api/deeplink-app-ngan-hang
- Danh sách app và cờ `autofill`: https://api.vietqr.io/v2/android-app-deeplinks, https://api.vietqr.io/v2/ios-app-deeplinks
- BIN và mã ngân hàng: https://api.vietqr.io/v2/banks
- `expo-camera` SDK 57: https://docs.expo.dev/versions/v57.0.0/sdk/camera/

---

## Verification Contract

| Lệnh | Ở đâu | Chứng minh |
|---|---|---|
| `npm test` | thư mục gốc | U1: test của core, và `api.test.ts` không đổi |
| `npm run typecheck && npm run lint && npm test` | `mobile/` | U2, U3, U4, cùng các khoá dịch ở cả hai ngôn ngữ |
| `npx expo export --platform android --platform ios` | `mobile/` | Bundle vẫn build được sau khi thêm `expo-camera` và sửa `app.json` |
| `npx expo-doctor` | `mobile/` | Phiên bản `expo-camera` khớp SDK 57 |
| `npx expo run:android` trên điện thoại thật | `mobile/` | Luồng đầy đủ với camera và app ngân hàng thật |

## Definition of Done

- Mọi lệnh trong Verification Contract chạy qua.
- Trên điện thoại thật: quét một mã VietQR có số tiền, mở được app MB hoặc BIDV với thông tin đã điền, quay lại và xác nhận thì có đúng một giao dịch chi tiêu. Nếu chọn "Chưa" thì không có giao dịch nào.
- App không gửi request nào tới bên thứ ba: app chỉ gọi `core/` trên máy và nhờ hệ điều hành mở link. Không đổi `Data.schema` hay định dạng file sao lưu.
- Không còn code thử nghiệm hay code của hướng đã bỏ trong diff.
