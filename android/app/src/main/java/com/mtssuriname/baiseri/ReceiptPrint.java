package com.mtssuriname.baiseri;

import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ReceiptPrint")
public class ReceiptPrint extends Plugin {
    private WebView printView;

    @PluginMethod
    public void print(PluginCall call) {
        String html = call.getString("html");
        Integer heightMm = call.getInt("heightMm");
        if (html == null || html.length() > 50000 || heightMm == null || heightMm < 10 || heightMm > 2000) {
            call.reject("De kassabon kon niet worden geladen.");
            return;
        }

        getActivity().runOnUiThread(() -> {
            if (printView != null) {
                call.reject("Sluit eerst het openstaande afdrukvenster.");
                return;
            }
            PrintManager manager = getActivity().getSystemService(PrintManager.class);
            if (manager == null) {
                call.reject("Afdrukken is niet beschikbaar op dit toestel.");
                return;
            }

            WebView view = new WebView(getActivity());
            printView = view;
            view.getSettings().setBlockNetworkLoads(true);
            view.getSettings().setAllowFileAccess(false);
            view.getSettings().setAllowContentAccess(false);
            view.setWebViewClient(new WebViewClient() {
                private boolean started;

                @Override
                public void onPageFinished(WebView loaded, String url) {
                    if (started || printView != loaded) return;
                    started = true;
                    try {
                        PrintDocumentAdapter adapter = loaded.createPrintDocumentAdapter("SukuFeni kassabon");
                        PrintAttributes attributes = new PrintAttributes.Builder()
                            .setMediaSize(new PrintAttributes.MediaSize(
                                "SUKUFENI_58MM", "Bonrol 58 mm", 2283, Math.round(heightMm * 1000f / 25.4f)))
                            .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                            .setColorMode(PrintAttributes.COLOR_MODE_MONOCHROME)
                            .build();
                        manager.print("SukuFeni kassabon", new PrintDocumentAdapter() {
                            @Override
                            public void onStart() {
                                adapter.onStart();
                            }

                            @Override
                            public void onLayout(PrintAttributes oldAttributes, PrintAttributes newAttributes,
                                    CancellationSignal signal, LayoutResultCallback callback, Bundle extras) {
                                adapter.onLayout(oldAttributes, newAttributes, signal, callback, extras);
                            }

                            @Override
                            public void onWrite(PageRange[] pages, ParcelFileDescriptor destination,
                                    CancellationSignal signal, WriteResultCallback callback) {
                                adapter.onWrite(pages, destination, signal, callback);
                            }

                            @Override
                            public void onFinish() {
                                try {
                                    adapter.onFinish();
                                } finally {
                                    release(loaded);
                                }
                            }
                        }, attributes);
                        call.resolve();
                    } catch (RuntimeException failure) {
                        release(loaded);
                        call.reject("Het afdrukvenster kon niet worden geopend.");
                    }
                }
            });
            view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
        });
    }

    private void release(WebView view) {
        if (view != printView) return;
        printView = null;
        view.destroy();
    }

    @Override
    protected void handleOnDestroy() {
        if (printView != null) release(printView);
        super.handleOnDestroy();
    }
}
