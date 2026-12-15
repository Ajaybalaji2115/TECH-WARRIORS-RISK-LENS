package com.risklens.service;

import com.risklens.model.AppNotification;
import com.risklens.repository.AppNotificationRepository;
import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;

@Service
public class NotificationDispatcherService {

    private static final Logger log = LoggerFactory.getLogger(NotificationDispatcherService.class);
    private static final int MAX_RETRIES = 2;

    private final AppNotificationRepository notificationRepository;
    private final RestClient httpClient;

    private final String smtpHost;
    private final int smtpPort;
    private final String smtpUser;
    private final String smtpPassword;
    private final String smtpFrom;
    private final String appBaseUrl;

    private final String twilioSid;
    private final String twilioToken;
    private final String twilioFrom;

    private final String textBeeApiKey;
    private final String textBeeDeviceId;
    private final String textBeeBaseUrl;

    public NotificationDispatcherService(
            AppNotificationRepository notificationRepository,
            @Value("${SMTP_HOST:}") String smtpHost,
            @Value("${SMTP_PORT:587}") int smtpPort,
            @Value("${SMTP_USER:}") String smtpUser,
            @Value("${SMTP_PASSWORD:}") String smtpPassword,
            @Value("${SMTP_FROM:noreply@risklens.health}") String smtpFrom,
            @Value("${RISKLENS_APP_URL:http://localhost:5173}") String appBaseUrl,
            @Value("${TWILIO_ACCOUNT_SID:}") String twilioSid,
            @Value("${TWILIO_AUTH_TOKEN:}") String twilioToken,
            @Value("${TWILIO_FROM_NUMBER:}") String twilioFrom,
            @Value("${TEXTBEE_API_KEY:}") String textBeeApiKey,
            @Value("${TEXTBEE_DEVICE_ID:}") String textBeeDeviceId,
            @Value("${TEXTBEE_BASE_URL:https://api.textbee.dev}") String textBeeBaseUrl
    ) {
        this.notificationRepository = notificationRepository;
        this.httpClient = RestClient.create();
        this.smtpHost = smtpHost != null ? smtpHost.trim() : "";
        this.smtpPort = smtpPort;
        this.smtpUser = smtpUser != null ? smtpUser.trim() : "";
        this.smtpPassword = smtpPassword != null ? smtpPassword.trim() : "";
        this.smtpFrom = smtpFrom != null && !smtpFrom.isBlank() ? smtpFrom.trim() : "noreply@risklens.health";
        this.appBaseUrl = appBaseUrl != null && !appBaseUrl.isBlank() ? appBaseUrl.trim() : "http://localhost:5173";
        this.twilioSid = twilioSid != null ? twilioSid.trim() : "";
        this.twilioToken = twilioToken != null ? twilioToken.trim() : "";
        this.twilioFrom = twilioFrom != null ? twilioFrom.trim() : "";
        this.textBeeApiKey = textBeeApiKey != null ? textBeeApiKey.trim() : "";
        this.textBeeDeviceId = textBeeDeviceId != null ? textBeeDeviceId.trim() : "";
        this.textBeeBaseUrl = textBeeBaseUrl != null && !textBeeBaseUrl.isBlank()
                ? textBeeBaseUrl.trim().replaceAll("/+$", "")
                : "https://api.textbee.dev";
    }

    public void dispatchAllChannels(
            Long recipientUserId,
            String recipientName,
            String recipientRole,
            String recipientEmail,
            String recipientPhone,
            String patientCode,
            String patientName,
            String inAppMessage,
            String emailSubject,
            String emailBody,
            String phiFreeSmsBody
    ) {
        // 1. In-App Notification
        saveInApp(recipientUserId, recipientName, recipientRole, patientCode, patientName, inAppMessage);

        // 2. Email Notification (with retry + delivery tracking)
        sendEmailWithRetry(
                recipientUserId,
                recipientName,
                recipientRole,
                recipientEmail,
                patientCode,
                patientName,
                emailSubject,
                emailBody + "\n\nOpen your RiskLens dashboard: " + appBaseUrl
        );

        // 3. SMS Notification (PHI-free short message, with retry + delivery tracking)
        sendSmsWithRetry(
                recipientUserId,
                recipientName,
                recipientRole,
                recipientPhone,
                patientCode,
                patientName,
                phiFreeSmsBody
        );
    }

    private void saveInApp(
            Long userId,
            String name,
            String role,
            String patientCode,
            String patientName,
            String message
    ) {
        AppNotification n = new AppNotification();
        n.setRecipientUserId(userId);
        n.setRecipientName(name);
        n.setRecipientRole(role);
        n.setPatientCode(patientCode);
        n.setPatientName(patientName);
        n.setChannel("IN_APP");
        n.setMessage(truncate(message, 250));
        n.setDeliveryStatus("SENT");
        n.setRetryCount(0);
        notificationRepository.save(n);
    }

    private void sendEmailWithRetry(
            Long userId,
            String name,
            String role,
            String email,
            String patientCode,
            String patientName,
            String subject,
            String body
    ) {
        AppNotification n = new AppNotification();
        n.setRecipientUserId(userId);
        n.setRecipientName(name);
        n.setRecipientRole(role);
        n.setRecipientEmail(email);
        n.setPatientCode(patientCode);
        n.setPatientName(patientName);
        n.setChannel("EMAIL");
        n.setMessage(truncate(subject + " — " + body.replace("\n", " "), 250));

        if (smtpHost.isBlank() || smtpUser.isBlank() || smtpPassword.isBlank() || email == null || email.isBlank()) {
            n.setDeliveryStatus("SIMULATED_DELIVERED");
            n.setRetryCount(0);
            n.setErrorDetail("SMTP env vars not set; logged locally for dev preview.");
            notificationRepository.save(n);
            return;
        }

        int attempts = 0;
        String lastErr = null;
        while (attempts <= MAX_RETRIES) {
            try {
                JavaMailSenderImpl sender = new JavaMailSenderImpl();
                sender.setHost(smtpHost);
                sender.setPort(smtpPort);
                sender.setUsername(smtpUser);
                sender.setPassword(smtpPassword);
                Properties props = sender.getJavaMailProperties();
                props.put("mail.smtp.auth", "true");
                props.put("mail.smtp.starttls.enable", "true");
                props.put("mail.smtp.connectiontimeout", "4000");
                props.put("mail.smtp.timeout", "4000");

                MimeMessage msg = sender.createMimeMessage();
                MimeMessageHelper helper = new MimeMessageHelper(msg, false, "UTF-8");
                helper.setFrom(smtpFrom);
                helper.setTo(email.trim());
                helper.setSubject(subject);
                helper.setText(body, false);
                sender.send(msg);

                n.setDeliveryStatus("DELIVERED");
                n.setRetryCount(attempts);
                notificationRepository.save(n);
                return;
            } catch (Exception ex) {
                attempts++;
                lastErr = ex.getMessage();
                log.warn("Email delivery attempt {} failed for {}: {}", attempts, email, lastErr);
            }
        }
        n.setDeliveryStatus("FAILED");
        n.setRetryCount(attempts);
        n.setErrorDetail(truncate(lastErr != null ? lastErr : "SMTP error", 380));
        notificationRepository.save(n);
    }

    public Map<String, Object> getSmsGatewayStatus() {
        Map<String, Object> out = new LinkedHashMap<>();
        boolean hasTextBee = !textBeeApiKey.isBlank();
        boolean hasTwilio = !twilioSid.isBlank() && !twilioToken.isBlank() && !twilioFrom.isBlank();

        if (hasTextBee) {
            out.put("provider", "TEXTBEE");
            out.put("configured", true);
            List<Map<String, Object>> devices = fetchTextBeeDevices();
            out.put("pairedDevicesCount", devices.size());
            out.put("pairedDevices", devices);
            String resolvedDevice = !textBeeDeviceId.isBlank()
                    ? textBeeDeviceId
                    : extractDeviceId(devices);
            out.put("activeDeviceId", resolvedDevice != null ? resolvedDevice : "");
            if (resolvedDevice == null || resolvedDevice.isBlank()) {
                out.put("ready", false);
                out.put("message", "TextBee API key configured, waiting for Android phone pairing in https://app.textbee.dev/dashboard.");
            } else {
                out.put("ready", true);
                out.put("message", "TextBee Phone SMS Gateway connected (device: " + resolvedDevice + ").");
            }
            return out;
        }
        if (hasTwilio) {
            out.put("provider", "TWILIO");
            out.put("configured", true);
            out.put("ready", true);
            out.put("pairedDevicesCount", 1);
            out.put("message", "Twilio SMS gateway configured.");
            return out;
        }
        out.put("provider", "SIMULATED");
        out.put("configured", false);
        out.put("ready", false);
        out.put("pairedDevicesCount", 0);
        out.put("message", "Set TEXTBEE_API_KEY in backend/.env to send real Android SMS.");
        return out;
    }

    public AppNotification sendTestSms(
            String phone,
            String message,
            String recipientName,
            String recipientRole,
            String patientCode
    ) {
        String cleanPhone = phone != null ? phone.trim() : "";
        String body = (message != null && !message.isBlank())
                ? message.trim()
                : "RiskLens Alert: Phone SMS notification test via TextBee gateway.";
        return sendSmsWithRetry(
                null,
                recipientName != null && !recipientName.isBlank() ? recipientName : "RiskLens User",
                recipientRole != null && !recipientRole.isBlank() ? recipientRole : "PATIENT",
                cleanPhone,
                patientCode != null && !patientCode.isBlank() ? patientCode : "RL-SMS-TEST",
                recipientName != null && !recipientName.isBlank() ? recipientName : "SMS Verification",
                body
        );
    }

    private AppNotification sendSmsWithRetry(
            Long userId,
            String name,
            String role,
            String phone,
            String patientCode,
            String patientName,
            String smsBody
    ) {
        AppNotification n = new AppNotification();
        n.setRecipientUserId(userId);
        n.setRecipientName(name);
        n.setRecipientRole(role);
        n.setRecipientPhone(phone);
        n.setPatientCode(patientCode);
        n.setPatientName(patientName);
        n.setChannel("SMS");
        n.setMessage(truncate(smsBody, 250));

        boolean hasTextBee = !textBeeApiKey.isBlank();
        boolean hasTwilio = !twilioSid.isBlank() && !twilioToken.isBlank() && !twilioFrom.isBlank();

        if ((!hasTextBee && !hasTwilio) || phone == null || phone.isBlank()) {
            n.setDeliveryStatus("SIMULATED_DELIVERED");
            n.setRetryCount(0);
            n.setErrorDetail(phone == null || phone.isBlank()
                    ? "Recipient phone number not set; logged locally (PHI-free)."
                    : "SMS gateway env vars not set; logged locally (PHI-free).");
            return notificationRepository.save(n);
        }

        if (hasTextBee) {
            return dispatchViaTextBee(n, normalizePhone(phone), truncate(smsBody, 155));
        }

        return dispatchViaTwilio(n, normalizePhone(phone), truncate(smsBody, 155));
    }

    private AppNotification dispatchViaTextBee(AppNotification n, String targetPhone, String safeSmsBody) {
        int attempts = 0;
        String lastErr = null;

        String deviceId = !textBeeDeviceId.isBlank()
                ? textBeeDeviceId
                : extractDeviceId(fetchTextBeeDevices());

        if (deviceId == null || deviceId.isBlank()) {
            n.setDeliveryStatus("FAILED");
            n.setRetryCount(0);
            n.setErrorDetail("No Android phone paired in TextBee. Pair your phone at https://app.textbee.dev/dashboard.");
            return notificationRepository.save(n);
        }

        String url = textBeeBaseUrl + "/api/v1/gateway/send-sms";
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("recipients", List.of(targetPhone));
        payload.put("message", safeSmsBody);
        payload.put("deviceId", deviceId);

        while (attempts <= MAX_RETRIES) {
            try {
                httpClient.post()
                        .uri(url)
                        .header("x-api-key", textBeeApiKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(payload)
                        .retrieve()
                        .toBodilessEntity();

                n.setDeliveryStatus("DELIVERED");
                n.setRetryCount(attempts);
                n.setErrorDetail("Sent via TextBee Android gateway (device: " + deviceId + ").");
                return notificationRepository.save(n);
            } catch (Exception ex) {
                attempts++;
                lastErr = ex.getMessage();
                log.warn("TextBee SMS delivery attempt {} failed for {}: {}", attempts, targetPhone, lastErr);
            }
        }
        n.setDeliveryStatus("FAILED");
        n.setRetryCount(attempts);
        n.setErrorDetail(truncate(lastErr != null ? lastErr : "TextBee SMS error", 380));
        return notificationRepository.save(n);
    }

    private AppNotification dispatchViaTwilio(AppNotification n, String targetPhone, String safeSmsBody) {
        int attempts = 0;
        String lastErr = null;
        String authHeader = "Basic " + Base64.getEncoder().encodeToString(
                (twilioSid + ":" + twilioToken).getBytes(StandardCharsets.UTF_8)
        );
        String url = "https://api.twilio.com/2010-04-01/Accounts/" + twilioSid + "/Messages.json";

        while (attempts <= MAX_RETRIES) {
            try {
                MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
                form.add("From", twilioFrom);
                form.add("To", targetPhone);
                form.add("Body", safeSmsBody);

                httpClient.post()
                        .uri(url)
                        .header("Authorization", authHeader)
                        .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                        .body(form)
                        .retrieve()
                        .toBodilessEntity();

                n.setDeliveryStatus("DELIVERED");
                n.setRetryCount(attempts);
                return notificationRepository.save(n);
            } catch (Exception ex) {
                attempts++;
                lastErr = ex.getMessage();
                log.warn("SMS delivery attempt {} failed for {}: {}", attempts, targetPhone, lastErr);
            }
        }
        n.setDeliveryStatus("FAILED");
        n.setRetryCount(attempts);
        n.setErrorDetail(truncate(lastErr != null ? lastErr : "Twilio SMS error", 380));
        return notificationRepository.save(n);
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> fetchTextBeeDevices() {
        try {
            Map<String, Object> res = httpClient.get()
                    .uri(textBeeBaseUrl + "/api/v1/gateway/devices")
                    .header("x-api-key", textBeeApiKey)
                    .retrieve()
                    .body(Map.class);
            if (res != null && res.get("data") instanceof List<?> rawList) {
                return (List<Map<String, Object>>) rawList;
            }
        } catch (Exception ex) {
            log.warn("Unable to query TextBee gateway devices: {}", ex.getMessage());
        }
        return List.of();
    }

    private String extractDeviceId(List<Map<String, Object>> devices) {
        if (devices == null || devices.isEmpty()) return null;
        for (Map<String, Object> d : devices) {
            Object enabled = d.get("enabled");
            if (Boolean.FALSE.equals(enabled)) continue;
            Object id = d.get("_id") != null ? d.get("_id") : d.get("id");
            if (id != null && !String.valueOf(id).isBlank()) {
                return String.valueOf(id);
            }
        }
        Map<String, Object> first = devices.get(0);
        Object id = first.get("_id") != null ? first.get("_id") : first.get("id");
        return id != null ? String.valueOf(id) : null;
    }

    private String normalizePhone(String raw) {
        if (raw == null) return "";
        String cleaned = raw.trim().replaceAll("[\\s\\-()]", "");
        if (cleaned.matches("^\\d{10}$")) {
            return "+91" + cleaned;
        }
        return cleaned;
    }

    private String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max - 3) + "...";
    }
}
