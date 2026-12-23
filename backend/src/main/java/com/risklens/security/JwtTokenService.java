package com.risklens.security;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.risklens.model.CareUser;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Lightweight HMAC-SHA256 JWT token issuer & verifier.
 */
@Service
public class JwtTokenService {

    private static final String HMAC_ALG = "HmacSHA256";
    private static final Base64.Encoder B64_URL = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder B64_URL_DEC = Base64.getUrlDecoder();

    private final byte[] secretBytes;
    private final long expirationSeconds;
    private final ObjectMapper objectMapper;

    public JwtTokenService(
            @Value("${risklens.security.jwt-secret:}") String configuredSecret,
            @Value("${risklens.security.jwt-expiration-seconds:86400}") long expirationSeconds,
            ObjectMapper objectMapper
    ) {
        if (configuredSecret != null && configuredSecret.trim().length() >= 32) {
            this.secretBytes = configuredSecret.trim().getBytes(StandardCharsets.UTF_8);
        } else {
            // Deterministic dev fallback so restarts during local dev keep working when env var is unset
            String fallback = "RiskLens-Local-Dev-JWT-Secret-Change-In-Production-2026!";
            this.secretBytes = fallback.getBytes(StandardCharsets.UTF_8);
        }
        this.expirationSeconds = expirationSeconds > 0 ? expirationSeconds : 86400;
        this.objectMapper = objectMapper;
    }

    public String generateToken(CareUser user) {
        try {
            long now = Instant.now().getEpochSecond();
            Map<String, Object> header = Map.of("alg", "HS256", "typ", "JWT");
            Map<String, Object> claims = new LinkedHashMap<>();
            claims.put("sub", String.valueOf(user.getId()));
            claims.put("email", user.getEmail());
            claims.put("name", user.getFullName());
            claims.put("role", user.getRole());
            if (user.getPatientCode() != null && !user.getPatientCode().isBlank()) {
                claims.put("patientCode", user.getPatientCode());
            }
            claims.put("iat", now);
            claims.put("exp", now + expirationSeconds);

            String encodedHeader = B64_URL.encodeToString(objectMapper.writeValueAsBytes(header));
            String encodedPayload = B64_URL.encodeToString(objectMapper.writeValueAsBytes(claims));
            String signingInput = encodedHeader + "." + encodedPayload;
            String signature = B64_URL.encodeToString(hmacSha256(signingInput));
            return signingInput + "." + signature;
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to sign JWT token", ex);
        }
    }

    public Map<String, Object> verifyAndParse(String token) {
        if (token == null || token.isBlank()) {
            return null;
        }
        String[] parts = token.trim().split("\\.");
        if (parts.length != 3) {
            return null;
        }
        try {
            String signingInput = parts[0] + "." + parts[1];
            byte[] expectedSig = hmacSha256(signingInput);
            byte[] actualSig = B64_URL_DEC.decode(parts[2]);
            if (!MessageDigest.isEqual(expectedSig, actualSig)) {
                return null;
            }
            byte[] payloadBytes = B64_URL_DEC.decode(parts[1]);
            Map<String, Object> claims = objectMapper.readValue(payloadBytes, new TypeReference<>() {});
            Object expObj = claims.get("exp");
            long exp = expObj instanceof Number n ? n.longValue() : Long.parseLong(String.valueOf(expObj));
            if (Instant.now().getEpochSecond() >= exp) {
                return null;
            }
            return claims;
        } catch (Exception ex) {
            return null;
        }
    }

    private byte[] hmacSha256(String data) throws Exception {
        Mac mac = Mac.getInstance(HMAC_ALG);
        mac.init(new SecretKeySpec(secretBytes, HMAC_ALG));
        return mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
    }

    @SuppressWarnings("unused")
    private static String randomSecret() {
        byte[] buf = new byte[32];
        new SecureRandom().nextBytes(buf);
        return B64_URL.encodeToString(buf);
    }
}
