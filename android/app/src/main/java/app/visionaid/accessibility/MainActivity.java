package app.visionaid.accessibility;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(VoiceRecognitionPlugin.class);
        registerPlugin(VisionAidTextToSpeechPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
