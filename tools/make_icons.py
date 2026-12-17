"""Generate SaveOnce extension icons (PNG) with Pillow: pip install pillow"""
import os
from PIL import Image, ImageDraw

BASE = os.path.join(os.path.dirname(__file__), "..", "extension", "icons")
S = 512
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
grad = Image.new("RGB", (S, S))
for y in range(S):
    for x in range(S):
        t = (x + y) / (2 * S)
        grad.putpixel((x, y), (int(13 - 11 * t), int(148 - 16 * t), int(136 + 63 * t)))
mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([8, 8, S - 8, S - 8], 110, fill=255)
img.paste(grad, (0, 0), mask)
d = ImageDraw.Draw(img)
d.rounded_rectangle([226, 92, 286, 252], 28, fill="white")          # arrow shaft
d.polygon([(150, 228), (362, 228), (256, 352)], fill="white")       # arrow head
d.rounded_rectangle([118, 378, 394, 424], 23, fill="white")         # tray
d.rectangle([118, 348, 164, 400], fill="white")
d.rectangle([348, 348, 394, 400], fill="white")
d.ellipse([330, 42, 470, 182], fill=(250, 204, 21, 255), outline="white", width=14)  # guard badge
d.line([(368, 112), (392, 138), (434, 82)], fill=(15, 23, 42, 255), width=26, joint="curve")
os.makedirs(BASE, exist_ok=True)
for size in (16, 32, 48, 128, 256):
    img.resize((size, size), Image.LANCZOS).save(os.path.join(BASE, f"icon{size}.png"))
print("icons written to", os.path.abspath(BASE))
