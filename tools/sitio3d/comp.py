"""Une A->B->C->D en el loop del inicio. comp.py <carpeta con A,B,C,D gradadas>"""
import sys,os,numpy as np,cv2; from mk import series,enc
d=sys.argv[1]; M=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","apps","web","public","media","")
S={k:list(series(f"{d}/{k}")) for k in "ABCD"}; print({k:len(v) for k,v in S.items()})
def flash(f,k): return np.clip(f.astype(np.float32)*(1+1.6*k)+np.array([30,90,45],np.float32)*k,0,255).astype(np.uint8)
def dark(f,k): return np.clip(f.astype(np.float32)*k,0,255).astype(np.uint8)
ease=lambda t:t*t*(3-2*t)
def cut(L,c):
    h,w=L[0].shape[:2]; cw=int(h*9/16); o=[]
    for i,f in enumerate(L): x=int(np.clip((c[0]+(c[1]-c[0])*i/len(L))*w-cw/2,0,w-cw)); o.append(cv2.resize(f[:,x:x+cw],(720,1280),interpolation=cv2.INTER_CUBIC))
    return o
def join(S):
    seq=list(S["A"])+[flash(f,max(0,1-i/5)) for i,f in enumerate(S["B"])]+[flash(f,max(0,1-i/4)*.8) for i,f in enumerate(S["C"])]; D=S["D"]; k=14; tail=seq[-k:]
    for i in range(k): t=ease((i+.5)/k); seq[len(seq)-k+i]=cv2.addWeighted(tail[i],1-t,D[i],t,0)
    seq+=D[k:]; k=16; T=seq[-k:]; H=seq[:k]          # cierre: el final se funde con el arranque
    for i in range(k): t=ease((i+.5)/k); seq[len(seq)-k+i]=cv2.addWeighted(T[i],1-t,H[i],t,0)
    return seq[k:]
# centro del recorte vertical por toma: sigue al balon y a la estrella
C={"A":(.68,.68),"B":(.68,.68),"C":(.80,.80),"D":(.57,.60)}
for nm,sz,X in(("hero",(1920,1080),S),("hero-m",(720,1280),{k:cut(S[k],C[k]) for k in S})):
    q=join(X); e=enc(M+nm+".mp4",*sz,26); print(nm,len(q)/24)
    for f in q: e.stdin.write((f if f.shape[1]==sz[0] else cv2.resize(f,sz,interpolation=cv2.INTER_LANCZOS4)).tobytes())
    e.stdin.close(); e.wait()
