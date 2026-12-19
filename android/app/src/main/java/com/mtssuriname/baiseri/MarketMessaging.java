package com.mtssuriname.baiseri;

import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.CookieManager;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.io.*;
import java.net.*;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import org.json.JSONObject;

public class MarketMessaging extends FirebaseMessagingService {
    private static final String ORIGIN="https://mts-baiseri.vercel.app";
    private static final ExecutorService worker=Executors.newSingleThreadExecutor();

    @Override public void onMessageReceived(RemoteMessage message) {
        if(!"alerts".equals(message.getData().get("refresh")))return;
        try { AlertJob.check(this); } catch(Exception ignored) { /* Scheduled backup. */ }
    }

    @Override public void onNewToken(String token) {
        sync(this,token);
    }

    static void connect(Context context) {
        Context app=context.getApplicationContext();
        if(!AlertJob.prefs(app).contains("owner")||!AlertJob.allowed(app))return;
        try {
            FirebaseMessaging messaging=FirebaseMessaging.getInstance();
            messaging.setAutoInitEnabled(true);
            messaging.getToken().addOnSuccessListener(token->worker.execute(()->sync(app,token)));
        } catch(IllegalStateException ignored) { /* Development builds without Firebase. */ }
    }

    static void disconnect(Context context) {
        Context app=context.getApplicationContext();
        SharedPreferences prefs=AlertJob.prefs(app);
        String token=prefs.getString("token","");
        String owner=prefs.getString("owner","");
        AlertJob.stop(app);
        try {
            FirebaseMessaging messaging=FirebaseMessaging.getInstance();
            messaging.setAutoInitEnabled(false);
            if(!token.isEmpty())worker.execute(()->{
                try { send(owner,token,false,false,false); } catch(Exception ignored) { }
            });
            messaging.deleteToken();
        } catch(IllegalStateException ignored) { }
    }

    private static synchronized void sync(Context app,String token) {
        SharedPreferences prefs=AlertJob.prefs(app);
        String owner=prefs.getString("owner","");
        if(owner.isEmpty()||!AlertJob.allowed(app))return;
        try {
            boolean ready=send(owner,token,prefs.getBoolean("chats",false),
                prefs.getBoolean("matches",false),prefs.getBoolean("opportunities",false));
            if(owner.equals(prefs.getString("owner","")))
                prefs.edit().putString("token",token).putBoolean("ready",ready).apply();
        } catch(Exception ignored) { prefs.edit().putBoolean("ready",false).apply(); }
    }

    private static boolean send(String owner,String token,boolean chats,boolean matches,boolean opportunities) throws Exception {
        String url=ORIGIN+"/api/market?action=push";
        String cookie=CookieManager.getInstance().getCookie(url);
        if(cookie==null)return false;
        JSONObject body=new JSONObject().put("operation","android").put("owner",owner).put("token",token)
            .put("chats",chats).put("matches",matches).put("opportunities",opportunities);
        HttpURLConnection con=(HttpURLConnection)new URL(url).openConnection();
        try {
            con.setRequestMethod("POST");con.setInstanceFollowRedirects(false);
            con.setConnectTimeout(5000);con.setReadTimeout(5000);
            con.setRequestProperty("Cookie",cookie);con.setRequestProperty("Origin",ORIGIN);
            con.setRequestProperty("Content-Type","application/json");con.setDoOutput(true);
            try(OutputStream out=con.getOutputStream()){out.write(body.toString().getBytes("UTF-8"));}
            if(con.getResponseCode()!=200)return false;
            try(BufferedReader in=new BufferedReader(new InputStreamReader(con.getInputStream(),"UTF-8"))){
                return new JSONObject(in.readLine()).optBoolean("enabled");
            }
        } finally {con.disconnect();}
    }
}
