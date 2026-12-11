#!/usr/bin/env python3
"""驗證匯出的 CIS 手冊 PDF。

用法：python3 verify_pdf.py manual.pdf [--expect-text 安全留白 --expect-text 錯誤使用 ...] [--json out.json]

檢查：
  1. 頁面尺寸皆為 A4 橫式（841.9 × 595.3 pt，容許 1 pt）
  2. 所有字型皆已嵌入（FontFile/FontFile2/FontFile3），並列出字型名稱
  3. 文字可選取：可抽出繁體中文，且包含指定關鍵字
  4. 圖形保持向量：統計點陣影像數量（Logo 與圖例應為 0）
需要：pip install pypdf
"""
import argparse
import json
import sys

try:
    from pypdf import PdfReader
except ImportError:
    sys.exit("需要 pypdf：pip install pypdf")

A4_LANDSCAPE = (841.89, 595.28)


def font_info(font):
    font = font.get_object()
    name = str(font.get("/BaseFont", "?"))
    embedded = False
    descs = []
    if "/FontDescriptor" in font:
        descs.append(font["/FontDescriptor"].get_object())
    for d in font.get("/DescendantFonts", []) or []:
        d = d.get_object()
        if "/FontDescriptor" in d:
            descs.append(d["/FontDescriptor"].get_object())
    for d in descs:
        if any(k in d for k in ("/FontFile", "/FontFile2", "/FontFile3")):
            embedded = True
    if font.get("/Subtype") == "/Type3":
        embedded = True
    return name, embedded


def walk_resources(res, seen, fonts, counter):
    """Collect fonts and raster images, recursing into Form XObjects (Chromium nests content there)."""
    if res is None:
        return
    res = res.get_object()
    for _, f in (res.get("/Font") or {}).items():
        fo = f.get_object()
        name, emb = font_info(f)
        subtype = str(fo.get("/Subtype", "?"))
        prev = fonts.get(name)
        fonts[name] = {"embedded": emb and (prev is None or prev["embedded"]), "type": subtype}
    xobjs = res.get("/XObject")
    if not xobjs:
        return
    for _, ref in xobjs.get_object().items():
        key = getattr(ref, "idnum", None)
        if key is not None:
            if key in seen:
                continue
            seen.add(key)
        obj = ref.get_object()
        sub = obj.get("/Subtype")
        if sub == "/Image":
            counter["images"] += 1
        elif sub == "/Form":
            walk_resources(obj.get("/Resources"), seen, fonts, counter)


def extract_pages_text(path, n):
    """Prefer poppler's pdftotext (better CJK handling); fall back to pypdf."""
    import shutil, subprocess
    if shutil.which("pdftotext"):
        out = []
        for i in range(1, n + 1):
            out.append(subprocess.run(["pdftotext", "-f", str(i), "-l", str(i), path, "-"], capture_output=True, text=True).stdout)
        return out, "pdftotext"
    return None, "pypdf"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf")
    ap.add_argument("--expect-text", action="append", default=[])
    ap.add_argument("--json")
    a = ap.parse_args()

    r = PdfReader(a.pdf)
    problems = []
    sizes = set()
    fonts = {}
    counter = {"images": 0}
    seen = set()
    text_all = []
    poppler, engine = extract_pages_text(a.pdf, len(r.pages))
    for i, p in enumerate(r.pages, 1):
        w, h = float(p.mediabox.width), float(p.mediabox.height)
        sizes.add((round(w, 1), round(h, 1)))
        if abs(w - A4_LANDSCAPE[0]) > 1 or abs(h - A4_LANDSCAPE[1]) > 1:
            problems.append(f"第 {i} 頁尺寸 {w:.1f}×{h:.1f} pt，不是 A4 橫式")
        walk_resources(p.get("/Resources"), seen, fonts, counter)
        t = poppler[i - 1] if poppler else (p.extract_text() or "")
        text_all.append(t)
        if i > 1 and not any("一" <= ch <= "鿿" for ch in t):
            problems.append(f"第 {i} 頁抽不出中文文字")
    text = "\n".join(text_all)
    images = counter["images"]
    warnings = []
    for name, info in fonts.items():
        if not info["embedded"]:
            problems.append(f"字型未嵌入：{name}")
        if info["type"] == "/Type3":
            warnings.append(f"{name} 以 Type 3 嵌入（通常因使用可變字型），建議改用靜態字重")
    compact = "".join(text.split())
    missing = [k for k in a.expect_text if "".join(k.split()) not in compact]
    if missing:
        problems.append("PDF 文字中找不到：" + "、".join(missing))
    cjk_chars = sum(1 for ch in text if "一" <= ch <= "鿿")

    report = {
        "file": a.pdf,
        "pages": len(r.pages),
        "pageSizesPt": sorted(sizes),
        "fonts": [{"name": n, "embedded": v["embedded"], "type": v["type"]} for n, v in sorted(fonts.items())],
        "textEngine": engine,
        "warnings": warnings,
        "rasterImages": images,
        "cjkCharacters": cjk_chars,
        "expectedTextFound": [k for k in a.expect_text if "".join(k.split()) in compact],
        "problems": problems,
    }
    if a.json:
        with open(a.json, "w", encoding="utf-8") as fh:
            json.dump(report, fh, ensure_ascii=False, indent=2)
    print(f"頁數：{report['pages']}；頁面尺寸：{report['pageSizesPt']} pt")
    names = sorted({f["name"].lstrip("/").split("+")[-1] + f"（{f['type'].lstrip('/')}）" for f in report["fonts"]})
    print("嵌入字型：" + "、".join(names))
    for w in warnings:
        print("注意：" + w)
    print(f"點陣影像：{images}（0 表示 Logo 與圖例皆為向量）")
    print(f"可抽出的中文字數：{cjk_chars}")
    if problems:
        print("驗證未通過：\n- " + "\n- ".join(problems))
        sys.exit(3)
    print("PDF 驗證通過")


if __name__ == "__main__":
    main()
