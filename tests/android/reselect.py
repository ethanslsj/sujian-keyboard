"""Exercise candidate filters and native replacement in the independent editor."""
import sys
import time

import smoke as s


def tap(x, y):
    s.tap(x, y)
    time.sleep(.25)


def run():
    s.require_emulator()
    s.start()
    s.press(*'wzshangban ')
    s.check('abbreviated opening and full spelling', s.text('query'), '我在上班')
    s.start()
    s.focus('prepare')
    s.press(*'nihao ')
    s.check('commit over a selection', s.text('query'), 'A你好B')
    s.snap('reselect')
    tap(468, 1360)  # Reselect the whole word.
    s.check('reselect preserves both sides', s.text('query'), 'AB')
    tap(1012, 1462)
    s.snap('candidate-filters')
    tap(497, 1462)  # First character.
    tap(72, 1599)
    s.check('commit just the first character', s.text('query'), 'A你B')
    tap(677, 1360)  # Reselect while hao is still pending.
    s.check('reselect after a partial commit', s.text('query'), 'AB')
    s.press(' ')
    s.check('the complete pinyin is restored', s.text('query'), 'A你好B')
    s.press(*'nihao')
    tap(1012, 1462)
    tap(497, 1462)
    tap(72, 1599)
    tap(1012, 1462)
    tap(906, 1462)  # Cancel remaining pinyin only.
    s.press(*'ma ')
    s.check('cancel keeps the committed character and suffix', s.text('query'), 'A你好你吗B')
    print(f'{s.count} checks passed')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    run()
