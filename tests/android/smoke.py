"""Black-box taps on an emulator, using an independent app and synthetic fields."""
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

serial = os.environ.get('SUJIAN_EMULATOR', 'emulator-5570')
key_delay = float(os.environ.get('SUJIAN_KEY_DELAY', '0'))
if not re.fullmatch(r'emulator-\d+', serial):
    raise SystemExit('Use a disposable Android emulator.')
out = Path(__file__).resolve().parents[2] / 'test-results' / 'android'
out.mkdir(parents=True, exist_ok=True)


def adb(*args):
    return subprocess.check_output(['adb', '-s', serial, *map(str, args)], timeout=25)


def shell(*args):
    return adb('shell', *args).decode('utf8')


def snap(name):
    (out / (name + '.png')).write_bytes(adb('exec-out', 'screencap', '-p'))


def ui():
    shell('uiautomator', 'dump', '/sdcard/sujian-test.xml')
    return ET.fromstring(adb('exec-out', 'cat', '/sdcard/sujian-test.xml'))


def tap(x, y):
    shell('input', 'tap', x, y)


keys = {' ': (542, 2105), 'delete': (995, 1945), 'enter': (995, 2105), 'lang': (860, 2105),
        'shift': (90, 1945), 'math': (95, 1462), 'template': (767, 1462), 'frac': (78, 1723),
        'ma': (543, 1992), 'mb': (690, 1992), 'next': (843, 2130), '.': (730, 2105)}
for index, symbol in enumerate('+−×÷=()'):
    keys[symbol] = (86 + index * 151, 1590)
for row, x, y in [('qwertyuiop', 60, 1627), ('asdfghjkl', 116, 1783), ('zxcvbnm', 220, 1945)]:
    for index, char in enumerate(row):
        keys[char] = (x + 106 * index, y)


def press(*sequence):
    for id_ in sequence:
        tap(*keys[id_])
        if key_delay:
            time.sleep(key_delay)
    time.sleep(.15)


def number(sequence):
    for digit in sequence:
        index = '123456789-0.'.index(digit)
        tap(138 + (index % 3) * 265, 1515 + (index // 3) * 194)
        if key_delay:
            time.sleep(key_delay)
    time.sleep(.2)


field_centers = {}


def focus(name):
    if not field_centers:
        for node in ui().iter('node'):
            key = 'prepare' if node.get('class') == 'android.widget.Button' else node.get('content-desc')
            if key not in ('query', 'email', 'private', 'amount', 'pin', 'restricted', 'phone', 'prepare'):
                continue
            x1, y1, x2, y2 = map(int, re.findall(r'\d+', node.get('bounds')))
            field_centers[key] = ((x1+x2)//2, (y1+y2)//2)
    tap(*field_centers[name])
    time.sleep(.5)


count = 0


def check(label, actual, expected):
    global count
    if actual != expected:
        snap('failed')
        raise AssertionError(f'{label}: expected {expected!r}, got {actual!r}')
    count += 1
    print('PASS', label, flush=True)


def text(name):
    return ui().find(f'.//node[@content-desc="{name}"]').attrib['text']


def status():
    return ui().find('.//node[@class="android.widget.TextView"]').attrib['text']


def start(*extras):
    shell('am', 'start', '-S', '-W', '-n', 'dev.sujian.testeditor/.TestEditor', *extras)
    time.sleep(.5)
    focus('query')
    time.sleep(1.8)
    if 'mInputViewStarted=true' not in shell('dumpsys', 'input_method'):
        focus('query')
        time.sleep(1.8)


def require_emulator():
    if '1080x2340' not in shell('wm', 'size') or '440' not in shell('wm', 'density'):
        raise SystemExit('This test needs the 1080x2340 440dpi portrait emulator.')
    if 'io.github.ethanslsj.sujian' not in shell('settings', 'get', 'secure', 'default_input_method'):
        raise SystemExit('Enable and select Sujian before testing.')


def run():
    require_emulator()
    start()
    press(*'nihao')
    check('no unconfirmed pinyin sent to application', text('query'), '')
    press(' ')
    check('Chinese commit', text('query'), '你好')
    press(*'limancaixiang ')
    check('offline extended words', text('query'), '你好黎曼猜想')
    press('enter')
    check('search action', status(), 'query-action-3-length-6')
    start()
    press(*'xxkjian')
    snap('mixed-space')
    check('mixed spelling remains in the IME', text('query'), '')
    press(' ')
    check('xxkjian chooses linear space', text('query'), '线性空间')
    press(*'echjfen ')
    check('partial syllables in calculus', text('query'), '线性空间二重积分')
    press(*'mkswfczu ')
    check('mixed initials in physics', text('query'), '线性空间二重积分麦克斯韦方程组')
    press(*'jttqhenhao ')
    check('abbreviated and fully spelt sentence', text('query'), '线性空间二重积分麦克斯韦方程组今天天气很好')
    press(*'wo')
    focus('email')
    press(*'teh')
    check('email starts in Latin and discards previous preedit', text('email'), 'teh')
    press('enter')
    check('next field', ui().find('.//node[@content-desc="private"]').attrib['focused'], 'true')
    press('shift', 'a', 'b', 'c', 'delete', 'enter')
    check('password literal entry and backspace', status(), 'private-action-6-length-2')
    focus('amount')
    snap('decimal')
    number('-12.30')
    check('decimal and minus keys', text('amount'), '-12.30')
    focus('pin')
    number('1204')
    tap(936, 1515)
    tap(936, 2095)
    check('PIN large keys and backspace', status(), 'pin-action-6-length-3')
    focus('restricted')
    press(*'shijie ', 'enter')
    check('no-learning field and send action', status(), 'restricted-action-4-length-2')
    focus('phone')
    tap(937, 1700)
    number('123')
    check('phone prefix', text('phone'), '+123')
    focus('query')
    focus('prepare')
    press(*'nihao ')
    check('replace external selection', text('query'), 'A你好B')
    press('delete')
    check('delete next to external suffix', text('query'), 'A你B')
    start()
    tap(1025, 1462)
    time.sleep(.25)
    tap(70, 1620)
    check('emoji commit', text('query'), '😀')
    tap(1025, 1462)
    check('emoji deleted as one grapheme', text('query'), '')
    tap(55, 1462)
    time.sleep(.25)
    tap(806, 1360)
    press('lang', *'teh ')
    check('temporary privacy mode disables auto-correction', text('query'), 'teh ')
    start()
    press('math')
    for x, symbol in zip((80, 218, 354, 490, 626, 762, 898), '+−×÷=()'):
        tap(x, 1462)
        press(symbol)
    check('common operators work in all seven math categories', text('query'), '+−×÷=()')
    press('template', 'frac', 'ma', 'next', 'mb')
    check('fraction with cursor slots', text('query'), '+−×÷=()(a)/(b)')
    start()
    # Choose a fresh typo when exercising an in-place upgrade that learned 'teh'.
    typo = os.environ.get('SUJIAN_TEST_TYPO', 'teh')
    if typo not in ('teh', 'thw', 'hte'):
        raise SystemExit('Use teh, thw or hte for the English learning test.')
    press('lang', *(typo + ' '))
    check('English auto-correction', text('query'), 'the ')
    press('delete')
    check('English undo', text('query'), typo)
    press(' ')
    check('retain spelling after undo', text('query'), typo + ' ')
    start()
    press('lang', *(typo + ' '))
    check('learned spelling persists between fields', text('query'), typo + ' ')
    print(f'{count} checks passed')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    run()
