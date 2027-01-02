// Bảng phân quyền API: bác sĩ (hồ sơ, ca và kiểm định), điều dưỡng (xem hồ sơ, hỗ trợ ca), quản trị
// viên (vận hành), người bệnh (cuộc gọi).
// Mỗi dòng ghi phương thức, đường dẫn và các quyền được chấp nhận, chỉ cần có một trong số đó.
// Xem hồ sơ: bác sĩ và điều dưỡng.
const READ = ['records:clinical', 'records:read']
const CALL = ['cases:write', 'patient:call']
const RULES = [
  ['POST', /^\/api\/knowledge$/, CALL],
  ['GET', /^\/metrics$/, ['system:read']],
  ['GET', /^\/api\/(status|services|quality|field|datasets|benchmark|vault)$/, ['system:read']],
  // Vết Agent là dữ liệu vận hành, không có lời nói. Bác sĩ xem lời thoại ở hồ sơ.
  ['GET', /^\/api\/agents(\/stream)?$/, ['system:read']],
  // Quản trị viên chỉ nhận số tổng hợp. Câu nói và việc gán nhãn dành cho bác sĩ.
  ['GET', /^\/api\/models$/, ['system:read', 'records:clinical']],
  ['POST', /^\/api\/models\/(export|[\w-]{36}\/(label|remove))$/, ['clinical:review']],
  ['POST', /^\/api\/services\/\w+\/test$/, ['system:manage']],
  ['POST', /^\/api\/agents\/sync$/, ['system:manage']],
  ['POST', /^\/api\/quality(\/[\w-]+\/remove)?$/, ['system:manage']],
  ['POST', /^\/api\/field(\/[\w-]{36}\/(start|finish|rate|withdraw))?$/, ['system:manage']],
  ['GET', /^\/api\/(vnpt|governance)$/, ['system:read', 'records:clinical']],
  ['GET', /^\/api\/(state|revision)$/, ['cases:read', 'system:read', 'patient:call']],
  ['GET', /^\/api\/(alerts|stream)$/, ['cases:read']],
  ['GET', /^\/api\/schedule$/, ['schedule:manage']],
  ['GET', /^\/api\/people\/\d+$/, READ],
  ['GET', /^\/api\/people\/\d+\/memory$/, READ],
  ['POST', /^\/api\/people$/, ['cases:write']],
  ['POST', /^\/api\/people\/\d+\/erase$/, ['clinical:review']],
  ['POST', /^\/api\/people\/\d+\/memory$/, ['records:clinical']],
  // Báo cáo cá nhân và danh sách ưu tiên có tên người bệnh. Chỉ bác sĩ được kiểm định.
  ['GET', /^\/api\/(briefing|people\/\d+\/reports\/\d+)$/, READ],
  ['POST', /^\/api\/people\/\d+\/report$/, ['records:clinical']],
  ['POST', /^\/api\/people\/\d+\/report\/review$/, ['clinical:review']],
  ['GET', /^\/api\/calls\/\d+$/, [...READ, 'patient:call']],
  ['GET', /^\/api\/cases\/\d+$/, ['cases:read', 'patient:call']],
  ['GET', /^\/api\/audio\/[^/]+$/, ['audio:decrypt']],
  ['POST', /^\/api\/audio\/[^/]+\/shred$/, ['system:manage']],
  ['*', /^\/api\/prescriptions\//, ['records:clinical']],
  ['POST', /^\/api\/(voice\/(stt|tts|filler)|telemetry\/voice)$/, CALL],
  ['POST', /^\/api\/calls(\/\d+\/(turn|end|no-answer|emergency-context|signal|hold))?$/, CALL],
  ['POST', /^\/api\/cases\/\d+\/(take|ack|note|dispatch-115)$/, ['cases:write']],
  ['POST', /^\/api\/risk-tasks\/\d+$/, ['cases:write']],
  // Đối chiếu thuốc: bác sĩ và điều dưỡng cùng xem, nhận việc và ghi kết quả xác minh.
  ['GET', /^\/api\/medication-checks(\/\d+)?$/, READ],
  ['POST', /^\/api\/medication-checks\/\d+$/, ['cases:write']],
  ['POST', /^\/api\/cases\/\d+\/close$/, ['clinical:review']],
  ['POST', /^\/api\/cases\/\d+\/ai-review$/, ['clinical:review']],
  ['POST', /^\/api\/vnpt\/(smartvoice|smartbot)\/test$/, ['system:manage', 'patient:call']],
  ['POST', /^\/api\/vnpt\/(ekyc\/verify|his\/pull)$/, ['system:manage']],
  ['POST', /^\/api\/vnpt\/(smartvoice\/summary|smartreader\/\w+)$/, ['records:clinical']],
  ['POST', /^\/api\/vnpt\/vncallbot\/\w+$/, ['schedule:manage']],
  ['POST', /^\/api\/governance$/, ['governance:write', 'system:manage']],
  ['POST', /^\/api\/operations\/boost-staff$/, ['system:manage']],
  ['POST', /^\/api\/wellness(\/review)?$/, ['records:clinical']],
  ['POST', /^\/api\/devices\/readings$/, ['device:ingest', 'cases:write']],
]

// Đường dẫn chưa khai báo chỉ dành cho bác sĩ, nên quên thêm dòng mới không mở quyền cho vai khác.
export function requiredScopes(method, url) {
  const rule = RULES.find(([m, path]) => (m === '*' || m === method) && path.test(url))
  return rule ? rule[2] : ['clinical:review']
}
