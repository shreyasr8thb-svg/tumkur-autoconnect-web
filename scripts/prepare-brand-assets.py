"""Prepare Tumkur Connect brand assets from the original TC gear emblem (src/assets/logo.png).

Preserves the exact original TC gear artwork while cropping out the legacy
'TUMKURU CONNECT' wordmark so the product name 'Tumkur Connect' is rendered
consistently everywhere in typography, manifests, emails, and Android icons.
"""
from pathlib import Path
from PIL import Image, ImageDraw
import base64
import io

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src" / "assets" / "logo.png"

def make_emblem():
    im = Image.open(SRC).convert("RGBA")
    w, h = im.size  # 1254 x 1254
    # Crop just the upper TC gear emblem (exclude lower "TUMKURU CONNECT" text starting ~y=790)
    # Find tight bounding box of non-white emblem pixels in upper region.
    upper = im.crop((int(w * 0.14), int(h * 0.14), int(w * 0.88), int(h * 0.610)))
    px = upper.load()
    uw, uh = upper.size
    min_x, min_y, max_x, max_y = uw, uh, 0, 0
    for y in range(uh):
        for x in range(uw):
            r, g, b, a = px[x, y]
            # Exclude near-white background and outer black corner arcs if any
            if r < 235 or g < 235 or b < 235:
                # Ignore pixels that belong to rounded-square outer black frame
                if x < min_x: min_x = x
                if y < min_y: min_y = y
                if x > max_x: max_x = x
                if y > max_y: max_y = y

    pad = 16
    box = (
        max(0, min_x - pad),
        max(0, min_y - pad),
        min(uw, max_x + pad),
        min(uh, max_y + pad),
    )
    cropped = upper.crop(box)

    # Convert near-white background to transparent for clean emblem overlay on both themes
    cpx = cropped.load()
    cw, ch = cropped.size
    for y in range(ch):
        for x in range(cw):
            r, g, b, a = cpx[x, y]
            if r > 240 and g > 240 and b > 240:
                cpx[x, y] = (255, 255, 255, 0)
            elif r > 220 and g > 220 and b > 220:
                # Soft anti-aliased edge
                lum = (r + g + b) / 3.0
                alpha = int(max(0, min(255, (245 - lum) * 10)))
                cpx[x, y] = (r, g, b, alpha)

    # Center inside a square transparent canvas
    side = max(cw, ch) + 40
    emblem = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    emblem.paste(cropped, ((side - cw) // 2, (side - ch) // 2), cropped)
    emblem_512 = emblem.resize((512, 512), Image.Resampling.LANCZOS)
    emblem_512.save(ROOT / "src" / "assets" / "tc-emblem.png")
    print(f"Saved src/assets/tc-emblem.png ({emblem_512.size})")

    # Build a crisp rounded-square white app icon backing for visibility on dark/light surfaces
    def make_icon(size: int, padding_ratio: float = 0.14) -> Image.Image:
        canvas = Image.new("RGBA", (size, size), (255, 255, 255, 255))
        inner = int(size * (1 - padding_ratio * 2))
        resized = emblem_512.resize((inner, inner), Image.Resampling.LANCZOS)
        offset = (size - inner) // 2
        canvas.paste(resized, (offset, offset), resized)
        return canvas.convert("RGB")

    def make_foreground(size: int) -> Image.Image:
        # Adaptive icon foreground (safe zone ~66% center)
        canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        inner = int(size * 0.64)
        resized = emblem_512.resize((inner, inner), Image.Resampling.LANCZOS)
        offset = (size - inner) // 2
        canvas.paste(resized, (offset, offset), resized)
        return canvas

    def make_round_icon(size: int) -> Image.Image:
        base = make_icon(size, 0.17).convert("RGBA")
        mask = Image.new("L", (size, size), 0)
        draw = ImageDraw.Draw(mask)
        draw.ellipse((0, 0, size - 1, size - 1), fill=255)
        out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        out.paste(base, (0, 0), mask)
        return out

    # Public web/PWA assets
    make_icon(512, 0.12).save(ROOT / "public" / "logo.png")
    make_icon(512, 0.12).save(ROOT / "public" / "icon-512.png")
    make_icon(192, 0.12).save(ROOT / "public" / "icon-192.png")
    make_icon(180, 0.12).save(ROOT / "public" / "apple-touch-icon.png")
    make_icon(64, 0.08).save(ROOT / "public" / "favicon.png")

    # SVG favicon wrapping the 128px TC gear emblem with rounded white badge
    fav_png = make_icon(128, 0.10)
    buf = io.BytesIO()
    fav_png.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">'
        '<defs><clipPath id="r"><rect width="128" height="128" rx="28"/></clipPath></defs>'
        f'<image href="data:image/png;base64,{b64}" width="128" height="128" clip-path="url(#r)"/>'
        '</svg>\n'
    )
    (ROOT / "public" / "favicon.svg").write_text(svg, encoding="utf-8")
    print("Updated public/logo.png, icon-192.png, icon-512.png, apple-touch-icon.png, favicon.png, favicon.svg")

    # Android mipmap launcher icons (keeps original TC gear emblem, no "TUMKURU" text)
    res_dir = ROOT / "android" / "app" / "src" / "main" / "res"
    densities = {
        "mipmap-mdpi": 48,
        "mipmap-hdpi": 72,
        "mipmap-xhdpi": 96,
        "mipmap-xxhdpi": 144,
        "mipmap-xxxhdpi": 192,
    }
    for folder, sz in densities.items():
        d = res_dir / folder
        d.mkdir(parents=True, exist_ok=True)
        make_icon(sz, 0.12).save(d / "ic_launcher.png")
        make_round_icon(sz).save(d / "ic_launcher_round.png")
        make_foreground(int(sz * 2.25) if sz <= 96 else sz).resize((sz, sz), Image.Resampling.LANCZOS).save(d / "ic_launcher_foreground.png")
    print("Updated Android mipmap launcher icons.")

if __name__ == "__main__":
    make_emblem()
