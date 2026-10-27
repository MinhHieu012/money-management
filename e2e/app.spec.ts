import { expect, test } from './fixtures'
import { addTransaction, api, blockStorage, unblockStorage } from './helpers'

// The flows a first-time user goes through, in order, starting from the data of a first start.
// Flow tests run at the default desktop size; the responsive tests at the end resize the page.

const consoleErrors: string[] = []

test.beforeEach(({ page }) => {
  page.on('console', (message) => {
    // One test blocks the storage on purpose, and the app reports that on the console.
    const expected = /\[local-api\]/.test(message.text())
    if (message.type() === 'error' && !expected) consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => consoleErrors.push(error.message))
})

test.afterAll(() => {
  expect(consoleErrors, 'no errors in the browser console').toEqual([])
})

test('a new user sees guidance instead of an empty screen', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Bắt đầu trong 3 bước' })).toBeVisible()
  await expect(page.getByText('Xong 0/3')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Thu nhập' })).toContainText('+ 0đ')
  await expect(page.getByText('Chưa đặt ngân sách')).toBeVisible()
})

test('the transaction form explains what is missing', async ({ page }) => {
  await page.goto('/transactions')
  await page.getByRole('button', { name: 'Thêm giao dịch', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Thêm giao dịch' })
  await dialog.getByRole('button', { name: 'Lưu giao dịch' }).click()
  await expect(dialog.getByText('Nhập số tiền')).toBeVisible()
  await expect(dialog.getByText('Chọn một danh mục')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Chưa có giao dịch nào')).toBeVisible()
})

test('create, search, edit, delete and restore an expense', async ({ page }) => {
  await page.goto('/transactions')
  await addTransaction(page, { amount: '50000', category: 'Ăn uống', note: 'Ăn trưa' })

  const list = page.getByRole('main')
  const row = list.getByRole('listitem').filter({ hasText: 'Ăn trưa' })
  await expect(row).toContainText('− 50.000đ')
  // The day's heading carries what it added up to.
  await expect(list.getByRole('heading', { name: /^Hôm nay.* · − 50\.000đ$/ })).toBeVisible()

  // Search ignores diacritics and reports when nothing matches.
  const search = page.getByRole('searchbox')
  await search.fill('an trua')
  await expect(list.getByText('Ăn trưa')).toBeVisible()
  await search.fill('không có gì')
  await expect(page.getByText('Không có giao dịch phù hợp')).toBeVisible()
  await page.getByRole('button', { name: 'Xóa bộ lọc' }).first().click()

  // Details, then edit.
  await page.getByRole('button', { name: 'Xem chi tiết: Ăn trưa' }).click()
  const detail = page.getByRole('dialog', { name: 'Chi tiết giao dịch' })
  await expect(detail).toContainText('Tiền mặt')
  await detail.getByRole('button', { name: 'Sửa' }).click()
  const edit = page.getByRole('dialog', { name: 'Sửa giao dịch' })
  await expect(edit.getByLabel('Số tiền')).toHaveValue('50.000')
  await edit.getByLabel('Số tiền').fill('75000')
  await edit.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(row).toContainText('− 75.000đ')

  // Delete goes at once and can be undone.
  await page.getByRole('button', { name: 'Xóa: Ăn trưa' }).click()
  await expect(page.getByText('Chưa có giao dịch nào')).toBeVisible()
  await page.getByRole('button', { name: 'Hoàn tác' }).click()
  await expect(row).toContainText('− 75.000đ')

  await page.getByRole('button', { name: 'Xóa: Ăn trưa' }).click()
  await expect(page.getByText('Chưa có giao dịch nào')).toBeVisible()
})

test('income and expenses update the dashboard', async ({ page }) => {
  await page.goto('/')
  await addTransaction(page, { type: 'Khoản thu', amount: '15000000', category: 'Lương', note: 'Lương tháng này' })
  await expect(page.getByRole('region', { name: 'Thu nhập' })).toContainText('+ 15.000.000đ')
  await expect(page.getByRole('region', { name: 'Chênh lệch tháng' })).toContainText('15.000.000đ')

  await addTransaction(page, { amount: '8500000', category: 'Nhà ở', note: 'Tiền nhà' })
  await expect(page.getByRole('region', { name: 'Chi tiêu' })).toContainText('− 8.500.000đ')
  await expect(page.getByRole('region', { name: 'Chênh lệch tháng' })).toContainText('6.500.000đ')
  await expect(page.getByText('Chi nhiều nhất:')).toContainText('Nhà ở')
  await expect(page.getByText('Chi nhiều nhất:')).toContainText('100%')
  await expect(page.getByText('Xong 1/3')).toBeVisible()

  // Recent transactions link through to the full history.
  await expect(page.getByText('Lương tháng này')).toBeVisible()
  await page.getByRole('link', { name: 'Xem tất cả' }).click()
  await expect(page).toHaveURL(/\/transactions$/)
  await expect(page.getByText('2 giao dịch')).toBeVisible()
})

test('a budget warns as spending approaches and passes it', async ({ page }) => {
  await page.goto('/budgets')
  await page.getByRole('button', { name: 'Thêm ngân sách' }).first().click()
  const dialog = page.getByRole('dialog')
  const scope = dialog.getByLabel('Áp dụng cho')
  const shopping = await scope.locator('option', { hasText: 'Mua sắm' }).getAttribute('value')
  await scope.selectOption(shopping)
  await dialog.getByLabel('Ngân sách').fill('1500000')
  await dialog.getByRole('button', { name: 'Tạo ngân sách' }).click()

  const budget = page.getByRole('listitem').filter({ hasText: 'Mua sắm' })
  await expect(budget).toContainText('0 / 1.500.000đ')
  await expect(budget).toContainText('Còn lại 1.500.000đ')

  await addTransaction(page, { amount: '1200000', category: 'Mua sắm', note: 'Quần áo' })
  await expect(budget).toContainText('1.200.000 / 1.500.000đ')
  await expect(budget).toContainText('Đã dùng 80%')

  await addTransaction(page, { amount: '400000', category: 'Mua sắm', note: 'Giày' })
  await expect(budget).toContainText('106,7%')
  await expect(budget).toContainText('Vượt ngân sách 100.000đ')

  // The same warning reaches the notification bell and the dashboard.
  await page.getByRole('button', { name: /Thông báo, \d+ mục chưa xử lý/ }).click()
  await expect(page.getByText('Bạn đã vượt ngân sách Mua sắm 100.000đ.')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Tổng quan' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Vượt ngân sách 100.000đ' })).toBeVisible()
})

test('a category in use is archived rather than deleted', async ({ page }) => {
  await page.goto('/categories')
  await page.getByRole('button', { name: 'Thêm danh mục' }).click()
  const form = page.getByRole('dialog', { name: 'Thêm danh mục chi tiêu' })
  await form.getByLabel('Tên danh mục').fill('Cà phê')
  await form.locator('label').filter({ has: page.getByRole('radio', { name: 'Biểu tượng coffee' }) }).click()
  await form.getByRole('button', { name: 'Tạo danh mục' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Cà phê' })).toBeVisible()

  // An unused category goes away after confirmation.
  await page.getByRole('button', { name: 'Xóa danh mục Cà phê' }).click()
  await page.getByRole('dialog', { name: 'Xóa danh mục?' }).getByRole('button', { name: 'Xóa' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Cà phê' })).toBeHidden()

  // One with transactions offers to archive or move them.
  await page.getByRole('button', { name: 'Xóa danh mục Nhà ở' }).click()
  await page.getByRole('dialog', { name: 'Xóa danh mục?' }).getByRole('button', { name: 'Xóa' }).click()
  const inUse = page.getByRole('dialog', { name: 'Danh mục đang được sử dụng' })
  await expect(inUse).toContainText('đang có 1 giao dịch')
  await inUse.getByRole('button', { name: 'Lưu trữ' }).click()
  await expect(page.getByRole('heading', { name: 'Đã lưu trữ' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Khôi phục' })).toBeVisible()

  // Its transaction is still in the history.
  await page.getByRole('link', { name: 'Giao dịch' }).click()
  await expect(page.getByText('Tiền nhà')).toBeVisible()
})

test('statistics, reminders and settings render with data', async ({ page }) => {
  await page.goto('/statistics')
  await expect(page.getByRole('heading', { name: 'Danh mục chi nhiều nhất' })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Nhà ở' })).toContainText('84,2%')
  await page.locator('label', { hasText: '1 năm' }).click()
  await expect(page.getByRole('heading', { name: 'Chi tiêu theo tháng' })).toBeVisible()

  await page.goto('/reminders')
  await expect(page.getByText('Nhắc bạn nhập chi tiêu hôm nay', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Thêm nhắc nhở' }).click()
  const form = page.getByRole('dialog', { name: 'Thêm nhắc nhở' })
  await form.getByLabel('Nội dung').fill('Internet')
  await form.getByLabel('Số tiền').fill('500000')
  await form.getByLabel('Ngày hằng tháng').fill('10')
  await form.getByRole('button', { name: 'Tạo nhắc nhở' }).click()
  await expect(page.getByText('500.000đ · ngày 10 hằng tháng')).toBeVisible()

  await page.goto('/settings')
  await page.locator('label', { hasText: '90%' }).click()
  await expect(page.getByText('Đã lưu ngưỡng cảnh báo')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /90%/ })).toBeChecked()
})

test('a savings goal says what to save each month and follows its contributions', async ({ page }) => {
  await page.goto('/')
  const balance = await page.getByRole('region', { name: 'Chênh lệch tháng' }).innerText()

  await page.goto('/goals')
  await expect(page.getByText('Chưa có mục tiêu tiết kiệm')).toBeVisible()

  // The form says what is missing.
  await page.getByRole('button', { name: 'Thêm mục tiêu' }).first().click()
  const form = page.getByRole('dialog', { name: 'Thêm mục tiêu' })
  await form.getByRole('button', { name: 'Tạo mục tiêu' }).click()
  await expect(form.getByText('Nhập tên mục tiêu')).toBeVisible()
  await expect(form.getByText('Nhập số tiền cần đạt')).toBeVisible()
  await expect(form.getByText('Chọn thời hạn')).toBeVisible()

  // Six calendar months are left, this one included: 12 million is 2 million a month.
  const now = new Date()
  const due = new Date(now.getFullYear(), now.getMonth() + 5, 1)
  const deadline = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-01`
  await form.getByLabel('Tên mục tiêu').fill('Quỹ dự phòng')
  await form.getByLabel('Số tiền cần đạt').fill('12000000')
  await form.getByLabel('Thời hạn').fill(deadline)
  await form.getByRole('button', { name: 'Tạo mục tiêu' }).click()
  const card = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Quỹ dự phòng' })
  await expect(card).toContainText('0 / 12.000.000đ')
  await expect(card).toContainText('Còn thiếu 12.000.000đ')
  await expect(card).toContainText('Cần tiết kiệm 2.000.000đ mỗi tháng trong 6 tháng tới')

  // Two goals cannot share a name; the form stays open with what was typed.
  await page.getByRole('button', { name: 'Thêm mục tiêu' }).click()
  await form.getByLabel('Tên mục tiêu').fill('Quỹ dự phòng')
  await form.getByLabel('Số tiền cần đạt').fill('1000')
  await form.getByLabel('Thời hạn').fill(deadline)
  await form.getByRole('button', { name: 'Tạo mục tiêu' }).click()
  await expect(page.getByText('Đã có mục tiêu với tên này')).toBeVisible()
  await expect(form.getByLabel('Tên mục tiêu')).toHaveValue('Quỹ dự phòng')
  await page.keyboard.press('Escape')

  // A contribution moves the progress; changing and deleting it moves it back.
  await card.getByRole('button', { name: /Chi tiết và đóng góp/ }).click()
  const detail = page.getByRole('dialog', { name: 'Quỹ dự phòng' })
  await expect(detail.getByText('Chưa có lần đóng góp nào.')).toBeVisible()
  await detail.getByLabel('Số tiền').fill('3000000')
  await detail.getByLabel('Ghi chú').fill('Lương tháng này')
  await detail.getByRole('button', { name: 'Thêm đóng góp' }).click()
  await expect(detail).toContainText('Còn thiếu 9.000.000đ')
  await expect(detail).toContainText('Cần tiết kiệm 1.500.000đ mỗi tháng')
  await expect(detail.getByRole('listitem')).toContainText('Lương tháng này')

  await detail.getByRole('button', { name: /^Sửa lần đóng góp 3\.000\.000đ/ }).click()
  await detail.getByLabel('Số tiền').fill('6000000')
  await detail.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(detail).toContainText('Còn thiếu 6.000.000đ')

  // Deleted while it is open in the form: the form goes back to adding.
  await detail.getByRole('button', { name: /^Sửa lần đóng góp 6\.000\.000đ/ }).click()
  await expect(detail.getByRole('button', { name: 'Lưu thay đổi' })).toBeVisible()
  await detail.getByRole('button', { name: /^Xóa lần đóng góp 6\.000\.000đ/ }).click()
  await page.getByRole('dialog', { name: 'Xóa lần đóng góp?' }).getByRole('button', { name: 'Xóa' }).click()
  await expect(detail.getByText('Chưa có lần đóng góp nào.')).toBeVisible()
  await expect(detail.getByRole('button', { name: 'Thêm đóng góp' })).toBeVisible()
  await expect(detail).toContainText('Còn thiếu 12.000.000đ')

  // Renaming the goal renames the open dialog.
  await detail.getByRole('button', { name: 'Sửa mục tiêu' }).click()
  const edit = page.getByRole('dialog', { name: 'Sửa mục tiêu' })
  await edit.getByLabel('Tên mục tiêu').fill('Quỹ dự phòng 6 tháng')
  await edit.getByRole('button', { name: 'Lưu thay đổi' }).click()
  const renamed = page.getByRole('dialog', { name: 'Quỹ dự phòng 6 tháng' })

  // Reaching the target completes the goal, and there is nothing left to save each month.
  await renamed.getByLabel('Số tiền').fill('12000000')
  await renamed.getByRole('button', { name: 'Thêm đóng góp' }).click()
  await expect(renamed).toContainText('Đã hoàn thành')
  await expect(renamed.getByText(/Cần tiết kiệm/)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(card).toContainText('100%')

  // Deleting a goal says how many contributions go with it.
  const spare = await api<{ id: number }>(page, '/goals', { method: 'POST', body: { name: 'Tạm', targetAmount: 1000, deadline } })
  await api(page, `/goals/${spare.id}/contributions`, { method: 'POST', body: { amount: 100, date: deadline } })
  await page.reload()
  const spareCard = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Tạm' })
  await spareCard.getByRole('button', { name: /Chi tiết và đóng góp/ }).click()
  await page.getByRole('dialog', { name: 'Tạm' }).getByRole('button', { name: 'Xóa mục tiêu' }).click()
  const confirm = page.getByRole('dialog', { name: 'Xóa mục tiêu?' })
  await expect(confirm).toContainText('1 lần đóng góp')
  await confirm.getByRole('button', { name: 'Xóa' }).click()
  await expect(page.getByText('Đã xóa mục tiêu')).toBeVisible()
  await expect(spareCard).toHaveCount(0)

  // Contributions are not transactions: the balance is what it was.
  await page.goto('/')
  await expect.poll(() => page.getByRole('region', { name: 'Chênh lệch tháng' }).innerText()).toBe(balance)
})

test('accounts hold the money: a default, a balance that cannot go below zero, a transfer and a goal', async ({ page }) => {
  const total = async () => (await api<{ balance: number }>(page, '/statistics/balance')).balance
  const money = (amount: number) => `${amount.toLocaleString('vi-VN')}đ`
  const card = (name: string) => page.getByRole('main').getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) })

  await page.goto('/accounts')
  await expect(page.getByText('Chưa có tài khoản')).toBeVisible()
  const before = await total()

  // The first account takes everything recorded so far, and is the default.
  await page.getByRole('button', { name: 'Thêm tài khoản' }).first().click()
  const form = page.getByRole('dialog', { name: 'Thêm tài khoản' })
  await expect(form.getByText('Đây là tài khoản đầu tiên')).toBeVisible()
  await form.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await expect(form.getByText('Nhập tên tài khoản')).toBeVisible()
  await form.getByLabel('Tên tài khoản').fill('Ngân hàng chính')
  await form.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await expect(card('Ngân hàng chính')).toContainText('Mặc định')
  await expect(card('Ngân hàng chính')).toContainText(money(before))
  expect(await total()).toBe(before)

  await page.getByRole('button', { name: 'Thêm tài khoản' }).click()
  await form.getByLabel('Tên tài khoản').fill('Ví')
  await form.getByLabel('Loại').selectOption({ label: 'Ví điện tử' })
  await form.getByLabel('Số dư ban đầu').fill('5000000')
  await form.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await expect(card('Ví')).toContainText('5.000.000đ')
  await expect(card('Ví')).not.toContainText('Mặc định')

  // A transaction chooses its account, and cannot take more than the account holds.
  await page.getByRole('button', { name: 'Thêm giao dịch', exact: true }).first().click()
  const transaction = page.getByRole('dialog', { name: 'Thêm giao dịch' })
  await expect(transaction.getByLabel('Tài khoản')).toHaveValue(/\d+/)
  await transaction.getByLabel('Số tiền').fill('6000000')
  await transaction.locator('label', { hasText: 'Ăn uống' }).click()
  await transaction.getByLabel('Tài khoản').selectOption({ label: 'Ví' })
  await transaction.getByText('Chi tiết', { exact: true }).click()
  await transaction.getByLabel('Ghi chú').fill('Tiệc cuối năm')
  await transaction.getByRole('button', { name: 'Lưu giao dịch' }).click()
  await expect(page.getByText('Số dư tài khoản "Ví" không đủ')).toBeVisible()
  await expect(transaction.getByLabel('Ghi chú')).toHaveValue('Tiệc cuối năm')
  await transaction.getByLabel('Số tiền').fill('100000')
  await transaction.getByRole('button', { name: 'Lưu giao dịch' }).click()
  await expect(transaction).toBeHidden()
  await expect(card('Ví')).toContainText('4.900.000đ')

  // The list shows the account of each transaction and narrows to one.
  await page.goto('/transactions')
  await expect(page.getByRole('main').getByText('Tiệc cuối năm')).toBeVisible()
  await page.getByRole('button', { name: /^Bộ lọc/ }).click()
  await page.getByRole('dialog', { name: 'Bộ lọc' }).getByLabel('Tài khoản').selectOption({ label: 'Ví' })
  await page.getByRole('button', { name: 'Xem kết quả' }).click()
  await expect(page).toHaveURL(/accountId=\d+/)
  await expect(page.getByRole('main').getByText('Tiệc cuối năm')).toBeVisible()
  await expect(page.getByRole('main').getByText('Tiền nhà')).toBeHidden()

  // A transfer moves money between two accounts and changes no total.
  await page.goto('/accounts')
  const afterSpending = await total()
  await page.getByRole('button', { name: 'Chuyển tiền' }).click()
  const transfer = page.getByRole('dialog', { name: 'Chuyển tiền' })
  // The options also show what each account holds, so they are chosen by id.
  const ids = Object.fromEntries((await api<{ id: number; name: string }[]>(page, '/accounts')).map((a) => [a.name, String(a.id)]))
  await transfer.getByLabel('Từ tài khoản').selectOption(ids['Ví'])
  await transfer.getByLabel('Đến tài khoản').selectOption(ids['Ví'])
  await transfer.getByRole('button', { name: 'Chuyển', exact: true }).click()
  await expect(transfer.getByText('Chọn hai tài khoản khác nhau')).toBeVisible()
  await transfer.getByLabel('Đến tài khoản').selectOption(ids['Ngân hàng chính'])
  await transfer.getByLabel('Số tiền').fill('9000000')
  await transfer.getByRole('button', { name: 'Chuyển', exact: true }).click()
  await expect(page.getByText('Số dư tài khoản "Ví" không đủ')).toBeVisible()
  await transfer.getByLabel('Số tiền').fill('1000000')
  await transfer.getByLabel('Ghi chú').fill('Gửi lại ngân hàng')
  await transfer.getByRole('button', { name: 'Chuyển', exact: true }).click()
  await expect(transfer).toBeHidden()
  await expect(card('Ví')).toContainText('3.900.000đ')
  await expect(page.getByRole('main').getByText('Gửi lại ngân hàng')).toBeVisible()
  expect(await total()).toBe(afterSpending)

  // A goal keeps its money in an account, and a contribution to it is a transfer from another one.
  await page.goto('/goals')
  await page.getByRole('button', { name: 'Thêm mục tiêu' }).click()
  const goal = page.getByRole('dialog', { name: 'Thêm mục tiêu' })
  await goal.getByLabel('Tên mục tiêu').fill('Du lịch Đà Lạt')
  await goal.getByLabel('Số tiền cần đạt').fill('5000000')
  await goal.getByLabel('Thời hạn').fill(`${new Date().getFullYear() + 1}-12-31`)
  await goal.getByRole('button', { name: 'Tạo mục tiêu' }).click()
  await expect(goal.getByText('Chọn tài khoản giữ tiền của mục tiêu')).toBeVisible()
  await goal.getByLabel('Tài khoản giữ tiền').selectOption({ label: 'Ngân hàng chính' })
  await goal.getByRole('button', { name: 'Tạo mục tiêu' }).click()
  const goalCard = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Du lịch Đà Lạt' })
  await expect(goalCard).toContainText('tiền ở Ngân hàng chính')
  await goalCard.getByRole('button', { name: /Chi tiết và đóng góp/ }).click()
  const detail = page.getByRole('dialog', { name: 'Du lịch Đà Lạt' })
  await expect(detail.getByLabel('Từ tài khoản')).toContainText('Ví')
  await detail.getByLabel('Số tiền').fill('2000000')
  await detail.getByRole('button', { name: 'Thêm đóng góp' }).click()
  await expect(detail).toContainText('Còn thiếu 3.000.000đ')
  await expect(detail.getByRole('listitem')).toContainText('từ Ví')
  await page.keyboard.press('Escape')

  await page.goto('/accounts')
  await expect(card('Ví')).toContainText('1.900.000đ')
  // That transfer belongs to the contribution: it is named after the goal and has no buttons of its own.
  const ofGoal = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Đóng góp cho Du lịch Đà Lạt' })
  await expect(ofGoal).toContainText('2.000.000đ')
  await expect(ofGoal.getByRole('button')).toHaveCount(0)
  expect(await total()).toBe(afterSpending)

  // Deleting an account gives what it held to the default one.
  await api(page, '/accounts', { method: 'POST', body: { name: 'Tạm', type: 'CASH', openingBalance: 50_000 } })
  await page.reload()
  const defaultBefore = (await api<{ name: string; balance: number }[]>(page, '/accounts')).find((a) => a.name === 'Ngân hàng chính')!.balance
  await page.getByRole('button', { name: 'Xóa tài khoản Ngân hàng chính' }).click()
  await expect(page.getByText('Hãy đặt một tài khoản khác làm mặc định trước khi xóa tài khoản này.')).toBeVisible()
  await page.getByRole('button', { name: 'Xóa tài khoản Tạm' }).click()
  const confirm = page.getByRole('dialog', { name: 'Xóa tài khoản?' })
  await expect(confirm).toContainText('sẽ chuyển sang "Ngân hàng chính"')
  await confirm.getByRole('button', { name: 'Xóa' }).click()
  await expect(card('Tạm')).toHaveCount(0)
  await expect(card('Ngân hàng chính')).toContainText(money(defaultBefore + 50_000))

  // The dashboard shows each account next to the total, and Settings points here for opening balances.
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Số dư theo tài khoản' })).toBeVisible()
  await page.goto('/settings')
  await expect(page.getByText('Số dư ban đầu giờ được đặt trên từng tài khoản.')).toBeVisible()

  // The suites that run after this one count on the month's totals as the earlier tests left them.
  const party = (await api<{ data: { id: number }[] }>(page, '/transactions', { params: { q: 'Tiệc cuối năm' } })).data[0]
  await api(page, `/transactions/${party.id}`, { method: 'DELETE' })
})

test('a fund in an investment account: a buy from an account, its NAV from Fmarket and the total assets', async ({ page }) => {
  // Fmarket is faked: VESAF is listed and its NAV today is 22,000.
  const today = new Date().toLocaleDateString('sv-SE')
  await page.route('https://api.fmarket.vn/**', (route) =>
    route.fulfill({
      json: { data: route.request().url().endsWith('/filter') ? { rows: [{ id: 23, code: 'VESAF', shortName: 'VESAF' }] } : [{ nav: 22_000, navDate: today }] },
    }),
  )
  // The portfolio source is faked too: VESAF's September report holds 20% ACB and 80% cash.
  await page.route('https://congcu.digiwealth.vn/**', (route) =>
    route.fulfill({
      json: route.request().url().endsWith('/manifest.json')
        ? { revision: 'e2e', base: '/data/snapshots/e2e/' }
        : [
            {
              id: 'VESAF_2026-09',
              data: {
                kyBaoCao: '2026-09',
                quyName: 'VESAF',
                danhSachCoPhieu: [JSON.stringify(['Cổ phiếu', 'ACB', 1, 1, 1, 20]), JSON.stringify(['Tiền và tương đương tiền', 'CASH', 1, 1, 1, 80])],
              },
            },
          ],
    }),
  )
  const total = async () => (await api<{ balance: number }>(page, '/statistics/balance')).balance
  const balances = async () => Object.fromEntries((await api<{ name: string; balance: number }[]>(page, '/accounts')).map((a) => [a.name, a.balance]))

  // Without an investment account the page says where to make one.
  await page.goto('/funds')
  await expect(page.getByRole('link', { name: 'Đến trang Tài khoản' })).toBeVisible()
  const mio = await api<{ id: number }>(page, '/accounts', { method: 'POST', body: { name: 'Mio', type: 'INVESTMENT' } })
  await api(page, '/funds', { method: 'POST', body: { code: 'VESAF', name: 'VinaCapital VESAF', accountId: mio.id } })
  const before = { total: await total(), accounts: await balances() }

  // Opening the page reads the NAV; a buy from Ví moves the money into Mio and spends nothing.
  await page.goto('/funds')
  await expect(page.getByText(/22\.000đ ngày/)).toBeVisible()
  await page.getByRole('button', { name: /Chi tiết và mua bán/ }).click()
  const detail = page.getByRole('dialog')
  const ids = Object.fromEntries((await api<{ id: number; name: string }[]>(page, '/accounts')).map((a) => [a.name, String(a.id)]))
  await detail.getByLabel('Số đơn vị').fill('50')
  await detail.getByLabel('Số tiền đã trả (gồm phí)').fill('1000000')
  await detail.getByLabel('Tiền lấy từ').selectOption(ids['Ví'])
  await detail.getByRole('button', { name: 'Lưu lần mua' }).click()
  await expect(detail.getByText(/Mua 50 đơn vị/)).toBeVisible()
  await expect(detail.getByText(/NAV khớp 20\.000đ/)).toBeVisible()
  await page.keyboard.press('Escape')

  expect(await balances()).toEqual({ ...before.accounts, Ví: before.accounts['Ví'] - 1_000_000, Mio: 1_000_000 })
  expect(await total()).toBe(before.total)
  const { totals } = await api<{ totals: { value: number; unrealized: number; totalAssets: number } }>(page, '/funds')
  expect(totals).toMatchObject({ value: 1_100_000, unrealized: 100_000, totalAssets: before.total + 100_000 })

  // The allocation weighs the report by what VESAF is worth: 20% of 1,100,000 is in ACB.
  const allocation = page.getByRole('region', { name: 'Phân bổ danh mục' })
  const acb = allocation.getByRole('row').filter({ hasText: 'ACB' })
  await expect(acb).toContainText('220.000đ')
  await expect(acb).toContainText('20%')
  await expect(allocation.getByText('Báo cáo tháng 9/2026')).toBeVisible()

  // The dashboard shows the total assets, and the transfer is named after the buy.
  await page.goto('/')
  await expect(page.getByText(`Tổng tài sản ${(before.total + 100_000).toLocaleString('vi-VN')}đ`)).toBeVisible()
  await page.goto('/accounts')
  const ofFund = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Mua VESAF' })
  await expect(ofFund).toContainText('1.000.000đ')
  await expect(ofFund.getByRole('button')).toHaveCount(0)
})

test('fund insights: the three tabs from the fund detail, at every size', async ({ page }) => {
  test.setTimeout(120_000)
  // The three sources are faked: two years of VESAF NAVs, two months of reports and the indexes.
  const day = (offset: number) => new Date(Date.now() - offset * 86_400_000).toLocaleDateString('sv-SE')
  const days = Array.from({ length: 730 }, (_, i) => i)
  await page.route('https://api.fmarket.vn/**', (route) => {
    const url = route.request().url()
    if (url.endsWith('/filter')) return route.fulfill({ json: { data: { rows: [{ id: 23, code: 'VESAF', shortName: 'VESAF' }] } } })
    const all = (route.request().postDataJSON() as { isAllData: number }).isAllData === 1
    const navs = (all ? days : [0]).map((i) => ({ nav: 22_000 - i * 5 + (i % 7) * 40, navDate: day(i) }))
    return route.fulfill({ json: { data: navs } })
  })
  const stock = (ticker: string, units: number, percent: number) => JSON.stringify(['Cổ phiếu', ticker, units, 1, units, percent])
  const report = (period: string, rows: string[]) => ({ id: `VESAF_${period}`, data: { kyBaoCao: period, quyName: 'VESAF', danhSachCoPhieu: rows } })
  await page.route('https://congcu.digiwealth.vn/**', (route) => {
    const url = route.request().url()
    if (url.endsWith('/manifest.json')) return route.fulfill({ json: { revision: 'e2e-insights', base: '/data/snapshots/e2e/' } })
    if (url.endsWith('/metadata.json')) return route.fulfill({ json: [{ id: 'loc_vua_tay', data: { danhSachCoPhieu: [JSON.stringify(['ACB', 'Ngân hàng TMCP Á Châu', 'Ngân hàng'])] } }] })
    return route.fulfill({
      json: [
        report('2026-08', [stock('ACB', 1000, 20), stock('FPT', 500, 10), JSON.stringify(['Tiền và tương đương tiền', 'CASH', 0, 0, 1, 70])]),
        report('2026-09', [stock('ACB', 1500, 25), stock('HPG', 300, 5), JSON.stringify(['Tiền và tương đương tiền', 'CASH', 0, 0, 1, 70])]),
      ],
    })
  })
  await page.route('https://kbbuddywts.kbsec.com.vn/**', (route) =>
    route.fulfill({ json: { symbol: 'VNINDEX', data_day: days.map((i) => ({ t: `${day(i)} 07:00`, c: String(1700 - i + (i % 5) * 3) })) } }),
  )

  await page.goto('/funds')
  await page.getByRole('button', { name: /Chi tiết và mua bán/ }).click()
  await page.getByRole('dialog').getByRole('link', { name: 'Phân tích quỹ' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Phân tích VESAF' })).toBeVisible()
  // The earlier test kept a portfolio copy checked today; refreshing asks the sources again (R24).
  await page.getByRole('button', { name: 'Làm mới' }).click()
  const buys = page.getByRole('heading', { name: 'Top 5 mua ròng' }).locator('xpath=ancestor::section[1]')
  await expect(buys.getByRole('row').nth(1)).toContainText('ACB')
  await expect(page.getByRole('radio', { name: '1Y' })).toBeChecked()

  const tabs = ['Tổng quan', 'Danh mục nắm giữ', 'Chỉ số nâng cao']
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1280, height: 800 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(viewport)
    for (const tab of tabs) {
      // The radio is visually hidden; its label is what gets tapped.
      await page.getByRole('radio', { name: tab }).locator('xpath=..').click()
      await page.waitForLoadState('networkidle')
      // A table wider than the card scrolls inside it; the page never does.
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, `${tab} at ${viewport.width}px`).toBeLessThanOrEqual(0)
      if (viewport.width < 768) {
        const small = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('main button, main a[href], main select, main input:not([type=checkbox], [type=radio])')]
            .filter((el) => el.offsetParent !== null && !el.closest('.sr-only'))
            .map((el) => ({ el, box: el.getBoundingClientRect() }))
            .filter(({ box }) => box.height < 40 || Math.max(box.width, box.height) < 44)
            .map(({ el, box }) => `${el.tagName} "${(el.textContent ?? '').trim().slice(0, 30)}" ${Math.round(box.width)}x${Math.round(box.height)}`),
        )
        expect(small, `touch targets on ${tab}`).toEqual([])
      }
    }
  }
})

test('the theme switches and is remembered', async ({ page }) => {
  await page.goto('/')
  const html = page.locator('html')
  const wasDark = await html.evaluate((el) => el.classList.contains('dark'))
  await page.getByRole('button', { name: /Chuyển sang giao diện/ }).click()
  await expect(html).toHaveClass(wasDark ? /^(?!.*dark)/ : /dark/)
  await page.reload()
  await expect(html).toHaveClass(wasDark ? /^(?!.*dark)/ : /dark/)
})

test('data that cannot be read shows an error with a retry, not a blank page', async ({ page }) => {
  await blockStorage(page)
  await page.goto('/transactions')
  await expect(page.getByText('Không tải được dữ liệu')).toBeVisible()
  await expect(page.getByText('Không đọc hoặc lưu được dữ liệu trên thiết bị này.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible()
  await unblockStorage(page)
  await page.getByRole('button', { name: 'Thử lại' }).click()
  await expect(page.getByText('Tiền nhà')).toBeVisible()
})

// ---- Responsive layout ------------------------------------------------------

const PAGES = ['/', '/transactions', '/statistics', '/budgets', '/accounts', '/goals', '/funds', '/categories', '/reminders', '/settings']
const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 1024, height: 1366 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]

test('no page scrolls sideways at any supported size', async ({ page }) => {
  test.setTimeout(240_000) // 7 sizes x 9 pages
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport)
    for (const path of PAGES) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForLoadState('networkidle')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, `${path} at ${viewport.width}x${viewport.height}`).toBeLessThanOrEqual(0)
    }
  }
})

test('each screen size gets its own navigation', async ({ page }) => {
  const sidebar = page.getByRole('complementary')
  const mainNav = page.getByRole('navigation', { name: 'Điều hướng chính' })

  // Desktop: full sidebar with group headings and the month balance.
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await expect(sidebar.getByText('Theo dõi')).toBeVisible()
  await expect(sidebar.getByText(/Chênh lệch tháng/)).toBeVisible()
  expect((await sidebar.boundingBox())?.width).toBe(240)

  // Tablet: the same links as a narrow rail; the content gets the room.
  await page.setViewportSize({ width: 768, height: 1024 })
  await expect(sidebar.getByText('Theo dõi')).toBeHidden()
  expect((await sidebar.boundingBox())?.width).toBe(96)
  await mainNav.getByRole('link', { name: 'Ngân sách' }).click()
  await expect(page).toHaveURL(/\/budgets$/)
  await expect(page.getByRole('button', { name: 'Thêm giao dịch', exact: true })).toBeVisible()

  // Phone: no sidebar; a bottom bar with a sheet for the less used pages.
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(sidebar).toBeHidden()
  const bar = await mainNav.boundingBox()
  expect(Math.round((bar?.y ?? 0) + (bar?.height ?? 0))).toBe(844)
  await mainNav.getByRole('link', { name: 'Giao dịch' }).click()
  await expect(page).toHaveURL(/\/transactions$/)
  await mainNav.getByRole('button', { name: 'Thêm', exact: true }).click()
  await page.getByRole('dialog', { name: 'Thêm' }).getByRole('link', { name: 'Danh mục' }).click()
  await expect(page).toHaveURL(/\/categories$/)
  await expect(page.getByRole('dialog')).toBeHidden()
})

test('phones get bottom sheets, a filter sheet and thumb-sized targets', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/transactions')

  // The add button floats above the bottom bar and opens the form as a sheet pinned to the bottom edge.
  await page.getByRole('button', { name: 'Thêm giao dịch', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Thêm giao dịch' })
  await expect(form.getByLabel('Số tiền')).toBeVisible()
  await expect(form.getByRole('button', { name: 'Lưu giao dịch' })).toBeInViewport()
  // Wait out the slide-in before measuring.
  await page.waitForTimeout(400)
  const sheet = await form.boundingBox()
  expect(sheet?.width).toBe(390)
  expect(Math.round((sheet?.y ?? 0) + (sheet?.height ?? 0))).toBe(844)
  await page.keyboard.press('Escape')

  // Filters live behind one button; what is applied shows as a chip that removes it.
  await expect(page.getByLabel('Từ ngày')).toHaveCount(0)
  await page.getByRole('button', { name: /^Bộ lọc/ }).click()
  const filters = page.getByRole('dialog', { name: 'Bộ lọc' })
  await filters.locator('label', { hasText: /^Thu$/ }).click()
  await filters.getByRole('button', { name: 'Xem kết quả' }).click()
  await expect(page.getByRole('button', { name: 'Bỏ lọc Khoản thu' })).toBeVisible()
  await expect(page.getByText('Lương tháng này')).toBeVisible()
  await expect(page.getByText('Tiền nhà')).toBeHidden()

  // Rows open a detail sheet that holds edit and delete; there are no small inline icons.
  await expect(page.getByRole('button', { name: /^Sửa:/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Xem chi tiết: Lương tháng này' }).click()
  const detail = page.getByRole('dialog', { name: 'Chi tiết giao dịch' })
  await expect(detail.getByRole('button', { name: 'Sửa' })).toBeInViewport()
  await page.keyboard.press('Escape')

  // Everything tappable is at least 40px tall and 44px in one direction.
  for (const path of PAGES) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    const small = await page.evaluate(() =>
      // Checkboxes and radios are tapped through their label, which is what gets measured elsewhere.
      [...document.querySelectorAll<HTMLElement>('button, a[href], select, input:not([type=checkbox], [type=radio])')]
        .filter((el) => el.offsetParent !== null && !el.closest('.sr-only') && !el.classList.contains('sr-only'))
        .map((el) => ({ el, box: el.getBoundingClientRect() }))
        .filter(({ box }) => box.height < 40 || Math.max(box.width, box.height) < 44)
        .map(({ el, box }) => {
          const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)
          return `${el.tagName} "${name}" ${Math.round(box.width)}x${Math.round(box.height)}`
        }),
    )
    expect(small, `touch targets on ${path}`).toEqual([])
  }
})
