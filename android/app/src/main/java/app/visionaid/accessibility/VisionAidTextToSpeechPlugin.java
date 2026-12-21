package app.visionaid.accessibility;

import android.speech.tts.TextToSpeech;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Uses Android's native text-to-speech engine for spoken object announcements. */
@CapacitorPlugin(name = "VisionAidTextToSpeech")
public class VisionAidTextToSpeechPlugin extends Plugin implements TextToSpeech.OnInitListener {
    private TextToSpeech engine;
    private boolean initialized;
    private final List<PluginCall> pendingCalls = new ArrayList<>();

    @Override
    public void load() {
        engine = new TextToSpeech(getContext(), this);
    }

    @Override
    public void onInit(int status) {
        initialized = status == TextToSpeech.SUCCESS;
        if (initialized && engine != null) {
            engine.setLanguage(new Locale("en", "IN"));
            engine.setSpeechRate(0.95f);
        }
        List<PluginCall> queued = new ArrayList<>(pendingCalls);
        pendingCalls.clear();
        for (PluginCall call : queued) {
            if (initialized) speakNow(call);
            else call.reject("Android text-to-speech is unavailable. Enable a speech engine in Android settings.");
        }
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "").trim();
        if (text.isEmpty()) {
            call.reject("No text was provided.");
            return;
        }
        if (engine == null || !initialized) {
            pendingCalls.add(call);
            return;
        }
        speakNow(call);
    }

    private void speakNow(PluginCall call) {
        String text = call.getString("text", "").trim();
        String language = call.getString("language", "en-IN");
        Double requestedRate = call.getDouble("rate");
        float rate = requestedRate != null ? requestedRate.floatValue() : 0.95f;
        if (engine == null) {
            call.reject("Android text-to-speech is unavailable.");
            return;
        }
        Locale locale = Locale.forLanguageTag(language);
        int availability = engine.setLanguage(locale);
        if (availability == TextToSpeech.LANG_MISSING_DATA || availability == TextToSpeech.LANG_NOT_SUPPORTED) {
            engine.setLanguage(Locale.US);
        }
        engine.setSpeechRate(Math.max(0.5f, Math.min(rate, 2.0f)));
        int result = engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "visionaid-" + System.nanoTime());
        if (result == TextToSpeech.ERROR) call.reject("Android could not speak this announcement.");
        else call.resolve(new JSObject().put("spoken", true));
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (engine != null) engine.stop();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        for (PluginCall call : pendingCalls) call.reject("Speech service closed.");
        pendingCalls.clear();
        if (engine != null) {
            engine.stop();
            engine.shutdown();
            engine = null;
        }
        super.handleOnDestroy();
    }
}
