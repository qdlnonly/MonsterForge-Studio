"""Package the release files only. Do not copy user data or test profiles."""
from pathlib import Path
import hashlib
import zipfile

root = Path(__file__).resolve().parent
preview = root / 'src/desktop-preview'
dist = root / 'dist'
dist.mkdir(exist_ok=True)
files = [
    'MonsterForge.exe', 'WebView2Loader.dll', 'Microsoft.Web.WebView2.Core.dll',
    'Microsoft.Web.WebView2.WinForms.dll', 'WebView2-LICENSE.txt', 'WebView2-NOTICE.txt',
    'index.html', 'README.md', 'LICENSE', 'SOURCES.md', 'THIRD_PARTY.md',
]
examples = sorted(p.relative_to(root) for p in (root/'Examples').rglob('*')
                  if p.is_file() and p.suffix in ('.forge', '.wav'))
if not examples:
    raise RuntimeError('No examples found')
if (preview/'LICENSE').read_bytes() != (root/'LICENSE').read_bytes():
    raise RuntimeError('License mismatch')
archive = dist / 'MonsterForge-Studio-Win64.zip'
with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=7) as z:
    for name in [*files, *examples]:
        z.write(preview/name, Path('MonsterForge-Studio')/name)
with zipfile.ZipFile(archive) as z:
    if z.testzip() is not None:
        raise RuntimeError('Release ZIP integrity check failed')
digest = hashlib.sha256(archive.read_bytes()).hexdigest()
(dist/'SHA256SUMS.txt').write_text(f'{digest}  {archive.name}\n', encoding='ascii')
print(archive, digest)
