"""Run in a private directory. Do not upload unreviewed drafts to the bot."""
import json, random, re, hashlib, unicodedata
from pathlib import Path
from collections import defaultdict
from itertools import product
from scenes import TRAIN, DETAILS, TEST
from openpyxl import load_workbook, Workbook
root=Path(__file__).resolve().parent.parent
def parse(bank):
    return {k:v for k,*v in (s.split('|') for s in bank.strip().splitlines())}
def fold(s):
    return ' '.join(re.findall('[a-z0-9]+',''.join(c for c in unicodedata.normalize('NFD',s.lower().replace('đ','d')) if not unicodedata.combining(c))))
def grams(s):
    w=s.split()
    return set(zip(w,w[1:]))
class Index:
    def __init__(self):
        self.keys=set()
        self.pos=defaultdict(list)
        self.rows=[]
    def add(self,text,check=True):
        k=fold(text)
        if k in self.keys:return False
        g=grams(k)
        if check:
            from collections import Counter
            for i,n in Counter(j for term in g for j in self.pos[term]).items():
                h=self.rows[i]
                if n>=0.72*(len(h)+len(g)-n):return False
        self.keys.add(k)
        for term in g:self.pos[term].append(len(self.rows))
        self.rows.append(g)
        return True
idx=Index()
for name in ['smartbot-console-23','smartbot-train','smartbot-context','holdout-300','field-300','urgent-150','fresh-192','context-120','voice-test-300','sentences-450']:
    data=json.loads((root/(name+'.json')).read_text())
    for t in ([t for group in data.values() for t in group] if isinstance(data,dict) else [r.get('text','') for r in data]):
        idx.add(t,False)
def write(name,rows):
    data=''.join(json.dumps(r,ensure_ascii=False,separators=(',',':'))+'\n' for r in rows)
    Path(name+'.jsonl').write_text(data,encoding='utf8')
    print(name,len(rows),hashlib.sha256(data.encode()).hexdigest())
regions=['north','central','south']
openers=[
'Cháu nghe bác bảo|Này anh ơi|Dạ thưa cô|Tôi nói cho rõ|Bác xin thưa|Ờ để bác kể|Thú thực là|Bác già rồi|Ấy khoan nhầm, ý tôi là|Vâng chuyện là',
'Chừ tui nói nì|Rứa thì nghe tui|Ừm mệ nói nghe|Nói thiệt nghe con|O nghe giùm|Tui kể ri nè|Dạ thưa o|Mi nghe rõ hí|Bữa ni tui nói|À không, ý tui là',
'Nè con à|Tui nói thiệt nghen|Ờ cái vụ đó hả|Dạ con nghe nè|Thiệt tình thì|Cô nói vầy nè|Bác kể con nghe nha|Tui lớn tuổi rồi|Ờ… à hông, ý tui là|Nghe kỹ giùm dì']
# Each holdout anchor has its own scenario group. No group, clause bank or wrapper is shared.
frames=[
'Nghe hết lời ông nhé, {}|{} đấy cô ạ, tôi chỉ nói được thế|Bà xin trả lời riêng phần này, {}|Có tiếng vọng, bác bảo là {}|{}… ừ, đấy là điều tôi muốn nói|{} cơ mà, giọng bác hơi khàn',
'Tui trình bày ngắn ri thôi, {}|{} đó tề, nghe rõ chưa|Mệ ở xứ Nghệ đây, {}|{} hè, mi ghi lại cho đúng|Dạ, chuyện ni là rứa, {}|{} rứa đó, có nghe mô',
'{} nghen, dì nói giọng nhỏ|Nãy tui nói trật, đính chính là {}|Cái ý của cô á, {}|{} đó nghe, để ngoại nói hết|Tui hổng nói vòng vo, {}|{} á, vậy hen con']
hold=[]
for label,anchors in parse(TEST).items():
    for i,core in enumerate(anchors):
        for j in range(6):
            region=(i+j)%3
            opt=[f.format(core) for f in frames[region].split('|')]
            text=next(s for s in opt[j:]+opt[:j] if idx.add(s))
            hold.append(dict(id='H%03d'%(len(hold)+1),group=label+str(i),region=regions[region],text=text,expect=label))
write('holdout',hold)
rng=random.Random(3034)
draft=[]
for label,anchors in parse(TRAIN).items():
    combos=list(product(anchors,parse(DETAILS)[label]))
    rng.shuffle(combos)
    n=0
    for a,b in combos:
        r=len(draft)%3
        prefix=rng.choice(openers[r].split('|'))
        text=rng.choice([f'{prefix}, {a}, {b}',f'{b}… {prefix}, {a}',f'{a}. {b}',f'{prefix}… {b}, {a}',f'{a}, {prefix.lower()}, {b}'])
        kind='spoken'
        if n%17==0:text,kind=fold(text),'ascii'
        elif n%13==0:text,kind=a+'… '+b,'hesitation'
        elif n%19==0:text,kind=' '.join(prefix.split()[1:])+', '+a+'… '+b,'drop_first'
        if not idx.add(text):continue
        draft.append(dict(id='T%04d'%(len(draft)+1),region=regions[r],kind=kind,intent=label,text=text))
        n+=1
        if n==300:break
    if n<300:raise ValueError((label,n))
write('train',draft)
sheet=load_workbook(root/'smartbot-backup/truoc-16.4.xlsx',read_only=True).worksheets[0]
desc={r[1]:r[3] for r in sheet.iter_rows(min_row=2,values_only=True) if r[1]}
for i in range(0,len(draft),300):
    book=Workbook()
    tab=book.active
    tab.title='Intent'
    tab.append(list(next(sheet.values))[:4])
    for j,row in enumerate(draft[i:i+300],1):
        tab.append([j,row['intent'],row['text'],desc[row['intent']]])
    book.save('review-'+draft[i]['intent']+'.xlsx')
