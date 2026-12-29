# -*- mode: python ; coding: utf-8 -*-
import sys
from pathlib import Path

from PyInstaller.utils.hooks import collect_dynamic_libs

# Conda places DLLs outside the usual Python DLLs directory. For a standard
# Windows Python installation PyInstaller resolves them through its own hooks.
bin_dir = Path(sys.prefix) / 'Library' / 'bin'
binaries = [
    (str(bin_dir / name), '.')
    for name in ('libssl-3-x64.dll', 'libcrypto-3-x64.dll', 'libexpat.dll')
    if (bin_dir / name).is_file()
]
binaries += collect_dynamic_libs('mediapipe')


a = Analysis(
    ['mountains.py'],
    pathex=[],
    binaries=binaries,
    datas=[('web', 'web'), ('assets/models/hand_landmarker.task', 'assets/models')],
    hiddenimports=['webview.platforms.edgechromium'],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=['pytest', 'tkinter'],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='玄符镇妖录',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=['assets/palm.ico'],
)
coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name='玄符镇妖录',
)
