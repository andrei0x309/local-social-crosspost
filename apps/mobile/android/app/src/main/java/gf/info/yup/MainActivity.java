package gf.info.yup;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FarcasterUploadPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
