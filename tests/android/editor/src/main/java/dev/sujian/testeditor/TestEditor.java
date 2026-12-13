package dev.sujian.testeditor;

import android.app.Activity;
import android.os.Bundle;
import android.text.InputType;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Installed separately on a disposable emulator. All inputs here are synthetic. */
public final class TestEditor extends Activity {
    private LinearLayout root;
    private TextView status;
    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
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
        status.setText("IME cross-application tests");
        root.addView(status, -1, dp(28));
        EditText query = field("query", InputType.TYPE_CLASS_TEXT, EditorInfo.IME_ACTION_SEARCH);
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
    }
}
