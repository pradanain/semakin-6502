from pathlib import Path
p = Path('src/pages/tambahan/TugasTambahanDetailPage.jsx')
text = p.read_text()
start = text.find('<Label htmlFor="laporanStatus">')
if start == -1:
    raise SystemExit('status label not found')
# find opening div before label
open_div = text.rfind('<div', 0, start)
if open_div == -1:
    raise SystemExit('opening div not found')
progress_marker = 'id="err-laporan-progress"'
progress_idx = text.find(progress_marker, start)
if progress_idx == -1:
    raise SystemExit('progress marker not found')
closing_div = text.find('</div>', progress_idx)
if closing_div == -1:
    raise SystemExit('closing div not found')
closing_div += len('</div>')
wrapped = text[open_div:closing_div]
wrapper_open = '\n              <div className="col-span-1 md:col-span-2 lg:col-span-1 space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 p-3">\n'
wrapper_close = '\n              </div>'
text = text[:open_div] + wrapper_open + wrapped + wrapper_close + text[closing_div:]
p.write_text(text)
print('wrapped')
