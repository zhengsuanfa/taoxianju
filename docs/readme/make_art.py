"""为陶仙居 README 生成封面横幅（日/夜两版）和 5 张赛题预览卡。
用法：在仓库根目录运行 python3 docs/readme/make_art.py .（需要 Pillow）
素材：app/public/art/visual/river-*.jpg（设计阶段 AI 生成），app/public/shots/*（应用真实截图），
字体：app/src/m20/fonts 下的马善政楷书和思源黑体（均 OFL 1.1）。
"""
import sys, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = sys.argv[1]
OUT = os.path.join(ROOT, 'docs', 'readme')
os.makedirs(OUT, exist_ok=True)
FONTS = os.path.join(ROOT, 'app', 'src', 'm20', 'fonts')
BRUSH = os.path.join(FONTS, 'MaShanZheng.ttf')
SANS = os.path.join(FONTS, 'NotoSansSC-VF.ttf')

def brush(size):
    return ImageFont.truetype(BRUSH, size)

def sans(size, weight=400):
    f = ImageFont.truetype(SANS, size)
    f.set_variation_by_axes([weight])
    return f

INK = (29, 62, 153)        # 青花蓝
INK_DEEP = (18, 38, 104)
CREAM = (243, 226, 178)
SEAL = (200, 46, 38)
TEXT = (34, 40, 56)
MUTED = (98, 108, 128)

def seal(draw, x, y, s, fg=(255, 255, 255)):
    draw.rounded_rectangle((x, y, x + s, y + s), radius=int(s * .14), fill=SEAL)
    f = brush(int(s * .78))
    w = draw.textlength('陶', font=f)
    draw.text((x + (s - w) / 2, y + s * .06), '陶', font=f, fill=fg)

def spaced(draw, xy, text, font, fill, gap):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=font, fill=fill)
        x += draw.textlength(ch, font=font) + gap
    return x

# ---------- 封面横幅 ----------
def banner(src, dst, title_c, sub_c, note_c, night):
    im = Image.open(os.path.join(ROOT, 'app/public/art/visual', src)).convert('RGB')
    W, H = im.size
    if H > 370:                      # 日、夜两版裁成同样高度，切换主题时版面不跳
        top = (H - 370) // 2
        im = im.crop((0, top, W, top + 370))
        H = 370
    d = ImageDraw.Draw(im)
    x0 = 74
    d.text((x0, 30), '陶仙居', font=brush(146), fill=title_c)
    tw = d.textlength('陶仙居', font=brush(146))
    seal(d, x0 + tw + 14, 52, 54)
    spaced(d, (x0 + 4, 200), '鱼籽炸酱面小店智能助手', sans(33, 500), sub_c, 5)
    spaced(d, (x0 + 4, 254), '点单 · 记账 · 评价 · 图文 · 会员', sans(23, 400), note_c, 3)
    d.text((x0 + 4, 306), 'SAIG 黑客松 · 赛题 #17–#21　｜　插图为 AI 生成，店铺与数据均为模拟', font=sans(16, 400), fill=note_c)
    im.save(os.path.join(OUT, dst), quality=90, optimize=True, progressive=True)

banner('river-day.jpg', 'banner-light.jpg', INK, INK_DEEP, (84, 104, 150), False)
banner('river-night.jpg', 'banner-dark.jpg', CREAM, (236, 224, 196), (178, 190, 228), True)

# ---------- 预览卡 ----------
SHOTS = os.path.join(ROOT, 'app', 'public', 'shots')

def rounded(im, r):
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, im.size[0] - 1, im.size[1] - 1), radius=r, fill=255)
    out = Image.new('RGBA', im.size)
    out.paste(im.convert('RGBA'), (0, 0), m)
    return out, m

def place(card, path, box_w=None, box_h=None, xy=(0, 0), r=18, border=0):
    im = Image.open(path).convert('RGB')
    if box_w:
        im = im.resize((box_w, round(im.size[1] * box_w / im.size[0])), Image.LANCZOS)
    else:
        im = im.resize((round(im.size[0] * box_h / im.size[1]), box_h), Image.LANCZOS)
    if border:
        frame = Image.new('RGB', (im.size[0] + border * 2, im.size[1] + border * 2), (24, 28, 40))
        inner, m = rounded(im, r)
        frame.paste(inner, (border, border), m)
        im, r = frame, r + border
    img, m = rounded(im, r)
    sh = Image.new('RGBA', (img.size[0] + 80, img.size[1] + 80), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle((40, 52, 40 + img.size[0], 52 + img.size[1]), radius=r, fill=(20, 40, 100, 70))
    sh = sh.filter(ImageFilter.GaussianBlur(18))
    card.alpha_composite(sh, (xy[0] - 40, xy[1] - 40))
    card.paste(img, xy, m)
    return img.size

CARDS = [
    ('17', '扫码点单', '扫码点单智能体', '问小陶推荐，订单实时进后厨',
     ['SAIG 按实时菜单和预算推荐菜品', '金额只由后端计算，改价返回 409', '录制实测扫码到收单 29 秒'],
     'SAIG · qwen4-max 实时', ('17/04 后厨收单.png', '17/02 问小陶.png')),
    ('18', '语音记账', '店主语音记账和备料建议', '一句话拆成多笔账，再算明日备料',
     ['SAIG 拆账，本机规则逐笔校验', '备料 = 近 7 天日均 × 实时天气系数', '账目只有店主本人看得到'],
     'SAIG · qwen4-max 实时', ('18/05 明日备料.png', '18/02 分笔核对.png')),
    ('19', '评价回复', '外卖评价回复助手', '差评即时提醒，AI 起草、店主确认',
     ['SAIG 起草回复，并给出处理建议', '发给模型前先隐去手机号和门牌', '店主确认后才模拟发送，全程留痕'],
     'SAIG · qwen4-max 实时', ('19/03 起草与修改.png', '19/02 差评提醒（手机）.png')),
    ('20', '海报图文', '鱼籽炸酱面门店海报和图文', '海报、菜单、小红书图文一站做完',
     ['SAIG 改写文案、现场生成配图', '印前检查 15 项全过才可交印', '9 件成品都带显式和隐式 AI 标识'],
     'SAIG · qwen4-max + qwen-image-2.0', ('20/04 六张图文.png', '20/02 海报印前检查.png')),
    ('21', '熟客复购', '老顾客复购助手', '自愿入会，提醒只发给同意的人',
     ['SAIG 按菜单和会员规则起草提醒', '238 位会员：54 位发送、184 位拦截', '复购率 76 ÷ 200 = 38%，口径可核对'],
     'SAIG · qwen4-max 实时', ('21/05 复购看板.png', '21/04 提醒与退订.png')),
]

CW, CH = 1600, 900
for no, title, full, sub, bullets, chip, (main, second) in CARDS:
    card = Image.new('RGBA', (CW, CH), (244, 247, 253, 255))
    d = ImageDraw.Draw(card)
    # 底部江景水印
    river = Image.open(os.path.join(ROOT, 'app/public/art/visual/river-day.jpg')).convert('RGBA')
    river = river.resize((CW, round(river.size[1] * CW / river.size[0])), Image.LANCZOS)
    river.putalpha(Image.new('L', river.size, 30))
    card.alpha_composite(river, (0, CH - river.size[1] + 40))
    d = ImageDraw.Draw(card)
    # 左栏
    x = 72
    d.rounded_rectangle((x, 84, x + 92, 126), radius=21, fill=INK)
    d.text((x + 17, 88), f'#{no}', font=sans(26, 700), fill='white')
    d.text((x + 108, 90), full, font=sans(22, 500), fill=MUTED)
    d.text((x - 4, 150), title, font=brush(104), fill=INK)
    d.text((x, 290), sub, font=sans(27, 600), fill=TEXT)
    y = 356
    for b in bullets:
        d.ellipse((x + 2, y + 13, x + 12, y + 23), fill=INK)
        d.text((x + 26, y), b, font=sans(22, 400), fill=(64, 72, 92))
        y += 50
    cf = sans(20, 600)
    cw = d.textlength(chip, font=cf)
    d.rounded_rectangle((x, 540, x + cw + 52, 582), radius=21, fill=(231, 246, 236), outline=(160, 214, 178))
    d.ellipse((x + 18, 556, x + 28, 566), fill=(34, 150, 84))
    d.text((x + 38, 548), chip, font=cf, fill=(22, 110, 60))
    d.text((x, CH - 52), '截图来自本仓库 app/public/shots · 插图为 AI 生成 · 数据均为模拟', font=sans(15, 400), fill=(120, 130, 150))
    # 右侧截图
    mp = os.path.join(SHOTS, main)
    sp = os.path.join(SHOTS, second)
    sw, sh_ = Image.open(sp).size
    if sh_ > sw:   # 手机竖屏：叠在桌面截图左下
        place(card, mp, box_w=900, xy=(640, 120), r=16)
        place(card, sp, box_h=600, xy=(540, 250), r=34, border=9)
    else:          # 两张桌面：小图叠在左下
        place(card, mp, box_w=900, xy=(640, 120), r=16)
        place(card, sp, box_w=470, xy=(560, 520), r=14)
    card.convert('RGB').save(os.path.join(OUT, f'preview-{no}.jpg'), quality=88, optimize=True, progressive=True)

print(sorted(os.listdir(OUT)))
