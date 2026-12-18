import json,math,sys,numpy as np,cairocffi as cairo,segno
from shapely.geometry import LineString,Polygon,box,Point,MultiPolygon
from shapely.ops import unary_union
d=json.load(open('plan.json')); rng=np.random.default_rng(5)
MM=72/25.4; S=1000/150.                       # mm on paper per metre, 1:150
W,H=210,297; CX=105.; CY=17+16.6*S            # page position of the model origin (mm)
URL=sys.argv[1] if len(sys.argv)>1 else 'https://adhumaskar007.github.io/chandreshwar-mandeer-ar/'
INK=(.105,.10,.095); LAT=(.55,.235,.15); LATL=(.80,.60,.50); GRN=(.30,.40,.27); GRL=(.80,.85,.76); PAPER=(1,1,1)
TX0,TX1,TY0,TY1=-13.75,13.75,-17.3,16.6       # tracked area in metres
X=lambda x:CX+x*S
Y=lambda y:CY-y*S
def solid(keys,thin,tol=.016,extra=0):
    L=unary_union([LineString([(a,b),(c,e)]).buffer(tol,cap_style=3) for k in keys for a,b,c,e in d[k]]); out=[]
    for p in (L.geoms if isinstance(L,MultiPolygon) else [L]):
        out.append(p)
        for r in p.interiors:
            q=Polygon(r)
            if q.buffer(-thin).is_empty: out.append(q)
    return unary_union(out)
def draw(c):
    def path(g):
        for p in (g.geoms if hasattr(g,'geoms') else [g]):
            if p.geom_type!='Polygon': continue
            for r in [p.exterior,*p.interiors]:
                for i,(x,y) in enumerate(r.coords): (c.move_to if i==0 else c.line_to)(X(x),Y(y))
                c.close_path()
    def fill(g,col,a=1): path(g); c.set_source_rgba(*col,a); c.set_fill_rule(cairo.FILL_RULE_EVEN_ODD); c.fill()
    def stroke(g,col,w,a=1,dash=None): path(g); c.set_source_rgba(*col,a); c.set_line_width(w); c.set_dash(dash or []); c.stroke(); c.set_dash([])
    def lines(k,col,w):
        c.set_source_rgb(*col); c.set_line_width(w); c.set_line_cap(cairo.LINE_CAP_ROUND)
        for a,b,e,f in d[k]: c.move_to(X(a),Y(b)); c.line_to(X(e),Y(f))
        c.stroke()
    c.set_line_join(cairo.LINE_JOIN_MITER)
    # ---- ground: lawn, beds, stone paving
    inner=box(-13.2,-16.0,13.2,16.0); ring=box(-9.37,-12.8,9.37,12.5); isl=box(-7.43,-10.7,7.43,10.6)
    pav=unary_union([ring.difference(isl),box(-1.3,-17.15,1.3,-9.0),box(-3.1,-10.8,3.1,-8.9),box(-7.5,2.15,-5.35,3.35),box(5.35,2.15,7.5,3.35)])
    beds=inner.difference(box(-12.1,-14.9,12.1,14.9)); plinth=unary_union([box(-5.94,3.1,5.94,9.1),box(-4.05,-6.3,4.05,9.0),box(-2.45,-8.98,2.45,-6)])
    lawn=inner.difference(pav).difference(beds).difference(plinth)
    fill(lawn,GRL,.62); fill(beds,GRL,1.0); fill(pav,LATL,.50)
    # every paving stone has its own size and tone: this is what the phone recognises
    y=-17.2; stones=[]
    while y<12.6:
        h=rng.choice([.42,.52,.64]); x=-9.6+rng.uniform(-.5,0)
        while x<9.6: w=rng.uniform(.5,1.25); stones.append((box(x,y,x+w,y+h),rng.random())); x+=w
        y+=h
    for b,t in stones:
        g=b.intersection(pav)
        if g.is_empty or g.area<.02: continue
        g=g.buffer(-.022,join_style=2)
        if g.is_empty: continue
        if t>.80: fill(g,LAT,.90)
        elif t>.52: fill(g,LAT,.42)
        elif t>.36: fill(g,PAPER,.85)
        stroke(g,LAT,.10,.75)
    # grass ticks
    c.set_source_rgb(*GRN); c.set_line_width(.16); m=lawn.buffer(-.18); n=0
    while n<620:
        x,y=rng.uniform(-12,12),rng.uniform(-14.8,14.8)
        if not m.contains(Point(x,y)): continue
        n+=1; s=rng.uniform(.10,.20)
        for a in (-.5,0,.45): c.move_to(X(x),Y(y)); c.line_to(X(x+math.sin(a)*s),Y(y+math.cos(a)*s*1.5))
    c.stroke()
    lines('curb',LAT,.16); fill(solid(['edge'],.16),INK,.8)
    # ---- planting, at the true positions
    for i,(nm,x,y,r) in enumerate(d['plants']):
        if nm.startswith('Plane'): continue
        tree=nm.startswith('Bezier'); r=min(r,.62) if not tree else 2.0; k=int(rng.integers(6,10)) if not tree else 15; ph=rng.uniform(0,6.28); pts=[]
        for j in range(k*8):
            a=j/(k*8)*2*math.pi; q=r*(.80+.20*abs(math.sin(a*k/2+ph))); pts.append((x+q*math.cos(a+ph),y+q*math.sin(a+ph)))
        g=Polygon(pts); dark='Red' in nm or 'Croton' in nm or 'Hib' in nm
        if tree: fill(g,GRN,.28)
        else: fill(g,GRN if not dark else LAT,.88 if i%3 else .55)
        stroke(g,INK,.14)
        c.set_source_rgb(*(INK if tree else PAPER)); c.set_line_width(.15 if tree else .13)
        for j in range(k): a=ph+j/k*2*math.pi; c.move_to(X(x+r*.15*math.cos(a)),Y(y+r*.15*math.sin(a))); c.line_to(X(x+r*.72*math.cos(a)),Y(y+r*.72*math.sin(a)))
        c.stroke()
    lines('planter',LAT,.22); fill(Point(-10.45,2.2).buffer(.22),INK)
    # ---- temple: plinth, steps, floor
    fill(plinth,PAPER); stroke(plinth,INK,.30)
    floor=unary_union([box(-5.41,3.75,5.41,8.56),box(-3.52,-5.81,3.52,8.5)]); fl=.6
    for i in range(-10,10):
        for j in range(-11,16):
            b=box(i*fl+.03,j*fl+.03,(i+1)*fl-.03,(j+1)*fl-.03).intersection(floor); t=rng.random()
            if b.is_empty or t<.45: continue
            fill(b,LAT,.12 if t<.75 else .26 if t<.92 else .48)
    c.save(); path(floor); c.clip(); c.set_source_rgba(*INK,.20); c.set_line_width(.08)
    for i in range(-30,31): c.move_to(X(i*fl),Y(-9)); c.line_to(X(i*fl),Y(10)); c.move_to(X(-7),Y(i*fl)); c.line_to(X(7),Y(i*fl))
    c.stroke(); c.restore()
    st=unary_union([LineString([(a,b),(e,f)]).buffer(.02) for a,b,e,f in d['steps']]); hull=[box(-1.95,-10.8,1.95,-8.98)]
    for sx in (-1,1): fill(box(min(sx*4.06,sx*5.46),1.2,max(sx*4.06,sx*5.46),3.1),PAPER)
    lines('steps',INK,.20)
    # ---- roofs and dome overhead, dashed
    c.set_source_rgba(*INK,.85); c.set_line_width(.16); c.set_dash([1.5,.8])
    for a,b,e,f in ((-6.44,2.8,6.44,9.6),(-4.55,-6.88,4.55,3.61),(-3.23,-6.48,3.23,3.61),(-2.6,-9.29,2.6,-6.07)): c.rectangle(X(a),Y(f),(e-a)*S,(f-b)*S); c.stroke()
    c.set_dash([])
    for r,w in ((1.43,.35),(1.18,.14),(.86,.14),(.5,.14)): c.arc(X(0),Y(5.58),r*S,0,7); c.set_line_width(w); c.stroke()
    for i in range(24): a=i*math.pi/12; c.move_to(X(.86*math.cos(a)),Y(5.58+.86*math.sin(a))); c.line_to(X(1.43*math.cos(a)),Y(5.58+1.43*math.sin(a)))
    c.set_line_width(.16); c.stroke()
    c.set_source_rgb(*INK); c.arc(X(0),Y(5.58),.2*S,0,7); c.fill()
    c.set_line_width(.22); c.rectangle(X(-1.98),Y(7.57),3.96*S,3.96*S); c.stroke()
    c.set_line_width(.14); c.set_dash([.9,.6]); c.rectangle(X(-2.75),Y(8.34),5.5*S,5.5*S); c.stroke(); c.set_dash([])
    for sx in(-1,1):
        for sy in(-1,1): c.arc(X(sx*1.72),Y(5.58+sy*1.72),.24*S,0,7); c.fill()
    # ---- walls cut at window height, solid
    fill(solid(['walls'],.22),INK); fill(solid(['pil'],.35),INK); fill(solid(['open'],.10),INK)
    for x in (-1.88,1.88):
        for y in (-8.66,-6.24): fill(box(x-.19,y-.19,x+.19,y+.19),INK)
    # windows: double line between the wall ends
    c.set_line_width(.13); c.set_source_rgb(*INK)
    for s in (-1,1):
        for yy in (1.02,-1.52,-4.1): 
            for q in(3.58,3.70): c.move_to(X(s*q),Y(yy-.62)); c.line_to(X(s*q),Y(yy+.62))
        for q in(5.48,5.60): c.move_to(X(s*q),Y(6.9)); c.line_to(X(s*q),Y(5.6))
        for x0,x1,ys in ((3.7,5.0,(8.62,8.74)),(2.35,3.3,(-5.84,-5.96)),(4.1,4.9,(3.66,3.78))):
            for q in ys: c.move_to(X(s*x0),Y(q)); c.line_to(X(s*x1),Y(q))
    for q in (8.62,8.74): c.move_to(X(-.6),Y(q)); c.line_to(X(.6),Y(q))
    c.stroke()
    # ---- compound wall
    cw=solid(['comp'],.34); fill(cw,INK); lines('comp',INK,.12)
    for nm,x,y,z in d['lamps']:
        if 'Lantern' in nm: c.set_source_rgb(*PAPER); c.arc(X(x),Y(y),.75,0,7); c.fill(); c.set_source_rgb(*INK); c.arc(X(x),Y(y),.75,0,7); c.set_line_width(.22); c.stroke(); c.arc(X(x),Y(y),.28,0,7); c.fill()
    for r,w in ((.42,.2),(.28,.14)): c.arc(X(2.55),Y(-11.4),r*S,0,7); c.set_source_rgb(*PAPER); c.fill_preserve(); c.set_source_rgb(*INK); c.set_line_width(w); c.stroke()
    c.arc(X(2.55),Y(-11.4),.1*S,0,7); c.fill()
def sheet(c):
    c.set_source_rgb(1,1,1); c.paint(); draw(c)
    def text(s,x,y,size,font='Source Sans 3',w=cairo.FONT_WEIGHT_NORMAL,al='l',sp=0,col=INK):
        c.select_font_face(font,cairo.FONT_SLANT_NORMAL,w); c.set_font_size(size); c.set_source_rgb(*col); tw=sum(c.text_extents(q)[4]+sp for q in s)-sp
        x=x-(tw if al=='r' else tw/2 if al=='c' else 0)
        for q in s: c.move_to(x,y); c.show_text(q); x+=c.text_extents(q)[4]+sp
        return tw
    b=Y(-17.3); y0=b+11; L=X(-13.475); R=X(13.475)
    text('Chandreshwar Mandeer',L,y0+3,8.6,'Lora'); 
    text('Ground plan, 1:150. The entrance is at the bottom.',L,y0+10.2,3.9)
    text('To see it in 3D: scan the code with your phone, tap Start camera,',L,y0+17.6,3.9); text('then point the phone at this plan and keep the whole wall in view.',L,y0+22.8,3.9)
    q=segno.make(URL,error='m'); n=q.symbol_size(border=0)[0]; z=27.5/n; qx,qy=R-27.5,b+4.5; c.set_source_rgb(0,0,0)
    for j,row in enumerate(q.matrix):
        for i,v in enumerate(row):
            if v: c.rectangle(qx+i*z,qy+j*z,z+.01,z+.01)
    c.fill()
if __name__=='__main__':
    sf=cairo.PDFSurface('Chandreshwar_Mandeer_AR_plan_A4.pdf',W*MM,H*MM); c=cairo.Context(sf); c.scale(MM,MM); sheet(c); sf.finish()
    k=9; im=cairo.ImageSurface(cairo.FORMAT_RGB24,W*k,H*k); c=cairo.Context(im); c.scale(k,k); sheet(c); im.write_to_png('marker_sheet.png')
    # the tracked area alone
    tw,th=(TX1-TX0)*S,(TY1-TY0)*S; k=1200/tw; im=cairo.ImageSurface(cairo.FORMAT_RGB24,1200,round(th*k)); c=cairo.Context(im); c.set_source_rgb(1,1,1); c.paint(); c.scale(k,k); c.translate(-X(TX0),-Y(TY1)); draw(c); im.write_to_png('marker_target.png'); print(tw,th,im.get_width(),im.get_height(),'bottom',Y(-17.3))
