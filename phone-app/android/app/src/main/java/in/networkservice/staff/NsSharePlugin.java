package in.networkservice.staff;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;

/**
 * Shares a post's photos + caption straight into WhatsApp (Campaigns → Posts; the
 * page is src/modules/mobile/components/MobilePosts.tsx). The app's web view has
 * no Web Share, so a page's "Share" would do nothing; this does it natively:
 *
 *   window.Capacitor.Plugins.NsShare.share({ text, files, data, mimeType, fileName, packages })
 *
 * `files` = [{ data, mimeType, fileName }], every photo / video of the copy, in order
 * (since 2.3.2 — two or more go as one "send multiple", so WhatsApp takes them all:
 * each its own status, or one album in the Channel). `data` / `mimeType` / `fileName`
 * alone = one file, as older pages send it. Each file is base64 (the page reads it
 * through our own site, signed in), written to the app's cache and handed over
 * through the FileProvider.
 * `packages` are tried in order (WhatsApp Business, then WhatsApp); none installed →
 * the phone's own share sheet. Resolves once WhatsApp is opened — what the person
 * then picks (our Channel, My status) is theirs.
 */
@CapacitorPlugin(name = "NsShare")
public class NsSharePlugin extends Plugin {
    @PluginMethod
    public void share(PluginCall call) {
        String text = call.getString("text", "");
        JSArray packages = call.getArray("packages", new JSArray());

        try {
            ArrayList<Uri> uris = new ArrayList<>();
            ArrayList<String> types = new ArrayList<>();
            JSArray files = call.getArray("files", null);
            if (files != null && files.length() > 0) {
                for (int i = 0; i < files.length(); i++) {
                    JSONObject f = files.getJSONObject(i);
                    String data = f.optString("data", "");
                    if (data.isEmpty()) continue;
                    String type = f.optString("mimeType", "image/jpeg");
                    uris.add(writeFile(i + "-" + safeName(f.optString("fileName", "post")), data));
                    types.add(type);
                }
            } else {
                String data = call.getString("data");
                if (data != null && !data.isEmpty()) {
                    uris.add(writeFile(safeName(call.getString("fileName", "post")), data));
                    types.add(call.getString("mimeType", "image/jpeg"));
                }
            }

            Intent send;
            if (uris.size() > 1) {
                send = new Intent(Intent.ACTION_SEND_MULTIPLE);
                send.setType(commonType(types));
                send.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } else {
                send = new Intent(Intent.ACTION_SEND);
                if (uris.size() == 1) {
                    send.setType(types.get(0));
                    send.putExtra(Intent.EXTRA_STREAM, uris.get(0));
                    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } else {
                    send.setType("text/plain");
                }
            }
            send.putExtra(Intent.EXTRA_TEXT, text);

            String target = firstInstalled(packages);
            if (target != null) {
                send.setPackage(target);
                getActivity().startActivity(send);
            } else {
                getActivity().startActivity(Intent.createChooser(send, "Share post"));
            }
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "Could not open WhatsApp" : e.getMessage());
        }
    }

    /** Writes one base64 file into the app's cache and gives WhatsApp a readable link to it. */
    private Uri writeFile(String fileName, String data) throws Exception {
        File dir = new File(getContext().getCacheDir(), "share");
        if (!dir.exists() && !dir.mkdirs()) throw new Exception("No room to prepare the photo");
        File file = new File(dir, fileName);
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(Base64.decode(data, Base64.DEFAULT));
        }
        return FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
    }

    /** "image/*" when every file is a photo, "video/*" when every one is a video, else any. */
    private static String commonType(ArrayList<String> types) {
        boolean allImages = true, allVideos = true;
        for (String t : types) {
            if (!t.startsWith("image/")) allImages = false;
            if (!t.startsWith("video/")) allVideos = false;
        }
        return allImages ? "image/*" : allVideos ? "video/*" : "*/*";
    }

    private String firstInstalled(JSArray packages) {
        PackageManager pm = getContext().getPackageManager();
        for (int i = 0; i < packages.length(); i++) {
            String name = packages.optString(i, "");
            if (name.isEmpty()) continue;
            try {
                pm.getPackageInfo(name, 0);
                return name;
            } catch (PackageManager.NameNotFoundException ignored) {
                // not installed — try the next one
            }
        }
        return null;
    }

    /** A plain file name — the page's name may carry anything. */
    private static String safeName(String name) {
        String clean = name.replaceAll("[^A-Za-z0-9._-]+", "_");
        return clean.isEmpty() ? "post" : clean;
    }
}
