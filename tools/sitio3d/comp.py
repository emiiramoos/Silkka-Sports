"""Une A->B->C->D en el loop del inicio. comp.py <carpeta con A,B,C,D gradadas>"""
import sys,os,numpy as np,cv2; from mk import series,enc
d=sys.argv[1]; M=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","apps","web","public","media","")
S={k:list(series(f"{d}/{k}")) for k in "ABCD"}; print({k:len(v) for k,v in S.items()})
def flash(f,k): return np.clip(f.astype(np.float32)*(1+1.6*k)+np.array([30,90,45],np.float32)*k,0,255).astype(np.uint8)
def dark(f,k): return np.clip(f.astype(np.float32)*k,0,255).astype(np.uint8)
ease=lambda t:t*t*(3-2*t)
seq=[]
A=S["A"]; n=len(A)
seq+=A
B=S["B"]; seq+=[flash(f,max(0,1-i/5)) for i,f in enumerate(B)]
C=S["C"]; seq+=[flash(f,max(0,1-i/4)*.8) for i,f in enumerate(C)]
D=S["D"]; k=14; tail=seq[-k:]
for i in range(k): t=ease((i+.5)/k); seq[len(seq)-k+i]=cv2.addWeighted(tail[i],1-t,D[i],t,0)
seq+=D[k:]
k=16; T=seq[-k:]; H=seq[:k]           # cierre: el final se funde con el arranque
for i in range(k): t=ease((i+.5)/k); seq[len(seq)-k+i]=cv2.addWeighted(T[i],1-t,H[i],t,0)
seq=seq[k:]; print("cuadros",len(seq),len(seq)/24)
a=enc(M+"hero.mp4",1920,1080,26); b=enc(M+"hero-m.mp4",720,1280,26); h,w=seq[0].shape[:2]; cw=int(h*9/16)
def cx(i): return .68
for i,f in enumerate(seq):
    a.stdin.write(cv2.resize(f,(1920,1080),interpolation=cv2.INTER_LANCZOS4).tobytes()); x=int(np.clip(cx(i)*w-cw/2,0,w-cw)); b.stdin.write(cv2.resize(f[:,x:x+cw],(720,1280),interpolation=cv2.INTER_CUBIC).tobytes())
for e in(a,b): e.stdin.close(); e.wait()
