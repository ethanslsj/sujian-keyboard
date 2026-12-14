"""Exercise system clipboard behavior with synthetic text on a disposable AVD."""
import base64
import re
import sys
import time

import smoke as s


def tap(x, y):
    s.tap(x, y)
    time.sleep(.35)


def encoded(value):
    return base64.b64encode(value.encode('utf-8')).decode('ascii')


def prepare(value):
    # The test app places text in a native EditText and selects it. The copy
    # itself is a real Ctrl+C key combination handled by Android's TextView.
    s.shell('am', 'start', '-W', '-n', 'dev.sujian.testeditor/.TestEditor',
            '--es', 'sujian' + '.copyB64', encoded(value))
    time.sleep(.2)


def prepare_paste():
    # Restore a full selection and show the IME without a touch collapsing it.
    s.focus('query')
    time.sleep(.2)
    s.shell('am', 'start', '-W', '-n', 'dev.sujian.testeditor/.TestEditor', '--ez', 'sujian.preparePaste', 'true')
    time.sleep(.3)


def show_ime():
    s.focus('query')
    time.sleep(.2)
    s.shell('am', 'start', '-W', '-n', 'dev.sujian.testeditor/.TestEditor', '--ez', 'sujian.showIme', 'true')
    time.sleep(.3)


def clip_timestamp():
    match = re.search(r'clipboard-ts-(\d+)', s.status())
    return int(match.group(1)) if match else -1


def copy(value):
    before = clip_timestamp()
    prepare(value)
    s.shell('input', 'keycombination', 'KEYCODE_CTRL_LEFT', 'KEYCODE_C')
    time.sleep(.35)
    s.shell('am', 'start', '-W', '-n', 'dev.sujian.testeditor/.TestEditor', '--ez', 'sujian.inspect', 'true')
    time.sleep(.15)
    after = clip_timestamp()
    if after <= 0 or after == before:
        raise AssertionError(f'Ctrl+C did not create a new system-timestamped clip (before={before}, after={after})')
    s.check('real Ctrl+C creates a new timestamped system clip', after, after)
    prepare_paste()  # Ctrl+C may close the soft keyboard; reopen it without collapsing selection.


def inject(value, sensitive=False):
    # Used only for metadata and privacy-boundary events that a normal app
    # cannot create through its text selection UI.
    s.shell('am', 'start', '-W', '-n', 'dev.sujian.testeditor/.TestEditor',
            '--es', 'sujian.injectB64', encoded(value), '--ez', 'sujian.sensitive', str(sensitive).lower())
    time.sleep(.35)


def panel():
    tap(701, 1360)  # Clipboard toolbar button.


def back():
    tap(54, 1462)


def select_demo():
    s.shell('am', 'start', '-W', '-n', 'dev.sujian.testeditor/.TestEditor', '--ez', 'sujian.prepareSelection', 'true')
    time.sleep(.2)
    s.focus('query')  # Reopen the keyboard after the programmatic text change.
    s.shell('am', 'start', '-W', '-n', 'dev.sujian.testeditor/.TestEditor', '--ez', 'sujian.restoreSelection', 'true')
    time.sleep(.3)


def expect_paste(item, name, row_y=1646):
    select_demo()
    panel()
    tap(300, row_y)
    s.check(name, s.text('query'), 'A' + item + 'B')


def run():
    s.require_emulator()
    # Only the disposable AVD package data is reset. No host or user clipboard is read.
    s.shell('pm', 'clear', 'io.github.ethanslsj.sujian')
    ime = 'io.github.ethanslsj.sujian/.KeyboardService'
    s.shell('ime', 'enable', ime)
    s.shell('ime', 'set', ime)
    s.start()
    time.sleep(3)  # Allow the WebView keyboard and clipboard bridge to finish loading.

    # Copy while history is disabled. Enabling should safely import this current plain text.
    before = clip_timestamp()
    prepare('Algebra')
    s.shell('input', 'keycombination', 'KEYCODE_CTRL_LEFT', 'KEYCODE_C')
    time.sleep(.35)
    s.shell('am', 'start', '-W', '-n', 'dev.sujian.testeditor/.TestEditor', '--ez', 'sujian.inspect', 'true')
    timestamp = clip_timestamp()
    if timestamp <= 0 or timestamp == before:
        raise AssertionError(f'manual enable source must be a new real timestamped Ctrl+C (before={before}, after={timestamp})')
    s.check('manual-enable source is a new timestamped Ctrl+C', timestamp, timestamp)
    prepare_paste()
    panel()
    tap(540, 1930)  # Enable history.
    tap(300, 1646)  # Paste the captured current clip.
    s.check('manual enable imports the current system clip', s.text('query'), 'Algebra')
    back()

    formula = '线性空间 "λ" (x+y) ÷ 2'
    panel()
    tap(936, 1646)  # Pin Algebra.
    back()
    copy(formula)
    expect_paste('Algebra', 'pinned clip stays first')
    expect_paste(formula, 'paste Unicode over a selection', 1764)
    show_ime()
    tap(995, 1945)  # Math backspace, just before the preserved suffix.
    s.check('backspace after selection paste preserves the suffix', s.text('query'), 'A' + formula[:-1] + 'B')

    panel()
    tap(1024, 1764)  # Delete the unpinned formula in row two.
    back()
    # Row one is pinned even if a forbidden copy leaks into history. Check
    # the newest unpinned row, where any new copy would replace this marker.
    inject('Visible')
    for field in ('sensitive', 'private', 'restricted', 'pin'):
        if field == 'sensitive':
            inject('blocked-sensitive', True)
        else:
            s.focus(field)
            inject('blocked-' + field)
            s.focus('query')
        expect_paste('Visible', 'skip copies in ' + field, 1764)

    show_ime()
    tap(805, 1360)  # Pause history during this temporary privacy session.
    s.snap('clipboard-private-on')
    inject('blocked-temporary')
    tap(805, 1360)  # The shield stays anchored next to Settings.
    s.snap('clipboard-private-off')
    expect_paste('Visible', 'skip temporary private copy', 1764)
    copy('After')
    expect_paste('After', 'recording resumes after privacy mode', 1764)

    show_ime()
    panel()
    tap(825, 1465)  # Clear.
    tap(380, 1930)  # Cancel preserves items.
    select_demo()
    panel()
    tap(300, 1764)
    s.check('cancel clear preserves clips', s.text('query'), 'AAfterB')
    panel()
    tap(825, 1465)
    tap(625, 1930)  # Confirm clear.
    back()
    copy('New')
    expect_paste('New', 'history remains enabled after clear')

    show_ime()
    panel()
    tap(990, 1465)  # Disable.
    tap(380, 1930)  # Cancel preserves items.
    select_demo()
    panel()
    tap(300, 1646)
    s.check('cancel disable preserves clips', s.text('query'), 'ANewB')
    panel()
    tap(990, 1465)
    tap(625, 1930)  # Confirm disable.
    back()
    inject('AfterDisable')
    panel()
    tap(540, 1930)  # Re-enable; an explicit enable imports the current system clip.
    tap(300, 1646)
    s.check('manual re-enable imports the current system clip', s.text('query'), 'ANewAfterDisableB')
    print(f'{s.count} checks passed')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    run()
