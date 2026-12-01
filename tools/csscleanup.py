import re, glob, sys
css=open('src/styles.css').read()
# 收集 TSX/TS 中實際使用的 class（排除未匯入的第一版 SVG 檔）
src=''
for f in glob.glob('src/**/*.ts*', recursive=True):
    if any(x in f for x in ['art/Chibi','art/Scene','art/Icons']): continue
    src+=open(f).read()
tokens=set(re.findall(r'[A-Za-z0-9_-]+', src))
prefixes=set(re.findall(r'([A-Za-z0-9_-]+)\$\{', src))
def used(cls):
    return cls in tokens or any(cls.startswith(p) for p in prefixes if p)
# 解析頂層規則（含 @keyframes 區塊整體保留，之後再判斷是否被引用）
i=0; out=[]; removed=[]; n=len(css)
blocks=[]
while i<n:
    if css.startswith('/*',i):
        j=css.index('*/',i)+2; blocks.append(('comment',css[i:j])); i=j; continue
    if css[i].isspace(): j=i
    while i<n and css[i].isspace(): i+=1
    if i>=n: break
    if css.startswith('/*',i): continue
    j=css.index('{',i); sel=css[i:j].strip()
    if sel.startswith('@keyframes') or sel.startswith('@media'):
        depth=0; k=j
        while True:
            if css[k]=='{': depth+=1
            elif css[k]=='}':
                depth-=1
                if depth==0: break
            k+=1
        blocks.append(('at',sel,css[j:k+1])); i=k+1; continue
    k=css.index('}',j); blocks.append(('rule',sel,css[j:k+1])); i=k+1
kept=[]
for b in blocks:
    if b[0]!='rule': kept.append(b); continue
    sels=[s.strip() for s in b[1].split(',')]
    keep=[]
    for s in sels:
        classes=re.findall(r'\.([A-Za-z_][A-Za-z0-9_-]*)', re.sub(r'\[[^\]]*\]','',s))
        if all(used(c) for c in classes): keep.append(s)
    if keep: kept.append(('rule', ',\n'.join(keep) if len(keep)>3 else ', '.join(keep), b[2]))
    else: removed.append(b[1][:60])
# 移除沒有被任何 animation 引用的 @keyframes
body=''.join(b[2] for b in kept if b[0]=='rule')
final=[]
for b in kept:
    if b[0]=='at' and b[1].startswith('@keyframes'):
        name=b[1].split()[1]
        if not re.search(r'\b'+re.escape(name)+r'\b', body): removed.append(b[1]); continue
    final.append(b)
res=[]
for b in final:
    if b[0]=='comment': res.append(b[1])
    else: res.append(f'{b[1]} {b[2]}')
open('src/styles.css','w').write('\n'.join(res)+'\n')
print('removed rules:', len(removed)); print('\n'.join(removed[:200]))
