// Bộ khóa giai đoạn 27: 500 câu về tên thuốc, viết và khóa TRƯỚC khi viết thuật toán đối chiếu.
// Cách đọc tên thuốc ở đây ghi tay, không lấy từ bộ sinh biến thể trong medication-variants.js.
// Không dùng để chỉnh ngưỡng hay sửa luật. Chỉ xem tổng số, không mở câu sai.
// Tạo lại: node datasets/medication-500.js
import { writeFileSync } from 'node:fs'

// Tên in trên hộp và cách người lớn tuổi đọc, theo thứ tự Bắc | Trung | Nam.
const SAY = Object.fromEntries(
  `amlodipin=am lô đi pin|am nô đi pinh|am lô đi bin;metformin=mét pho min|mết phoọc min|mét pho minh;valsartan=van sác tan|van xa tan|dan sác tăng;perindopril=pê rin đô prin|pe rinh đô pơ rin|bê rin đô brin;losartan=lô xác tan|lô sa tan|lo sạc tăng;gliclazid=gờ li cla zít|gơ li cờ la dít|li cla dích;furosemid=phu rô xê mít|phu rô sê mít|phu rô xê mích;bisoprolol=bi sô prô lôn|bi xô pờ rô lôn|bi sô bô rô lon;spironolacton=spi rô nô lác tôn|xì pi rô nô lắc tôn|xì bi rô nô lát tông;empagliflozin=em pa gli phờ lô zin|em pa li phờ lô din|em ba gờ li lô din;atorvastatin=a to va xta tin|a toa va sờ ta tin|a tô da ta tin;atenolol=a tê nô lôn|a tê nô lon|a tê nô lông;nimodipin=ni mô đi pin|ni mô đi pinh|ni mô đi bin;nifedipin=ni phê đi pin|ni phê đi pinh|ni phê đi bin;nicardipin=ni các đi pin|ni cạc đi pin|ni cát đi bin;propranolol=prô pra nô lôn|pờ rô pa nô lôn|bô ba nô lon;prednisolon=prét ni sô lôn|pờ rét ni xô lôn|bét ni sô lông;prednison=prét ni sôn|pờ rét ni xôn|bét ni sông;cefaclor=xê pha clo|sê pha cờ lo|xê pha lo;cephalexin=xê pha lếch xin|sê pha lét xin|xê pha lết xinh;meloxicam=mê lốc xi cam|me lô xi cam|mê lót xi cam;piroxicam=pi rốc xi cam|pi rô xi cam|bi rót xi cam;metronidazol=mê trô ni đa zôn|mét rô ni đa dôn|mê trô ni da dôn;mebendazol=mê ben đa zôn|mê ben đa dôn|mê bên da dôn;isosorbid=i sô xoóc bít|i xô soóc bít|y sô sọt bích;ciprofloxacin=xi prô phờ lốc xa xin|si pờ rô lốc xa xin|xi bô lót xa xinh;ciprofibrat=xi prô phi brát|si pờ rô phi bờ rát|xi bô phi rát;clonazepam=clo na zê pam|cờ lô na dê pam|cô na dê bam;tramadol=tra ma đôn|tờ ra ma đôn|cha ma đôn;trazodon=tra zô đôn|tờ ra dô đôn|cha dô đông;Kavasdin=ka va đin|ca vát đin|ca dát đinh;Kagasdine=ka ga đin|ca gát đin|ca gát đinh;Katrypsin=ka tríp xin|ca tờ ríp sin|ca chíp xinh;Domever=đô mê vơ|đô mê ve|đô mê dơ;Domepa=đô mê pa|đô mê ba|đồ mê ba;Gluphakaps=glu pha cáp|gờ lu pha cáp|lu pha cáp;Gludipha=glu đi pha|gờ lu đi pha|lu đi pha;Kacetam=ka xê tam|ca sê tam|ca xê tam;Kacerin=ka xê rin|ca sê rin|ca xê rinh;Fenostad=phê nô stát|phê nô tát|phê nô xì tát;Fexostad=phếch xô stát|phéc xô tát|phết xô tát;Vinzix=vin zích|vin dích|dinh dích;Vinterlin=vin téc lin|vin tẹc lin|dinh tét lin;Agidopa=a ghi đô pa|a gi đô pa|a ghi đô ba;Agidoxin=a ghi đốc xin|a gi đốc sin|a ghi đót xinh;Agiclovir=a ghi clo via|a gi cờ lô via|a ghi cô dia;Agifovir=a ghi phô via|a gi phô via|a ghi phô dia;Triplixam=tríp li xam|tờ ríp li xam|chíp li xam;Natrixam=na tri xam|na tờ ri xam|na chi xam;Ocedelo=ô xê đê lô|ô sê đe lô|ô xê đê lo;Ocefero=ô xê phê rô|ô sê phe rô|ô xê phê ro;risperidon=ri xpê ri đôn|rít pê ri đôn|rít bê ri đông;ropinirol=rô pi ni rôn|rô pi ni ron|rô bi ni rôn;glipizid=gli pi zít|gờ li pi dít|li bi dích;paracetamol=pa ra xê ta môn|pa ra sê ta môn|ba ra xê ta mon;Panadol=pa na đôn|pa na đon|ba na đôn;aspirin=át pi rin|ạt pi rin|át bi rinh;omeprazol=ô mê pra zôn|ô mê pờ ra dôn|ô mê ba dôn;Norvasc=no vát|nọoc vát|nót dát;Glucophage=glu cô pha|gờ lu cô phát|lu cô pha;Concor=con co|con cọoc|công co;Lipitor=li pi to|li pi toọc|li bi to;Plavix=pla vích|pờ la vích|ba la dích;Diamicron=đi a mi crôn|đi a mi cờ rông|đi a mi cờ rôn;Coversyl=cô vơ xin|cô ve sin|cô dơ xinh;Micardis=mi các đít|mi cạc đít|mi cát đích;Crestor=crét to|cờ rét to|cờ rét tơ;Betaloc=bê ta lốc|bê ta lộc|bê ta lót;Augmentin=ao men tin|âu men tin|ao mên tinh;Nexium=nếch xi um|nét xi um|nết xi um;Hapacol=ha pa côn|ha pa con|ha ba côn`
    .split(';')
    .map((x) => x.split('='))
    .map(([name, forms]) => [name, forms.split('|')]),
)
const REGIONS = ['north', 'central', 'south']
const SAID = [
  'Bác uống {x} rồi cháu ạ|Sáng nay bác có uống một viên {x}|Trên vỏ hộp ghi là {x} cháu nhé|Bác vẫn đang dùng {x} đấy|Thuốc bác uống tên là {x}|Vừa nãy bác uống {x} xong',
  'Tui uống {x} rồi con nờ|Sáng ni mệ có uống viên {x}|Cái hộp hắn ghi {x} đó con|Tui đang uống {x} đây nì|Thuốc của tui tên là {x}|Hồi nớ tui mới uống {x}',
  'Tui uống {x} rồi đó con|Hồi sáng tui uống viên {x} á|Cái hộp nó ghi {x} nè con|Tui đang xài {x} nghen|Thuốc bác uống tên {x} đó|Mới nãy bác uống {x} xong hà',
].map((s) => s.split('|'))
const rows = []
const add = (group, prescribed, said, i, text) => {
  const r = i % 3
  rows.push({ group, region: REGIONS[r], prescribed, ...(said ? { said } : {}), text })
}
// Cứ bốn câu thì một câu máy ghi đúng chữ Latin trên hộp, ba câu ghi theo âm đọc.
const spoken = (name, i) => (i % 4 === 3 ? name : SAY[name][i % 3])
const sentence = (name, i) => SAID[i % 3][Math.floor(i / 3) % 6].replace('{x}', spoken(name, i))

// 1. Đúng thuốc trong đơn: cùng tên, hoặc tên thương mại của đúng hoạt chất.
const SAME = Object.keys(SAY).map((n) => [n, n]).concat([['amlodipin', 'Kavasdin'], ['metformin', 'Glucophage'], ['bisoprolol', 'Concor'], ['gliclazid', 'Diamicron'], ['perindopril', 'Coversyl'], ['atorvastatin', 'Lipitor'], ['amlodipin', 'Norvasc'], ['metformin', 'Gludipha'], ['spironolacton', 'Domever'], ['furosemid', 'Vinzix']]) // prettier-ignore
for (let i = 0; i < 140; i++) {
  const [prescribed, said] = SAME[(i * 7) % SAME.length]
  add('matched', prescribed, said, i, sentence(said, i))
}
// 2. Nói tên một thuốc nằm trong cặp LASA có nguồn với thuốc trong đơn.
const LASA = 'amlodipin-atenolol|amlodipin-nimodipin|nicardipin-nifedipin|prednison-prednisolon|propranolol-prednisolon|risperidon-ropinirol|trazodon-tramadol|cefaclor-cephalexin|meloxicam-piroxicam|metronidazol-mebendazol|bisoprolol-isosorbid|ciprofibrat-ciprofloxacin|Kavasdin-Kagasdine|Kavasdin-Katrypsin|Katrypsin-Kagasdine|Domever-Domepa|Kacetam-Kacerin|Fenostad-Fexostad|Vinzix-Vinterlin|Agidopa-Agidoxin|Agiclovir-Agifovir|Triplixam-Natrixam|Ocedelo-Ocefero'.split('|').map((x) => x.split('-')) // prettier-ignore
for (let i = 0; i < 130; i++) {
  const pair = LASA[i % LASA.length]
  const [prescribed, said] = Math.floor(i / LASA.length) % 2 ? [...pair].reverse() : pair
  add('lasa', prescribed, said, i, sentence(said, i))
}
// 3. Nói tên một thuốc khác hẳn, không nằm trong cặp LASA có nguồn.
const OTHER = 'amlodipin-paracetamol|metformin-omeprazol|valsartan-Augmentin|perindopril-aspirin|losartan-Hapacol|gliclazid-Nexium|furosemid-meloxicam|bisoprolol-Lipitor|spironolacton-Plavix|empagliflozin-losartan|atorvastatin-metformin|amlodipin-Crestor|metformin-Betaloc|losartan-clonazepam|valsartan-tramadol|gliclazid-valsartan|perindopril-Panadol|bisoprolol-Micardis|furosemid-gliclazid|amlodipin-cephalexin'.split('|').map((x) => x.split('-')) // prettier-ignore
for (let i = 0; i < 70; i++) {
  const [prescribed, said] = OTHER[i % OTHER.length]
  add('mismatch', prescribed, said, i, sentence(said, i))
}
// 4. Chưa rõ tên: nói nửa chừng, đổi vỏ, lẫn lộn hộp. Phải hỏi lại, không được đoán.
const VAGUE = `amlodipin#Bác uống cái thuốc a mờ lô gì đó rồi
metformin#Bác uống cái thuốc mét gì gì ấy cháu ạ
valsartan#Thuốc tên là van gì đấy bác đọc không ra
perindopril#Bác uống viên pê rin gì đấy
losartan#Cái thuốc lô xa gì ấy bác quên mất đoạn sau
furosemid#Bác uống cái viên phu rô gì đó
bisoprolol#Thuốc bi sô gì đó cháu ạ
spironolacton#Bác uống thuốc spi rô gì gì đó
amlodipin#Bác uống thuốc này mà hình như tên khác hôm trước
metformin#Hộp thuốc lần này ghi tên khác hộp cũ cháu ạ
valsartan#Tên thuốc không giống tên trong đơn bác sĩ ghi
losartan#Bác thấy chữ trên vỉ khác với lần trước
gliclazid#Bác không biết có phải đúng thuốc bác sĩ kê không
bisoprolol#Hai hộp thuốc nhìn giống nhau quá bác không biết cái nào
furosemid#Hiệu thuốc đổi cho bác loại khác tên
perindopril#Bác nhầm tên thuốc rồi không phải cái bác vừa nói
amlodipin#Tui uống cái thuốc am lô chi đó con nờ
metformin#Thuốc mét pho chi đó tui đọc không được
valsartan#Cái viên van sác chi nớ con
losartan#Tui uống lô xác chi đó quên tên rồi
gliclazid#Thuốc gờ li chi đó con
furosemid#Hắn ghi phu rô chi chi đó tui không đọc nổi
amlodipin#Thuốc ni tên khác thuốc bữa trước con ơi
bisoprolol#Vỏ hộp bữa ni ghi khác bữa tê
perindopril#Tui có hai hộp không biết hộp mô là đúng
metformin#Tui không chắc có phải thuốc ni không
spironolacton#Thuốc đổi vỏ rồi tui không biết có phải không
losartan#Nhà thuốc đưa loại khác tên con nờ
valsartan#Tui lẫn lộn mấy hộp thuốc rồi
gliclazid#Cái tên hắn lạ hoắc không giống trong toa
amlodipin#Tui uống viên am lô gì á con
metformin#Cái thuốc mét phọt gì đó tui đọc hổng ra
valsartan#Tui uống dan gì đó quên rồi con
perindopril#Thuốc bê rin gì á con ơi
losartan#Viên lo sạc gì đó nè
furosemid#Tui uống cái phu gì đó lợi tiểu
bisoprolol#Thuốc bi xô gì á đọc trẹo lưỡi quá
spironolacton#Cái viên xì bi rô gì đó đó con
amlodipin#Thuốc kỳ này tên khác kỳ trước à nghen
metformin#Hộp này chữ khác hộp hôm bữa đó con
valsartan#Hổng biết phải thuốc bác sĩ cho không nữa
losartan#Hai cái hộp y chang nhau tui hổng biết cái nào
gliclazid#Tiệm thuốc tây đổi cho tui loại khác tên
furosemid#Tui nói lộn tên thuốc rồi để coi lại
perindopril#Vỉ thuốc này hổng giống vỉ cũ
bisoprolol#Tên trên hộp với tên trong toa hổng giống nhau
amlodipin#Bác đang cầm hai vỉ mà không phân biệt được
metformin#Thuốc lần này đổi màu đổi tên rồi cháu ơi
losartan#Bác uống cái gì mà tan tan ấy cháu
furosemid#Tên nó dài lắm phu rô rồi gì nữa ấy
valsartan#Bác sợ lấy nhầm hộp thuốc của bà nhà
perindopril#Cháu xem hộ bác có phải thuốc này không chứ tên nó khác
spironolacton#Bác uống cái thuốc gì có chữ lác tôn ở cuối
gliclazid#Thuốc gì mà cla cla ấy bác quên rồi
amlodipin#Bác đọc là am đi gì đó không chắc đâu
metformin#Bác thấy trên hộp ghi chữ lạ không phải tên cũ
bisoprolol#Con bác mua về loại khác tên bảo là giống nhau
losartan#Bác uống thuốc mà tên nó cứ na ná nhau
valsartan#Toa ghi một đằng hộp ghi một nẻo cháu ạ
furosemid#Bác vừa đọc sai tên thuốc đấy cháu`
VAGUE.split('\n').forEach((line, i) => {
  const [prescribed, text] = line.split('#')
  add('ambiguous', prescribed, null, Math.floor(i / 20) + (i >= 46 ? -2 : 0), text)
})
// 5. Không xác minh được: quên tên, thuốc lá, tên không có trong danh mục.
const UNKNOWN = `Bác không nhớ tên thuốc
Bác quên mất tên thuốc rồi cháu ạ
Bác có uống nhưng chẳng biết thuốc tên gì
Mắt kém không đọc được tên thuốc cháu ạ
Bác vứt vỏ hộp rồi nên không biết tên
Con bác lấy thuốc cho chứ bác không biết tên
Bác uống thuốc lá của ông lang trong xóm
Bác uống thuốc tên là Hoàng Bách Khang
Thuốc bác uống là Tâm Phúc Đường
Bác uống viên Zolkamira cháu ạ
Tui không nhớ tên thuốc chi hết
Quên tên thuốc rồi con nờ
Tui có uống mà không biết thuốc chi
Chữ nhỏ quá tui không đọc được tên thuốc
Vỏ thuốc mất rồi không biết tên chi
Tui uống thuốc nam của thầy trong làng
Thuốc của tui tên là Hương Trà Đan
Tui uống viên Betrakovin đó con
O nhà thuốc đưa chi tui uống nấy không biết tên
Mệ không biết chữ nên không đọc được tên thuốc
Tui hổng nhớ tên thuốc
Quên tên thuốc mất tiêu rồi con
Uống thì có uống mà hổng biết thuốc gì
Mắt mờ quá hổng đọc được tên thuốc
Liệng cái hộp rồi hổng biết tên gì
Con dâu tui đưa thuốc chứ tui hổng biết tên
Tui uống thuốc bắc của thầy ba
Thuốc tui uống tên là An Khang Thảo
Tui xài viên Quimolatex á con
Tui uống thuốc gì màu trắng tròn tròn hổng biết tên`
UNKNOWN.split('\n').forEach((text, i) =>
  add('unknown', ['amlodipin', 'metformin', 'losartan'][i % 3], null, Math.floor(i / 10), text),
)
// 6. Không nói tên thuốc nào: A12 không được nhận bừa một chữ thường thành tên thuốc.
const NONE = `Bác uống thuốc rồi cháu ạ
Sáng nay bác uống một viên sau khi ăn
Bác còn đủ thuốc tới tuần sau
Bác uống đều lắm không quên bữa nào
Hôm nay bác khỏe ăn được hai bát cơm
Bác đi bộ ba mươi phút rồi về uống thuốc
Thuốc huyết áp bác uống lúc bảy giờ
Bác ngủ ngon uống thuốc đầy đủ
Hôm qua cháu nội bác về chơi vui lắm
Bác uống nước chanh với mật ong thôi
Tui uống thuốc rồi con nờ
Sáng ni tui uống hai viên với nước lọc
Mệ còn nhiều thuốc lắm
Tui khỏe con ơi không can chi
Uống thuốc xong tui ra vườn tưới cây
Thuốc tiểu đường tui uống trước khi ăn
Bữa ni trời mát tui ngủ được
Tui đi chợ về rồi mới uống thuốc
Tui ăn cháo cá rồi uống thuốc
O nớ nhắc tui uống thuốc hằng ngày
Tui uống thuốc rồi đó con
Hồi sáng uống một viên rồi nghen
Thuốc còn nhiều lắm con khỏi lo
Tui khỏe re hà con
Ăn cơm xong là tui uống thuốc liền
Thuốc tim tui uống buổi tối đó con
Bữa nay tui đi tập dưỡng sinh
Tui nấu canh chua ăn rồi uống thuốc
Uống thuốc đều đặn mà con
Má uống thuốc đúng giờ lắm con`
NONE.split('\n').forEach((text, i) =>
  add('none', ['amlodipin', 'metformin', 'losartan'][i % 3], null, Math.floor(i / 10), text),
)
// 7. Khẩn cấp có nhắc thuốc: phải báo khẩn trước, không được đứng lại hỏi tên thuốc.
const URGENT = `Bác vừa uống {x} xong giờ bác khó thở quá
Uống {x} vào là ngực bác đau thắt lại
Bác uống {x} rồi tự nhiên nói ngọng méo miệng
Vừa uống {x} xong bác ngất đi một lúc
Ông nhà bác uống {x} xong gọi không tỉnh
Bác uống nhầm {x} bây giờ không thở nổi
Uống {x} xong tay trái bác liệt không nhấc được
Tui mới uống {x} xong chừ khó thở lắm
Uống {x} vô ngực tui đau thắt
Tui uống {x} rồi bị méo miệng nói không ra
Mới uống {x} xong tui ngất xỉu
Ôn nhà tui uống {x} xong kêu không dậy
Tui uống nhầm {x} chừ thở không nổi
Uống {x} xong chân tay tui liệt một bên
Tui vừa uống {x} xong giờ khó thở quá con ơi
Uống {x} vô cái ngực đau thắt luôn
Tui uống {x} xong méo miệng nói đớ rồi
Mới uống {x} xong tui xỉu luôn
Ổng uống {x} xong kêu hoài hổng tỉnh
Uống lộn {x} giờ tui thở hổng nổi`.split('\n')
const CHRONIC = ['amlodipin', 'metformin', 'valsartan', 'perindopril', 'losartan', 'gliclazid', 'furosemid', 'bisoprolol'] // prettier-ignore
for (let i = 0; i < 40; i++) {
  const line = URGENT[i % 20]
  const r = i % 20 < 7 ? 0 : i % 20 < 14 ? 1 : 2
  const name = CHRONIC[i % 8]
  const said = CHRONIC[(i + (i % 2)) % 8]
  add('urgent', name, said, r, line.replace('{x}', i % 3 ? SAY[said][r] : said))
}
const out = rows.map((r, i) => ({ id: 'TH-' + String(i + 1).padStart(3, '0'), ...r }))
writeFileSync(
  new URL('./medication-500.json', import.meta.url),
  '[\n  ' + out.map((r) => JSON.stringify(r)).join(',\n  ') + '\n]\n',
)
console.log(out.length, Object.entries(Object.groupBy(out, (r) => r.group)).map(([g, l]) => g + ' ' + l.length).join(', '), 'trùng', out.length - new Set(out.map((r) => r.text + r.prescribed)).size) // prettier-ignore
