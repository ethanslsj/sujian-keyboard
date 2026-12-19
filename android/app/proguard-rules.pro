# Keep WebView @JavascriptInterface bridge methods
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
-keep class io.github.ethanslsj.sujian.LocalPage$Host { *; }

# Keep Vosk and JNA native/JNI/reflection targets
-keep class org.vosk.** { *; }
-keep class com.sun.jna.** { *; }
-keep class * implements com.sun.jna.** { *; }
-keepclassmembers class * extends com.sun.jna.Structure {
    public <fields>;
    public <init>(...);
}
-dontwarn com.sun.jna.**
-dontwarn org.vosk.**

# Keep Brotli decoder
-keep class org.brotli.dec.** { *; }
