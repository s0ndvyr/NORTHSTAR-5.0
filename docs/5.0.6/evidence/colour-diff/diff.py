import json, re, math, sys, collections
a=json.load(open(sys.argv[1])); b=json.load(open(sys.argv[2]))
def lab(rgb):
    def f(c):
        c/=255; return ((c+0.055)/1.055)**2.4 if c>0.04045 else c/12.92
    r,g,b_=map(f,rgb)
    x=(0.4124*r+0.3576*g+0.1805*b_)/0.95047; y=0.2126*r+0.7152*g+0.0722*b_; z=(0.0193*r+0.1192*g+0.9505*b_)/1.08883
    g2=lambda t: t**(1/3) if t>0.008856 else 7.787*t+16/116
    fx,fy,fz=g2(x),g2(y),g2(z); return (116*fy-16,500*(fx-fy),200*(fy-fz))
def cols(v):
    out=[]
    for m in re.finditer(r'rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)',v):
        out.append((float(m.group(1)),float(m.group(2)),float(m.group(3)),float(m.group(4)) if m.group(4) else 1.0))
    return out
props=a["props"]; stats=[]; worst=collections.defaultdict(list); mism=0
for key in a["result"]:
    ra=a["result"][key]; rb=b["result"].get(key)
    if rb is None or len(ra)!=len(rb): mism+=1; print("DOM mismatch", key, len(ra), len(rb or [])); continue
    for (i,tag,va),(j,tagb,vb) in zip(ra,rb):
        for p,x,y in zip(props,va,vb):
            if x==y: continue
            ca,cb=cols(x),cols(y)
            if len(ca)!=len(cb): stats.append(99); worst[key].append((99,tag,p,x[:80],y[:80])); continue
            for c1,c2 in zip(ca,cb):
                if c1[3]==0 and c2[3]==0: continue
                d=math.dist(lab(c1[:3]),lab(c2[:3]))+abs(c1[3]-c2[3])*100
                stats.append(d)
                if d>float(sys.argv[3] if len(sys.argv)>3 else 6): worst[key].append((round(d,1),tag,p,x[:70],y[:70]))
stats.sort()
n=len(stats)
print("changed colour values",n, "max", round(stats[-1],1) if n else 0, "p95", round(stats[int(n*0.95)],1) if n else 0, "over", sys.argv[3] if len(sys.argv)>3 else 6, ":", sum(1 for s in stats if s>float(sys.argv[3] if len(sys.argv)>3 else 6)))
for k,v in worst.items():
    for w in sorted(v,reverse=True)[:4]: print(k, w)
