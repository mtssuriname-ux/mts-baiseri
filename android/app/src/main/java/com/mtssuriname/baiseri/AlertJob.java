package com.mtssuriname.baiseri;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.os.Build;
import android.graphics.*;
import android.graphics.drawable.Icon;
import android.webkit.CookieManager;
import java.io.*;
import java.net.*;
import org.json.*;

public class AlertJob extends JobService {
    static final int JOB=977;
    static final String[] TABS={"chats","matches","opportunities"};
    private static final String CHANNEL="baiseri_market";
    private static final String URL_API="https://mts-baiseri.vercel.app/api/market?action=alerts&preview=1";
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
            nm.createNotificationChannel(new NotificationChannel(CHANNEL,"SukuFeni",NotificationManager.IMPORTANCE_DEFAULT));
            if(nm.getNotificationChannel(CHANNEL).getImportance()==NotificationManager.IMPORTANCE_NONE)return false;
        }
        return nm.areNotificationsEnabled();
    }
    static void show(Context c,String tab,String thread,String text,int id){
        post(c, tab, thread, "SukuFeni", text, id);
    }

    private static Icon statusIcon() {
        Bitmap bitmap = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(Color.WHITE);
        Path tag = new Path();
        tag.moveTo(11, 50);
        tag.lineTo(49, 13);
        tag.quadTo(53, 10, 57, 11);
        tag.lineTo(78, 14);
        tag.quadTo(83, 15, 83, 20);
        tag.lineTo(85, 40);
        tag.quadTo(85, 44, 81, 48);
        tag.lineTo(44, 85);
        tag.quadTo(41, 89, 37, 85);
        tag.lineTo(11, 59);
        tag.quadTo(7, 55, 11, 50);
        tag.close();
        tag.addCircle(69, 27, 6, Path.Direction.CW);
        tag.setFillType(Path.FillType.EVEN_ODD);
        canvas.drawPath(tag, paint);
        return Icon.createWithBitmap(bitmap);
    }

    private static Notification.Builder builder(Context c) {
        return Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
    }

    private static void post(Context c, String tab, String thread, String title, String text, int id) {
        Intent jump=new Intent(c,MainActivity.class).putExtra("alertTab",tab).putExtra("alertThread",thread)
          .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap=PendingIntent.getActivity(c,id,jump,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        Icon small = statusIcon();
        Bitmap logo = Bitmap.createBitmap(128, 128, Bitmap.Config.ARGB_8888);
        var drawable = c.getDrawable(c.getApplicationInfo().icon);
        if (drawable != null) {
            drawable.setBounds(0, 0, 128, 128);
            drawable.draw(new Canvas(logo));
        }
        Notification publicVersion = builder(c).setSmallIcon(small).setContentTitle("SukuFeni")
            .setContentText("Je hebt een nieuwe melding.").setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(tap).build();
        Notification alert = builder(c).setContentTitle(title).setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text))
            .setSmallIcon(small).setLargeIcon(logo).setAutoCancel(true)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(publicVersion)
            .setContentIntent(tap).build();
        c.getSystemService(NotificationManager.class).notify(id, alert);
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
                String sender = item.optString("sender", "");
                String subject = item.optString("subject", "");
                String excerpt = item.optString("excerpt", "").trim();
                String title = sender.trim().isEmpty() ? "SukuFeni" : sender;
                String text = excerpt.isEmpty() ? item.getString("text") : excerpt;
                if (!subject.trim().isEmpty()) text = subject + "\n" + text;
                post(context, tab, item.optString("thread", ""), title, text, tab.hashCode());
                p.edit().putString("last:"+tab,id).apply();
            }
        } finally {con.disconnect();}
    }
}
