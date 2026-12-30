package com.ourlittleworld.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.security.KeyStore;
import java.security.SecureRandom;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Keeps the app's storage secret wrapped by an AES key that never leaves Android Keystore.
 * If the wrapped secret cannot be opened we fail rather than replace it, because replacing it
 * would silently destroy the local history.
 */
@CapacitorPlugin(name = "SecureKey")
public class SecureKeyPlugin extends Plugin {

    private static final String ALIAS = "olw_storage";
    private static final String CIPHER = "AES/GCM/NoPadding";

    @PluginMethod
    public synchronized void getOrCreate(PluginCall call) {
        try {
            SharedPreferences prefs = getContext().getSharedPreferences("olw_secure", Context.MODE_PRIVATE);
            String iv = prefs.getString("iv", null);
            String wrapped = prefs.getString("wrapped", null);
            byte[] secret;
            if (iv != null && wrapped != null) {
                Cipher cipher = Cipher.getInstance(CIPHER);
                cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
                secret = cipher.doFinal(Base64.decode(wrapped, Base64.NO_WRAP));
            } else {
                secret = new byte[32];
                new SecureRandom().nextBytes(secret);
                Cipher cipher = Cipher.getInstance(CIPHER);
                cipher.init(Cipher.ENCRYPT_MODE, key());
                boolean saved = prefs
                    .edit()
                    .putString("wrapped", Base64.encodeToString(cipher.doFinal(secret), Base64.NO_WRAP))
                    .putString("iv", Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP))
                    .commit();
                if (!saved) throw new IllegalStateException("Could not save the storage key");
            }
            JSObject result = new JSObject();
            result.put("secret", Base64.encodeToString(secret, Base64.NO_WRAP));
            call.resolve(result);
        } catch (Exception e) {
            call.reject("This phone could not open its secure storage.", e);
        }
    }

    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey existing = (SecretKey) store.getKey(ALIAS, null);
        if (existing != null) return existing;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(
            new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        );
        return generator.generateKey();
    }
}
