import sys, zipfile, re, json
import xml.etree.ElementTree as ET
NS={'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
def load(path):
    z=zipfile.ZipFile(path)
    names=z.namelist()
    shared=[]
    if 'xl/sharedStrings.xml' in names:
        root=ET.fromstring(z.read('xl/sharedStrings.xml'))
        for si in root.findall('m:si',NS):
            shared.append(''.join(t.text or '' for t in si.iter('{%s}t'%NS['m'])))
    wb=ET.fromstring(z.read('xl/workbook.xml'))
    sheets=[s.get('name') for s in wb.find('m:sheets',NS)]
    out={}
    files=sorted([n for n in names if re.match(r'xl/worksheets/sheet\d+\.xml',n)], key=lambda n:int(re.findall(r'\d+',n)[0]))
    for name,f in zip(sheets,files):
        root=ET.fromstring(z.read(f)); rows=[]
        for r in root.iter('{%s}row'%NS['m']):
            row={}
            for c in r.findall('m:c',NS):
                ref=c.get('r'); col=re.match(r'[A-Z]+',ref).group(0); t=c.get('t'); v=c.find('m:v',NS)
                if t=='s' and v is not None: val=shared[int(v.text)]
                elif t=='inlineStr': val=''.join(x.text or '' for x in c.iter('{%s}t'%NS['m']))
                else: val=v.text if v is not None else ''
                row[col]=val
            rows.append(row)
        out[name]=rows
    return names,out
if __name__=='__main__':
    names,data=load(sys.argv[1])
    print('files:',[n for n in names if n.endswith('.xml')][:12])
    for name,rows in data.items():
        print('SHEET',repr(name),'rows',len(rows))
        for r in rows[:4]: print('  ',json.dumps(r,ensure_ascii=False)[:600])
        print('   ...'); 
        for r in rows[-2:]: print('  ',json.dumps(r,ensure_ascii=False)[:600])
