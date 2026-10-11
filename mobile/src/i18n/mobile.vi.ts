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
  data: {
    shareFailed: 'Đã tải tệp nhưng thiết bị này không chia sẻ được.',
    exportEverything: 'Xuất toàn bộ giao dịch.',
    pickFailed: 'Không mở được tệp',
  },
}

export default vi
