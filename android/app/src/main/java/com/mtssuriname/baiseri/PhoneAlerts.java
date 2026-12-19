package com.mtssuriname.baiseri;

import android.app.job.*;
import android.content.*;
import android.os.Build;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;

@CapacitorPlugin(name="PhoneAlerts", permissions={
    @Permission(alias="alerts",strings={"android.permission.POST_NOTIFICATIONS"})
})
public class PhoneAlerts extends Plugin {
    @PluginMethod public void reconnect(PluginCall call){
        if(AlertJob.prefs(getContext()).getString("owner","").equals(call.getString("owner")))MarketMessaging.connect(getContext());
        call.resolve();
    }
    @PluginMethod public void settings(PluginCall call) {
        SharedPreferences prefs=AlertJob.prefs(getContext());
        JSObject result=new JSObject();
        boolean same=prefs.getString("owner","").equals(call.getString("owner"));
        for(String tab:AlertJob.TABS) result.put(tab,same && prefs.getBoolean(tab,false));
        result.put("enabled",same && AlertJob.allowed(getContext()));
        result.put("ready",same && prefs.getBoolean("ready",false));
        call.resolve(result);
    }
    @PluginMethod public void enable(PluginCall call) {
        if(Build.VERSION.SDK_INT>=33 && getPermissionState("alerts")!=PermissionState.GRANTED) {
            requestPermissionForAlias("alerts",call,"permissionResult");
        } else permissionResult(call);
    }
    @PermissionCallback private void permissionResult(PluginCall call) {
        Context context=getContext();
        if(!AlertJob.allowed(context)){call.reject("Geef SukuFeni toestemming voor meldingen in Android.");return;}
        String owner=call.getString("owner","");
        if(owner.isEmpty()){call.reject("Log eerst in.");return;}
        SharedPreferences.Editor editor=AlertJob.prefs(context).edit().clear().putString("owner",owner);
        for(String tab:AlertJob.TABS)editor.putBoolean(tab,call.getBoolean(tab,false));
        editor.apply();
        JobScheduler scheduler=context.getSystemService(JobScheduler.class);
        JobInfo job=new JobInfo.Builder(AlertJob.JOB,new ComponentName(context,AlertJob.class))
          .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15*60*1000L).setPersisted(true).build();
        if(scheduler.schedule(job)!=JobScheduler.RESULT_SUCCESS){
            AlertJob.stop(context);call.reject("Achtergrondcontrole niet beschikbaar.");return;
        }
        MarketMessaging.connect(context);
        call.resolve();
    }
    @PluginMethod public void disable(PluginCall call){MarketMessaging.disconnect(getContext());call.resolve();}
    @PluginMethod public void test(PluginCall call){
        if(!AlertJob.allowed(getContext())){call.reject("Meldingen zijn geblokkeerd.");return;}
        AlertJob.show(getContext(),"chats","","SukuFeni-testmelding",980);
        call.resolve();
    }
    @Override protected void handleOnNewIntent(Intent intent) {
        String tab=intent.getStringExtra("alertTab");
        if(tab==null)return;
        JSObject detail=new JSObject();
        detail.put("tab",tab);
        detail.put("thread",intent.getStringExtra("alertThread"));
        intent.removeExtra("alertTab");
        notifyListeners("openAlert",detail,true);
    }
}
