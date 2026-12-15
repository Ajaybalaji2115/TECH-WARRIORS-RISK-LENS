package com.risklens.controller;

import com.risklens.model.CareUser;
import com.risklens.repository.CareUserRepository;
import com.risklens.security.CareRbacPolicy;
import com.risklens.security.CareRbacPolicy.CareRole;
import com.risklens.service.AlertsCareTeamService;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    public static final String GOOGLE_CLIENT_ID =
            "596400670062-ge2o9okc7afst4r103nsss0lkvfiglgn.apps.googleusercontent.com";

    private final CareUserRepository userRepository;
    private final AlertsCareTeamService alertsCareTeamService;
    private final RestClient googleRestClient;

    public AuthController(
            CareUserRepository userRepository,
            AlertsCareTeamService alertsCareTeamService
    ) {
        this.userRepository = userRepository;
        this.alertsCareTeamService = alertsCareTeamService;
        this.googleRestClient = RestClient.create();
    }

    @GetMapping("/directory")
    public Map<String, Object> getAuthDirectory() {
        alertsCareTeamService.seedDefaultStaffIfEmpty();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("googleClientId", GOOGLE_CLIENT_ID);
        out.put("users", userRepository.findAllByOrderByFullNameAsc());
        return out;
    }

    @PostMapping("/staff-login")
    public Map<String, Object> staffLogin(@RequestBody Map<String, Object> body) {
        alertsCareTeamService.seedDefaultStaffIfEmpty();
        Object rawId = body != null ? body.get("userId") : null;
        String email = body != null && body.get("email") != null ? String.valueOf(body.get("email")).trim() : "";

        CareUser user = null;
        if (rawId != null) {
            try {
                Long id = Long.parseLong(String.valueOf(rawId));
                user = userRepository.findById(id).orElse(null);
            } catch (NumberFormatException ignored) {
                user = null;
            }
        }
        if (user == null && !email.isBlank()) {
            user = userRepository.findByEmailIgnoreCase(email).orElse(null);
        }
        if (user == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Staff account not found.");
        }
        return buildAuthResponse(user, "STAFF_DIRECTORY", null);
    }

    @PostMapping("/google")
    public Map<String, Object> googleSignIn(@RequestBody Map<String, Object> body) {
        alertsCareTeamService.seedDefaultStaffIfEmpty();
        String idToken = body != null && body.get("idToken") != null
                ? String.valueOf(body.get("idToken")).trim()
                : "";
        if (idToken.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Google ID token is required.");
        }

        Map<String, Object> tokenInfo;
        try {
            tokenInfo = googleRestClient.get()
                    .uri("https://oauth2.googleapis.com/tokeninfo?id_token={token}", idToken)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Google token verification failed: " + ex.getMessage(),
                    ex
            );
        }

        if (tokenInfo == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Empty Google token verification response.");
        }

        String aud = String.valueOf(tokenInfo.getOrDefault("aud", ""));
        if (!GOOGLE_CLIENT_ID.equals(aud)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Google token audience mismatch.");
        }

        String email = String.valueOf(tokenInfo.getOrDefault("email", "")).trim();
        if (email.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Google account email not present.");
        }

        String verified = String.valueOf(tokenInfo.getOrDefault("email_verified", "false"));
        if (!"true".equalsIgnoreCase(verified)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Google email is not verified.");
        }

        String fullName = String.valueOf(tokenInfo.getOrDefault("name", email)).trim();
        String picture = tokenInfo.get("picture") != null ? String.valueOf(tokenInfo.get("picture")) : null;
        String requestedRoleRaw = body.get("preferredRole") != null
                ? String.valueOf(body.get("preferredRole")).trim()
                : "";

        CareUser user = userRepository.findByEmailIgnoreCase(email).orElse(null);
        if (user == null) {
            CareRole initialRole = requestedRoleRaw.isBlank()
                    ? CareRole.DOCTOR
                    : CareRole.fromHeader(requestedRoleRaw);
            user = new CareUser();
            user.setFullName(fullName);
            user.setEmail(email.toLowerCase());
            user.setRole(initialRole.name());
            user.setSpecialty(initialRole == CareRole.PATIENT ? "Patient Portal" : "Google SSO Clinician");
            if (initialRole == CareRole.PATIENT) {
                user.setPatientCode("RL-1042");
            }
            user = userRepository.save(user);
        } else if (!requestedRoleRaw.isBlank() && Boolean.TRUE.equals(body.get("applyRequestedRole"))) {
            CareRole chosen = CareRole.fromHeader(requestedRoleRaw);
            user.setRole(chosen.name());
            if (chosen == CareRole.PATIENT && (user.getPatientCode() == null || user.getPatientCode().isBlank())) {
                user.setPatientCode("RL-1042");
            }
            user = userRepository.save(user);
        }

        return buildAuthResponse(user, "GOOGLE", picture);
    }

    private Map<String, Object> buildAuthResponse(CareUser user, String provider, String picture) {
        Map<String, Object> rbac = CareRbacPolicy.buildRbacSnapshot(
                user.getRole(),
                userRepository.findAllByOrderByFullNameAsc()
        );
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("user", user);
        out.put("role", user.getRole());
        out.put("authProvider", provider);
        out.put("picture", picture);
        out.put("activePermissions", rbac.get("activePermissions"));
        out.put("rbac", rbac);
        return out;
    }
}
