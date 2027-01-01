from PIL import Image, ImageDraw, ImageFont
import os

out = os.path.dirname(os.path.abspath(__file__))


def font(size):
    for path in ['/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/System/Library/Fonts/Helvetica.ttc']:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def scene(w, h):
    img = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(img)
    horizon = int(h * 0.55)
    for y in range(horizon):
        t = y / horizon
        d.line([(0, y), (w, y)], fill=(int(90 + 100 * t), int(140 + 80 * t), int(220 + 25 * t)))
    for y in range(horizon, h):
        t = (y - horizon) / (h - horizon)
        d.line([(0, y), (w, y)], fill=(int(70 - 20 * t), int(130 - 40 * t), int(50 - 20 * t)))
    bx, by = int(w * 0.33), int(h * 0.42)
    bw, bh = int(w * 0.34), int(h * 0.25)
    d.rounded_rectangle([bx, by, bx + bw, by + bh], radius=int(h * 0.06), fill=(142, 140, 132), outline=(70, 68, 62), width=max(4, w // 400))
    d.rectangle([bx + bw * 0.2, by + bh * 0.35, bx + bw * 0.8, by + bh * 0.5], fill=(25, 22, 20))
    d.rectangle([bx + bw * 0.42, by + bh * 0.62, bx + bw * 0.58, by + bh], fill=(40, 36, 30))
    fx, fy, r = int(w * 0.15), int(h * 0.62), int(min(w, h) * 0.07)
    d.ellipse([fx - r, fy - r, fx + r, fy + r], fill=(224, 172, 130))
    d.ellipse([fx - r * 0.45, fy - r * 0.3, fx - r * 0.2, fy - r * 0.05], fill=(40, 30, 20))
    d.ellipse([fx + r * 0.2, fy - r * 0.3, fx + r * 0.45, fy - r * 0.05], fill=(40, 30, 20))
    d.arc([fx - r * 0.5, fy - r * 0.1, fx + r * 0.5, fy + r * 0.55], 20, 160, fill=(150, 40, 40), width=max(3, r // 10))
    px, py, pw, ph = int(w * 0.72), int(h * 0.74), int(w * 0.18), int(h * 0.07)
    d.rectangle([px, py, px + pw, py + ph], fill=(250, 204, 21), outline=(0, 0, 0), width=max(3, w // 600))
    d.text((px + pw / 2, py + ph / 2), 'HW-42-BN', font=font(int(ph * 0.62)), fill=(10, 10, 10), anchor='mm')
    size = int(min(w, h) * 0.09)
    for text, xy, anchor, colour, edge in [
        ('TL', (size * 0.3, size * 0.3), 'la', (255, 60, 60), (20, 20, 20)),
        ('TR', (w - size * 0.3, size * 0.3), 'ra', (255, 220, 0), (20, 20, 20)),
        ('BL', (size * 0.3, h - size * 0.3), 'ld', (255, 255, 255), (20, 20, 20)),
        ('BR', (w - size * 0.3, h - size * 0.3), 'rd', (0, 0, 0), (255, 255, 255)),
    ]:
        d.text(xy, text, font=font(size), fill=colour, anchor=anchor, stroke_width=max(2, size // 20), stroke_fill=edge)
    d.text((w / 2, h * 0.12), f'{w} x {h}', font=font(int(size * 0.7)), fill=(20, 30, 60), anchor='mm')
    return img


scene(3200, 2400).save(os.path.join(out, 'bunker.jpg'), quality=90)
# A portrait photo stored sideways with EXIF orientation 6, like phone cameras do.
upright = scene(1500, 2000)
stored = upright.rotate(90, expand=True)
exif = stored.getexif()
exif[0x0112] = 6
stored.save(os.path.join(out, 'sideways.jpg'), quality=90, exif=exif.tobytes())
print(sorted(os.listdir(out)))
