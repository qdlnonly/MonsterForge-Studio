from PySide6.QtGui import QImage,QPainter
from PySide6.QtSvg import QSvgRenderer
from pathlib import Path
from PySide6.QtCore import QRectF
from struct import pack
root=Path(__file__).parent
ico=root.parent/'desktop-host'/'app.ico'
svg=QSvgRenderer(str(root/'mark.svg'))
imgs=[]
for n in [16,24,32,48,64,128,256]:
    im=QImage(n,n,QImage.Format_ARGB32)
    im.fill(0)
    p=QPainter(im)
    p.setRenderHint(QPainter.Antialiasing)
    from PySide6.QtGui import QColor
    from PySide6.QtCore import Qt
    p.setPen(Qt.NoPen)
    p.setBrush(QColor('#16171b'))
    p.drawRoundedRect(QRectF(0,0,n,n),n*.22,n*.22)
    svg.render(p,QRectF(n*.06,n*.06,n*.88,n*.88))
    p.end()
    out=root/('icon%d.png'%n)
    im.save(str(out))
    imgs.append((n,out.read_bytes()))
pos=6+len(imgs)*16
with ico.open('wb') as f:
    f.write(pack('<HHH',0,1,len(imgs)))
    for n,b in imgs:
        f.write(pack('<BBBBHHII',n%256,n%256,0,0,1,32,len(b),pos))
        pos+=len(b)
    for n,b in imgs:f.write(b)
