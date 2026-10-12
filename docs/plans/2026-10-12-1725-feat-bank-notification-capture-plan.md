---
title: Bank Notification Capture - Plan
type: feat
date: 2026-10-12
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Bank Notification Capture - Plan

## Goal Capsule

- **Objective:** Người dùng Android không còn phải gõ lại giao dịch từ thông báo ngân hàng. Mỗi thông báo biến động số dư thành một bản nháp, người dùng sửa cho đúng rồi lưu cả loạt một lần.
- **Means:** Một module native Android ghi lại thông báo của các app ngân hàng đã chọn (KTD1, KTD2), `core/` tách và lưu hàng loạt (KTD4, KTD5), một màn hình mobile để duyệt.
- **Authority:** Product Contract thắng về hành vi. KTD thắng về cơ chế. `core/CLAUDE.md` và `mobile/CLAUDE.md` thắng mọi unit về quy ước code.
- **Execution profile:** Code, ba lớp (`core/`, module native, màn hình mobile). Cần development build Android, Expo Go không chạy được.
- **Stop conditions:**
  - Dừng và hỏi nếu service không nhận được thông báo trên development build sau khi đã cấp quyền.
  - Dừng và hỏi trước khi viết quy tắc tách riêng cho một ngân hàng mà chưa có thông báo mẫu thật của ngân hàng đó.
  - Dừng nếu một thay đổi buộc phải sửa `Data.schema` hoặc định dạng file sao lưu (KTD3 nói là không cần).
- **Who finishes:** `ce-work` thực hiện U1 đến U5. Người dùng tự cấp quyền truy cập thông báo trên máy thật và cung cấp thông báo mẫu.

---

## Product Contract

### Summary

Trên app Android, sau khi được cấp quyền, app ghi lại thông báo biến động số dư của các app ngân hàng người dùng chọn và tách ra loại, số tiền, ngày giờ, nội dung. Một màn hình cho chọn khoảng ngày, sửa từng bản nháp, gán danh mục, rồi lưu mọi dòng đã chọn trong một lần ghi.

### Problem Frame

Hiện mỗi giao dịch phải nhập tay qua form. Người dùng chủ yếu chi tiêu qua tài khoản ngân hàng, nên mỗi lần tiền vào ra họ phải đọc thông báo rồi gõ lại số tiền, giờ và nội dung. Việc này dễ sót và làm người dùng ngại ghi.

App không có server và không gọi mạng (`README.md`, `mobile/CLAUDE.md`), nên không thể hỏi ngân hàng. Nguồn dữ liệu duy nhất có sẵn trên máy là thông báo đẩy của các app ngân hàng. Android không cho đọc lại thông báo đã qua, nên app phải ghi chúng lại ngay lúc chúng đến.

### Key Decisions

- **Nguồn là thông báo đẩy của app ngân hàng trên Android.** Người dùng chọn phương án này thay cho SMS Banking, cả hai nguồn, và dán văn bản thủ công. Governs R1, R14.
- **App không đoán danh mục.** Đoán sai tạo ra số liệu sai mà người dùng khó thấy. Governs R8, R11.
- **Bản nháp không phải dữ liệu tài chính.** Nó chỉ thành giao dịch khi người dùng lưu. Governs R13.

### Requirements

**Ghi lại thông báo**

- R1. Sau khi người dùng cấp quyền truy cập thông báo, app ghi lại mọi thông báo của các app ngân hàng đã chọn, kể cả khi app đang đóng.
- R2. Thông báo của app không được chọn không bao giờ được lưu.
- R3. Thông báo đã ghi chỉ nằm trên máy và ở đó cho tới khi được lưu thành giao dịch hoặc bị người dùng bỏ.

**Tách thành bản nháp**

- R4. Mỗi thông báo cho một bản nháp gồm loại (thu hoặc chi), số tiền, ngày, giờ và nội dung.
- R5. Trường nào không tách được thì để trống kèm nội dung gốc của thông báo; app không điền giá trị mặc định.

**Duyệt và sửa**

- R6. Người dùng chọn một khoảng ngày và nhận các bản nháp có thông báo đến trong khoảng đó.
- R7. Người dùng sửa được từng dòng: loại, số tiền, ngày, giờ, ghi chú, danh mục, phương thức thanh toán.
- R8. Người dùng gán một danh mục hoặc một phương thức thanh toán cho nhiều dòng đã chọn cùng lúc.
- R9. Người dùng bỏ được một dòng, và dòng đó rời hộp chờ.
- R10. Dòng có cùng loại, số tiền, ngày và giờ với một giao dịch chưa xoá được đánh dấu là trùng và mặc định không được chọn.

**Lưu**

- R11. Lưu ghi mọi dòng đã chọn trong một lần: nếu một dòng không hợp lệ thì không dòng nào được ghi, và lỗi được báo theo từng dòng.
- R12. Dòng đã lưu rời hộp chờ; dòng không được chọn ở lại.
- R13. Bản nháp không tính vào số dư, thống kê, ngân sách hay file sao lưu.

**Nền tảng và quyền**

- R14. Tính năng chỉ có trên Android. iOS và web không hiện lối vào.
- R15. Màn hình cho biết quyền truy cập thông báo đã bật hay chưa và mở được trang cài đặt hệ thống để bật.

### Acceptance Examples

- AE1. **Covers R4, R5.** Given một thông báo "TK 1234 -50,000VND luc 12-10-2026 14:05. SD 1,200,000VND. ND: CAFE", When tách, Then bản nháp là chi 50000, ngày 2026-10-12, giờ 14:05, ghi chú "CAFE". Số dư 1,200,000 không được lấy làm số tiền.
- AE2. **Covers R5.** Given một thông báo "Bạn có 1 thông báo mới", When tách, Then bản nháp có loại và số tiền trống, ngày giờ là lúc thông báo đến, và nội dung gốc được giữ.
- AE3. **Covers R11.** Given ba dòng đã chọn, trong đó dòng thứ hai chưa có danh mục, When lưu, Then không giao dịch nào được tạo và lỗi chỉ ra dòng thứ hai.
- AE4. **Covers R10, R12.** Given một dòng đã lưu nhưng chưa kịp rời hộp chờ vì app bị tắt, When mở lại màn hình, Then dòng đó hiện là trùng và không được chọn.

### Scope Boundaries

- Không lấy được thông báo có từ trước khi bật tính năng. Khoảng ngày chỉ lọc trong những gì app đã ghi.
- Không có SMS Banking, email, hay dán văn bản thủ công.
- Không tự gợi ý danh mục.
- Không có iOS và web.
- Các phần sửa chưa lưu mất khi rời màn hình; thông báo gốc vẫn còn trong hộp chờ. Đã cân nhắc lưu phần sửa dở và không làm: người dùng thấy ngay và sửa lại rẻ. Đổi ý nếu người dùng thường duyệt hàng chục dòng dở dang.
- Không tự phát hiện các app ngân hàng đang cài trên máy. Danh sách là cố định trong app (KTD8). Đổi ý nếu người dùng cần ngân hàng ngoài danh sách thường xuyên.

#### Deferred to Follow-Up Work

- Quy tắc tách riêng cho ngân hàng mà người dùng chưa có thông báo mẫu.
- Gợi ý danh mục từ nội dung giao dịch.

### Open Questions

- **Deferred, không chặn:** Người dùng dùng những ngân hàng nào và thông báo của chúng viết ra sao. U1 dựng bộ tách chung trước; U5 thu thông báo thật trên máy và bổ sung quy tắc.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Module native là một Expo module cục bộ viết bằng Kotlin trong `mobile/modules/`.** Thư viện cộng đồng `react-native-android-notification-listener` chạy JS nền (headless task) và không công bố hỗ trợ New Architecture, trong khi app dùng React Native 0.86. Phần cần có chỉ là một service và vài hàm. Module được tạo bằng `npx create-expo-module@latest --local` và chỉ giữ nền tảng Android; autolinking tự tìm thấy nó trong `mobile/modules/` (giá trị mặc định của `nativeModulesDir`). Manifest của module khai báo service và được Gradle gộp vào manifest của app, nên không cần config plugin và không cần check in thư mục `android/`.
- KTD2. **Service ghi thẳng xuống kho native, không gọi JS.** `NotificationListenerService` chạy cả khi app đóng, lúc đó không có JS runtime. Service lọc theo package rồi chèn một dòng vào một database SQLite riêng của module (`SQLiteOpenHelper`), tách khỏi file dữ liệu của `expo-sqlite`. Database nằm trong thư mục không được sao lưu của Android (`noBackupFilesDir`), để nội dung thông báo ngân hàng không theo bản sao lưu tự động lên Google Drive. JS chỉ đọc và xoá khi màn hình mở. Thực hiện R1, R2, R3.
- KTD3. **Hộp chờ nằm ngoài `Data` của `core/`.** Không đổi `Data.schema`, không đổi định dạng sao lưu, và số dư không thể vô tình tính bản nháp. Thực hiện R13.
- KTD4. **Việc tách nằm trong `core/` sau một endpoint chỉ đọc `POST /bank-notifications/preview`.** `mobile/CLAUDE.md` yêu cầu mọi quy tắc nằm sau API. Endpoint nhận các thông báo thô và trả bản nháp kèm cờ trùng, giống bước `preview` của Excel. Hàm tách là logic thuần trong `core/src/lib/`, test bằng Vitest.
- KTD5. **Lưu hàng loạt là một route ghi `POST /transactions/bulk`.** Handler kiểm tra mọi dòng bằng đúng các quy tắc của `createTransaction`, gom lỗi theo chỉ số dòng, và trả 400 kèm danh sách đó nếu có lỗi. Tính "tất cả hoặc không" đến từ `draftOf` trong `core/src/index.ts`, không cần cơ chế mới. Thực hiện R11.
- KTD6. **Trùng được xét bằng loại, số tiền, ngày và giờ, không dùng `transactionKey()`.** Bản nháp chưa có danh mục và phương thức nên không tạo được khoá đầy đủ. Khoá lỏng này cũng che khoảng hở giữa lúc `core/` lưu xong và lúc hộp chờ xoá dòng (AE4). Chỉ so với giao dịch đã có, không so các dòng trong cùng loạt, vì hai lần chuyển cùng số tiền trong một phút là có thật. Thực hiện R10.
- KTD7. **Ngày giờ lấy từ nội dung thông báo khi tách được, nếu không thì là lúc thông báo đến.** Phía mobile đổi thời điểm đến thành `YYYY-MM-DD` và `HH:mm` theo giờ máy bằng `mobile/src/lib/date.ts` trước khi gửi vào `core/`, vì `core/` chỉ nhận chuỗi lịch.
- KTD8. **Danh sách app ngân hàng là một hằng số package → tên, người dùng bật tắt từng app.** Lựa chọn được lưu ở native (`SharedPreferences`) vì service đọc nó khi app đóng. Tên package phải được đối chiếu với Google Play lúc thực hiện, không viết theo trí nhớ. Bản debug nhận thêm `com.android.shell` để thử trên emulator bằng `adb shell cmd notification post`.
- KTD9. **Bộ tách có một bộ quy tắc chung, cộng quy tắc theo package chỉ khi mẫu thật cho thấy cần.** Quy tắc chung nhận dấu `+`/`-` đi kèm số tiền, số có dấu nhóm hàng nghìn, hậu tố `VND`/`đ`, và bỏ qua số đứng sau nhãn số dư. Không tách được số tiền hoặc dấu thì trả trường trống (R5).

### High-Level Technical Design

```mermaid
flowchart TB
  A[App ngan hang dang thong bao] --> B[NotificationListenerService]
  B -->|package trong danh sach da bat| C[(Hop cho: SQLite native)]
  B -->|package khac| X[Bo qua, khong luu]
  C -->|doc theo khoang ngay| D[Man hinh duyet]
  D -->|POST /bank-notifications/preview| E[core: tach + co trung]
  E --> D
  D -->|POST /transactions/bulk| F[core: kiem tra moi dong, ghi mot lan]
  F -->|201| G[Xoa cac dong da luu khoi hop cho]
  F -->|400 kem loi theo dong| D
```

### Risks & Dependencies

- **Android 13 trở lên chặn quyền truy cập thông báo với app cài ngoài cửa hàng.** Người dùng phải vào Thông tin ứng dụng và chọn "Cho phép cài đặt bị hạn chế" trước. Màn hình nêu bước này (U4). Hành vi trên Android 15 chưa được xác nhận bằng nguồn chính thức, nên U5 kiểm tra trên máy thật.
- **Một số hãng máy (Xiaomi, Oppo) tắt service nền để tiết kiệm pin.** Màn hình hiện thời điểm thông báo gần nhất được ghi, để người dùng nhận ra khi service ngừng.
- **Android 15 che nội dung thông báo chứa mã xác thực với listener không được tin.** Thông báo biến động số dư không thuộc loại này, nhưng một thông báo bị che sẽ rơi vào nhánh R5.
- **App ngân hàng cũng gửi mã OTP và quảng cáo qua thông báo.** Chúng vào hộp chờ như dòng không tách được (R5) và người dùng bỏ đi. Đã cân nhắc lọc chúng ngay ở service và không làm: service không có bộ tách, và lọc sai sẽ làm mất một giao dịch thật mà không ai thấy. Hộp chờ nằm ngoài vùng sao lưu (KTD2) và mã OTP hết hạn sau vài phút.
- **Ngân hàng đổi cách viết thông báo.** Bộ tách trả trường trống thay vì đoán, và người dùng vẫn điền tay được.
- **API của Expo đổi giữa các SDK.** Kiểm tra cấu trúc module cục bộ và autolinking với tài liệu SDK 57 trước khi viết, theo `mobile/CLAUDE.md`.

### Sources & Research

- `core/src/excel.ts`: `markDuplicates`, `importRows` là mẫu cho preview rồi ghi một lần.
- `core/src/handlers.ts`: `transactionFields`, `assertReferences`, `createTransaction` là quy tắc mỗi dòng phải qua.
- `core/src/http.ts`: `parse()` từ chối trường lạ và ném 400 ngay ở lỗi đầu tiên của một object. Muốn có lỗi theo từng dòng, handler tự lặp qua các dòng, gọi `parse` cho từng dòng và bắt `HttpError` của dòng đó.
- `mobile/src/lib/notifications.ts`: mẫu cho một file `lib/` bọc module native, có cờ nền tảng.
- [NotificationListenerService](https://developer.android.com/reference/android/service/notification/NotificationListenerService): khai báo service với quyền `BIND_NOTIFICATION_LISTENER_SERVICE` và intent filter.
- [Expo Modules: get started](https://docs.expo.dev/modules/get-started/), [Expo Autolinking](https://docs.expo.dev/modules/autolinking/): lệnh tạo module cục bộ và `nativeModulesDir`.
- [Android Authority: restricted settings](https://androidauthority.com/android-15-restricted-settings-sideloading-3481098), [Android Authority: sensitive notifications](https://www.androidauthority.com/android-15-sensitive-notifications-3416414).
- [react-native-android-notification-listener](https://github.com/leandrosimoes/react-native-android-notification-listener): phương án không chọn ở KTD1.

---

## Implementation Units

### U1. Bank notification parser in core

- **Goal:** Một hàm thuần biến một thông báo thô thành các trường của bản nháp.
- **Requirements:** R4, R5; AE1, AE2.
- **Dependencies:** Không.
- **Files:**
  - `core/src/lib/bank-notification.ts` (mới)
  - `core/src/lib/bank-notification.test.ts` (mới)
- **Approach:** Đầu vào là package, tiêu đề, nội dung, ngày và giờ thông báo đến. Đầu ra là loại, số tiền, ngày, giờ, ghi chú, mỗi trường có thể trống. Theo KTD7 và KTD9. Dùng `core/src/lib/date.util.ts` để kiểm tra ngày tách được là ngày có thật; ngày không có thật thì dùng lúc thông báo đến. Số tiền vượt `MAX_AMOUNT` là trường trống. Ghi chú cắt còn 255 ký tự.
- **Execution note:** Viết test trước từ các chuỗi mẫu. Chuỗi mẫu của một ngân hàng cụ thể phải là thông báo thật.
- **Patterns to follow:** Kiểu file trong `core/src/lib/` (dấu chấm phẩy, 80 cột), `core/src/lib/money.util.ts`.
- **Test scenarios:**
  - Covers AE1. Thông báo có `-50,000VND`, giờ trong nội dung và số dư: chi 50000, đúng ngày giờ, ghi chú là phần nội dung giao dịch.
  - Thông báo có `+1.500.000 VND` dùng dấu chấm nhóm hàng nghìn: thu 1500000.
  - Thông báo có số tiền nhưng không có dấu `+`/`-`: loại trống, số tiền vẫn được tách.
  - Covers AE2. Thông báo không có số tiền: loại và số tiền trống, ngày giờ là lúc đến.
  - Nội dung chỉ có số dư ("SD: 1,200,000VND"): số tiền trống.
  - Ngày trong nội dung là `31-02-2026`: dùng ngày thông báo đến.
  - Số tiền có phần lẻ (`50,000.50`): số tiền trống, không làm tròn.
  - Nội dung dài hơn 255 ký tự: ghi chú đúng 255 ký tự.
- **Verification:** `npm test` ở thư mục gốc chạy và qua file test mới.

### U2. Preview and bulk-save endpoints in core

- **Goal:** Hai endpoint: một cái tách và gắn cờ trùng, một cái lưu nhiều giao dịch trong một lần ghi.
- **Requirements:** R4, R10, R11; AE3.
- **Dependencies:** U1.
- **Files:**
  - `core/src/bank-notifications.ts` (mới: hai handler)
  - `core/src/index.ts` (hai dòng trong `ROUTES`)
  - `core/src/handlers.ts` (export `transactionFields` và `assertReferences` để dùng lại)
  - `core/src/lib/i18n.ts` (thông báo lỗi theo dòng, tiếng Việt và tiếng Anh)
  - `core/src/bank-notifications.test.ts` (mới)
  - `frontend/src/api/types.ts` (kiểu trả về của hai endpoint)
  - `README.md` (bảng API)
- **Approach:**
  1. `POST /bank-notifications/preview` là `route('POST', ...)` không ghi. Body là danh sách thông báo thô kèm id của hộp chờ. Trả mỗi dòng: id, các trường đã tách, nội dung gốc, cờ trùng theo KTD6.
  2. `POST /transactions/bulk` là `write('POST', ...)`. Body là danh sách dòng có đúng các trường của `transactionFields`. Mỗi dòng qua `parse` và `assertReferences`; lỗi được gom theo chỉ số thay vì ném ngay ở dòng đầu.
  3. Có lỗi thì ném 400 kèm danh sách lỗi theo dòng. Không có lỗi thì thêm mọi giao dịch và trả số lượng đã tạo.
  4. Cả hai giới hạn số dòng mỗi yêu cầu; vượt giới hạn hoặc danh sách rỗng là 400.
- **Patterns to follow:** `importRows` trong `core/src/excel.ts`; `fail(status, message, extra)` trong `core/src/http.ts`; test theo kiểu file riêng như `core/src/opening-balance.test.ts`, không thêm vào `core/src/api.test.ts`.
- **Test scenarios:**
  - Preview hai thông báo hợp lệ: trả hai bản nháp đúng id và trường.
  - Preview một thông báo trùng loại, số tiền, ngày, giờ với giao dịch đã có: cờ trùng bật.
  - Preview thông báo trùng với một giao dịch đã xoá mềm: cờ trùng tắt.
  - Preview không làm đổi dữ liệu: `GET /transactions` trước và sau như nhau.
  - Bulk ba dòng hợp lệ: 201, ba giao dịch mới, số dư đổi đúng tổng.
  - Covers AE3. Bulk ba dòng, dòng giữa thiếu danh mục: 400, lỗi chỉ dòng thứ hai, không giao dịch nào được tạo.
  - Bulk một dòng thu gắn danh mục chi: 400 với lý do sai loại danh mục.
  - Bulk một dòng có danh mục đã lưu trữ: 400.
  - Bulk có trường lạ trong một dòng: 400.
  - Bulk danh sách rỗng: 400.
  - Bulk lưu thất bại ở persistence: dữ liệu như cũ.
- **Verification:** `npm test` qua; `npm run build` qua với kiểu mới trong `frontend/src/api/types.ts`.

### U3. Android notification capture module

- **Goal:** Một module native ghi thông báo của các app đã bật vào hộp chờ và cho JS đọc, xoá, xem trạng thái quyền.
- **Requirements:** R1, R2, R3, R15.
- **Dependencies:** Không.
- **Files:**
  - `mobile/modules/bank-notifications/expo-module.config.json` (mới)
  - `mobile/modules/bank-notifications/android/build.gradle` (mới)
  - `mobile/modules/bank-notifications/android/src/main/AndroidManifest.xml` (mới: khai báo service)
  - `mobile/modules/bank-notifications/android/src/main/java/.../` (mới: service, kho, module)
  - `mobile/modules/bank-notifications/index.ts` (mới)
  - `mobile/src/lib/bankNotifications.ts` (mới: bọc module, cờ nền tảng, danh sách ngân hàng)
  - `mobile/src/lib/lib.test.ts` (thêm test cho phần JS)
  - `mobile/jest.setup.ts` (thay module native khi chạy Jest)
- **Approach:**
  1. Service theo KTD2: nhận thông báo, bỏ qua package không được bật (KTD8), lưu id, package, tiêu đề, nội dung và thời điểm đến. Nội dung lấy bản đầy đủ (big text) khi thông báo có, vì bản rút gọn có thể cắt mất số tiền.
  2. Khi service được hệ thống kết nối lại, nó đọc các thông báo còn hiển thị và lưu những cái chưa có. Khoá của thông báo cộng thời điểm đến là duy nhất, nên không dòng nào bị lưu hai lần.
  3. Module cho JS: đọc theo khoảng thời gian, xoá theo danh sách id, đọc và đặt danh sách package được bật, hỏi quyền đã bật chưa, mở trang cài đặt quyền của hệ thống, đọc thời điểm ghi gần nhất.
  4. `mobile/src/lib/bankNotifications.ts` trả "không hỗ trợ" trên iOS và web mà không gọi module.
- **Execution note:** Phần này là native và cấu hình. Bằng chứng đầu tiên là một thông báo thử hiện ra trong hộp chờ trên emulator, không phải unit test.
- **Patterns to follow:** `mobile/src/lib/notifications.ts` (cờ `DEVICE_NOTIFICATIONS_SUPPORTED`, không để lỗi native làm hỏng màn hình).
- **Test scenarios:**
  - Trên web hoặc iOS, hàm đọc trả danh sách rỗng và trạng thái "không hỗ trợ", không gọi module native.
  - Khoảng ngày `2026-10-01` đến `2026-10-12` được đổi thành mốc đầu ngày đầu và cuối ngày cuối theo giờ máy.
  - Thời điểm đến của một thông báo được đổi thành `YYYY-MM-DD` và `HH:mm` theo giờ máy.
  - Trên emulator: thông báo từ package được bật xuất hiện trong hộp chờ; thông báo từ package không được bật thì không.
  - Trên emulator: tắt hẳn app, đăng một thông báo, mở lại app thì thông báo có trong hộp chờ.
- **Verification:** `npx expo run:android` build được; `npm run typecheck && npm run lint && npm test` trong `mobile/` qua; `npx expo-doctor` không báo lỗi mới.

### U4. Review and bulk-save screen

- **Goal:** Màn hình bật tính năng, chọn khoảng ngày, sửa các bản nháp và lưu.
- **Requirements:** R6, R7, R8, R9, R10, R11, R12, R14, R15; AE3, AE4.
- **Dependencies:** U2, U3.
- **Files:**
  - `mobile/src/app/bank-notifications.tsx` (mới)
  - `mobile/src/components/BankDrafts.tsx` (mới: danh sách và sheet sửa, nhận dữ liệu qua props)
  - `mobile/src/components/BankDrafts.test.tsx` (mới)
  - `mobile/src/api/hooks.ts` (hook preview và hook lưu hàng loạt)
  - `mobile/src/app/(tabs)/more.tsx` (lối vào, chỉ trên Android)
  - `mobile/src/components/icons.ts` (icon mới)
  - `mobile/src/i18n/mobile.vi.ts`, `mobile/src/i18n/mobile.en.ts` (chuỗi dưới tiền tố `m.`)
- **Approach:**
  1. Khi quyền chưa bật: màn hình giải thích, nêu bước "Cho phép cài đặt bị hạn chế" và có nút mở cài đặt hệ thống. Khi đã bật: danh sách ngân hàng để bật tắt và thời điểm ghi gần nhất.
  2. Chọn khoảng ngày bằng `DateField`, đọc hộp chờ, gửi qua hook preview, hiện bản nháp trong `QueryView`.
  3. Mỗi dòng có ô chọn. Dòng trùng và dòng thiếu trường bắt buộc mặc định không chọn. Bấm vào dòng mở `Sheet` sửa, dùng lại `MoneyInput`, `DateField`, `Segmented` và chip danh mục của form giao dịch. Đổi loại thì xoá danh mục đã chọn của dòng đó.
  4. Thanh hành động gán danh mục hoặc phương thức cho các dòng đã chọn. Phương thức mặc định là `lastPaymentMethodId` trong `mobile/src/lib/storage.ts`.
  5. Lưu gọi hook lưu hàng loạt với `useApiMutation`. Thành công thì xoá các dòng đó khỏi hộp chờ rồi báo số giao dịch đã tạo. Bị từ chối thì hiện lỗi trên đúng dòng và giữ nguyên phần đã sửa.
  6. Bỏ một dòng, hoặc mọi dòng đang chọn, đi qua `useConfirm()` rồi xoá khỏi hộp chờ.
  7. Ô chọn của mỗi dòng có role checkbox và nhãn đọc được, theo mục Accessibility của `mobile/CLAUDE.md`.
- **Patterns to follow:** `mobile/src/components/TransactionForm.tsx` và test của nó; `mobile/src/app/data.tsx` cho luồng preview rồi xác nhận; `EmptyState` khi khoảng ngày không có dòng nào.
- **Test scenarios:**
  - Hộp chờ có hai thông báo: hai dòng hiện đúng số tiền, loại và ghi chú.
  - Dòng được API gắn cờ trùng: hiện nhãn trùng và không được chọn.
  - Dòng thiếu số tiền: không được chọn, hiện nội dung gốc, mở sheet điền số tiền thì chọn được.
  - Chọn hai dòng chi, gán một danh mục chi: cả hai dòng nhận danh mục đó.
  - Gán danh mục chi khi đang chọn một dòng thu: dòng thu không nhận danh mục.
  - Covers AE3. Lưu khi một dòng đã chọn thiếu danh mục: không giao dịch nào được tạo, lỗi hiện trên dòng đó, phần đã sửa còn nguyên.
  - Lưu hai dòng hợp lệ trên `core/` thật: hai giao dịch tồn tại, hàm xoá của hộp chờ được gọi với đúng hai id, các query được tải lại.
  - Lưu bị persistence từ chối: hộp chờ không bị xoá dòng nào.
  - Bỏ một dòng sau khi xác nhận: hàm xoá được gọi với id đó và dòng biến mất.
  - Khoảng ngày không có thông báo: hiện `EmptyState`.
  - `Platform.OS` là `ios`: màn hình "Thêm" không có lối vào.
- **Verification:** `npm run typecheck && npm run lint && npm test` trong `mobile/` qua. Mọi chuỗi mới có ở cả hai file ngôn ngữ.

### U5. Device verification, real samples and docs

- **Goal:** Xác nhận cả luồng trên máy, bổ sung quy tắc tách từ thông báo thật, cập nhật tài liệu.
- **Requirements:** R1, R4, R15.
- **Dependencies:** U4.
- **Files:**
  - `core/src/lib/bank-notification.ts`, `core/src/lib/bank-notification.test.ts` (quy tắc và mẫu thật)
  - `mobile/src/lib/bankNotifications.ts` (tên package đã đối chiếu)
  - `README.md` (mục tính năng, quyền, bảo mật)
  - `mobile/CLAUDE.md` (Layout và Platform: module native, quyền truy cập thông báo)
- **Approach:**
  1. Chạy development build trên emulator `pixel`, đăng thông báo thử bằng `adb`, đi hết luồng tới khi giao dịch hiện ở tab Giao dịch.
  2. Người dùng cài bản build lên máy thật, cấp quyền, và gửi lại nội dung vài thông báo thật. Thêm chúng làm mẫu test trước, rồi mới thêm quy tắc theo package nếu bộ chung không tách được (KTD9).
  3. README nói rõ: thông báo của app ngân hàng được đọc và lưu trên máy, không gửi đi đâu.
- **Test scenarios:**
  - Mỗi thông báo thật thu được là một test trong `core/src/lib/bank-notification.test.ts` với kết quả mong đợi do người dùng xác nhận.
  - Trên emulator: đăng ba thông báo, lưu hai, bỏ một; tab Giao dịch có hai giao dịch mới và hộp chờ rỗng.
  - Trên máy thật: quyền bật được sau bước "Cho phép cài đặt bị hạn chế", và một giao dịch thật xuất hiện trong hộp chờ.
- **Verification:** Mọi lệnh trong Verification Contract qua; người dùng xác nhận một giao dịch thật đã được lưu từ thông báo.

---

## Verification Contract

| Phạm vi | Lệnh | Chạy ở | Áp dụng cho |
|---|---|---|---|
| core và web | `npm test` | thư mục gốc | U1, U2, U5 |
| Kiểu và build web | `npm run lint && npm run build` | thư mục gốc | U2 |
| Mobile | `npm run typecheck && npm run lint && npm test` | `mobile/` | U3, U4 |
| Cấu hình Expo | `npx expo-doctor` | `mobile/` | U3 |
| Build native | `npx expo run:android` | `mobile/` | U3, U4, U5 |

`core/src/api.test.ts` và `core/src/__fixtures__/backend-answers.json` không được đổi: 468 câu trả lời cũ phải qua nguyên vẹn.

---

## Definition of Done

- Mọi R từ R1 đến R15 có test hoặc bước kiểm tra trên máy ở unit dẫn tới nó.
- Mọi lệnh trong Verification Contract qua.
- `Data.schema` và `BACKUP_VERSION` không đổi.
- Một giao dịch được tạo từ một thông báo trên emulator, đi hết luồng trong sơ đồ, từ thông báo tới tab Giao dịch.
- Quy tắc tách riêng của mỗi ngân hàng đều có ít nhất một mẫu thật trong test.
- `README.md` và `mobile/CLAUDE.md` mô tả tính năng, quyền, và nơi lưu hộp chờ.
- Code thử nghiệm bị bỏ dở đã được xoá khỏi diff.
