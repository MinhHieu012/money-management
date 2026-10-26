---
title: Claude tooling (skill, hook, sub-agent) - Plan
type: chore
date: 2026-10-26
topic: claude-tooling
execution: code
---

# Claude tooling - Plan

## Mục tiêu

Biến những quy tắc trong ba file CLAUDE.md mà Claude hay quên hoặc làm sai thành thứ chạy được: luật cứng thì để máy chặn (permission, hook, lint), công thức nhiều file thì thành skill, còn review theo quy tắc của dự án thì giao cho một sub-agent.

Nguyên tắc chọn, rút ra từ việc vừa bỏ `code-reader` (f09c941):
- Chỉ làm thứ mang **kiến thức riêng của repo này**. Một agent chỉ đi tìm code thì trùng với `Explore` có sẵn, nên không làm lại.
- Ưu tiên tầng rẻ nhất mà vẫn chắc chắn: permission > lint config > hook > skill > sub-agent.
- Lint chạy cho cả người lẫn Claude, nên luật nào máy kiểm được thì đặt ở lint, hook chỉ cần gọi lint.

## Đã có sẵn, chỉ cần dùng (không xây)

| Việc | Dùng |
|---|---|
| Lên plan, làm theo plan | `ce-brainstorm` -> `ce-plan` -> `ce-work` (đang dùng, xem các plan trong `docs/plans/`) |
| Review diff chung | `ce-code-review` hoặc `/code-review` |
| Commit, PR | `ce-commit-push-pr`, theo quy ước commit ở CLAUDE.md gốc |
| UI mới | `evon:ui-ux` |
| Ghi lại bài học khó | `ce-compound` |
| Mở app trên trình duyệt | `run` (sẽ đọc skill `verify` ở S1 nếu có) |
| Bớt hỏi quyền | `/fewer-permission-prompts` |

## Phần xây mới

### H1. Permission trong `.claude/settings.json` (không cần script)

```json
{
  "permissions": {
    "deny": [
      "Read(legacy/**)", "Edit(legacy/**)",
      "Read(mobile/*.jks)", "Edit(mobile/android/**)", "Write(mobile/android/**)",
      "Bash(git add -f:*)", "Bash(git add --force:*)"
    ],
    "ask": [
      "Edit(core/src/__fixtures__/backend-answers.json)",
      "Write(core/src/__fixtures__/backend-answers.json)"
    ]
  }
}
```

- `legacy/`: dữ liệu cá nhân, Claude không cần đọc.
- `.jks`: mất hay lộ keystore là không cập nhật được app.
- `mobile/android/`: thư mục sinh ra, sửa ở đó là mất khi build lại.
- `backend-answers.json`: không sinh lại được; mỗi lần sửa phải được người dùng gật đầu.

### H2. Hook `PreToolUse` cho Bash: `.claude/hooks/guard-bash.mjs`

Một script Node (Node 22, chạy được trên Windows), đọc JSON từ stdin, `exit 2` kèm lý do khi:
1. Lệnh `eas ...` (hoặc `npx eas`) chạy mà thư mục làm việc không phải `mobile/` và lệnh không có `cd mobile`. Lý do: EAS chạy ở gốc sẽ ghi config không ai đọc.
2. `git commit` hoặc `git push` khi nhánh hiện tại là `main`. Lý do: làm trên nhánh `feat/`/`fix/`/`chore/`/`docs/`, gộp qua PR.

Kiểm tra: một file `guard-bash.test.mjs` nhỏ đưa vài JSON mẫu vào và so `exit code` (chạy `node --test`).

### H3. Luật lint thay cho hook kiểm tra code

Thêm vào config lint có sẵn, không thêm package:
- `mobile/eslint.config.js`: `@typescript-eslint/no-restricted-imports` chặn `lucide-react-native` với `allowTypeImports: true`, trừ `src/components/icons.ts` (các file hiện có chỉ `import type`, nên không vỡ).
- `mobile/eslint.config.js` và `frontend/.oxlintrc.json`: `no-restricted-imports` chặn import `api/client` từ `components/`, `features/`, `app/` (mọi dữ liệu đi qua `api/hooks.ts`). Cần xem trước file nào đang import `ApiError`/`errorMessage` từ `client.ts` để chỉ chặn `api`, không chặn những export đó.
- `frontend/.oxlintrc.json`: chặn `new Date(` trong `src/features/**` nếu oxlint hỗ trợ `no-restricted-syntax`; nếu không, bỏ qua.

Chạy `npm run lint` và `cd mobile && npm run lint` để chắc không có lỗi cũ.

### H4. Hook `Stop`: `.claude/hooks/check-changed.mjs`

Khi Claude định dừng, script:
1. Bỏ qua nếu `stop_hook_active` là `true` (tránh lặp vô hạn).
2. Lấy file đã đổi: `git diff --name-only HEAD` cộng `git ls-files --others --exclude-standard`.
3. Chạy những kiểm tra nhanh theo vùng bị đổi:
   - `core/` hoặc `frontend/`: `npm run lint` và `npx tsc -b` trong `frontend/`.
   - `core/` hoặc `mobile/`: `npm run typecheck && npm run lint` trong `mobile/`.
4. Lỗi thì `exit 2`, in 40 dòng cuối, để Claude sửa trước khi báo xong.

Không chạy test và Playwright ở đây (chậm); việc đó thuộc S1.

### S1. Skill `verify`: `.claude/skills/verify/SKILL.md`

Bảng "đổi gì thì kiểm gì", lấy từ các CLAUDE.md:

| Đổi | Chạy |
|---|---|
| `core/` | `npm test` ở gốc, rồi `cd mobile && npm run typecheck && npm run lint && npm test` |
| `frontend/` | `npm run lint && npm run build && npm test`; thêm `npm run test:ui` khi luồng hoặc bố cục đổi |
| `mobile/` | `npm run typecheck && npm run lint && npm test`; thêm `npx expo export --platform android --platform ios` khi đổi package, `app.json`, `metro.config.js` |
| Kotlin, config `expo-camera` | build lại `npx expo run:android` trên emulator `pixel` (Expo Go bị crash) |

Kèm: Playwright chạy một worker, các test phụ thuộc nhau nên chạy cả bộ; ảnh theme nằm ở `test-results/themes/`. Skill này cũng là chỗ `run` tìm cách mở app.

### S2. Skill `core-endpoint`: `.claude/skills/core-endpoint/SKILL.md`

Công thức thêm hoặc đổi một endpoint, theo thứ tự:
1. Handler trong file của miền đó (`handlers.ts`, `funds.ts`, ...); body và query qua `parse()`; từ chối bằng `fail(status, t('key'))`.
2. Câu chữ vào `core/src/lib/i18n.ts`, đủ vi và en.
3. Một dòng trong `ROUTES`, đánh `write` nếu ghi dữ liệu, `unchecked` nếu không chuyển tiền.
4. Kiểu trả về trong `frontend/src/api/types.ts` (mobile tự nhận qua `export type *`).
5. Hook trong `frontend/src/api/hooks.ts` và `mobile/src/api/hooks.ts`.
6. Test trong file test mới, **không** chèn vào `api.test.ts`.
7. Gọi S1.

Danh sách kiểm tra cuối: số tiền nguyên VND dưới `MAX_AMOUNT`; ngày là chuỗi qua `date.util.ts`; bỏ giao dịch đã xoá mềm; chuyển khoản không phải thu hay chi; quan hệ khi xoá viết trong handler; nếu đổi hình dạng dữ liệu thì sang S3.

### S3. Skill `data-shape-change`: `.claude/skills/data-shape-change/SKILL.md`

Chỗ dễ sai nhất và hỏng thì mất dữ liệu người dùng. Các bước:
1. `Data` trong `store.ts`, tăng `schema` (hiện là 6), thêm bước nâng cấp trong `load()` và cập nhật comment lịch sử schema.
2. Seed lần chạy đầu nếu cần.
3. `lib/backup-format.ts`: interface và `FIELDS`; tăng `BACKUP_VERSION`, thêm bước nâng cấp file cũ.
4. `backup.ts`: `exportBackup`, các plan và `apply`.
5. Excel (`excel.ts`) nếu trường đó hiện cho người dùng.
6. Test: mở một bản lưu schema cũ và một file sao lưu cũ, kiểm tra nâng cấp đúng; khôi phục file có trường lạ thì bị từ chối.
7. Gọi S1, chạy luôn `e2e/transfer.spec.ts`.

### S4. Skill `mobile-parity`: `.claude/skills/mobile-parity/SKILL.md`

Lịch sử commit cho thấy tính năng hay làm ở một app rồi đem sang app kia. Công thức:
- Kiểu: chỉ thêm ở `frontend/src/api/types.ts`.
- Chữ: dùng lại key trong `frontend/src/i18n/locales`; chữ riêng của phone vào `mobile.{en,vi}.ts` với tiền tố `m.`; câu có `<b>` qua `plain()`.
- Icon mới thêm vào `components/icons.ts`.
- Màu và bo góc từ `useTheme()` (`c`, `r`); hộp thoại là `<Sheet>`, xoá qua `useConfirm()`.
- Ba trạng thái: `QueryView`, `EmptyState`, `toast.error(errorMessage(error))`.
- `lib/money.ts` và `lib/date.ts` là bản sao: đổi một thì đổi cả hai.
- Test trên `core/` thật như `components/*.test.tsx` hiện có.

### S5. Skill `android-release`: `.claude/skills/android-release/SKILL.md`

Ít dùng nhưng sai là hỏng cập nhật: chạy `eas` trong `mobile/`; version code giữ trên EAS (0eddfdf); package `com.hieucoconut02.moneymanagement` không được đổi; keystore `mobile/*.jks` không commit, nhắc người dùng giữ bản sao ngoài máy. Đặt `disable-model-invocation: true` để chỉ chạy khi người dùng gọi `/android-release`.

### A1. Sub-agent `rules-reviewer`: `.claude/agents/rules-reviewer.md`

Agent duy nhất nên có. Khác `code-reader` ở chỗ nó không tra cứu thay, mà mang theo các quy tắc riêng mà review chung không biết.

- `tools: Read, Grep, Glob, Bash` (Bash chỉ cho `git diff`/`git log`), `model: sonnet`.
- Đầu vào: diff của nhánh so với `main`.
- Đọc `CLAUDE.md` của những phần bị đổi rồi tìm những vi phạm mà lint không bắt được:
  - UI tự tính tổng, phần trăm, trạng thái ngân sách thay vì lấy từ API.
  - Chữ hiện cho người dùng nằm trong component, hoặc ghép câu bằng cộng chuỗi.
  - Màu, shadow, `rounded-full` viết thẳng; code riêng cho một theme.
  - Thiếu một trong ba trạng thái; nút chỉ có icon mà không có `label`.
  - Quy tắc tiền: chuyển khoản bị tính là thu hay chi, đoán `via: 'OUTSIDE'`, ghi `null` thay vì `accountFor()`, lưu số liệu đáng ra phải tính lại khi đọc.
  - Đổi hình dạng dữ liệu mà không tăng `schema` hoặc `BACKUP_VERSION`.
  - Có thêm request mạng ngoài Fmarket, digiwealth (và KBS nếu fund insights đã gộp).
- Trả về: mỗi phát hiện một dòng `path:line`, quy tắc nào, vì sao. Không sửa file.

Dùng sau `ce-work`, trước `ce-commit-push-pr`.

## Bỏ qua

- Agent tra cứu code: `Explore` đã làm, vừa bỏ `code-reader` vì lý do đó.
- Hook nhắc cặp file locale: `tsc` và `i18n.test.tsx` đã bắt.
- Skill thêm theme: hiếm, `frontend/CLAUDE.md` đã ghi đủ các bước.
- Hook format code: repo không có Prettier, thêm vào là đổi cả repo.

## Thứ tự làm

Một nhánh `chore/claude-tooling`, mỗi bước một commit:
1. H1 (permission).
2. H3 (lint), sửa lỗi cũ nếu có.
3. H2 + test của nó.
4. H4, thử bằng cách cố ý để một lỗi type rồi dừng.
5. S1, S2, S3, S4, S5.
6. A1, thử trên diff của một PR cũ (vd. #30).
7. Một dòng trong `CLAUDE.md` gốc chỉ tới `.claude/` (skill và agent tự hiện, chỉ cần nói hook nào chặn gì).

## Dừng và hỏi nếu

- Luật lint mới làm đỏ nhiều file cũ: hỏi sửa luôn hay để `warn`.
- Hook Stop làm mỗi lượt chậm quá khoảng 30 giây: hỏi có bỏ `tsc -b` không.
