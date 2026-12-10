# Anime-style mascot posters, one per state (draft art, not used by the app yet).
# Usage: python3 gen.py <out_dir>   -> writes <state>.svg for every state.
import math, random, sys, os

INK = '#06120c'
BR = 'M63.7076 110.284C60.8481 113.885 55.0502 111.912 54.9813 107.314L53.9738 40.0627L99.1935 40.0627C107.384 40.0627 111.952 49.5228 106.859 55.9374L63.7076 110.284Z'
TL = 'M45.317 2.07103C48.1765 -1.53037 53.9745 0.442937 54.0434 5.041L54.4849 72.2922H9.83113C1.64038 72.2922 -2.92775 62.8321 2.1655 56.4175L45.317 2.07103Z'


def mix(c1, c2, t):
    """Blend two #rrggbb colours: t=0 -> c1, t=1 -> c2."""
    a = [int(c1[i:i + 2], 16) for i in (1, 3, 5)]
    b = [int(c2[i:i + 2], 16) for i in (1, 3, 5)]
    return '#' + ''.join(f'{round(x + (y - x) * t):02x}' for x, y in zip(a, b))


# Per-state design. look = pupil offset, lid = how far the upper lid drops (0 open),
# brows = (left, right) style, eyes = normal|happy|star|teary, mouth key, sfx text, extras.
STATES = {
    'idle':      dict(c='#3ECF8E', look=(0, 0), lid=0, brows=('soft', 'soft'), eyes='normal', mouth='smile', sfx='ジー', extras=[]),
    'thinking':  dict(c='#38BDF8', look=(2.2, -3), lid=0, brows=('flat', 'raised'), eyes='normal', mouth='hmm', sfx='ムム…', extras=['dots']),
    'talking':   dict(c='#3ECF8E', look=(0, 0.5), lid=0, brows=('soft', 'soft'), eyes='normal', mouth='talk', sfx='ペラペラ', extras=['lines']),
    'dodging':   dict(c='#FB923C', look=(-3.2, 0.5), lid=0, brows=('worried', 'worried'), eyes='normal', mouth='grit', sfx='ギクッ', extras=['sweat']),
    'smug':      dict(c='#F43F5E', look=(2.5, 3), lid=5.5, brows=('angry', 'raised'), eyes='normal', mouth='smirk', sfx='フフン', extras=['glint']),
    'exploding': dict(c='#FACC15', look=(0, 0), lid=0, brows=('happy', 'happy'), eyes='happy', mouth='roar', sfx='ドカーン!', extras=['boom']),
    'sad':       dict(c='#7C8BA1', look=(0, 2.5), lid=1.5, brows=('worried', 'worried'), eyes='teary', mouth='wobble', sfx='ガーン', extras=['tears', 'gloom']),
    # In-game animation frames (character-only renders)
    'talking_mid':    dict(c='#3ECF8E', look=(0, 0.5), lid=0, brows=('soft', 'soft'), eyes='normal', mouth='talkmid', sfx='ペラペラ', extras=['lines']),
    'talking_closed': dict(c='#3ECF8E', look=(0, 0.5), lid=0, brows=('soft', 'soft'), eyes='normal', mouth='smile', sfx='ペラペラ', extras=['lines']),
    'idle_blink':     dict(c='#3ECF8E', look=(0, 0), lid=0, brows=('soft', 'soft'), eyes='blink', mouth='smile', sfx='ジー', extras=[]),
    'krillion':  dict(c='#E879F9', look=(0, 0), lid=0, brows=('happy', 'happy'), eyes='star', mouth='roar', sfx='キラーン!', extras=['boom', 'rainbow']),
}

BROWS = {
    # Left-eye coords (right eye is mirrored). Inner corner = +x.
    'soft':    'M-9 -15.5 Q0 -17.5 9 -14.5 L8.6 -12.8 Q0 -15.6 -8.6 -13.8Z',
    'flat':    'M-9 -15 L9 -15 L9 -13.2 L-9 -13.2Z',
    'raised':  'M-9 -16 Q0 -21 9 -18 L8.6 -16.2 Q0 -19 -8.6 -14.2Z',
    'angry':   'M-9 -16 L9 -12 L8.4 -10.2 L-8.6 -14.2Z',
    'worried': 'M-9 -12.5 L9 -17 L9.4 -15.2 L-8.6 -10.7Z',
    'happy':   'M-9 -17 Q0 -21.5 9 -17.5 L8.6 -15.8 Q0 -19.6 -8.6 -15.2Z',
}

MOUTHS = {
    'smile': '<path d="M46 63.5 Q55.5 72 65 63" stroke="{ink}" stroke-width="2.6" fill="none" stroke-linecap="round"/>'
             '<path d="M58.5 65.5 L61 65 L59.8 68Z" fill="#fff" stroke="{ink}" stroke-width="0.5"/>',
    'hmm':   '<path d="M47 66 Q52 64 56 66 T65 65" stroke="{ink}" stroke-width="2.6" fill="none" stroke-linecap="round"/>',
    'talk':  '<path d="M47 63 Q55.5 61.5 64 62.5 Q63 72 55.5 72.5 Q48 72 47 63Z" fill="#2a0710" stroke="{ink}" stroke-width="1.3"/>'
             '<path d="M50 69 Q55.5 66 61 68.5 Q58.5 72 55.5 72 Q52 72 50 69Z" fill="#ff5e86"/>'
             '<path d="M49.5 63.2 L52 63 L50.8 66.2Z" fill="#fff" stroke="{ink}" stroke-width="0.5"/>',
    'grit':  '<rect x="45" y="62" width="21" height="9.5" rx="3" fill="#fff" stroke="{ink}" stroke-width="1.6"/>'
             '<path d="M45.5 66.8 H65.5 M50 62.3 V71.3 M55.5 62.3 V71.3 M61 62.3 V71.3" stroke="{ink}" stroke-width="0.9"/>',
    'smirk': '<path d="M46 66.5 Q56 69.5 65.5 60.5" stroke="{ink}" stroke-width="2.8" fill="none" stroke-linecap="round"/>'
             '<path d="M60 64.6 L62.8 63.2 L62.4 66.6Z" fill="#fff" stroke="{ink}" stroke-width="0.5"/>',
    'roar':  '<path d="M43 61.5 Q55.5 59.5 68 60.5 Q66.5 75.5 55.5 76 Q44.5 75.5 43 61.5Z" fill="#2a0710" stroke="{ink}" stroke-width="1.4"/>'
             '<path d="M47.5 70.5 Q55.5 65.5 63.5 70 Q60 75.5 55.5 75.5 Q50.5 75.5 47.5 70.5Z" fill="#ff5e86"/>'
             '<path d="M45.6 61.7 L48.6 61.4 L47.2 66Z M62.4 60.8 L65.4 60.9 L64 65.4Z" fill="#fff" stroke="{ink}" stroke-width="0.5"/>',
    'talkmid': '<path d="M48 63 Q55.5 62 63 62.8 Q62 68.5 55.5 69 Q49 68.5 48 63Z" fill="#2a0710" stroke="{ink}" stroke-width="1.3"/>'
               '<path d="M51 66.6 Q55.5 64.8 60 66.4 Q58 68.6 55.5 68.6 Q52.5 68.6 51 66.6Z" fill="#ff5e86"/>',
    'wobble': '<path d="M46 69 q2.4 -3.6 4.8 0 t4.8 0 t4.8 0 t4.8 0" stroke="{ink}" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
}

SCLERA = 'M-9 -6 Q-2 -12 9 -9 Q11 0 8 8 Q0 12 -8 8 Q-11 1 -9 -6Z'


def star_path(cx, cy, r, inner=0.42, n=5):
    pts = []
    for i in range(n * 2):
        ang = math.pi / n * i - math.pi / 2
        rr = r if i % 2 == 0 else r * inner
        pts.append(f'{cx + rr * math.cos(ang):.2f},{cy + rr * math.sin(ang):.2f}')
    return 'M' + ' L'.join(pts) + 'Z'


def eye(cx, cy, m, st, body, brow_key, uid):
    """One big anime eye; m=1 left eye, m=-1 mirrored right eye."""
    g = [f'<g transform="translate({cx} {cy}) scale({m * 1.18} 1.18)">']
    mode = st['eyes']
    if mode == 'blink':
        g.append(f'<path d="M-10 0 Q0 6 10 -1" stroke="{INK}" stroke-width="3.2" fill="none" stroke-linecap="round"/>')
        g.append(f'<path d="M9 -1 l3.2 -1.6 M7.6 1.4 l3 0.4" stroke="{INK}" stroke-width="1.1" stroke-linecap="round"/>')
    elif mode == 'happy':
        # Squeezed-shut ^ eyes with lashes
        g.append(f'<path d="M-10 4 Q-1 -11 10 2" stroke="{INK}" stroke-width="3.4" fill="none" stroke-linecap="round"/>')
        g.append(f'<path d="M9 1.5 l3.4 -1.2 M7.8 -1.8 l3 -2.4" stroke="{INK}" stroke-width="1.2" stroke-linecap="round"/>')
    else:
        lx, ly = st['look']
        g.append(f'<path d="{SCLERA}" fill="#fff" stroke="{INK}" stroke-width="1"/>')
        g.append(f'<clipPath id="ce{uid}"><path d="{SCLERA}"/></clipPath><g clip-path="url(#ce{uid})">')
        if mode == 'star':
            g.append(f'<path d="{star_path(0.5, 1, 9.5)}" fill="url(#rainbowIris)" stroke="{INK}" stroke-width="0.9"/>')
            g.append(f'<path d="{star_path(0.5, 1, 4.2)}" fill="#fff"/>')
        else:
            g.append(f'<g transform="translate({lx * m} {ly})">')  # undo mirror so both eyes look the same way
            g.append('<ellipse cx="0.5" cy="1" rx="7.2" ry="9.2" fill="url(#iris)"/>')
            g.append(f'<ellipse cx="0.5" cy="1" rx="7.2" ry="9.2" fill="none" stroke="{INK}" stroke-width="0.9"/>')
            g.append('<ellipse cx="0.5" cy="1.6" rx="3.2" ry="4.6" fill="#020a06"/>')
            g.append('<path d="M-4.5 5.5 Q0.5 9 5.5 5.5" stroke="#eafff5" stroke-width="0.8" fill="none" opacity="0.9"/>')
            g.append('</g>')
        if mode == 'teary':
            g.append('<path d="M-12 4 Q0 1 12 4 V14 H-12Z" fill="#9fdcff" opacity="0.75"/>')
            g.append('<path d="M-7 5 Q0 3 7 5" stroke="#fff" stroke-width="0.9" fill="none"/>')
        g.append('<path d="M-12 -12 H12 V-4 Q0 -7 -12 -3Z" fill="#0a2a1b" opacity="0.35"/>')
        lid = st['lid']
        if lid:
            # Heavy upper lid, painted in the body colour
            g.append(f'<path d="M-13 -14 H13 V{-8 + lid} Q0 {-9 + lid} -13 {-5 + lid}Z" fill="{body}"/>')
        g.append('</g>')
        if mode != 'star':
            g.append('<ellipse cx="-2.6" cy="-3.2" rx="2.9" ry="3.6" fill="#fff" transform="rotate(-20 -2.6 -3.2)"/>')
            g.append('<circle cx="3.6" cy="4.6" r="1.4" fill="#fff"/>')
            g.append('<path d="M3.4 -5.6 l0.6 1.6 l1.6 0.6 l-1.6 0.6 l-0.6 1.6 l-0.6 -1.6 l-1.6 -0.6 l1.6 -0.6Z" fill="#fff"/>')
        else:
            g.append('<circle cx="-4" cy="-4" r="1.6" fill="#fff"/>')
        lid = st['lid']
        g.append(f'<g transform="translate(0 {lid * 0.9})">')
        g.append(f'<path d="M-10 -5 Q-2 -13.5 10 -9.5 L13 -12.5 L11.2 -7.5 Q2 -10.5 -9 -3.5Z" fill="{INK}"/>')
        g.append(f'<path d="M9.5 -8.5 l3.5 0.2 M8.8 -6.4 l3.2 1.2" stroke="{INK}" stroke-width="1.1" stroke-linecap="round"/>')
        g.append('</g>')
        g.append(f'<path d="M-6 9.2 Q0 11 6 8.6" stroke="{INK}" stroke-width="0.9" fill="none" stroke-linecap="round"/>')
    g.append(f'<path d="{BROWS[brow_key]}" fill="{INK}" stroke="#eafff5" stroke-width="0.7" paint-order="stroke"/>')
    g.append('</g>')
    return ''.join(g)


def sparkle(x, y, r, col='#fff'):
    return (f'<path d="M{x} {y - r} Q{x + r * 0.15} {y - r * 0.15} {x + r} {y} Q{x + r * 0.15} {y + r * 0.15} {x} {y + r} '
            f'Q{x - r * 0.15} {y + r * 0.15} {x - r} {y} Q{x - r * 0.15} {y - r * 0.15} {x} {y - r}Z" fill="{col}" filter="url(#glow)"/>')


def build(name, st, char=False):
    random.seed(7)
    C = st['c']
    rainbow = 'rainbow' in st['extras']
    gloom = 'gloom' in st['extras']
    light, dark, deep = mix(C, '#ffffff', 0.45), mix(C, '#000000', 0.3), mix(C, '#000000', 0.55)
    W, cx, cy = 1000, 500, 480
    o = []
    a = o.append
    if char:
        a('<svg xmlns="http://www.w3.org/2000/svg" viewBox="50 20 900 900" width="900" height="900">')
    else:
        a(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {W}" width="{W}" height="{W}">')
    a(f'''<defs>
  <radialGradient id="bg" cx="50%" cy="48%" r="65%">
    <stop offset="0" stop-color="{mix(C, '#000000', 0.45)}"/>
    <stop offset="0.35" stop-color="{mix(C, '#000000', 0.78)}"/>
    <stop offset="1" stop-color="#040b07"/>
  </radialGradient>
  <radialGradient id="aura" cx="50%" cy="50%" r="50%">
    <stop offset="0" stop-color="{mix(C, '#ffffff', 0.7)}" stop-opacity="0.9"/>
    <stop offset="0.4" stop-color="{C}" stop-opacity="0.45"/>
    <stop offset="1" stop-color="{C}" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="iris" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="{mix(C, '#000000', 0.85)}"/>
    <stop offset="0.35" stop-color="{mix(C, '#000000', 0.45)}"/>
    <stop offset="0.75" stop-color="{C}"/>
    <stop offset="1" stop-color="{mix(C, '#ffffff', 0.8)}"/>
  </linearGradient>
  <linearGradient id="rainbowIris" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#ff5f6d"/><stop offset="0.3" stop-color="#facc15"/>
    <stop offset="0.6" stop-color="#3ecf8e"/><stop offset="1" stop-color="#38bdf8"/>
  </linearGradient>
  <linearGradient id="bodyTL" x1="0" y1="0" x2="1" y2="1">
    {('<stop offset="0" stop-color="#ff8fb1"/><stop offset="0.35" stop-color="#facc15"/><stop offset="0.7" stop-color="#3ecf8e"/><stop offset="1" stop-color="#38bdf8"/>') if rainbow else
     f'<stop offset="0" stop-color="{light}"/><stop offset="0.45" stop-color="{C}"/><stop offset="1" stop-color="{mix(C, "#000000", 0.12)}"/>'}
  </linearGradient>
  <linearGradient id="bodyBR" x1="0" y1="0" x2="1" y2="1">
    {('<stop offset="0" stop-color="#38bdf8"/><stop offset="0.5" stop-color="#a78bfa"/><stop offset="1" stop-color="#e879f9"/>') if rainbow else
     f'<stop offset="0" stop-color="{mix(C, "#000000", 0.08)}"/><stop offset="1" stop-color="{dark}"/>'}
  </linearGradient>
  <pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <circle cx="7" cy="7" r="2.2" fill="{C}"/>
  </pattern>
  <radialGradient id="dotfade" cx="50%" cy="50%" r="50%">
    <stop offset="0.3" stop-color="#000"/><stop offset="1" stop-color="#fff"/>
  </radialGradient>
  <mask id="dotmask"><rect width="1000" height="1000" fill="url(#dotfade)"/></mask>
  <clipPath id="cTL"><path d="{TL}"/></clipPath>
  <clipPath id="cBR"><path d="{BR}"/></clipPath>
  <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
    <feGaussianBlur stdDeviation="14" result="b"/>
    <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
</defs>''')
    if not char:
        a(f'<rect width="{W}" height="{W}" fill="url(#bg)"/>')
        a(f'<rect width="{W}" height="{W}" fill="url(#dots)" opacity="0.18" mask="url(#dotmask)"/>')

    if char:
        pass  # no background in the in-game character
    elif gloom:
        # Sad: vertical gloom lines instead of a burst
        for i in range(70):
            x = random.uniform(0, W)
            h = random.uniform(200, 700)
            a(f'<rect x="{x:.0f}" y="0" width="{random.uniform(2, 7):.1f}" height="{h:.0f}" fill="#c9d4e3" opacity="{random.uniform(0.08, 0.3):.2f}"/>')
    else:
        n = 220 if 'boom' in st['extras'] else 150
        for i in range(n):
            ang = random.uniform(0, 2 * math.pi)
            inner = random.uniform(300, 430)
            wid = random.uniform(0.004, 0.02)
            x1, y1 = cx + 900 * math.cos(ang - wid), cy + 900 * math.sin(ang - wid)
            x2, y2 = cx + 900 * math.cos(ang + wid), cy + 900 * math.sin(ang + wid)
            xt, yt = cx + inner * math.cos(ang), cy + inner * math.sin(ang)
            col = (f'hsl({int(math.degrees(ang)) % 360} 95% 70%)' if rainbow else '#f2fff8') if i % 5 else C
            a(f'<polygon points="{x1:.1f},{y1:.1f} {x2:.1f},{y2:.1f} {xt:.1f},{yt:.1f}" fill="{col}" opacity="{random.uniform(0.25, 0.7):.2f}"/>')

    if not char:
        a(f'<circle cx="{cx}" cy="{cy}" r="{400 if "boom" in st["extras"] else 360}" fill="url(#aura)"/>')
    if not gloom and not char:
        pts = []
        spikes = 24 if 'boom' in st['extras'] else 18
        for i in range(spikes * 2):
            ang = math.pi * i / spikes
            r = 330 if i % 2 else random.uniform(400, 480 if 'boom' in st['extras'] else 450)
            pts.append(f'{cx + r * math.cos(ang):.1f},{cy + r * math.sin(ang):.1f}')
        a(f'<polygon points="{" ".join(pts)}" fill="{C}" opacity="{0.3 if "boom" in st["extras"] else 0.16}"/>')

    # ---- The bolt ----
    S = 5.6
    TX, TY = cx - 54.5 * S, cy - 56.5 * S
    tilt = {'thinking': -6, 'dodging': -10, 'smug': 7, 'sad': -4, 'talking': 3}.get(name, 0)
    a(f'<g transform="rotate({tilt} {cx} {cy}) translate({TX:.1f} {TY:.1f}) scale({S})">')
    a(f'<g transform="translate(2.2 2.6)" fill="{INK}"><path d="{BR}"/><path d="{TL}"/></g>')
    a(f'<g fill="none" stroke="{INK}" stroke-width="4.2" stroke-linejoin="round"><path d="{BR}"/><path d="{TL}"/></g>')
    a(f'<path d="{BR}" fill="url(#bodyBR)"/>')
    a('<g clip-path="url(#cBR)">')
    a(f'<polygon points="54,40 70,40 66,113 54,113" fill="{deep}" opacity="0.5"/>')
    a('<polygon points="80,40 112,40 112,52 74,64" fill="#ffffff" opacity="0.25"/>')
    a(f'<path d="{BR}" fill="none" stroke="{mix(C, "#ffffff", 0.8)}" stroke-width="1.4" transform="translate(-0.9 0.9)" opacity="0.8"/>')
    a('</g>')
    a(f'<path d="{TL}" fill="url(#bodyTL)"/>')
    a('<g clip-path="url(#cTL)">')
    a(f'<polygon points="40,0 56,0 56,73 30,73" fill="{dark}" opacity="0.4"/>')
    a('<polygon points="44,4 49,4 14,54 6,56" fill="#ffffff" opacity="0.75"/>')
    a('<polygon points="50,10 52,10 22,52 19,52" fill="#ffffff" opacity="0.5"/>')
    a('</g>')

    lb, rb = st['brows']
    # Lid colours match the half each eye sits on.
    a(eye(36, 51.5, 1, st, mix(C, '#ffffff', 0.12) if not rainbow else '#facc15', lb, 'L'))
    a(eye(74, 51, -1, st, mix(C, '#000000', 0.12) if not rainbow else '#a78bfa', rb, 'R'))
    a(MOUTHS[st['mouth']].format(ink=INK))

    # Blush (not when sad/dodging)
    if name not in ('sad', 'dodging'):
        for bx, by in ((22, 62.5), (85, 61)):
            a(f'<ellipse cx="{bx}" cy="{by}" rx="6" ry="2.8" fill="#ff7aa2" opacity="0.5"/>')
            for k in range(3):
                a(f'<path d="M{bx - 3.5 + k * 2.6} {by + 1.8} l1.6 -3.6" stroke="#e0436d" stroke-width="0.7" stroke-linecap="round"/>')
    ex = st['extras']
    if 'sweat' in ex:
        a(f'<path d="M92 26 q6 9 0 14 q-6 -5 0 -14Z" fill="#9fdcff" stroke="{INK}" stroke-width="1"/>')
        a('<path d="M91 31 q-1.6 3 0 5" stroke="#fff" stroke-width="0.9" fill="none"/>')
        a(f'<path d="M84 40 q4 6 0 9 q-4 -3 0 -9Z" fill="#9fdcff" stroke="{INK}" stroke-width="0.8"/>')
    if 'tears' in ex:
        for tx in (27, 33, 77, 83):
            a(f'<path d="M{tx} 60 q-2 14 1 30" stroke="#9fdcff" stroke-width="2.6" fill="none" stroke-linecap="round" opacity="0.9"/>')
    if 'glint' in ex:
        a('<path d="M64 58 l0.8 2.2 l2.2 0.8 l-2.2 0.8 l-0.8 2.2 l-0.8 -2.2 l-2.2 -0.8 l2.2 -0.8Z" fill="#fff" filter="url(#glow)"/>')
    if 'lines' in ex:
        # Little "talking" emphasis marks by the mouth
        a(f'<path d="M70 66 l6 -2 M70.5 70 l6.5 1 M69 74 l5 3" stroke="{INK}" stroke-width="1.4" stroke-linecap="round"/>')
    a('<path d="M46 -6 l1.2 3.4 l3.4 1.2 l-3.4 1.2 l-1.2 3.4 l-1.2 -3.4 l-3.4 -1.2 l3.4 -1.2Z" fill="#fff" filter="url(#glow)"/>')
    a('</g>')

    if 'dots' in ex:
        for x, y, r in ((790, 300, 16), (840, 240, 24), (905, 160, 36)):
            a(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{C}" stroke="{INK}" stroke-width="6"/>')
            a(f'<circle cx="{x - r * 0.3}" cy="{y - r * 0.3}" r="{r * 0.25}" fill="#fff" opacity="0.7"/>')

    # Electric arcs (fewer and dimmer when sad)
    arcs = [
        (175, 300, [(-40, -20), (20, -30), (-35, -25), (25, -35)]),
        (820, 390, [(40, -15), (-15, -30), (45, -20), (-10, -35)]),
        (835, 640, [(35, 25), (-20, 25), (40, 30)]),
        (165, 650, [(-40, 15), (20, 30), (-45, 20)]),
        (520, 120, [(15, -40), (-25, -10), (20, -35)]),
        (470, 850, [(-15, 40), (25, 10), (-20, 35)]),
    ]
    for i, (x, y, steps) in enumerate(arcs[:2] if gloom else arcs):
        d = f'M{x} {y}'
        for dx, dy in steps:
            x += dx; y += dy
            d += f' L{x} {y}'
        col = f'hsl({i * 60} 95% 65%)' if rainbow else C
        a(f'<path d="{d}" stroke="{col}" stroke-width="12" fill="none" stroke-linejoin="round" stroke-linecap="round" opacity="0.45" filter="url(#glow)"/>')
        a(f'<path d="{d}" stroke="#f4fff9" stroke-width="4.5" fill="none" stroke-linejoin="round" stroke-linecap="round" opacity="{0.4 if gloom else 1}"/>')

    if not gloom and not char:
        spark = ((230, 200, 30), (790, 230, 22), (860, 820, 34), (130, 520, 18), (700, 900, 16), (310, 860, 24), (900, 520, 14))
        if 'boom' in ex:
            spark += ((120, 140, 40), (930, 940, 28), (80, 880, 22), (600, 60, 26))
        for i, (x, y, r) in enumerate(spark):
            a(sparkle(x, y, r, f'hsl({i * 47 % 360} 100% 80%)' if rainbow else '#fff'))

    # Manga SFX, thick ink outline, tilted
    size = 150 if len(st['sfx']) <= 3 else (115 if len(st['sfx']) <= 4 else 98)
    sfx_fill = 'url(#bodyTL)' if rainbow else C
    # Thinking puts its thought bubbles top-right, so its SFX goes top-left.
    pos = 'translate(250 175) rotate(-10)' if 'dots' in ex else f'translate({730 - max(0, len(st["sfx"]) - 3) * 35} 205) rotate(12)'
    a(f'<g transform="{pos}" font-family="Hiragino Sans, Hiragino Kaku Gothic ProN, Yu Gothic, Meiryo, Noto Sans CJK JP, Noto Sans JP, sans-serif" font-weight="900" font-size="{size}" text-anchor="middle">')
    a(f'<text stroke="{INK}" stroke-width="26" stroke-linejoin="round" fill="{INK}">{st["sfx"]}</text>')
    a(f'<text stroke="#fff" stroke-width="10" stroke-linejoin="round" fill="#fff">{st["sfx"]}</text>')
    a(f'<text fill="{sfx_fill}">{st["sfx"]}</text>')
    a('</g>')
    a('</svg>')
    return '\n'.join(o)


if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    # In-game character frames (transparent background)
    char_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'char')
    os.makedirs(char_dir, exist_ok=True)
    for name, st in STATES.items():
        with open(os.path.join(char_dir, f'{name}.svg'), 'w') as f:
            f.write(build(name.split('_')[0], st, char=True))
    for name, st in STATES.items():
        if '_' in name:
            continue  # animation frames only exist as character renders
        with open(os.path.join(out, f'{name}.svg'), 'w') as f:
            f.write(build(name, st))
        print('wrote', name)
