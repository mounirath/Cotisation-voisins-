#!/usr/bin/env python3
"""Inject a native Android draggable floating chat bubble service into a Capacitor 7 Android project."""

import glob
import os
import re
import sys
import xml.etree.ElementTree as ET


def find_main_activity():
    matches = glob.glob('android/app/src/main/java/**/MainActivity.java', recursive=True)
    if not matches:
        print('ERROR: MainActivity.java not found under android/app/src/main/java/', file=sys.stderr)
        sys.exit(1)
    return matches[0]


def read_package_name(java_path):
    with open(java_path, 'r', encoding='utf-8') as f:
        src = f.read()
    m = re.search(r'^\s*package\s+([A-Za-z0-9_.]+)\s*;', src, re.MULTILINE)
    if not m:
        print(f'ERROR: Could not parse package name from {java_path}', file=sys.stderr)
        sys.exit(1)
    return m.group(1)


def write_floating_bubble_service(target_dir, pkg):
    code = f"""package {pkg};

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;

public class FloatingBubbleService extends Service {{
    public static final String ACTION_STOP = "{pkg}.STOP_BUBBLE";
    private static final String CHANNEL_ID = "residence54_bubble";
    private static final int NOTIFICATION_ID = 5401;

    private static final long LONG_PRESS_MS = 600L;

    private WindowManager windowManager;
    private View bubbleView;
    private WindowManager.LayoutParams layoutParams;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private Runnable longPressRunnable;

    @Override
    public IBinder onBind(Intent intent) {{
        return null;
    }}

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {{
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {{
            removeBubble();
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }}

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {{
            stopSelf();
            return START_NOT_STICKY;
        }}

        startBubbleForeground();
        showBubble();
        return START_STICKY;
    }}

    private void startBubbleForeground() {{
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager != null) {{
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Bulle de discussion Résidence 54",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Accès rapide à la discussion des voisins");
            channel.setShowBadge(false);
            manager.createNotificationChannel(channel);
        }}

        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {{
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }}

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.putExtra("open_chat", true);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPending = PendingIntent.getActivity(this, 1, openIntent, piFlags);

        Intent stopIntent = new Intent(this, FloatingBubbleService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPending = PendingIntent.getService(this, 2, stopIntent, piFlags);

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        builder.setContentTitle("Résidence 54 · Discussion")
                .setContentText("Bulle flottante active — touchez pour ouvrir")
                .setSmallIcon(R.mipmap.ic_launcher_round)
                .setContentIntent(openPending)
                .setOngoing(true)
                .addAction(new Notification.Action.Builder(null, "Fermer", stopPending).build());

        Notification notification = builder.build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {{
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        }} else {{
            startForeground(NOTIFICATION_ID, notification);
        }}
    }}

    private int dp(int value) {{
        float density = getResources().getDisplayMetrics().density;
        return Math.round(value * density);
    }}

    private void showBubble() {{
        if (bubbleView != null) {{
            return;
        }}

        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        if (windowManager == null) {{
            return;
        }}

        int sizePx = dp(60);
        FrameLayout container = new FrameLayout(this);
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(Color.parseColor("#0F766E"));
        bg.setStroke(dp(2), Color.WHITE);
        container.setBackground(bg);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {{
            container.setElevation(dp(8));
        }}

        ImageView icon = new ImageView(this);
        icon.setImageResource(R.mipmap.ic_launcher_round);
        int pad = dp(6);
        icon.setPadding(pad, pad, pad, pad);
        icon.setScaleType(ImageView.ScaleType.FIT_CENTER);
        container.addView(icon, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        int overlayType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;

        layoutParams = new WindowManager.LayoutParams(
                sizePx,
                sizePx,
                overlayType,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT
        );
        layoutParams.gravity = Gravity.TOP | Gravity.START;

        DisplayMetrics metrics = getResources().getDisplayMetrics();
        layoutParams.x = metrics.widthPixels - sizePx - dp(12);
        layoutParams.y = Math.round(metrics.heightPixels * 0.6f);

        container.setOnTouchListener(new View.OnTouchListener() {{
            private int startX;
            private int startY;
            private float touchX;
            private float touchY;
            private boolean moved;
            private boolean longPressed;

            @Override
            public boolean onTouch(View v, MotionEvent event) {{
                switch (event.getAction()) {{
                    case MotionEvent.ACTION_DOWN:
                        startX = layoutParams.x;
                        startY = layoutParams.y;
                        touchX = event.getRawX();
                        touchY = event.getRawY();
                        moved = false;
                        longPressed = false;
                        cancelLongPress();
                        longPressRunnable = () -> {{
                            if (!moved && bubbleView != null) {{
                                longPressed = true;
                                v.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
                                removeBubble();
                                stopForeground(true);
                                stopSelf();
                            }}
                        }};
                        handler.postDelayed(longPressRunnable, LONG_PRESS_MS);
                        return true;

                    case MotionEvent.ACTION_MOVE:
                        float dx = event.getRawX() - touchX;
                        float dy = event.getRawY() - touchY;
                        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {{
                            moved = true;
                            cancelLongPress();
                        }}
                        if (!longPressed) {{
                            layoutParams.x = startX + Math.round(dx);
                            layoutParams.y = startY + Math.round(dy);
                            if (windowManager != null && bubbleView != null) {{
                                windowManager.updateViewLayout(bubbleView, layoutParams);
                            }}
                        }}
                        return true;

                    case MotionEvent.ACTION_UP:
                        cancelLongPress();
                        if (longPressed) {{
                            return true;
                        }}
                        if (!moved) {{
                            Intent openIntent = new Intent(FloatingBubbleService.this, MainActivity.class);
                            openIntent.putExtra("open_chat", true);
                            openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                            startActivity(openIntent);
                        }} else if (windowManager != null && bubbleView != null) {{
                            DisplayMetrics dm = getResources().getDisplayMetrics();
                            int mid = dm.widthPixels / 2;
                            layoutParams.x = (layoutParams.x + sizePx / 2 < mid)
                                    ? dp(8)
                                    : dm.widthPixels - sizePx - dp(8);
                            if (layoutParams.y < dp(48)) {{
                                layoutParams.y = dp(48);
                            }}
                            int maxY = dm.heightPixels - sizePx - dp(64);
                            if (layoutParams.y > maxY) {{
                                layoutParams.y = maxY;
                            }}
                            windowManager.updateViewLayout(bubbleView, layoutParams);
                        }}
                        return true;

                    case MotionEvent.ACTION_CANCEL:
                        cancelLongPress();
                        return true;

                    default:
                        return false;
                }}
            }}
        }});

        bubbleView = container;
        try {{
            windowManager.addView(bubbleView, layoutParams);
        }} catch (Exception ignored) {{
            bubbleView = null;
        }}
    }}

    private void cancelLongPress() {{
        if (longPressRunnable != null) {{
            handler.removeCallbacks(longPressRunnable);
            longPressRunnable = null;
        }}
    }}

    private void removeBubble() {{
        cancelLongPress();
        if (windowManager != null && bubbleView != null) {{
            try {{
                windowManager.removeView(bubbleView);
            }} catch (Exception ignored) {{
            }}
            bubbleView = null;
        }}
    }}

    @Override
    public void onDestroy() {{
        removeBubble();
        super.onDestroy();
    }}
}}
"""
    path = os.path.join(target_dir, 'FloatingBubbleService.java')
    with open(path, 'w', encoding='utf-8') as f:
        f.write(code)
    print(f'Wrote {path}')


def write_main_activity(java_path, pkg):
    code = f"""package {pkg};

import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {{
    private static final String PREFS = "residence54_prefs";
    private static final String KEY_BUBBLE_ENABLED = "bubble_enabled";
    private static final String KEY_ASKED_OVERLAY = "asked_overlay_once";
    private static final String KEY_ASKED_NOTIF = "asked_notif_once";
    private static final int REQ_NOTIF = 5402;
    private boolean bridgeAttached = false;

    private boolean canDrawOverlays() {{
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this);
    }}

    private boolean isBubbleEnabled() {{
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        return prefs.getBoolean(KEY_BUBBLE_ENABLED, true);
    }}

    private void maybeRequestAutoPermissions() {{
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);

        if (Build.VERSION.SDK_INT >= 33 && !prefs.getBoolean(KEY_ASKED_NOTIF, false)) {{
            if (checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) {{
                prefs.edit().putBoolean(KEY_ASKED_NOTIF, true).apply();
                requestPermissions(new String[]{{"android.permission.POST_NOTIFICATIONS"}}, REQ_NOTIF);
                return;
            }}
            prefs.edit().putBoolean(KEY_ASKED_NOTIF, true).apply();
        }}

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                && isBubbleEnabled()
                && !canDrawOverlays()
                && !prefs.getBoolean(KEY_ASKED_OVERLAY, false)) {{
            prefs.edit().putBoolean(KEY_ASKED_OVERLAY, true).apply();
            openOverlayPermissionScreen();
        }}
    }}

    private void openOverlayPermissionScreen() {{
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {{
            return;
        }}
        try {{
            Intent intent = new Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + getPackageName())
            );
            startActivity(intent);
        }} catch (Exception ignored) {{
        }}
    }}

    private void attachBubbleBridge() {{
        if (bridgeAttached || this.bridge == null) {{
            return;
        }}
        WebView webView = this.bridge.getWebView();
        if (webView == null) {{
            return;
        }}
        webView.addJavascriptInterface(new BubbleBridge(), "ResidenceBubble");
        bridgeAttached = true;
    }}

    private void maybeOpenChatFromIntent(Intent intent) {{
        if (intent == null || !intent.getBooleanExtra("open_chat", false)) {{
            return;
        }}
        intent.removeExtra("open_chat");
        if (this.bridge == null || this.bridge.getWebView() == null) {{
            return;
        }}
        final WebView webView = this.bridge.getWebView();
        webView.postDelayed(() -> webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('residence:open-chat'));",
                null
        ), 350);
    }}

    private void stopBubbleService() {{
        try {{
            Intent stopIntent = new Intent(this, FloatingBubbleService.class);
            stopIntent.setAction(FloatingBubbleService.ACTION_STOP);
            stopService(stopIntent);
        }} catch (Exception ignored) {{
        }}
    }}

    @Override
    protected void onCreate(Bundle savedInstanceState) {{
        super.onCreate(savedInstanceState);
        attachBubbleBridge();
    }}

    @Override
    public void onStart() {{
        super.onStart();
        attachBubbleBridge();
    }}

    @Override
    public void onResume() {{
        super.onResume();
        attachBubbleBridge();
        stopBubbleService();
        maybeOpenChatFromIntent(getIntent());
        maybeRequestAutoPermissions();
    }}

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {{
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_NOTIF) {{
            SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    && isBubbleEnabled()
                    && !canDrawOverlays()
                    && !prefs.getBoolean(KEY_ASKED_OVERLAY, false)) {{
                prefs.edit().putBoolean(KEY_ASKED_OVERLAY, true).apply();
                openOverlayPermissionScreen();
            }}
        }}
    }}

    @Override
    protected void onNewIntent(Intent intent) {{
        super.onNewIntent(intent);
        setIntent(intent);
        maybeOpenChatFromIntent(intent);
    }}

    @Override
    public void onStop() {{
        super.onStop();
        if (isBubbleEnabled() && canDrawOverlays()) {{
            try {{
                Intent serviceIntent = new Intent(this, FloatingBubbleService.class);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {{
                    startForegroundService(serviceIntent);
                }} else {{
                    startService(serviceIntent);
                }}
            }} catch (Exception ignored) {{
            }}
        }}
    }}

    private class BubbleBridge {{
        @JavascriptInterface
        public boolean canDrawOverlays() {{
            return MainActivity.this.canDrawOverlays();
        }}

        @JavascriptInterface
        public boolean isEnabled() {{
            return MainActivity.this.isBubbleEnabled();
        }}

        @JavascriptInterface
        public void setEnabled(boolean enabled) {{
            SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
            prefs.edit().putBoolean(KEY_BUBBLE_ENABLED, enabled).apply();
            if (!enabled) {{
                runOnUiThread(MainActivity.this::stopBubbleService);
            }}
        }}

        @JavascriptInterface
        public void openOverlaySettings() {{
            runOnUiThread(MainActivity.this::openOverlayPermissionScreen);
        }}
    }}
}}
"""
    with open(java_path, 'w', encoding='utf-8') as f:
        f.write(code)
    print(f'Updated {java_path}')


def patch_manifest():
    manifest_path = 'android/app/src/main/AndroidManifest.xml'
    ANDROID_NS = 'http://schemas.android.com/apk/res/android'
    ET.register_namespace('android', ANDROID_NS)
    tree = ET.parse(manifest_path)
    root = tree.getroot()

    needed_perms = [
        'android.permission.SYSTEM_ALERT_WINDOW',
        'android.permission.FOREGROUND_SERVICE',
        'android.permission.FOREGROUND_SERVICE_SPECIAL_USE',
        'android.permission.POST_NOTIFICATIONS',
    ]
    existing_perms = {
        el.get(f'{{{ANDROID_NS}}}name')
        for el in root.findall('uses-permission')
    }
    for perm in needed_perms:
        if perm not in existing_perms:
            el = ET.Element('uses-permission', {f'{{{ANDROID_NS}}}name': perm})
            root.insert(0, el)

    app_el = root.find('application')
    if app_el is None:
        print('ERROR: <application> tag missing in AndroidManifest.xml', file=sys.stderr)
        sys.exit(1)

    has_service = any(
        s.get(f'{{{ANDROID_NS}}}name') in ('.FloatingBubbleService', 'FloatingBubbleService')
        for s in app_el.findall('service')
    )
    if not has_service:
        service_el = ET.SubElement(
            app_el,
            'service',
            {
                f'{{{ANDROID_NS}}}name': '.FloatingBubbleService',
                f'{{{ANDROID_NS}}}enabled': 'true',
                f'{{{ANDROID_NS}}}exported': 'false',
                f'{{{ANDROID_NS}}}foregroundServiceType': 'specialUse',
            },
        )
        ET.SubElement(
            service_el,
            'property',
            {
                f'{{{ANDROID_NS}}}name': 'android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE',
                f'{{{ANDROID_NS}}}value': 'Floating chat bubble shortcut for residence neighbors discussion',
            },
        )

    tree.write(manifest_path, encoding='utf-8', xml_declaration=True)
    print(f'Patched {manifest_path}')


def main():
    main_activity = find_main_activity()
    pkg = read_package_name(main_activity)
    target_dir = os.path.dirname(main_activity)
    write_floating_bubble_service(target_dir, pkg)
    write_main_activity(main_activity, pkg)
    patch_manifest()


if __name__ == '__main__':
    main()
