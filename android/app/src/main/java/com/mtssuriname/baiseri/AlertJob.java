package com.mtssuriname.baiseri;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.os.Build;
import android.webkit.CookieManager;
import java.io.*;
import java.net.*;
import org.json.*;

public class AlertJob extends JobService {
    static final int JOB=977;
    static final String[] TABS={"chats","matches","opportunities"};
    private static final String CHANNEL="baiseri_market";
    private static final String URL_API="https://mts-baiseri.vercel.app/api/market?action=alerts";
    private volatile boolean stopped;
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("baiseri_alerts",MODE_PRIVATE);}
    static void stop(Context c){
        prefs(c).edit().clear().apply();
        c.getSystemService(JobScheduler.class).cancel(JOB);
        c.getSystemService(NotificationManager.class).cancelAll();
    }
    static boolean allowed(Context c){
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        if(Build.VERSION.SDK_INT>=26){
            nm.createNotificationChannel(new NotificationChannel(CHANNEL,"BaiSeri",NotificationManager.IMPORTANCE_DEFAULT));
            if(nm.getNotificationChannel(CHANNEL).getImportance()==NotificationManager.IMPORTANCE_NONE)return false;
        }
        return nm.areNotificationsEnabled();
    }
    static void show(Context c,String tab,String thread,String text,int id){
        Intent jump=new Intent(c,MainActivity.class).putExtra("alertTab",tab).putExtra("alertThread",thread)
          .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap=PendingIntent.getActivity(c,id,jump,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder=Build.VERSION.SDK_INT>=26 ? new Notification.Builder(c,CHANNEL):new Notification.Builder(c);
        c.getSystemService(NotificationManager.class).notify(id,builder.setContentTitle("BaiSeri")
          .setContentText(text).setSmallIcon(android.R.drawable.ic_dialog_info).setAutoCancel(true)
          .setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(tap).build());
    }
    @Override public boolean onStartJob(JobParameters params){
        stopped=false;
        new Thread(()->{
            try { check(this); } catch(Exception ignored) { /* Retry on the next scheduled run. */ }
            finally { if(!stopped)jobFinished(params,false); }
        }).start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters params){stopped=true;return false;}
    static synchronized void check(Context context) throws Exception {
        SharedPreferences p=prefs(context);
        String owner=p.getString("owner","");
        if(owner.isEmpty()||!allowed(context)) return;
        String cookie=CookieManager.getInstance().getCookie(URL_API);
        if(cookie==null)return;
        HttpURLConnection con=(HttpURLConnection)new URL(URL_API).openConnection();
        try {
            con.setConnectTimeout(10000);con.setReadTimeout(10000);con.setInstanceFollowRedirects(false);
            con.setRequestProperty("Cookie",cookie);
            if(con.getResponseCode()!=200)return;
            StringBuilder data=new StringBuilder();
            try(BufferedReader in=new BufferedReader(new InputStreamReader(con.getInputStream(),"UTF-8"))){
                String line;
                while((line=in.readLine())!=null)data.append(line);
            }
            JSONObject result=new JSONObject(data.toString());
            if(!owner.equals(result.optString("owner")))return;
            JSONArray items=result.getJSONArray("items");
            for(int i=0;i<items.length();i++){
                JSONObject item=items.getJSONObject(i);
                String tab=item.getString("tab"),id=item.getString("id");
                if((context instanceof AlertJob && ((AlertJob)context).stopped)||!owner.equals(p.getString("owner","")))return;
                if(!p.getBoolean(tab,false)||id.equals(p.getString("last:"+tab,"")))continue;
                show(context,tab,item.optString("thread",""),item.getString("text"),tab.hashCode());
                p.edit().putString("last:"+tab,id).apply();
            }
        } finally {con.disconnect();}
    }
}
