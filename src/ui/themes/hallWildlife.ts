type Brush = CanvasRenderingContext2D
const tau = Math.PI * 2

export function moonBats(c: Brush, time: number) {
  c.save()
  c.scale(1/1672,1/941)
  c.globalCompositeOperation = 'source-over'
  c.fillStyle = '#281c3e'
  for (let i=0;i<4;i++) {
    const a = tau*time/30
    const orbit = a*2 + i*1.52
    const flap = Math.sin((83+i*4)*a+i*2)
    const size = .64+.15*Math.cos(orbit)+.14*Math.sin(a+i)
    c.save()
    c.translate(1103+Math.sin(orbit)*(135-11*i)+28*Math.sin(a),
      207+Math.cos(orbit)*43+Math.sin(3*orbit+i)*16+14*(i-1.5))
    c.rotate(.28*Math.sin(orbit)+.16*Math.sin(5*orbit))
    c.scale(size*(.62+.38*Math.abs(Math.cos(orbit))),size)
    c.beginPath()
    c.moveTo(-6,-11); c.lineTo(0,-6); c.lineTo(6,-11)
    c.quadraticCurveTo(8,3,0,14); c.quadraticCurveTo(-8,3,-6,-11)
    c.fill()
    for (const side of [-1,1]) {
      c.save()
      c.scale(side,1)
      const tip = flap*23-5, wrist = flap*10-8
      c.beginPath()
      c.moveTo(2,-2)
      c.quadraticCurveTo(17,0,21,wrist)
      c.quadraticCurveTo(36,wrist-4,49,tip)
      c.quadraticCurveTo(37,tip*.8-2,33,wrist+10)
      c.quadraticCurveTo(25,wrist+6,21,wrist*.55+10)
      c.quadraticCurveTo(10,4,8,12)
      c.lineTo(2,10); c.fill()
      c.restore()
    }
    c.restore()
  }
  c.restore()
}
