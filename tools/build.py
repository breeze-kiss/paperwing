# -*- coding: utf-8 -*-
"""
PAPERWING build
把 src/index.html + tools/three.min.js + src/js/*.js 内联成一个自包含的 HTML。
产物：
  index.html        —— GitHub Pages 用（仓库根目录）
  paperwing.html    —— 本地双击就能玩，同内容
顺序由文件名前缀决定：00 → 10 → 20 → 30 → 40 → 50 → 60
"""
import re
import sys
import pathlib
from datetime import datetime

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
JS = SRC / "js"

def read(p):
    return p.read_text(encoding="utf-8")

def main():
    html = read(SRC / "index.html")
    three = read(ROOT / "tools" / "three.min.js")

    files = sorted(JS.glob("*.js"))
    if not files:
        print("!! src/js 里没有源文件")
        return 1

    bundle = []
    bundle.append("/* ===== three.js r149 (MIT) ===== */\n" + three + "\n")
    for f in files:
        bundle.append("\n/* ===== %s ===== */\n" % f.name + read(f) + "\n")

    # 把逐个 <script src="js/x.js"></script> 换成一段内联
    pattern = re.compile(r'\s*<script src="js/[A-Za-z0-9_\-]+\.js"></script>')
    if not pattern.search(html):
        print("!! 没找到 js 引用，检查 src/index.html")
        return 1
    html = pattern.sub("", html)

    inline = "<script>\n" + "".join(bundle) + "\n</script>\n"
    html = html.replace("</body>", inline + "</body>")

    stamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    banner = "<!-- PAPERWING · paper plane flight lab · build %s · single file, no deps -->\n" % stamp
    html = banner + html

    for name in ("index.html", "paperwing.html"):
        out = ROOT / name
        out.write_text(html, encoding="utf-8")
        print("build %-16s %8.1f KB" % (name, out.stat().st_size / 1024))

    print("sources: " + ", ".join(f.name for f in files))
    return 0

if __name__ == "__main__":
    sys.exit(main())
