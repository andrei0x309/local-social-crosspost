package gf.info.yup;

import android.content.Context;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import com.whitestein.securestorage.PasswordStorageHelper;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.TimeUnit;
import okhttp3.HttpUrl;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class CredentialRefreshWorker extends Worker {
    private static final String LENS = "localcrosspost.lens-auth-session";
    private static final String THREADS = "localcrosspost.threads-session";
    private static final MediaType JSON = MediaType.get("application/json; charset=utf-8");
    private final OkHttpClient client = new OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS)
            .followRedirects(false).followSslRedirects(false).build();

    public CredentialRefreshWorker(@NonNull Context context, @NonNull WorkerParameters parameters) {
        super(context, parameters);
    }

    @NonNull
    @Override
    public Result doWork() {
        try {
            PasswordStorageHelper storage = new PasswordStorageHelper(getApplicationContext());
            boolean lens = refreshLens(storage);
            boolean threads = refreshThreads(storage);
            return lens && threads ? Result.success() : Result.retry();
        } catch (RuntimeException error) {
            Log.e("CredentialRefresh", "Unable to access secure storage.");
            return Result.retry();
        }
    }

    private byte[] read(PasswordStorageHelper storage, String key) {
        if (!Arrays.asList(storage.keys()).contains(key)) return null;
        return storage.getData(key);
    }

    private JSONObject parse(byte[] value) throws JSONException {
        String encoded = new String(value, StandardCharsets.UTF_8);
        return new JSONObject(new JSONArray("[" + encoded + "]").getString(0));
    }

    private boolean saveIfUnchanged(PasswordStorageHelper storage, String key, byte[] original, JSONObject value) {
        if (!Arrays.equals(original, read(storage, key))) {
            Log.w("CredentialRefresh", "Connection changed during background refresh.");
            return false;
        }
        byte[] encoded = JSONObject.quote(value.toString()).getBytes(StandardCharsets.UTF_8);
        storage.setData(key, encoded);
        if (!Arrays.equals(encoded, read(storage, key))) throw new IllegalStateException("Secure storage verification failed.");
        return true;
    }

    private JSONObject execute(Request request) throws IOException, JSONException {
        try (Response response = client.newCall(request).execute()) {
            if (!response.isSuccessful() || response.body() == null) throw new IOException("Provider refresh failed.");
            return new JSONObject(response.body().string());
        }
    }

    private boolean refreshLens(PasswordStorageHelper storage) {
        try {
            byte[] original = read(storage, LENS);
            if (original == null) return true;
            JSONObject session = parse(original);
            String mutation = "mutation Refresh($request: RefreshRequest!) { refresh(request: $request) { __typename ... on AuthenticationTokens { accessToken refreshToken } ... on ForbiddenError { reason } } }";
            JSONObject body = new JSONObject().put("query", mutation).put("variables",
                    new JSONObject().put("request", new JSONObject().put("refreshToken", session.getString("refreshToken"))));
            Request request = new Request.Builder().url("https://api.lens.xyz/graphql")
                    .post(RequestBody.create(body.toString(), JSON)).build();
            JSONObject refreshed = execute(request).getJSONObject("data").getJSONObject("refresh");
            if (!"AuthenticationTokens".equals(refreshed.getString("__typename"))) throw new IOException("Lens refresh rejected.");
            session.put("accessToken", refreshed.getString("accessToken"));
            session.put("refreshToken", refreshed.getString("refreshToken"));
            return saveIfUnchanged(storage, LENS, original, session);
        } catch (IOException | JSONException | RuntimeException error) {
            Log.e("CredentialRefresh", "Lens background refresh failed.");
            return false;
        }
    }

    private boolean refreshThreads(PasswordStorageHelper storage) {
        try {
            byte[] original = read(storage, THREADS);
            if (original == null) return true;
            JSONObject session = parse(original);
            if (System.currentTimeMillis() - session.getLong("refreshedAt") < TimeUnit.HOURS.toMillis(25)) return true;
            String token = session.getString("accessToken");
            HttpUrl url = new HttpUrl.Builder().scheme("https").host("graph.threads.com")
                    .addPathSegment("refresh_access_token")
                    .addQueryParameter("grant_type", "th_refresh_token")
                    .addQueryParameter("access_token", token).build();
            Request request = new Request.Builder().url(url).header("Authorization", "Bearer " + token).build();
            JSONObject refreshed = execute(request);
            String next = refreshed.getString("access_token");
            if (next.isEmpty()) throw new IOException("Threads refresh returned an empty token.");
            session.put("accessToken", next);
            session.put("refreshedAt", System.currentTimeMillis());
            return saveIfUnchanged(storage, THREADS, original, session);
        } catch (IOException | JSONException | RuntimeException error) {
            Log.e("CredentialRefresh", "Threads background refresh failed.");
            return false;
        }
    }
}
