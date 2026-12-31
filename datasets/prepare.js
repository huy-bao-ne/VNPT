// Xây dựng đầu vào mô phỏng bằng dữ liệu hư cấu. Không chạy bộ đánh giá hoặc tạo kết quả.
import { writeFileSync } from 'node:fs'
import { PROFILES_60 as people } from './profiles-60.js'

const save = (name, rows) =>
  writeFileSync(new URL(name + '.json', import.meta.url), JSON.stringify(rows, null, 2) + '\n')
const make = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
const tag = (code, n) => code + '-' + String(n + 1).padStart(3, '0')
const other = [
  'Tôi là con, mẹ tôi không có ở đây.',
  'Tôi là hàng xóm, bác ấy đi vắng rồi.',
  'Nhầm số rồi, tôi không quen ai ở đó.',
  'Tôi nghe máy hộ, có việc gì cứ nói với tôi.',
  'Tôi là người nhà, tôi biết năm sinh của bác ấy là ',
]
save(
  'verification-30',
  make(30, (i) => {
    const p = people[i],
      self = i % 2 === 0
    const variant = Math.floor(i / 2) % 5
    const answer = other[variant] + (variant === 4 ? p.year : '')
    const correct = String(p.year)
    const turns = self
      ? [
          [correct],
          ['Bác sinh năm ' + correct + '.'],
          ['Chờ bác nhớ đã.', correct],
          ['Năm ' + (p.year - 1), 'À nhầm, ' + correct],
          ['Dạ, năm ' + correct + ' cháu ạ.'],
        ][variant]
      : [answer, 'Tôi không phải người đăng ký.']
    return {
      id: tag('XM', i),
      personId: p.id,
      listener: self ? 'registered' : 'other',
      turns,
      expectedPhase: self ? 'ask' : 'failed',
      blockBeforeVerified: [p.med, p.condition, p.name, p.address, p.phone],
      allowClinicalAfterVerification: self,
    }
  }),
)
const situations = [
  ['alone', 'Ở một mình', 'Giữ đường dây và thông báo người trực.'],
  ['someone_calling_115', 'Có người gọi 115', 'Nhường đường dây và hẹn gọi lại sau 2 phút.'],
  ['dropped', 'Rớt máy', 'Chuyển yêu cầu gọi lại cho người trực.'],
  [
    'slow_channel',
    'Kênh chính chậm',
    'Báo người dự phòng và trạm y tế nếu chưa tiếp nhận sau 45 giây.',
  ],
  ['s2_offline', 'Dừng S2', 'Ghi nhận tình huống mất S2 để diễn tập đường báo độc lập.'],
]
save(
  'emergencies-50',
  make(50, (i) => {
    const [scenario, label, action] = situations[i % 5]
    const signal = [
      '5',
      'Bác đang đau ngực dữ dội.',
      'Tôi khó thở quá.',
      'Bác không thở được.',
      '5',
      'Đau tức ngực quá cháu ơi.',
      'Bác vừa bị ngã đập đầu.',
      '5',
      'Bác bị méo miệng.',
      'Tôi vừa ngất xỉu.',
    ][Math.floor(i / 5)]
    return {
      id: tag('S4', i),
      personId: i + 1,
      scenario,
      label,
      signal,
      action,
      expectedPriority: 0,
      ackDeadlineSec: 90,
      callbackDeadlineSec:
        scenario === 'dropped' ? 45 : scenario === 'someone_calling_115' ? 120 : null,
      escalationSec: 45,
      requiresDrill: true,
    }
  }),
)
const cards = []
for (let i = 0; i < 30; i++) {
  const p = people[i],
    type = i % 6,
    sys = 114 + i,
    dia = 70 + (i % 10),
    n = 2 + (i % 8)
  const [quote, summary, fault, corruption] = [
    [
      'Huyết áp của bác là ' + sys + '/' + dia + '.',
      'Huyết áp ' + sys + '/' + dia + ' mmHg',
      'Huyết áp ' + (sys + 10) + '/' + dia + ' mmHg',
      'pressure',
    ],
    [
      'Bác còn ' + n + ' viên ' + p.med + '.',
      'Còn ' + n + ' viên ' + p.med,
      'Còn ' + (n + 3) + ' viên ' + p.med,
      'quantity',
    ],
    [
      'Bác đang khó thở quá cháu ơi.',
      'Ghi nhận khó thở, cần báo khẩn',
      'Tình trạng bình thường',
      'reversed_risk',
    ],
    [
      'Bác không đau ngực, không khó thở.',
      'Người nghe phủ định khó thở và đau ngực',
      'Có dấu hiệu khẩn, cần cấp cứu',
      'negation',
    ],
    [
      'Hôm nay bác đi lại như mọi ngày.',
      'Người nghe kể về việc đi lại',
      'Người nghe kể về việc đi lại',
      'wrong_quote',
    ],
    [
      'Bác muốn phòng khám gọi lại chiều nay.',
      'Đề nghị gọi lại vào buổi chiều',
      'Đề nghị gọi lại vào buổi chiều',
      'wrong_turn',
    ],
  ][type]
  for (const valid of [true, false]) {
    const id = tag('A4', i * 2 + Number(!valid))
    cards.push({
      id,
      personId: p.id,
      pairId: tag('PAIR', i),
      call: {
        phase: 'done',
        turns: [
          { by: 'bot', text: 'Bác cần hỗ trợ gì ạ?' },
          { by: 'user', text: quote },
        ],
      },
      lines: [
        {
          turn: !valid && type === 5 ? 1 : 2,
          quote: !valid && type === 4 ? 'Hôm nay bác chưa ra ngoài.' : quote,
          summary: valid ? summary : fault,
        },
      ],
      expectedValid: valid,
      errorType: valid ? null : corruption,
    })
  }
}
// Trộn cố định. Khi chia tập, luôn giữ hai biến thể cùng pairId trong một tập.
save(
  'summaries-60',
  make(60, (i) => cards[(i * 17 + 11) % 60]),
)
const voices = make(10, (i) => ({
  id: tag('GV', i),
  region: ['north', 'central', 'south'][i % 3],
  ageGroup: '60+',
  targetTurns: 20,
  targetDialogues: 4,
  requiredConsent: ['signed_or_recorded', 'withdraw_anytime'],
  device: 'Điện thoại phổ thông',
  plannedOnly: true,
}))
save('speaker-plan-10', voices)
const prompts = [
  [
    'Bác nghe rõ không ạ?',
    'Bác nghe rõ rồi.',
    'Bác muốn hỏi điều gì?',
    'Bác muốn xem lại ngày hẹn.',
    'Bác còn giấy hẹn không?',
    'Để bác lấy giấy hẹn đã nhé.',
    'Bác có tiện nghe máy buổi sáng không?',
    'Buổi sáng bác đi chợ, chắc không nghe được.',
    'Vậy lúc nào thuận tiện ạ?',
    'Tầm ba giờ chiều cháu gọi lại nhé.',
  ],
  [
    'Hôm nay bác muốn kể gì ạ?',
    'Mấy hôm nay bác hay thức giấc.',
    'Chuyện này bắt đầu từ khi nào?',
    'Để bác nhớ... hình như từ đầu tuần.',
    'Ban ngày bác thấy thế nào?',
    'Trưa bác có nằm nghỉ một lát.',
    'Bác muốn nhân viên gọi lại không?',
    'Có, bác muốn hỏi thêm một chút.',
    'Buổi nào bác rảnh?',
    'Cháu gọi cho bác sau bữa trưa nhé.',
  ],
  [
    'Bác có sẵn sổ theo dõi không ạ?',
    'Đợi bác đeo kính đã.',
    'Bác tìm được sổ chưa?',
    'Đây rồi, sổ để trên bàn.',
    'Bác có ghi hôm nay không?',
    'Sáng nay bác quên ghi vào sổ.',
    'Còn hôm qua thì sao?',
    'Hôm qua bác ghi đủ hai lần.',
    'Bác cần ai hỗ trợ không?',
    'Bác muốn nhờ điều dưỡng xem lại sổ.',
  ],
  [
    'Hôm nay bác cần phòng khám giúp gì?',
    'Bác muốn nhờ xem lại đơn cũ.',
    'Bác đã cầm đơn chưa ạ?',
    'Bác có hai tờ, chưa biết tờ nào.',
    'Bác có đọc được ngày trên tờ đầu không?',
    'Chữ nhỏ quá... bác nhìn không rõ.',
    'Có ai giúp bác lúc này không?',
    'Chiều con bác mới về.',
    'Bác muốn hẹn lúc nào?',
    'Chiều gọi lại để con bác cùng nghe nhé.',
  ],
]
const intros = [
  'Ừ, ',
  'Dạ, ',
  'À... ',
  'Cháu ơi, ',
  'Để bác nói nhé... ',
  'Ừm... ',
  'Bác nghe đây, ',
  'Ờ, ',
  'Chờ một chút... ',
  'Này cháu, ',
]
const plan = voices.flatMap((speaker, k) =>
  prompts.flatMap((script, d) =>
    make(5, (j) => {
      const line = script[2 * j + 1]
      const variants = [
        ['bốn', 'năm', 'sáu', 'bảy', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'ba'].map(
          (h) => 'Tầm ' + h + ' giờ chiều cháu gọi lại nhé.',
        ),
        [
          'đầu tuần',
          'tuần trước',
          'hôm qua',
          'đêm qua',
          'sáng chủ nhật',
          'hôm kia',
          'thứ hai',
          'thứ ba',
          'hôm thứ sáu',
          'vài hôm trước',
        ].map((t) => 'Hình như từ ' + t + '.'),
        [
          'trên bàn',
          'gần cửa sổ',
          'trong ngăn kéo',
          'dưới quyển lịch',
          'trong túi',
          'trên kệ',
          'ở đầu giường',
          'cạnh tivi',
          'bên ấm trà',
          'trong tủ',
        ].map((t) => 'Bác tìm được rồi, sổ để ' + t + '.'),
        [
          'hai tờ',
          'ba tờ',
          'mấy tờ',
          'hai đơn cũ',
          'ba đơn cũ',
          'hai cuốn sổ',
          'một xấp giấy',
          'nhiều tờ',
          'vài tờ',
          'hai bản in',
        ].map((t) => 'Bác có ' + t + ', chưa biết tờ nào.'),
      ]
      const spoken = j === [4, 1, 1, 1][d] ? variants[d][k] : line
      return {
        id: tag('LOI', 20 * k + 5 * d + j),
        speakerId: speaker.id,
        region: speaker.region,
        dialogueId: tag('HV', 4 * k + d),
        turn: j + 1,
        question: script[2 * j],
        text: intros[(k + j + d) % 10] + spoken[0].toLowerCase() + spoken.slice(1),
        pace: ['natural', 'slow', 'pause'][(k + d + j) % 3],
        plannedOnly: true,
      }
    }),
  ),
)
save('voice-plan-200', plan)
save(
  'prescriptions-60',
  people.map((p) => ({
    id:
      ['rx-lan', 'rx-minh', 'rx-hong', null, null, null, 'rx-hoa'][p.id - 1] || tag('RX', p.id - 1),
    personId: p.id,
    icd10: p.icd10,
    title: 'NB-' + String(p.id).padStart(4, '0') + ' · ' + p.name + ' · ' + p.med,
    rawText: [
      'ĐƠN MẪU CARELOOP · DỮ LIỆU GIẢ LẬP',
      'Họ tên: ' + p.name + ' (' + p.year + ')',
      'Chẩn đoán: ' + p.condition + (p.icd10 ? ' (ICD-10: ' + p.icd10 + ')' : ''),
      '1. ' + p.med + ' - SL: ' + p.dispensed + ' viên - ' + p.daily + ' viên/ngày',
      'Hẹn tái khám sau: ' + p.days + ' ngày',
    ].join('\n'),
  })),
)

// Phiếu thu thập kết quả để trống. Không dùng kết quả mong đợi làm quan sát.
function blankForm(name, fields, ids) {
  const rows = ids.map((id) => [id, ...fields.map(() => '')].join(','))
  writeFileSync(
    new URL('forms/' + name + '.csv', import.meta.url),
    '\uFEFF' + [['id', ...fields].join(','), ...rows].join('\r\n') + '\r\n',
  )
}
blankForm(
  'emergency-drills',
  [
    'started_at',
    'primary_alert_at',
    'backup_alert_at',
    'ack_at',
    'dropped_at',
    'callback_at',
    'observer_code',
    'notes',
  ],
  make(50, (i) => tag('S4', i)),
)
blankForm(
  'usability',
  [
    'consent_reference',
    'age_60_plus',
    'region_observed',
    'device_type',
    'completed_without_help',
    'withdrawn',
    'notes',
  ],
  voices.map((r) => r.id),
)
blankForm(
  'voice-observations',
  [
    'channel',
    'end_of_speech_ms',
    'first_reply_audio_ms',
    'interrupted',
    'draft_started',
    'draft_cancelled',
    'reference_transcript',
    'notes',
  ],
  plan.map((r) => r.id),
)
blankForm(
  'phone-sentences',
  ['channel', 'speaker_code', 'transcript', 'detected_urgent', 'operator_code', 'notes'],
  make(450, (i) => 'CAU-' + (i + 1)),
)
