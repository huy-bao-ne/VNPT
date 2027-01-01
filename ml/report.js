// Viết kết quả so sánh thành một trang dễ đọc: ml/results/REPORT.md. Không có câu nào của bộ kiểm tra.
const pct = (x) => (x === null || x === undefined ? '—' : (x * 100).toFixed(1) + '%')
const ms = (x) => (x === undefined ? '—' : x.toFixed(x < 1 ? 2 : 1) + ' ms')
const table = (head, rows) =>
  [head, head.map((_, i) => (i ? '---:' : '---')), ...rows]
    .map((r) => `| ${r.join(' | ')} |`)
    .join('\n')

export function markdown(report) {
  const { labels, sets, results } = report
  const out = [
    '# So sánh bộ luật và các mô hình phân loại ý định',
    `Tạo bằng \`npm run ml:compare\`, ngày ${new Date(report.at).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}.`,
  ]
  for (const [set, name] of Object.entries(sets)) {
    const total = results[0].sets[set].total
    out.push(
      `## ${name} (${total} câu)`,
      table(
        [
          'Mô hình',
          'Accuracy',
          'Macro F1',
          'Sót câu khẩn',
          'Báo khẩn nhầm',
          'Nhầm có/không',
          'Bắc',
          'Trung',
          'Nam',
        ],
        results.map((m) => {
          const s = m.sets[set]
          return [
            m.name,
            pct(s.accuracy),
            pct(s.macroF1),
            `${s.missedUrgent.count}/${s.missedUrgent.of}`,
            `${s.falseUrgent.count}/${s.falseUrgent.of}`,
            s.flips,
            ...['north', 'central', 'south'].map((r) => pct(s.region[r])),
          ]
        }),
      ),
      'Khi đi qua bộ quyết định. Câu chưa hiểu hoặc chưa chắc thì trợ lý hỏi lại:',
      table(
        [
          'Cách dùng',
          'Đúng',
          'Hỏi lại',
          'Hiểu sai',
          'Bỏ qua câu khẩn',
          'Báo khẩn nhầm',
          'Nhầm có/không',
        ],
        results.map((m) => {
          const t = m.together[set]
          return [
            m.limits ? 'Luật + ' + m.name : m.name,
            ...[t.right, t.asked, t.wrong].map((n) => pct(n / t.total)),
            t.missedUrgent,
            t.falseAlert,
            t.flips,
          ]
        }),
      ),
    )
  }
  out.push(
    '## Thời gian suy luận trên CPU, mỗi câu',
    table(
      [
        'Mô hình',
        'Trung vị',
        'P95',
        'Trung vị, bản int8',
        'P95, bản int8',
        'Cấu hình được chọn trên tập dò',
      ],
      results.map(({ name, latency: l, note, limits }) => [
        name,
        ms(l.p50),
        ms(l.p95),
        ms(l.p50_int8),
        ms(l.p95_int8),
        [note, limits && `ngưỡng chắc chắn ${limits.sure}, ngưỡng khẩn ${limits.urgent}`]
          .filter(Boolean)
          .join(', ') || '—',
      ]),
    ),
  )
  for (const set of ['intent', 'field_stt'])
    for (const m of results) {
      const s = m.sets[set]
      const seen = labels.filter((k) => s.byLabel[k].count)
      const got = [...labels, 'unclear']
      out.push(
        `## ${m.name}: ${sets[set]}`,
        table(
          ['Nhãn', 'Số câu', 'Precision', 'Recall', 'F1'],
          seen.map((k) => {
            const b = s.byLabel[k]
            return [k, b.count, pct(b.precision), pct(b.recall), pct(b.f1)]
          }),
        ),
        'Confusion Matrix. Hàng là nhãn đúng, cột là nhãn máy chọn, `unclear` là nghe chưa rõ nên hỏi lại:',
        table(
          ['', ...got],
          seen.map((k) => [k, ...got.map((g) => s.matrix[k][g] || '·')]),
        ),
      )
    }
  return out.join('\n\n') + '\n'
}
