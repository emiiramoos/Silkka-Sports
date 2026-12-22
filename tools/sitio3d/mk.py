"""mk.py <dir de cuadros> <salida.mp4> <ancho> <alto> <paso> [--loop N] [--xf n] [--dip n] [--slow k] : interpola por flujo optico a 24 fps y codifica."""
import sys,glob,re,subprocess,argparse,numpy as np,cv2
from concurrent.futures import ProcessPoolExecutor
cv2.setNumThreads(1)
def mid(j):
    a,b,ts=j; A=cv2.imread(a); B=cv2.imread(b)
    if not ts: return [A]
    s=.5; ga,gb=[cv2.resize(cv2.cvtColor(x,cv2.COLOR_BGR2GRAY),None,fx=s,fy=s,interpolation=cv2.INTER_AREA) for x in(A,B)]; D=cv2.DISOpticalFlow_create(2)
    h,w=A.shape[:2]; F=[cv2.resize(D.calc(p,q,None),(w,h))/s for p,q in((ga,gb),(gb,ga))]; y,x=np.mgrid[0:h,0:w].astype(np.float32); o=[A]
    for t in ts:
        a_=cv2.remap(A,x-F[0][...,0]*t,y-F[0][...,1]*t,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE).astype(np.float32); b_=cv2.remap(B,x-F[1][...,0]*(1-t),y-F[1][...,1]*(1-t),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
        o.append(np.clip(a_*(1-t)+b_*t,0,255).astype(np.uint8))
    return o
def series(d,slow=1.,loop=0):
    fs=sorted(glob.glob(d+"/*.png")); n=[int(re.search(r"(\d+)\.png$",f)[1]) for f in fs]; js=[]
    pairs=list(zip(fs,fs[1:],n,n[1:]))+([(fs[-1],fs[0],n[-1],loop)] if loop else [])
    for a,b,i,j in pairs: k=max(1,round((j-i)*slow)); js.append((a,b,[q/k for q in range(1,k)]))
    with ProcessPoolExecutor(3) as ex:
        for r in ex.map(mid,js): yield from r
    if not loop: yield cv2.imread(fs[-1])
def enc(out,w,h,crf,fps=24):
    return subprocess.Popen(["ffmpeg","-y","-loglevel","error","-f","rawvideo","-pix_fmt","bgr24","-s",f"{w}x{h}","-r",str(fps),"-i","-","-an","-c:v","libx264","-preset","slow","-crf",str(crf),"-pix_fmt","yuv420p","-profile:v","high","-movflags","+faststart",out],stdin=subprocess.PIPE)
if __name__=="__main__":
    p=argparse.ArgumentParser(); [p.add_argument(x) for x in("src","out")]; p.add_argument("w",type=int); p.add_argument("h",type=int); p.add_argument("--loop",type=int,default=0); p.add_argument("--xf",type=int,default=0); p.add_argument("--dip",type=int,default=0); p.add_argument("--slow",type=float,default=1.); p.add_argument("--crf",type=int,default=26); a=p.parse_args()
    e=enc(a.out,a.w,a.h,a.crf); up=lambda f:cv2.resize(f,(a.w,a.h),interpolation=cv2.INTER_LANCZOS4)
    if a.dip: # corte a oscuro al repetir; arranca en un cuadro limpio
        L=[up(f) for f in series(a.src,a.slow)]; k,n=a.dip,len(L)
        for i in [*range(k,n),*range(k)]:
            t=min(1,(i+.5)/k,(n-i-.5)/k); t=t*t*(3-2*t); e.stdin.write((L[i]*t).astype(np.uint8).tobytes())
    elif not a.xf:
        for f in series(a.src,a.slow,a.loop): e.stdin.write(up(f).tobytes())
    else:
        L=[up(f) for f in series(a.src,a.slow)]; k=a.xf; n=len(L)-k
        for i in range(n):
            f=L[i]
            if i<k: t=(i+.5)/k; f=cv2.addWeighted(L[n+i],1-t,f,t,0)
            e.stdin.write(f.tobytes())
    e.stdin.close(); e.wait()
