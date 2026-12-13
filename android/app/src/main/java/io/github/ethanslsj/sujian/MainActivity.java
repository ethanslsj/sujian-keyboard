package io.github.ethanslsj.sujian;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;
import android.view.WindowInsets;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

public final class MainActivity extends Activity {
    private static final int INK = 0xff14161b, MUTED = 0xff606778, BLUE = 0xff235fe2;
    private TextView status, enable, choose;
    private InputMethodManager manager;

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    private GradientDrawable shape(int fill, int radius) {
        GradientDrawable background = new GradientDrawable();
        background.setColor(fill);
        background.setCornerRadius(dp(radius));
        return background;
    }

    private void add(LinearLayout parent, View view, int height, int top) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, height < 0 ? height : dp(height));
        params.topMargin = dp(top);
        parent.addView(view, params);
    }

    private TextView label(LinearLayout parent, String text, int size, int color, int top) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(size);
        view.setTextColor(color);
        view.setLineSpacing(0, 1.14f);
        add(parent, view, -2, top);
        return view;
    }

    private TextView action(LinearLayout parent, String text, boolean primary, Runnable run) {
        TextView view = label(parent, text, 16, primary ? Color.WHITE : INK, 10);
        view.setGravity(Gravity.CENTER_VERTICAL);
        view.setMinHeight(dp(55));
        view.setPadding(dp(18), dp(10), dp(18), dp(10));
        view.setBackground(shape(primary ? BLUE : Color.WHITE, 15));
        view.setOnClickListener(button -> run.run());
        view.setForeground(new android.graphics.drawable.RippleDrawable(android.content.res.ColorStateList.valueOf(0x24235fe2), null, shape(Color.WHITE, 15)));
        view.setFocusable(true);
        view.setAccessibilityDelegate(new View.AccessibilityDelegate() {
            @Override public void onInitializeAccessibilityNodeInfo(View host, android.view.accessibility.AccessibilityNodeInfo info) {
                super.onInitializeAccessibilityNodeInfo(host, info);
                info.setClassName("android.widget.Button");
            }
        });
        return view;
    }

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        manager = getSystemService(InputMethodManager.class);
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(0xfff5f6f8);
        scroll.setFillViewport(true);
        scroll.setFitsSystemWindows(android.os.Build.VERSION.SDK_INT < 30);
        LinearLayout body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(23), dp(28), dp(23), dp(32));
        body.setFocusableInTouchMode(true);
        scroll.addView(body);
        ImageView icon = new ImageView(this);
        icon.setImageResource(R.drawable.ic_keyboard);
        icon.setScaleType(ImageView.ScaleType.FIT_START);
        add(body, icon, 48, 0);
        label(body, "素键", 32, INK, 13).setTypeface(Typeface.DEFAULT_BOLD);
        label(body, "中文、英文和数理公式，一把键盘。", 15, MUTED, 4);
        status = label(body, "", 14, BLUE, 26);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        enable = action(body, "1    启用素键", true, () -> startActivity(new Intent(Settings.ACTION_INPUT_METHOD_SETTINGS)));
        choose = action(body, "2    选择素键", false, manager::showInputMethodPicker);
        label(body, "试打", 15, INK, 24).setTypeface(Typeface.DEFAULT_BOLD);
        EditText field = new EditText(this);
        field.setId(android.R.id.input);
        field.setHint("点这里，输入 nihao 或试试数理键盘");
        field.setHintTextColor(0xff7b8290);
        field.setTextColor(INK);
        field.setTextSize(16);
        field.setGravity(Gravity.TOP | Gravity.START);
        field.setPadding(dp(16), dp(14), dp(16), dp(14));
        field.setBackground(shape(Color.WHITE, 15));
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        field.setSaveEnabled(false);
        add(body, field, 105, 9);
        action(body, "打开笔记与公式预览   ›", false, () -> notebook(false));
        action(body, "键盘设置与个人词库   ›", false, () -> notebook(true));
        label(body, "离线输入  ·  词库随包安装\n密码框关闭学习和按键预览。试打内容不会保存。", 13, MUTED, 20);
        setContentView(scroll);
        body.requestFocus();
        Runnable showField = () -> {
            if (!field.hasFocus()) return;
            int available = scroll.getHeight() - scroll.getPaddingBottom() - scroll.getPaddingTop();
            int target = field.getBottom() + dp(20) - available;
            if (target > scroll.getScrollY()) scroll.scrollTo(0, target);
        };
        field.setOnFocusChangeListener((view, focused) -> { if (focused) view.postDelayed(showField, 360); });
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            scroll.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets system = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                view.setPadding(system.left, system.top, system.right, system.bottom);
                if (field.hasFocus() && insets.isVisible(WindowInsets.Type.ime())) {
                    field.post(showField);
                }
                return insets;
            });
        }
    }

    private void notebook(boolean settings) {
        startActivity(new Intent(this, NotebookActivity.class).putExtra("settings", settings));
    }

    @Override public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) refreshState();
    }

    @Override protected void onResume() {
        super.onResume();
        refreshState();
    }

    private void refreshState() {
        ComponentName component = new ComponentName(this, KeyboardService.class);
        boolean enabled = false;
        for (InputMethodInfo method : manager.getEnabledInputMethodList()) {
            if (component.equals(method.getComponent())) enabled = true;
        }
        String current = Settings.Secure.getString(getContentResolver(), Settings.Secure.DEFAULT_INPUT_METHOD);
        boolean active = current != null && component.equals(ComponentName.unflattenFromString(current));
        status.setText(active ? "已就绪，可以在其他应用直接输入" : enabled ? "已启用，选择素键开始输入" : "首次使用，按顺序完成两步");
        status.setTextColor(active ? 0xff137244 : BLUE);
        enable.setText(enabled ? "✓    已启用素键  ·  管理输入法" : "1    启用素键");
        choose.setText(active ? "✓    正在使用素键  ·  切换输入法" : "2    选择素键");
        enable.setBackground(shape(enabled ? Color.WHITE : BLUE, 15));
        enable.setTextColor(enabled ? INK : Color.WHITE);
        choose.setBackground(shape(enabled && !active ? BLUE : Color.WHITE, 15));
        choose.setTextColor(enabled && !active ? Color.WHITE : enabled ? INK : MUTED);
        choose.setEnabled(enabled);
    }
}
