// All dimensions refer to the unprojected 1600 × 856 cloth. Draw once
// into the cached material so the print cannot drift relative to the rim.
export function engrave(c, f) {
  const tau = 2 * Math.PI
  const { id, home, away, rim, gold } = f
  const dark = ['armored', 'dark-magic', 'pixel', 'christmas', 'halloween', 'cyberpunk'].includes(id)
  const ink = dark ? gold : home
  const foil = c.createLinearGradient(-440, -300, 410, 360)
  for (const [stop, color] of [[0, rim], [.26, gold], [.42, '#fff3cd'], [.55, rim], [.84, gold], [1, rim]]) foil.addColorStop(stop, color)
  function draw(path, color, opacity, width = 0) {
    c.globalAlpha = opacity
    const p = typeof path === 'string' ? new Path2D(path) : path
    if (width) {
      c.strokeStyle = color
      c.lineWidth = width
      c.stroke(p)
    } else {
      c.fillStyle = color
      c.fill(p)
    }
  }
  function ring(radius, color, opacity, width, x = 0, y = 0) {
    const circle = new Path2D()
    circle.arc(x, y, radius, 0, tau)
    draw(circle, color, opacity, width)
  }
  function radial(count, paint) {
    c.save()
    c.scale(.82, 1)
    for (let i = 0; i < count; i++) {
      paint(i)
      c.rotate(tau / count)
    }
    c.restore()
  }
  function repeat(step, paint) {
    for (let x = -Math.floor(640 / step) * step; x <= 640; x += step) {
      c.save()
      c.translate(x, 0)
      paint()
      c.restore()
    }
  }

  c.save()
  c.translate(800, 428)
  c.lineJoin = 'round'
  const wash = c.createRadialGradient(0, 0, 30, 0, 0, 530)
  wash.addColorStop(0, home + '36')
  wash.addColorStop(.58, home + '15')
  wash.addColorStop(1, home + '00')
  c.fillStyle = wash
  c.fillRect(-800, -428, 1600, 856)

  if (id === 'dark-magic' || id === 'european-classical' || id === 'winter-snow' || id === 'halloween') {
    radial(1, () => {
      ring(316, rim, .32, 16)
      ring(324, foil, .8, 3)
      ring(307, ink, .6, 2)
      ring(118, ink, .38, 2)
    })
    if (id === 'dark-magic') {
      radial(12, i => {
        draw('M0 -305L39 -236 0 -178 -39 -236Z', i % 2 ? home : away, .10)
        draw('M0 -305L39 -236 0 -178 -39 -236ZM0 -290V-194', foil, .68, 2)
        ring(8, gold, .7, 2, 0, -235)
        if (!(i % 2)) draw('M0 -259L224 129H-224Z', home, .3, 2)
      })
    } else if (id === 'european-classical') {
      radial(12, i => {
        const panel = 'M0 -40Q-109 -209 0 -304Q109 -209 0 -40Z'
        draw(panel, i % 2 ? away : home, .13)
        draw(panel, rim, .37, 4)
        draw('M0 -98Q-73 -205 0 -279Q73 -205 0 -98Z', foil, .92, 3)
        draw('M0 -167L21 -216 0 -251 -21 -216Z', rim, .28)
      })
    } else if (id === 'winter-snow') {
      radial(6, () => {
        const crystal = 'M0 -35V-300M-55 -260L0 -205 55 -260M-68 -208L0 -140 68 -208M-32 -121L0 -89 32 -121'
        draw(crystal, rim, .55, 11)
        draw(crystal, '#ffffff', .88, 5)
        draw('M0 -110L85 -202 94 -167Z', home, .13)
      })
    } else {
      radial(16, () => {
        draw('M0 0V-306M0 -294Q52 -257 112.51 -271.62M0 -217Q40 -185 83.04 -200.48M0 -154Q29 -129 58.93 -142.28', home, .29, 2)
        draw('M0 -324L6 -315 0 -305 -6 -315Z', gold, .9)
      })
      draw('M72 -90A116 116 0 1 0 81 83A101 101 0 0 1 72 -90Z', gold, .32)
    }
  } else if (id === 'chinese-classical' || id === 'rainy-courtyard' || id === 'summer-beach') {
    if (id === 'chinese-classical') {
      ring(136, away, .13, 0, 0, -63)
      for (let j = 0; j < 3; j++) {
        c.save()
        c.translate(-j * 260, j * 49)
        repeat(340, () => {
          draw('M-20 0L45 -57 63 -50 103 -94 129 -82 195 -156 219 -120 232 -121 282 -50 330 -72 388 0Z', home, .06 + .035 * j)
          draw('M-10 5Q80 -6 166 4T340 1', gold, .58, 2)
        })
        c.restore()
      }
    } else if (id === 'rainy-courtyard') {
      for (const [x, y, size] of [[-374, -121, 177], [372, 96, 188], [0, 7, 268], [-565, 237, 96], [580, -255, 104]]) {
        c.save()
        c.translate(x, y)
        c.scale(1, .61)
        for (const r of [size, size - 7, size * .72, size * .57]) ring(r, home, .27, 2)
        draw('M0 0L-61 -38A72 72 0 1 0 -27 -67Z', home, .17)
        c.restore()
      }
    } else {
      for (let j = 0; j < 5; j++) {
        c.save()
        c.translate(-800, 230 - j * 98)
        draw('M0 0Q180 -106 400 0T800 0T1200 0T1600 0V-260H0Z', home, .067)
        draw('M0 0Q180 -106 400 0T800 0T1200 0T1600 0', '#ffffed', .72, 4)
        c.restore()
      }
      radial(16, () => draw('M0 -254Q-56 -166 0 -45Q56 -166 0 -254Z', gold, .55, 3))
    }
  } else if (id === 'cute' || id === 'valentines' || id === 'christmas') {
    radial(1, () => {
      ring(277, rim, .25, 16)
      ring(289, ink, .36, 2)
      ring(266, ink, .36, 2)
    })
    radial(id === 'christmas' ? 32 : 48, i => {
      if (id === 'christmas') {
        draw('M-14 -274Q-37 -295 -26 -326Q7 -305 -14 -274M-14 -274Q-23 -250 4 -232Q22 -258 -14 -274', home, .32)
        draw('M-14 -274L-23 -313M-14 -274L2 -240', gold, .52, 2)
        if (!(i % 2)) ring(9, '#e44a47', .82, 0, 4, -279)
      } else {
        draw('M-19 -282Q0 -344 19 -282', ink, .32, 2)
        ring(5, gold, .95, 0, 0, -296)
        if (!(i % 4)) draw('M0 -190C-64 -225 -22 -264 0 -234C22 -264 64 -225 0 -190Z', away, .21)
      }
    })
  } else if (id === 'paper') {
    c.setLineDash([6, 9])
    draw('M-760 160C-310 -480 -10 360 134 60S-295 -76 24 126Q310 289 770 -173', home, .48, 2)
    c.setLineDash([])
    draw('M-220 -32L210 -219 60 196 -27 47Z', '#fffdf1', .58)
    draw('M-220 -32L210 -219 60 196 -27 47ZM-27 47L210 -219 -90 15 -65 126 -27 47', home, .29, 3)
  } else if (id === 'pixel') {
    for (const s of [-1, 1]) {
      c.save()
      c.scale(s, 1)
      draw('M0 230H44V186H88V142H132V98H176V54H220V10H264V-166H220V-210H44V-166H0', home, .15)
      draw('M0 230H44V186H88V142H132V98H176V54H220V10H264V-166H220V-210H44V-166H0', gold, .38, 9)
      c.restore()
    }
  }

  if (id === 'armored') {
    for (const y of [-96, 0, 96]) {
      c.save()
      c.translate(0, y)
      draw('M-174 -88L0 6 174 -88V-32L0 62 -174 -32Z', foil, .25)
      draw('M-174 -88L0 6 174 -88', gold, .42, 3)
      c.restore()
    }
  } else if (id === 'modern-city') {
    draw('M-680 74H-466V16H-400V-46H-330V44H-159V-108H-75V-64H-27V-174H0V-242V-174H27V31H72V-86H196V24H310V-54H408V52H680', home, .25, 4)
    repeat(40, () => draw('M-11 88h22m-22 12h22m-22 12h22', ink, .26, 4))
  } else if (id === 'cyberpunk') {
    radial(6, () => {
      draw('M-133 -230H133M-119 -214H119M-84 -207H32L56 -183H96', home, .46, 3)
      draw('M-48 -232V-272L-16 -304V-332M-23 -232V-267L30 -320H98', away, .36, 4)
      ring(7, gold, .52, 3, 104, -320)
    })
  }
  for (const side of [-1, 1]) {
    c.save()
    c.scale(1, side)
    const tint = side > 0 ? home : away
    draw('M-678 392H678', '#120e1d', .28, 8)
    draw('M-678 390H678', foil, .74, 3)
    draw('M-678 399H678', tint, .52, 2)
    const pattern = {
      'chinese-classical': 'M-32 381h48v-21h-31v11h19M16 381h16',
      'summer-beach': 'M-32 380Q-16 348 0 372T32 380M-22 382Q-12 366 0 380',
      'rainy-courtyard': 'M-32 380Q-10 378 0 355Q10 378 32 380M0 355V382',
      'european-classical': 'M-32 378Q-5 352 0 382Q5 352 32 378M0 382L-6 362 0 352 6 362Z',
      pixel: 'M-32 378H-16V362H0V378H16V362H32',
      armored: 'M-26 382L-12 361H-2L-16 382ZM0 382L14 361H24L10 382Z',
      cyberpunk: 'M-32 378H-6L8 364H32M-32 370H-10L4 356',
      paper: 'M-30 376H-12M-2 376H28',
      christmas: 'M-32 360Q0 396 32 360M0 367V384M-8 376H8',
    }[id] ?? 'M-32 374Q-16 358 0 374T32 374M0 364L6 374 0 384 -6 374Z'
    repeat(64, () => draw(pattern, tint, .47, id === 'pixel' ? 5 : 2))
    c.restore()
  }
  c.restore()
}
