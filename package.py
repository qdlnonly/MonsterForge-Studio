"""Build the single offline Windows distribution from a verified Electron archive."""
import argparse
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parent
SHELL = ROOT / 'src/portable'
PREVIEW = ROOT / 'src/desktop-preview'
DIST = ROOT / 'dist'
VERSION = '45.8.3'
PACKAGE = f'electron-v{VERSION}-win32-x64.zip'
SHA256 = 'ecd177071a451c969516cc945187ea1c9dcd5c95804c852081e8d36a994c7600'
BASE = 'MonsterForge-Studio'
APP_FILES = ('main.cjs', 'batch.cjs', 'app.ico', 'preload.cjs', 'entry.cjs', 'package.json')


def sha(file):
    with file.open('rb') as stream:
        digest = hashlib.sha256()
        for block in iter(lambda: stream.read(1024**2), b''):
            digest.update(block)
        return digest.hexdigest()


def runtime(cache):
    cache.mkdir(parents=True, exist_ok=True)
    file = cache / PACKAGE
    if not file.exists():
        url = f'https://github.com/electron/electron/releases/download/v{VERSION}/{PACKAGE}'
        print('Downloading', url, flush=True)
        with tempfile.TemporaryDirectory(dir=cache) as tmp:
            download = Path(tmp) / PACKAGE
            with urllib.request.urlopen(url, timeout=120) as src, download.open('wb') as out:
                shutil.copyfileobj(src, out, length=1024**2)
            if sha(download) != SHA256:
                raise RuntimeError('Unexpected Electron download SHA-256')
            download.replace(file)
    if sha(file) != SHA256:
        raise RuntimeError(f'Unexpected SHA-256 for {file}. Replace the cached ZIP.')
    return file


def stage(target, runtime_zip):
    target.mkdir()
    with zipfile.ZipFile(runtime_zip) as z:
        rename = {'electron.exe':'MonsterForge.exe','electron_wer.dll':'MonsterForge_wer.dll',
                  'LICENSE':'Electron-LICENSE.txt'}
        for entry in z.infolist():
            if entry.is_dir() or entry.filename == 'resources/default_app.asar':
                continue
            dst = target / rename.get(entry.filename, entry.filename)
            if not dst.resolve().is_relative_to(target.resolve()):
                raise ValueError('Invalid runtime archive path')
            dst.parent.mkdir(parents=True, exist_ok=True)
            with z.open(entry) as src, dst.open('xb') as dest:
                shutil.copyfileobj(src, dest, length=1024**2)
    subprocess.run([sys.executable, SHELL/'brand.py', target/'MonsterForge.exe'], check=True)
    app = target / 'resources/app'
    app.mkdir(parents=True)
    for name in APP_FILES:
        shutil.copyfile(SHELL/name, app/name)
    shutil.copyfile(PREVIEW/'index.html', app/'index.html')
    agent = app/'agent'
    agent.mkdir()
    for name in json.loads((PREVIEW/'agent-files.json').read_text('utf-8')):
        if Path(name).name != name or not name.endswith('.cjs'):
            raise ValueError('Bad agent module name')
        shutil.copyfile(PREVIEW/'agent'/name, agent/name)
    shutil.copyfile(ROOT/'src/agent/MonsterForge-Agent.cmd', target/'MonsterForge-Agent.cmd')
    shutil.copyfile(ROOT/'AGENT.md', target/'AGENT.md')
    (target/'AgentExamples').mkdir()
    for source in sorted((ROOT/'AgentExamples').glob('*.json')):
        if source.is_symlink() or not source.is_file():
            raise ValueError('Invalid agent example')
        json.loads(source.read_text('utf-8'))
        shutil.copyfile(source, target/'AgentExamples'/source.name)
    for name in ('LICENSE', 'SOURCES.md', 'THIRD_PARTY.md', 'GUIDE.md'):
        shutil.copyfile(ROOT/name, target/('README.md' if name == 'GUIDE.md' else name))
    # Ship only the curated .forge and .wav files. No local browser data or test exports.
    for source in sorted((ROOT/'Examples').rglob('*')):
        if source.is_file() and source.suffix in ('.forge', '.wav'):
            dst = target/source.relative_to(ROOT)
            dst.parent.mkdir(exist_ok=True, parents=True)
            shutil.copyfile(source, dst)
    for name in ('MonsterForge.exe','Electron-LICENSE.txt','LICENSES.chromium.html',
                 'resources/app/index.html','Examples/Studio/Character.forge','locales/ru.pak'):
        if not (target/name).is_file():
            raise RuntimeError(f'Missing {name}')


def test(target, scratch):
    # Test the actual packaged runtime with a separate app entry and profile.
    qa = scratch/'test'
    qa.mkdir()
    tree = qa/'Studio offline'
    shutil.copytree(target, tree)
    app = tree/'resources/app'
    for name in ('test-entry.cjs', 'self-test.cjs'):
        shutil.copyfile(SHELL/name, app/name)
    shutil.copyfile(ROOT/'src/desktop-ui/auto.test', app/'auto.test')
    package = json.loads((app/'package.json').read_text('utf-8'))
    package['main'] = 'test-entry.cjs'
    (app/'package.json').write_text(json.dumps(package), 'utf-8')
    env = dict(os.environ)
    env['PATH'] = str(Path(os.environ['SystemRoot'])/'System32')
    env['MF_TEST_DIR'] = str(qa)
    for key in ('NODE_OPTIONS', 'NODE_PATH', 'ELECTRON_RUN_AS_NODE'):
        env.pop(key, None)
    print('Running Studio offline tests', flush=True)
    import runpy
    runpy.run_path(str(ROOT/'src/agent/portable-test.py'))['verify_agent'](tree, qa, env)
    result = subprocess.run([tree/'MonsterForge.exe'], cwd=ROOT, env=env, timeout=420,
                            creationflags=subprocess.CREATE_NO_WINDOW)
    log = qa/'test.log'
    text = log.read_text('utf-8') if log.exists() else ''
    print(text,flush=True)
    if result.returncode or 'PASS {' not in text or 'FAILED ' in text:
        raise RuntimeError(f'Portable self-test failed (exit {result.returncode})')


def pack(target, scratch):
    out = DIST / f'{BASE}-Win64.zip'
    archive = scratch/out.name
    with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for file in sorted(target.rglob('*')):
            if file.is_file():
                z.write(file, file.relative_to(scratch))
    with zipfile.ZipFile(archive) as z:
        if z.testzip() is not None:
            raise RuntimeError('Release ZIP integrity check failed')
        if any('webview2' in f.lower() or 'test-entry' in f or f.endswith('.log') for f in z.namelist()):
            raise RuntimeError('Unexpected development files')
    digest = sha(archive)
    archive.replace(out)
    (DIST/'SHA256SUMS.txt').write_text(f'{digest}  {out.name}\n', 'ascii')
    print(out, digest)


@contextmanager
def temporary_build():
    # A Chromium child process can briefly hold the test directory after
    # app.exit(). Python 3.10 TemporaryDirectory may recursively retry WinError
    # 32 until RecursionError. Retry only our own newly allocated build tree.
    parent = DIST.resolve(strict=True)
    scratch = Path(tempfile.mkdtemp(prefix='studio-build-', dir=parent))
    expected = scratch.resolve(strict=True)
    if expected != scratch or expected.parent != parent:
        raise RuntimeError('Unexpected build directory')
    try:
        yield scratch
    finally:
        for attempt in range(10):
            if not scratch.exists():
                break
            if scratch.resolve(strict=True) != expected or scratch.parent != parent:
                raise RuntimeError('Build directory changed')
            try:
                shutil.rmtree(scratch)
                break
            except PermissionError:
                time.sleep(min(.1 * 2**attempt, 1))
        else:
            print(f'Temporary build folder still in use: {scratch}', file=sys.stderr)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache',type=Path, default=DIST/'cache')
    parser.add_argument('--test',action='store_true')
    parser.add_argument('--test-only',action='store_true')
    opt = parser.parse_args()
    DIST.mkdir(exist_ok=True)
    with temporary_build() as scratch:
        target = scratch/BASE
        stage(target, runtime(opt.cache.resolve()))
        if opt.test or opt.test_only:
            test(target,scratch)
        if not opt.test_only:
            pack(target,scratch)
