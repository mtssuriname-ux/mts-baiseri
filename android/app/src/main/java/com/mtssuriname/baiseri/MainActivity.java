package com.mtssuriname.baiseri;

import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle state) {
        registerPlugin(PhoneAlerts.class);
        registerPlugin(ReceiptPrint.class);
        super.onCreate(state);
        getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                // The UI is bundled. Let the WebView send API traffic directly over HTTPS
                // so it keeps the existing session cookie and streams multipart photos.
                if (!request.isForMainFrame()
                    && "https".equals(url.getScheme())
                    && getBridge().getLocalUrl().equals("https://" + url.getEncodedAuthority())
                    && "/api/market".equals(url.getEncodedPath())) {
                    return null;
                }
                return super.shouldInterceptRequest(view, request);
            }
        });
    }
}
