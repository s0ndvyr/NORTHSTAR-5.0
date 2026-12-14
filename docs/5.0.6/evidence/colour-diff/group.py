import json,re,math,sys,collections,difflib
import os
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "diff.py")).read().split("props=a")[0].replace("a=json.load(open(sys.argv[1])); b=json.load(open(sys.argv[2]))",""))
a=json.load(open(sys.argv[1])); b=json.load(open(sys.argv[2])); TH=float(sys.argv[3])
props=a["props"]; G=collections.Counter(); ex={}
for key in a["result"]:
    if "developer" in key: continue
    ra=a["result"][key]; rb=b["result"][key]
    norm=lambda t: re.sub(r"\.(has-indicator|indicator-ready)","",t)
    sm=difflib.SequenceMatcher(None,[norm(r[1]) for r in ra],[norm(r[1]) for r in rb],autojunk=False)
    pairs=[(ra[i1+k],rb[j1+k]) for op,i1,i2,j1,j2 in sm.get_opcodes() if op=="equal" for k in range(i2-i1)]
    for (i,tag,va),(j,tg,vb) in pairs:
        for p,x,y in zip(props,va,vb):
            if x==y or p in ("text-decoration-color","outline-color","border-right-color","border-bottom-color","border-left-color","stroke","fill"): continue
            ca,cb=cols(x),cols(y)
            if len(ca)!=len(cb): continue
            d=max([math.dist(lab(c1[:3]),lab(c2[:3]))+abs(c1[3]-c2[3])*100 for c1,c2 in zip(ca,cb) if not (c1[3]==0 and c2[3]==0)] or [0])
            if d>TH:
                k=(key.split()[0],tag,p,x[:60],y[:60]); G[k]+=1; ex[k]=round(d,1)
for k,n in sorted(G.items(),key=lambda x:-ex[x[0]])[:60]: print(n,ex[k],k)
print("groups",len(G))
