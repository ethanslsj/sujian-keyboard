"""Test the production IME against a synthetic Android recognition service on API 35."""
import sys
import time

import smoke as s

SERVICE = 'dev.sujian.testeditor/.TestSpeechService'


def proximity(value):
    if b'OK' not in s.adb('emu', 'sensor', 'set', 'proximity', value):
        raise RuntimeError('Emulator needs a proximity sensor')


def events():
    return s.shell('logcat', '-d', '-s', 'SujianTestSpeech:I')


def run():
    s.require_emulator()
    previous = s.shell('settings', 'get', 'secure', 'voice_recognition_service').strip()
    try:
        s.shell('settings', 'put', 'secure', 'voice_recognition_service', SERVICE)
        proximity(9)
        s.start('--ez', 'sujian.browser', 'true')
        s.check('browser URL with no spelling suggestions', 'inputType=0x80011' in s.shell('dumpsys', 'input_method'), True)
        marker = len(events())
        s.tap(596, 1358)
        time.sleep(2.4)
        english = events()[marker:]
        s.check('English service and intermediate/final callbacks', all(x in english for x in ('lang=en-US bias=0', 'partial', 'final count=2')), True)
        s.check('English preview waits', s.text('query'), '')
        s.tap(702, 2100)
        time.sleep(.5)
        s.check('English commit', s.text('query'), 'hello world')
        s.start()
        s.press(*'xxkjian ')
        s.check('algebra context', s.text('query'), '线性空间')
        marker = len(events())
        proximity(0)
        time.sleep(.95)
        proximity(9)
        time.sleep(.75)
        chinese = events()[marker:]
        s.check('proximity starts Mandarin with hints and stops on retreat', all(x in chinese for x in ('lang=zh-CN bias=48', 'stop', 'final count=2')), True)
        s.check('Mandarin preview waits', s.text('query'), '线性空间')
        s.tap(702, 2100)
        time.sleep(.6)
        s.check('algebra match ranked above the first service result', s.text('query'), '线性空间线性空间')
        marker = len(events())
        proximity(0)
        time.sleep(.85)
        s.focus('private')
        time.sleep(.55)
        s.check('password cancels recognition', 'cancel' in events()[marker:], True)
        marker = len(events())
        proximity(9)
        time.sleep(.4)
        proximity(0)
        time.sleep(.8)
        s.check('password ignores proximity', 'start lang=' in events()[marker:], False)
        s.focus('query')
        time.sleep(.6)
        proximity(9)
        time.sleep(.65)
        s.check('first reading near starts recognition', 'start lang=zh-CN' in events()[marker:], True)
        s.tap(55, 1356)
        time.sleep(.4)
        s.check('cancel leaves text unchanged', s.text('query'), '线性空间线性空间')
        print(f'{s.count} checks passed')
    finally:
        proximity(9)
        if previous in ('', 'null'):
            s.shell('settings', 'delete', 'secure', 'voice_recognition_service')
        else:
            s.shell('settings', 'put', 'secure', 'voice_recognition_service', previous)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    run()
