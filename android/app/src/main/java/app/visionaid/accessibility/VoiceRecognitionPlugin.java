package app.visionaid.accessibility;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;
import java.util.Locale;

/** Foreground-only Android speech recognition bridge for the locally bundled Capacitor app. */
@CapacitorPlugin(
    name = "VisionAidVoiceRecognition",
    permissions = { @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }) }
)
public class VoiceRecognitionPlugin extends Plugin {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private boolean listening;
    private int retryCount;
    private Runnable restartTask;

    @PluginMethod
    public void startListening(PluginCall call) {
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
            call.reject("Speech recognition is not available on this device.");
            return;
        }
        if (!hasRequiredPermissions()) {
            requestPermissionForAlias("microphone", call, "startListeningPermissionCallback");
            return;
        }
        beginListening(call);
    }

    @PermissionCallback
    private void startListeningPermissionCallback(PluginCall call) {
        if (!hasRequiredPermissions()) {
            call.reject("Microphone permission was not granted.");
            return;
        }
        beginListening(call);
    }

    private void beginListening(PluginCall call) {
        listening = true;
        retryCount = 0;
        handler.post(this::startRecognizer);
        JSObject result = new JSObject();
        result.put("started", true);
        call.resolve(result);
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        listening = false;
        if (restartTask != null) handler.removeCallbacks(restartTask);
        if (recognizer != null) {
            recognizer.cancel();
            recognizer.destroy();
            recognizer = null;
        }
        notifyListeners("listeningState", new JSObject().put("listening", false));
        call.resolve();
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject result = new JSObject();
        result.put("available", SpeechRecognizer.isRecognitionAvailable(getContext()));
        call.resolve(result);
    }

    private void startRecognizer() {
        if (!listening) return;
        try {
            if (recognizer == null) {
                recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                recognizer.setRecognitionListener(new RecognitionListener() {
                    @Override public void onReadyForSpeech(Bundle params) {
                        notifyListeners("listeningState", new JSObject().put("listening", true));
                    }
                    @Override public void onBeginningOfSpeech() {}
                    @Override public void onRmsChanged(float rmsdB) {}
                    @Override public void onBufferReceived(byte[] buffer) {}
                    @Override public void onEndOfSpeech() {}
                    @Override public void onError(int error) {
                        if (!listening) return;
                        boolean recoverable = error != SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS;
                        notifyListeners("recognitionError", new JSObject()
                            .put("code", error)
                            .put("message", errorMessage(error))
                            .put("recoverable", recoverable));
                        if (recoverable) scheduleRestart();
                        else listening = false;
                    }
                    @Override public void onResults(Bundle results) {
                        if (!listening) return;
                        ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                        if (matches != null && !matches.isEmpty()) {
                            String transcript = matches.get(0);
                            if (transcript != null && !transcript.trim().isEmpty()) {
                                notifyListeners("transcript", new JSObject().put("text", transcript));
                            }
                        }
                        retryCount = 0;
                        scheduleRestart();
                    }
                    @Override public void onPartialResults(Bundle partialResults) {}
                    @Override public void onEvent(int eventType, Bundle params) {}
                });
            }
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.forLanguageTag("en-IN").toLanguageTag());
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, Locale.forLanguageTag("en-IN").toLanguageTag());
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false);
            recognizer.startListening(intent);
        } catch (Exception error) {
            notifyListeners("recognitionError", new JSObject()
                .put("message", "The phone speech service could not start.")
                .put("recoverable", true));
            scheduleRestart();
        }
    }

    private void scheduleRestart() {
        if (!listening) return;
        if (restartTask != null) handler.removeCallbacks(restartTask);
        long delay = Math.min(350L * (1L << Math.min(retryCount, 4)), 5000L);
        retryCount++;
        restartTask = this::startRecognizer;
        handler.postDelayed(restartTask, delay);
    }

    private String errorMessage(int code) {
        switch (code) {
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: return "Allow microphone access to use voice assistance.";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: return "Speech service connection interrupted. Reconnecting…";
            case SpeechRecognizer.ERROR_AUDIO: return "Microphone input was interrupted. Check the selected microphone.";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: return "Speech service is busy. Reconnecting…";
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
            case SpeechRecognizer.ERROR_NO_MATCH: return "Listening again…";
            default: return "Speech recognition restarted.";
        }
    }

    @Override
    protected void handleOnDestroy() {
        listening = false;
        if (restartTask != null) handler.removeCallbacks(restartTask);
        if (recognizer != null) {
            recognizer.cancel();
            recognizer.destroy();
            recognizer = null;
        }
        super.handleOnDestroy();
    }
}
