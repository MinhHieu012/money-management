// Tiếng Việt cho phần chỉ có trên ứng dụng di động. Cùng khóa với mobile.en.ts.

import type en from './mobile.en'

const vi: typeof en = {
  common: {
    save: 'Lưu',
    done: 'Xong',
    clear: 'Xóa',
    loading: 'Đang tải',
    loadingMore: 'Đang tải thêm',
  },
  nav: {
    home: 'Trang chủ',
    data: 'Quản lý dữ liệu',
    notifications: 'Thông báo',
  },
  form: {
    discardTitle: 'Bỏ thay đổi?',
    discardMessage: 'Những gì bạn vừa nhập chưa được lưu.',
    discard: 'Bỏ',
    keepEditing: 'Sửa tiếp',
    noCategories: 'Chưa có danh mục loại này. Hãy tạo trong Thêm > Danh mục.',
    pickDate: 'Chọn ngày',
    pickTime: 'Chọn giờ',
  },
  transactions: {
    filterType: 'Loại',
    grouped: 'Đang hiện {{count}} trên {{total}}',
  },
  statistics: {
    seriesExpense: 'Chỉ chi tiêu',
    seriesBoth: 'Thu và chi',
    tapHint: 'Chạm vào một cột để xem số tiền.',
    chartSummary: '{{count}} kỳ, cao nhất {{max}}',
    noData: 'Không có giao dịch trong khoảng này',
  },
  goals: {
    contributionEditTitle: 'Sửa đóng góp',
  },
  reminders: {
    deviceTitle: 'Thông báo trên thiết bị này',
    deviceDescription:
      'Nhắc nhở luôn hiện trong ứng dụng. Bật mục này để điện thoại cũng báo vào giờ nhắc, kể cả khi ứng dụng đã đóng.',
    deviceLimits:
      'Điện thoại tự đặt lịch theo các nhắc nhở tải về lần gần nhất: nhắc hằng ngày vẫn báo dù bạn đã ghi giao dịch, nhắc hằng tháng báo lúc 09:00 của ngày đến hạn. Thay đổi từ thiết bị khác chỉ áp dụng sau khi bạn mở ứng dụng ở đây.',
    deviceWhy: 'Ứng dụng chỉ xin quyền gửi thông báo để báo các nhắc nhở này.',
    deviceDenied: 'Thông báo của ứng dụng đang bị chặn. Hãy cho phép trong cài đặt hệ thống.',
    deviceUnsupported: 'Không dùng được thông báo thiết bị ở đây.',
    deviceOn: 'Đã bật thông báo thiết bị',
    deviceOff: 'Đã tắt thông báo thiết bị',
    openSystemSettings: 'Mở cài đặt hệ thống',
    dailyBody: 'Đừng quên ghi lại chi tiêu hôm nay.',
    recurringBody: 'Hôm nay đến hạn {{amount}}.',
  },
  settings: {
    dataDescription:
      'Đơn vị tiền tệ: {{currency}}. Dữ liệu chỉ lưu trên điện thoại này và không gửi đi đâu. Gỡ ứng dụng sẽ xóa dữ liệu, vì vậy hãy xuất bản sao lưu thường xuyên.',
    aboutTitle: 'Thông tin',
    version: 'Phiên bản {{version}}',
    themeNoteGlass: 'Trên điện thoại, Glass dùng nền đặc thay cho hiệu ứng mờ để dễ đọc và mượt hơn.',
  },
  bank: {
    title: 'Thông báo ngân hàng',
    description: 'Biến thông báo biến động số dư của các app ngân hàng thành giao dịch.',
    accessTitle: 'Quyền truy cập thông báo',
    accessOff:
      'Ứng dụng chỉ ghi lại được thông báo ngân hàng sau khi bạn cho phép nó đọc thông báo. Nó chỉ giữ thông báo của các app ngân hàng bạn bật bên dưới, và chỉ trên điện thoại này.',
    accessRestricted:
      'Nếu Android báo cài đặt bị hạn chế: mở Thông tin ứng dụng, chạm menu ở góc trên bên phải, chọn "Cho phép cài đặt bị hạn chế", rồi quay lại đây.',
    accessOn: 'Đã bật quyền truy cập thông báo.',
    sensitiveNote:
      'Android 15 trở lên che nội dung những thông báo nó cho là mã dùng một lần, trong đó có thể có cả thông báo biến động số dư ghi số tài khoản ngắn. Thông báo như vậy đến đây với nội dung bị ẩn. Để ứng dụng đọc được, hãy nối điện thoại với máy tính một lần và chạy:',
    sensitiveAfter: 'Sau đó tắt rồi bật lại quyền truy cập thông báo.',
    openAccess: 'Mở quyền truy cập thông báo',
    openAppInfo: 'Mở Thông tin ứng dụng',
    lastCaptured: 'Thông báo gần nhất được ghi: {{date}}',
    neverCaptured: 'Chưa ghi được thông báo nào.',
    onlyFromNow: 'Chỉ những thông báo đến sau khi bật mới được ghi. Không lấy lại được thông báo cũ.',
    banksTitle: 'App ngân hàng',
    banksHint: 'Chỉ thông báo của các app được bật ở đây mới được ghi.',
    rangeTitle: 'Thông báo đã nhận',
    from: 'Từ ngày',
    to: 'Đến ngày',
    empty: 'Không có thông báo ngân hàng trong khoảng này',
    selected: 'Đã chọn {{count}} trên {{total}}',
    selectRow: 'Chọn: {{title}}',
    editRow: 'Sửa: {{title}}',
    duplicate: 'Đã ghi rồi',
    noAmount: 'Chưa có số tiền',
    noCategory: 'Chưa có danh mục',
    assign: 'Gán danh mục hoặc phương thức',
    assignTitle: 'Áp dụng cho {{count}} dòng đã chọn',
    editTitle: 'Sửa bản nháp',
    original: 'Thông báo',
    chooseTypeFirst: 'Hãy chọn thu hay chi trước.',
    errorType: 'Hãy chọn thu hay chi',
    save: 'Lưu ({{count}})',
    saved: 'Đã lưu: {{count}}',
    discard: 'Bỏ',
    discardSelected: 'Bỏ ({{count}})',
    discardTitle: 'Bỏ {{count}} thông báo này?',
    discardMessage: 'Chúng rời khỏi danh sách hẳn. Không giao dịch nào được tạo cho chúng.',
  },
  data: {
    shareFailed: 'Đã tải tệp nhưng thiết bị này không chia sẻ được.',
    exportEverything: 'Xuất toàn bộ giao dịch.',
    pickFailed: 'Không mở được tệp',
  },
}

export default vi
