package dev.sujian.testeditor;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.os.Bundle;
import android.os.PersistableBundle;
import android.text.InputType;
import android.util.Base64;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Installed separately on a disposable emulator. All inputs here are synthetic. */
public final class TestEditor extends Activity {
    private LinearLayout root;
    private TextView status;
    private EditText query;
    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
    private long clipTimestamp;
    private void inspectClipboard() {
        ClipData current = getSystemService(ClipboardManager.class).getPrimaryClip();
        clipTimestamp = current == null ? -1 : current.getDescription().getTimestamp();
        if (status != null) status.setText("clipboard-ts-" + clipTimestamp);
    }
    private String extraText(Intent intent, String name) {
        if (intent == null || !intent.hasExtra(name)) return null;
        return new String(Base64.decode(intent.getStringExtra(name), Base64.DEFAULT), java.nio.charset.StandardCharsets.UTF_8);
    }
    private void prepareCopy(Intent intent) {
        String value = extraText(intent, "sujian" + ".copyB64");
        if (value == null || query == null) return;
        query.setText(value);
        query.requestFocus();
        query.setSelection(0, value.length());
    }
    private void preparePaste(Intent intent) {
        if (intent == null || !intent.getBooleanExtra("sujian.preparePaste", false) || query == null) return;
        query.requestFocus();
        query.selectAll();
        query.post(() -> ((InputMethodManager) getSystemService(INPUT_METHOD_SERVICE))
            .showSoftInput(query, InputMethodManager.SHOW_IMPLICIT));
    }
    private void showIme(Intent intent) {
        if (intent == null || !intent.getBooleanExtra("sujian.showIme", false) || query == null) return;
        query.requestFocus();
        if (query.length() > 0) query.setSelection(query.length() - 1);
        query.post(() -> ((InputMethodManager) getSystemService(INPUT_METHOD_SERVICE))
            .showSoftInput(query, InputMethodManager.SHOW_IMPLICIT));
    }
    private void prepareSelection(Intent intent) {
        if (intent == null || !intent.getBooleanExtra("sujian.prepareSelection", false) || query == null) return;
        query.setText("A家人B");
        query.requestFocus();
        query.setSelection(1, 3);
    }
    private void restoreSelection(Intent intent) {
        if (intent == null || !intent.getBooleanExtra("sujian.restoreSelection", false) || query == null) return;
        query.requestFocus();
        query.setSelection(1, 3);
    }
    private void injectClipboard(Intent intent) {
        String value = extraText(intent, "sujian.injectB64");
        if (value == null) return;
        ClipData clip = ClipData.newPlainText("Synthetic boundary test", value);
        if (intent.getBooleanExtra("sujian.sensitive", false)) {
            PersistableBundle extras = new PersistableBundle();
            extras.putBoolean("android.content.extra.IS_SENSITIVE", true);
            clip.getDescription().setExtras(extras);
        }
        ClipboardManager manager = getSystemService(ClipboardManager.class);
        manager.setPrimaryClip(clip);
    }

    @Override protected void onNewIntent(android.content.Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        prepareCopy(intent);
        preparePaste(intent);
        showIme(intent);
        prepareSelection(intent);
        restoreSelection(intent);
        injectClipboard(intent);
        if (intent != null && intent.getBooleanExtra("sujian.inspect", false)) inspectClipboard();
    }
    private EditText field(String name, int type, int options) {
        EditText edit = new EditText(this);
        edit.setContentDescription(name);
        edit.setSingleLine(true);
        edit.setInputType(type);
        edit.setImeOptions(options);
        edit.setImportantForAutofill(EditText.IMPORTANT_FOR_AUTOFILL_NO);
        edit.setSaveEnabled(false);
        edit.setOnEditorActionListener((view, action, event) -> {
            status.setText(name + "-action-" + action + "-length-" + view.length());
            return action != EditorInfo.IME_ACTION_NEXT;
        });
        root.addView(edit, -1, dp(46));
        return edit;
    }
    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        root = new LinearLayout(this);
        root.setFitsSystemWindows(true);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setFocusableInTouchMode(true);
        status = new TextView(this);
        status.setText("IME cross-application tests · clipboard-ts-" + clipTimestamp);
        root.addView(status, -1, dp(28));
        int queryType = InputType.TYPE_CLASS_TEXT;
        if (getIntent().getBooleanExtra("sujian.browser", false)) {
            queryType |= InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS | InputType.TYPE_TEXT_VARIATION_URI;
        }
        query = field("query", queryType, EditorInfo.IME_ACTION_SEARCH);
        field("email", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS, EditorInfo.IME_ACTION_NEXT);
        field("private", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD, EditorInfo.IME_ACTION_DONE);
        field("amount", InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_SIGNED | InputType.TYPE_NUMBER_FLAG_DECIMAL, EditorInfo.IME_ACTION_DONE);
        field("pin", InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD, EditorInfo.IME_ACTION_DONE);
        field("restricted", InputType.TYPE_CLASS_TEXT, EditorInfo.IME_ACTION_SEND | EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        field("phone", InputType.TYPE_CLASS_PHONE, EditorInfo.IME_ACTION_DONE);
        Button prefill = new Button(this);
        prefill.setText("Prepare selection");
        prefill.setOnClickListener(button -> {
            query.requestFocus();
            query.setText("A家人B");
            query.setSelection(1,3);
        });
        root.addView(prefill, -1, dp(42));
        root.requestFocus();
        setContentView(root);
        prepareCopy(getIntent());
        inspectClipboard();
    }
}
