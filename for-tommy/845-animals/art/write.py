import os,sys
from animals import *
from worn import big,small
import os; D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../../herdr-app/mods/tc-docs/')
def paths(cells,scale=1):
  by={}
  for (x,y),c in cells.items(): by.setdefault(c,set()).add((x,y))
  out=''
  for c,on in by.items():
    runs=[]; ys=sorted({y for _,y in on})
    op={}
    for y in ys+[None]:
      now={}
      if y is not None:
        xs=sorted(x for x,yy in on if yy==y); i=0
        while i<len(xs):
          j=i
          while j+1<len(xs) and xs[j+1]==xs[j]+1: j+=1
          now[xs[i],xs[j]+1]=y; i=j+1
      nx={}
      for k,(a,b) in op.items():
        if k in now and b==y: nx[k]=(a,y+1); now.pop(k)
        else: runs.append((k[0],a,k[1],b))
      for k,y0 in now.items(): nx[k]=(y0,y0+1)
      op=nx
    runs.sort(key=lambda r:(r[1],r[0]))
    d=''.join(f'M{x*scale} {y*scale}H{X*scale}V{Y*scale}H{x*scale}z' for x,y,X,Y in runs)
    out+=f'<path fill="{c}" d="{d}"/>'
  return out
def svg(w,h,cells,scale=1): return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{paths(cells,scale)}</svg>\n'
if __name__=='__main__':
  if 'worn' in sys.argv:
    for n in ORDER:
      for o,a in((0,'claude'),(1,'opencode')):
        open(f'{D}{a}-wears-{n}.svg','w').write(svg(30,30,big(n,o).g))
        open(f'{D}{a}-wears-{n}-14.svg','w').write(svg(14,14,small(n,o).g))
  F=D+'animal-'

  def big(name,g,c):
    g=['.'*18]*(17-len(g))+g
    cells={(x,y):c[ch] for y,r in enumerate(g) for x,ch in enumerate(r) if ch!='.'}
    on={(2*x+i,2*y+j) for x,y in cells for i in(0,1) for j in(0,1)}
    rim={(x+i,y+j):'#1d211c' for x,y in on for i,j in((1,0),(-1,0),(0,1),(0,-1))}
    rim=paths({k:v for k,v in rim.items() if k not in on and k[1]<34}).replace('<path','<path opacity=".45"')
    open(f'{F}{name}.svg','w').write('<svg xmlns="http://www.w3.org/2000/svg" width="38" height="35" viewBox="-1 -1 38 35">'+rim+paths(cells,2)+'</svg>\n')
  if 'look' in sys.argv:
    from small import S
    for n in ORDER:
      c=A[n]['c']; p=poses(n)
      g=[r[:14] for r in rows(S[n])]; g=['.'*14]*(14-len(g))+g
      open(f'{F}{n}-14.svg','w').write(svg(14,14,{(x,y):c[ch] for y,r in enumerate(g) for x,ch in enumerate(r) if ch!='.'}))
      for k,g in (('stands',p['stands']),('naps',p['naps']),('peeks',peek(n)),('calls',p['calls'])): big(f'{n}-{k}',g,c)
      big(f'{n}-ghost',ghost(n),GC)

  if 'roam' in sys.argv:
    from tojs import SP
    flip=lambda g:[r[::-1] for r in g]
    for n in ORDER:
      c=dict(A[n]['c']); p=poses(n)
      big(f'{n}-steps',p['steps'],c); big(f'{n}-steps-left',flip(p['steps']),c); big(f'{n}-stands-left',flip(p['stands']),c)
      if n in OWN: big(f'{n}-rests',rows(SP['wolf'][3]['sits']) if n=='wolf' else p['rests'],c)
      if n=='wolf': big('wolf-lifts',p['rests'],{**c,**SP['wolf'][4]})
      if n in SP:
        _,ms,sq,fr,ink=SP[n]; c.update(ink); left={q if isinstance(q,str) else q[0] for q in sq}
        fr=dict(fr); 
        for k,v in fr.items():
          g=rows(v)
          if n=='wolf' and k=='sits': continue
          if n=='seal' and k in('up','high'):
            full=[r for r in g if r.strip('.')]; cut=1 if k=='up' else 2
            i=next(i for i,r in enumerate(g) if i>2 and not r.strip('.')) if 0 else None
            ball=[r for r in g if 'a' in r or 'e' in r]; body=[r for r in g if not('a' in r or 'e' in r) and r.strip('.')]
            g=ball+['.'*18]*cut+body
          if n=='dog': g=[r.replace('w','a') for r in g]
          assert len(g)<=17,(n,k,len(g))
          big(f'{n}-{k}',g,c)
          if k+'!' in left: big(f'{n}-{k}-left',flip(g),c)
