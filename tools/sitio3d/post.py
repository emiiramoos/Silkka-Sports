import sys,os,glob,numpy as np,cv2; from concurrent.futures import ProcessPoolExecutor
cv2.setNumThreads(1)
def one(j):
    src,dst,i=j; a=cv2.imread(src).astype(np.float32)/255; H,W=a.shape[:2]; k=W/1920; d=4
    lin=a**2.2; hi=np.clip(lin-.55,0,None)*1.6
    sm=cv2.resize(hi,(W//d,H//d),interpolation=cv2.INTER_AREA); G=lambda s:cv2.GaussianBlur(sm,(0,0),s*k)
    g=G(5)*.55+G(18)*.75+G(60)*1.25+cv2.GaussianBlur(sm,(0,0),sigmaX=70*k,sigmaY=.8)*np.array([.8,1,.7],np.float32)*.35
    lin+=cv2.resize(g,(W,H),interpolation=cv2.INTER_CUBIC)*.62
    y,x=np.mgrid[0:H,0:W].astype(np.float32); lin*=(1-.42*np.clip(((x/W-.55)/.75)**2+((y/H-.5)/.75)**2,0,1))[...,None]
    o=np.clip(lin,0,None); o=np.clip(o/(1+.18*o),0,1)**(1/2.2)
    o=np.where(o<.5,2*o*o*.55+o*.45,o*.45+(1-2*(1-o)**2)*.55)
    o+=np.random.default_rng(i).normal(0,.009,(H,W,1)); cv2.imwrite(dst,(np.clip(o,0,1)*255).astype(np.uint8))
if __name__=="__main__":
    a,b=sys.argv[1:3]; os.makedirs(b,exist_ok=True); fs=sorted(glob.glob(a+"/*.png"))
    with ProcessPoolExecutor(int(sys.argv[3]) if len(sys.argv)>3 else 3) as ex: list(ex.map(one,[(f,b+"/"+os.path.basename(f),i) for i,f in enumerate(fs)]))
