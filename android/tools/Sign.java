import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;

import java.io.File;
import java.io.FileInputStream;
import java.nio.file.Files;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.HexFormat;
import java.util.List;

/**
 * Signs a package with the key that all versions of the application share. Needs `com.android.tools.build:apksig`.
 * Usage: java -cp apksig.jar Sign.java <unsigned.apk> <signed.apk> <key.p12>, with the password in KEY_PASSWORD
 */
public final class Sign {
    private static final String ALIAS = "mirokogram";
    private static final int MIN_SDK = 26;

    public static void main(String[] args) throws Exception {
        File signed = new File(args[1]);
        char[] password = System.getenv("KEY_PASSWORD").toCharArray();
        KeyStore store = KeyStore.getInstance("PKCS12");
        try (FileInputStream input = new FileInputStream(args[2])) {
            store.load(input, password);
        }
        ApkSigner.SignerConfig signer = new ApkSigner.SignerConfig.Builder(ALIAS,
            (PrivateKey) store.getKey(ALIAS, password), List.of((X509Certificate) store.getCertificate(ALIAS))).build();
        new ApkSigner.Builder(List.of(signer)).setInputApk(new File(args[0])).setOutputApk(signed)
            .setMinSdkVersion(MIN_SDK).setV1SigningEnabled(false).setV2SigningEnabled(true).setV3SigningEnabled(true)
            .build().sign();

        ApkVerifier.Result result = new ApkVerifier.Builder(signed).setMinCheckedPlatformVersion(MIN_SDK).build().verify();
        if (!result.isVerified()) throw new IllegalStateException(result.getErrors().toString());
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        System.out.println("size " + signed.length());
        System.out.println("sha256 " + HexFormat.of().formatHex(digest.digest(Files.readAllBytes(signed.toPath()))));
        System.out.println("key " + HexFormat.of().formatHex(
            digest.digest(result.getSignerCertificates().get(0).getEncoded())));
    }
}
