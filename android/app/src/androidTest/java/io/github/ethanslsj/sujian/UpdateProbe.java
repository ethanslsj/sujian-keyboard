package io.github.ethanslsj.sujian;

import org.json.JSONArray;
import org.json.JSONObject;

/** Runs on Android's JSON implementation, without contacting GitHub. */
final class UpdateProbe {
    private static void require(boolean value) { if (!value) throw new AssertionError("update selection"); }
    static void run() throws Exception {
        String sha = "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        String[] abis = {"arm64-v8a", "armeabi-v7a"};
        JSONObject universal = new JSONObject().put("name", "Sujian-2.10.0-universal.apk").put("state", "uploaded").put("size", 100).put("digest", sha);
        JSONObject nativeApk = new JSONObject(universal.toString()).put("name", "Sujian-2.10.0-arm64-v8a.apk");
        JSONObject release = new JSONObject().put("tag_name", "v2.10.0").put("draft", false).put("prerelease", false)
                .put("assets", new JSONArray().put(universal).put(nativeApk));
        UpdateClient selected = UpdateClient.select(release, "2.9.1", abis);
        require(selected.name.equals(nativeApk.getString("name")));
        require(UpdateClient.select(selected.save(), "2.9.1", abis).digest.equals(selected.digest));
        require(UpdateClient.select(release, "2.10.0", abis) == null);
        require(UpdateClient.select(release, "3.0.0", abis) == null);
        require(UpdateClient.select(release, "2.9.1", new String[]{"x86"}).name.equals(universal.getString("name")));
        nativeApk.put("digest", "bad");
        require(UpdateClient.select(release, "2.9.1", abis).name.equals(universal.getString("name")));
        universal.put("size", -1);
        reject(release, abis);
        universal.put("size", 100);
        reject(release.put("prerelease", true), abis);
        reject(release.put("prerelease", false).put("draft", true), abis);
        reject(release.put("draft", false).put("tag_name", "v2.10.0-rc1"), abis);
    }
    private static void reject(JSONObject release, String[] abis) throws Exception {
        try { UpdateClient.select(release, "2.9.1", abis); throw new AssertionError("accepted invalid metadata"); }
        catch (java.io.IOException | IllegalArgumentException expected) { /* rejected */ }
    }
}
