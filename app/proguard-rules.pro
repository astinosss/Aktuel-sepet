# JavaScript köprüsü yöntemleri küçültmede silinmesin
-keepclassmembers class com.aktuelsepet.app.MainActivity$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
