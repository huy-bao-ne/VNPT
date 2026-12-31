// C4 Quản trị lâm sàng: Bộ câu hỏi bác sĩ đã duyệt (cho A1/A2), ngưỡng cảnh báo có phiên bản (cho S2/S3)
// và danh sách phân ca trực / đường dây khẩn theo địa bàn (cho S4/S5).

export const DEFAULT_PROTOCOLS = [
  {
    code: 'THA-v2.1',
    disease: 'Tăng huyết áp ngoại trú',
    version: '2.1',
    approvedBy: 'BS.CKII Trần Quốc Bảo',
    updatedAt: '2026-12-28',
    safeSys: [95, 155],
    alertSys: [90, 160],
    urgentSys: [80, 180],
    cusumH: 10,
    questions: [
      'Hôm nay bác đo huyết áp buổi sáng được khoảng bao nhiêu ạ?',
      'Bác có thấy nhức đầu vùng gáy, hoa mắt hay tức ngực không ạ?',
      'Vỉ thuốc huyết áp bác đang dùng còn đủ tới ngày tái khám không ạ?',
    ],
  },
  {
    code: 'STM-v1.4',
    disease: 'Suy tim mạn sau xuất viện',
    version: '1.4',
    approvedBy: 'TS.BS Nguyễn Hoàng Yến',
    updatedAt: '2026-12-28',
    safeSys: [95, 145],
    alertSys: [90, 155],
    urgentSys: [80, 175],
    cusumH: 10,
    questions: [
      'Chiều tối bác mang dép có thấy chật hay sưng cổ chân hơn hôm trước không ạ?',
      'Đêm qua bác nằm đầu thấp có dễ thở không, có phải kê cao gối thêm không ạ?',
      'Cân nặng mấy hôm nay của bác có tăng nhanh không ạ?',
    ],
  },
  {
    code: 'DTD-v1.8',
    disease: 'Đái tháo đường típ 2',
    version: '1.8',
    approvedBy: 'BS.CKI Lê Minh Trí',
    updatedAt: '2026-12-27',
    safeSys: [95, 150],
    alertSys: [90, 160],
    urgentSys: [80, 180],
    cusumH: 10,
    questions: [
      'Mấy hôm nay bác ăn uống có đều bữa không, có lúc nào vã mồ hôi hay bủn rủn tay chân không ạ?',
      'Thuốc viên hoặc bút tiêm của bác còn đủ đến lịch hẹn tuần tới không ạ?',
      'Bàn chân bác có vết trầy hay tê bì mới nào không ạ?',
    ],
  },
  {
    code: 'COPD-v1.2',
    disease: 'Bệnh phổi tắc nghẽn mạn tính (COPD)',
    version: '1.2',
    approvedBy: 'BS.CKI Phạm Thanh Tùng',
    updatedAt: '2026-12-27',
    safeSys: [95, 155],
    alertSys: [90, 160],
    urgentSys: [80, 180],
    cusumH: 10,
    questions: [
      'Hôm nay bác đi lại trong nhà có hụt hơi hơn ngày thường không ạ?',
      'Bác có ho khạc đờm đổi màu hay phải xịt thuốc cắt cơn nhiều lần hơn không ạ?',
      'Lọ thuốc xịt dự phòng hằng ngày của bác còn dùng được mấy ngày nữa ạ?',
    ],
  },
]

export const DEFAULT_ROSTER = {
  facilityName: 'Phòng khám Ngoại trú · BV Đa khoa Khu vực',
  voiceBrandname: 'BV_NGOAITRU',
  callerNumber: '028 3812 3210',
  emergencyNumber: '115',
  hospitalHotline: '1900 1855',
  primaryDoctor: 'BS. Nguyễn Minh Anh',
  backupDoctor: 'BS. Lê Hoàng Nam',
  healthStation: 'Trạm Y tế Phường / Xã nơi cư trú',
  urgentSlaSec: 90,
  backupEscalateSec: 45,
  audioRetentionDays: 30,
}
