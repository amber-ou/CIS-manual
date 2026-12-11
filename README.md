# CIS-manual

Claude Code Skill：設計師提供 Logo SVG 與 Design System（Markdown 或 JSON），回答一輪集中問題後，產生可交付的繁體中文 CIS 識別手冊「基本系統」（A4 橫式 PDF，加上可編輯的 HTML／CSS／SVG 原始檔）。

- Skill 說明：[.claude/skills/CIS-manual/SKILL.md](.claude/skills/CIS-manual/SKILL.md)
- 品牌工作資料夾：`brands/<品牌>/`（input、intake、brand.config.json、manual）

## 快速開始

在 Claude Code 中提供素材並說「幫我做 CIS 手冊」，或輸入 `/CIS-manual`。Skill 會先解析素材，再一次列出需要您確認的問題，確認後才產生手冊。

手動執行：

```bash
S=.claude/skills/CIS-manual/scripts
node $S/intake.cjs --logo brands/aile/input/Aile_logo_icon.svg --ds "brands/aile/input/AilePro Library(1).md" --out brands/aile/intake
# 回答 brands/aile/intake/questions.md，寫成 brands/aile/brand.config.json（status: "approved"）
node $S/build-manual.cjs --config brands/aile/brand.config.json --out brands/aile/manual
node $S/export-pdf.cjs brands/aile/manual/index.html --pdf brands/aile/manual/Aile_CIS_Manual.pdf
python3 $S/verify_pdf.py brands/aile/manual/Aile_CIS_Manual.pdf
```

測試：`node .claude/skills/CIS-manual/tests/run-tests.cjs`
