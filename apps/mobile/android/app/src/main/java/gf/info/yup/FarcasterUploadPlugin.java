package gf.info.yup;

import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

@CapacitorPlugin(name = "FarcasterUpload")
public class FarcasterUploadPlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final OkHttpClient client = new OkHttpClient.Builder()
            .followRedirects(false)
            .followSslRedirects(false)
            .readTimeout(120, TimeUnit.SECONDS)
            .writeTimeout(120, TimeUnit.SECONDS)
            .build();

    @PluginMethod
    public void uploadVideo(PluginCall call) {
        String url = call.getString("url");
        String data = call.getString("data");
        if (url == null || data == null || data.length() > 7_000_000) {
            call.reject("Invalid Farcaster video upload.");
            return;
        }

        final URI uri;
        try {
            uri = new URI(url);
        } catch (URISyntaxException error) {
            call.reject("Invalid Farcaster video upload URL.", error);
            return;
        }

        if (!"https".equals(uri.getScheme())
                || !("stream.farcaster.xyz".equals(uri.getHost()) || "upload.videodelivery.net".equals(uri.getHost()))
                || uri.getPort() != -1 || uri.getUserInfo() != null) {
            call.reject("Invalid Farcaster video upload host.");
            return;
        }

        executor.execute(() -> {
            try {
                byte[] bytes = Base64.decode(data, Base64.DEFAULT);
                if (bytes.length == 0 || bytes.length > 5 * 1024 * 1024) {
                    call.reject("Invalid Farcaster video size.");
                    return;
                }
                Request request = new Request.Builder()
                        .url(url)
                        .header("Tus-Resumable", "1.0.0")
                        .header("Upload-Offset", "0")
                        .patch(RequestBody.create(bytes, MediaType.parse("application/offset+octet-stream")))
                        .build();
                try (Response response = client.newCall(request).execute()) {
                    JSObject result = new JSObject();
                    result.put("status", response.code());
                    result.put("offset", response.header("Upload-Offset"));
                    call.resolve(result);
                }
            } catch (IllegalArgumentException | IOException error) {
                call.reject("Farcaster video upload failed.", error);
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
