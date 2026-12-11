#!/usr/bin/env python3
"""Rebuilds the printed-tune sheets that share a tune code, in the right order, so that a correction made to the master reaches the others (2026-12-07).
Groups (tune code: master -> copies):
  553217655523476765  E501_a1 (copies E554) -> E1403_a1 (other words)
  53212235175545      E425_a1 -> E632_a1 (other words)
Correct the master's spec (printed/<master>.py), then run this. usage: python3 tools/tune-sheets/build_shared.py"""
import os, subprocess, sys
H = os.path.dirname(os.path.abspath(__file__))
STEPS = [('copy_sheet.py', 'E501_a1'), ('copy_sheet.py', 'E1403_a1'), ('make_sheet.py', 'E425_a1'), ('copy_sheet.py', 'E632_a1')]
for tool, s in STEPS:
    r = subprocess.run(['nice', '-n', '10', sys.executable, os.path.join(H, tool), os.path.join(H, 'printed', s + '.py'), '--write'], capture_output=True, text=True)
    print((r.stdout.strip().splitlines() or [''])[-1], r.stderr.strip()[-200:])
    if r.returncode: sys.exit('%s %s failed (exit %d)' % (tool, s, r.returncode))
