// Cặp thuốc dễ nhầm tên (LASA) lấy nguyên từ danh mục đã công bố. Mỗi cặp ghi rõ nguồn.
// Cặp do thuật toán gợi ý KHÔNG nằm ở đây mà ở lasa-suggested.json, chờ dược sĩ rà soát.
// “Có nguồn” nghĩa là một bệnh viện hay cơ quan quản lý đã công bố, chưa phải dược sĩ của nhóm duyệt.
// Cách ghi: “Tên A (hoạt chất) / Tên B (hoạt chất)”. Không có ngoặc thì tên chính là hoạt chất.
export const SOURCES = {
  fda: { name: 'FDA, Name Differentiation Project', url: 'https://www.fda.gov/drugs/medication-errors-related-cder-regulated-drug-products/fda-name-differentiation-project' }, // prettier-ignore
  mhra: { name: 'MHRA, Drug Safety Update 01/2018', url: 'https://www.gov.uk/drug-safety-update/drug-name-confusion-reminder-to-be-vigilant-for-potential-errors' }, // prettier-ignore
  thongnhat: { name: 'Bệnh viện Đa khoa Thống Nhất Đồng Nai, 22/10/2020, bảng đọc giống nhau', url: 'https://bvthongnhatdn.vn/danh-muc-cac-thuoc-nhin-giong-doc-giong-nam-2020-lasa-11128tt' }, // prettier-ignore
  phugiao: { name: 'Trung tâm Y tế khu vực Phú Giáo, 15/01/2026', url: 'https://storage-vnportal.vnpt.vn/bpc-khdn/2870/THONGTINTHUOCDUOC/LASA 2026.pdf' }, // prettier-ignore
  caobang: { name: 'Bệnh viện Y dược cổ truyền và Phục hồi chức năng Cao Bằng, bản tin 12/2025', url: 'https://storage-vnportal.vnpt.vn/cbg-ubnd/5049/VĂN BẢN/BẢN TIN THÔNG TIN THUỐC 2025_TẬP 1.pdf' }, // prettier-ignore
  quynhnhai: { name: 'Bệnh viện Đa khoa Quỳnh Nhai, bảng đọc giống nhau', url: 'https://benhviendakhoaquynhnhai.gov.vn/bai-viet/danh-muc-thuoc-nhin-giong-nhau-doc-giong-nhau-57' }, // prettier-ignore
  quangtri: { name: 'Bệnh viện Đa khoa tỉnh Quảng Trị, không tách nhìn giống và đọc giống', url: 'http://benhvientinh.quangtri.gov.vn/vi/news/thong-tin-duoc/danh-muc-thuoc-lasa-nhin-giong-nhau-doc-giong-nhau-su-dung-tai-benh-vien-da-khoa-tinh-quang-tri-324.html' }, // prettier-ignore
  cuchi: { name: 'Bệnh viện Đa khoa khu vực Củ Chi, 08/08/2022, bảng đọc giống nhau', url: 'https://bvdkkvcuchi.vn/wp-content/uploads/2022/10/LASA-2022.pdf' }, // prettier-ignore
}
export const READ_AT = '2027-01-02'

// Khác tên: nghe nhầm là thành thuốc khác.
const NAMES = {
  fda: `acetohexamide/acetazolamide|bupropion/buspirone|chlorpromazine/chlorpropamide|cisplatin/carboplatin|clomiphene/clomipramine|cyclosporine/cycloserine|daunorubicin/doxorubicin|dimenhydrinate/diphenhydramine|dobutamine/dopamine|glipizide/glyburide|hydralazine/hydroxyzine|medroxyprogesterone/methylprednisolone|medroxyprogesterone/methyltestosterone|methylprednisolone/methyltestosterone|migalastat/miglustat|nicardipine/nifedipine|prednisone/prednisolone|risperidone/ropinirole|sulfadiazine/sulfisoxazole|tolazamide/tolbutamide|trazodone/tramadol|vinblastine/vincristine`,
  mhra: `clobazam/clonazepam|atenolol/amlodipine|propranolol/prednisolone|risperidone/ropinirole|sulfadiazine/sulfasalazine|amlodipine/nimodipine`,
  thongnhat: `Acular (ketorolac)/Acupan (nefopam)|Agiclovir (aciclovir)/Agifovir (tenofovir)|Agidopa (methyldopa)/Agidoxin (pyridoxin)|Alsiful (alfuzosin)/Alusi (magnesi trisilicat, nhôm hydroxyd)|Amikacin/Aminazin (clorpromazin)|Combiwave B (beclometason)/Combiwave SF (salmeterol, fluticason)|Clanzacr (aceclofenac)/Clanzen (levocetirizin)|Depakine (valproat)/Dalekine (valproat)|Domever (spironolacton)/Domuvar (bacillus subtilis)|Duatrav (travoprost, timolol)/Duotrol (glibenclamid, metformin)|Fenostad (fenofibrat)/Fexostad (fexofenadin)|Forlax (macrogol)/Forlen (linezolid)|Gon Sa Atzeti (atorvastatin, ezetimibe)/Gonzalez (deferasirox)|Kuzbin (flavoxat)/Kuztec (baclofen)|Lovenox (enoxaparin)/Levonor (norepinephrin)|Ocedelo (desloratadin)/Ocefero (loxoprofen)|Maxtrixol/Mannitol|Misoprostol/Miprotone (progesteron)|NovoMix (insulin aspart trộn)/NovoRapid (insulin aspart)|Silygamma (silymarin)/Silymarin|Tobradex (tobramycin, dexamethason)/Tobidex (tobramycin, dexamethason)|Viciamox (amoxicilin, sulbactam)/Vigamox (moxifloxacin)|Volulyte/Voluven`,
  phugiao: `Katrypsin (alpha chymotrypsin)/Kavasdin (amlodipin)|Vinzix (furosemid)/Vinterlin (terbutalin)|Ambroxol/Amxolstad (ambroxol)|Auclanityl (amoxicilin, acid clavulanic)/Klamentin (amoxicilin, acid clavulanic)|Kacetam (piracetam)/Kacerin (cetirizin)|Metronidazol/Mebendazole|Glumeron (gliclazid)/Dorocron (gliclazid)|Bisoprolol/Isosorbid|Ciprofibrate/Ciprofloxacin`,
  caobang: `Kavasdin (amlodipin)/Kagasdine (omeprazol)|Cefaclor/Cephalexin|Melomax (meloxicam)/Meloxicam|Meloxicam/Piroxicam|PMS-Pregabalin (pregabalin)/Prega (pregabalin)|Triplixam (perindopril, indapamid, amlodipin)/Natrixam (indapamid, amlodipin)`,
  quynhnhai: `Domever (spironolacton)/Domepa (methyldopa)|Gluphakaps (metformin)/Gludipha (metformin)|Kagasdine (omeprazol)/Kavasdin (amlodipin)|Katrypsin (alpha chymotrypsin)/Kagasdine (omeprazol)|Alverin/Alvesin`,
  quangtri: `Cefepime/Ceftriaxone|Vinphason (hydrocortison)/Vinsolon (methylprednisolon)|Kavasdin (amlodipin)/Katrypsin (alpha chymotrypsin)`,
}
// Cùng tên, khác hàm lượng hoặc dạng dùng: nghe đúng tên vẫn có thể cầm nhầm hộp.
const STRENGTHS = {
  phugiao: `Cebest 50/Cebest 100|Viacoram 7/5/Viacoram 3,5/2,5|Statinagi 20/Statinagi 10|Gelactive Fort/Gelactive|Drotusc Forte 80/Drotusc 40|Rotundin 30/Rotundin 60|Efferalgan 150/Efferalgan 300|Midantin 875/125/Midatan 500/125|Vitamin K1 1 mg/Vitamin K1 10 mg|Hapacol 500/Hapacol 325|Auclanityl 500/125/Auclanityl 500/62,5|Curam 1000/Curam 625|Glumeform 500 XR/Glumeform 750 XR|Diazepam 10 mg tiêm/Diazepam 5 mg viên|Gliclada 30/Gliclada 60`,
  cuchi: `Cerebrolysin 5 ml/Cerebrolysin 10 ml|Ciprobay 200 mg 100 ml/Ciprobay 200 mg 200 ml|Vitamin C Kabi 500 mg/Vitamin C 100 mg|Avelox 400 mg viên/Avelox 400 mg chai|Diazepam 5 mg viên/Diazepam 10 mg ống|Morphin 10 mg/Morphin sulfate 30 mg|Lovenox 40 mg/Lovenox 60 mg|Concor 5 mg/Concor Cor 2,5 mg|Augmentin 625 mg/Augmentin 1 g|Medrol 4 mg/Medrol 16 mg|Rectiofar 3 ml/Rectiofar 5 ml|Mixtard 30 lọ/Mixtard 30 Flexpen|Nexium 10 mg/Nexium 40 mg|Cammic viên/Cammic ống|Methocarbamol 500/Methocarbamol 750|UmenoHCT 10/12,5/UmenoHCT 20/25|Lidocain xịt 10%/Lidocain 2%|Hapacol 150/Hapacol 250|Efferalgan 80 mg/Efferalgan 150 mg|Aprovel 150 mg/Aprovel 300 mg|CoAprovel 150/12,5/CoAprovel 300/12,5|Coversyl 5 mg/Coversyl Plus 5/1,25|Plavix 75 mg/Plavix 300 mg|Betaloc Zok 25 mg/Betaloc Zok 50 mg|Betaloc Zok 50 mg/Betaloc 50 mg|Jardiance 10 mg/Jardiance 25 mg|Nexium Mups 20 mg/Nexium Mups 40 mg|Trosicam 7,5 mg/Trosicam 15 mg|Diamicron MR 30 mg/Diamicron MR 60 mg|Panfor SR-500/Panfor SR-1000|Thông xoang tán/Thông xoang Nam Dược|Xenetix 300 50 ml/Xenetix 300 100 ml|Natri clorid 0,45%/Natri clorid 0,9%|Natri clorid 0,9%/Natri clorid 3%|Lipofundin 100 ml/Lipofundin 250 ml`,
  quangtri: `Bigemax 1 g/Bigemax 200 mg|Bocartin 50 mg/Bocartin 150 mg|Glucose 5%/Glucose 10%`,
}
const side = (s) => {
  const [, name, active] = s.trim().match(/^(.*?)(?: \(([^)]*)\))?$/)
  return { name, active: active || name.toLowerCase() }
}
// Dấu “/” đứng giữa hai tên, không phải giữa hai số: “Viacoram 7/5/Viacoram 3,5/2,5”.
const split = (s) => s.match(/^(.+?)\/(?=\p{L})(.+)$/u).slice(1, 3)
function read(groups, kind) {
  const pairs = new Map()
  for (const [source, text] of Object.entries(groups))
    for (const item of text.split('|')) {
      const [a, b] = split(item).map(side)
      const key = [a.name, b.name].map((x) => x.toLowerCase()).sort().join('|') // prettier-ignore
      const known = pairs.get(key)
      if (known) known.sources.push(source)
      else pairs.set(key, { kind, a, b, sources: [source] })
    }
  return [...pairs.values()]
}
export const NAME_PAIRS = read(NAMES, 'name')
export const STRENGTH_PAIRS = read(STRENGTHS, 'strength')
export const LASA_PAIRS = [...NAME_PAIRS, ...STRENGTH_PAIRS].map((p, i) => ({
  id: 'L' + String(i + 1).padStart(3, '0'),
  ...p,
}))
