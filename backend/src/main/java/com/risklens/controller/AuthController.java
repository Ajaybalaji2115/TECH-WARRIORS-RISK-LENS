package com.risklens.controller;

import com.risklens.model.CareUser;
import com.risklens.repository.CareUserRepository;
import com.risklens.security.AuthInterceptor;
import com.risklens.security.CareRbacPolicy;
import com.risklens.security.CareRbacPolicy.CarePermission;
import com.risklens.security.CareRbacPolicy.CareRole;
import com.risklens.security.JwtTokenService;
import com.risklens.security.PasswordUtil;
import com.risklens.service.AlertsCareTeamService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    public static final String GOOGLE_CLIENT_ID =
            "596400670062-ge2o9okc7afst4r103nsss0lkvfiglgn.apps.googleusercontent.com";

    private final CareUserRepository userRepository;
    private final AlertsCareTeamService alertsCareTeamService;
    private final JwtTokenService jwtTokenService;
    private final RestClient googleRestClient;

    public AuthController(
            CareUserRepository userRepository,
            AlertsCareTeamService alertsCareTeamService,
            JwtTokenService jwtTokenService
    ) {
        this.userRepository = userRepository;
        this.alertsCareTeamService = alertsCareTeamService;
        this.jwtTokenService = jwtTokenService;
        this.googleRestClient = RestClient.create();
    }

    /** Public configuration endpoint (does NOT leak user directory). */
    @GetMapping("/config")
    public Map<String, Object> getPublicConfig() {
        alertsCareTeamService.seedDefaultStaffIfEmpty();
        return Map.of(
                "googleClientId", GOOGLE_CLIENT_ID,
                "allowedRoles", List.of("ADMIN", "DOCTOR", "PATIENT"),
                "patientSelfRegistration", true
        );
    }

    /** Admin-only directory endpoint. */
    @GetMapping("/directory")
    public Map<String, Object> getAuthDirectory(HttpServletRequest request) {
        CareUser actor = requireAuthenticated(request);
        CareRbacPolicy.requirePermission(actor.getRole(), CarePermission.ROLE_MANAGE);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("googleClientId", GOOGLE_CLIENT_ID);
        out.put("users", userRepository.findAllByOrderByFullNameAsc());
        return out;
    }

    @GetMapping("/me")
    public Map<String, Object> getCurrentUser(HttpServletRequest request) {
        CareUser user = requireAuthenticated(request);
        return buildAuthResponse(user, user.getAuthProvider(), null, false);
    }

    @PostMapping({"/login", "/staff-login"})
    public Map<String, Object> login(@RequestBody Map<String, Object> body) {
        alertsCareTeamService.seedDefaultStaffIfEmpty();
        String email = str(body, "email").toLowerCase(Locale.ROOT);
        String password = str(body, "password");

        if (email.isBlank() || password.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Email and password are required.");
        }

        CareUser user = userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password."));

        if (!"ACTIVE".equalsIgnoreCase(user.getStatus())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This account has been deactivated. Contact an administrator.");
        }

        // Validate role is still one of the 3 allowed roles
        try {
            CareRole.fromHeader(user.getRole());
        } catch (ResponseStatusException ex) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This role is no longer active. Contact an administrator.");
        }

        if (user.getPasswordHash() == null || user.getPasswordHash().isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "This account uses Google Sign-In. Please continue with Google."
            );
        }

        if (!PasswordUtil.matches(password, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password.");
        }

        return buildAuthResponse(user, user.getAuthProvider(), null, true);
    }

    /**
     * Public self-registration endpoint: STRICTLY creates PATIENT accounts only.
     * Any role field sent by the client is ignored.
     */
    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> registerPatient(@RequestBody Map<String, Object> body) {
        alertsCareTeamService.seedDefaultStaffIfEmpty();
        String fullName = str(body, "fullName");
        String email = str(body, "email").toLowerCase(Locale.ROOT);
        String password = str(body, "password");
        String phoneNumber = str(body, "phoneNumber");

        if (fullName.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Full name is required.");
        }
        if (email.isBlank() || !email.contains("@")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A valid email address is required.");
        }
        if (password.length() < 6) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password must be at least 6 characters.");
        }
        if (userRepository.findByEmailIgnoreCase(email).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists.");
        }

        CareUser patient = new CareUser();
        patient.setFullName(fullName);
        patient.setEmail(email);
        patient.setRole(CareRole.PATIENT.name()); // Hard-coded: nobody can self-register as ADMIN or DOCTOR
        patient.setPasswordHash(PasswordUtil.hash(password));
        patient.setStatus("ACTIVE");
        patient.setAuthProvider("LOCAL");
        patient.setSpecialty("Patient Portal");
        patient.setPhoneNumber(phoneNumber.isBlank() ? null : phoneNumber);
        patient.setPatientCode(generatePatientCode());
        patient.setAvailabilityStatus("AVAILABLE");
        patient.setCreatedBy("SELF_REGISTER");

        patient = userRepository.save(patient);
        return buildAuthResponse(patient, "LOCAL", null, true);
    }

    /**
     * Google Sign-In:
     * - New Google accounts are ALWAYS created as PATIENT.
     * - Existing accounts sign in with their EXISTING DB role (never overwritten).
     * - Any preferredRole / applyRequestedRole sent by the client is completely ignored.
     */
    @PostMapping("/google")
    public Map<String, Object> googleSignIn(@RequestBody Map<String, Object> body) {
        alertsCareTeamService.seedDefaultStaffIfEmpty();
        String idToken = str(body, "idToken");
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

        String email = String.valueOf(tokenInfo.getOrDefault("email", "")).trim().toLowerCase(Locale.ROOT);
        if (email.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Google account email not present.");
        }

        String verified = String.valueOf(tokenInfo.getOrDefault("email_verified", "false"));
        if (!"true".equalsIgnoreCase(verified)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Google email is not verified.");
        }

        String fullName = String.valueOf(tokenInfo.getOrDefault("name", email)).trim();
        String picture = tokenInfo.get("picture") != null ? String.valueOf(tokenInfo.get("picture")) : null;

        CareUser user = userRepository.findByEmailIgnoreCase(email).orElse(null);
        if (user == null) {
            user = new CareUser();
            user.setFullName(fullName);
            user.setEmail(email);
            user.setRole(CareRole.PATIENT.name()); // Hard-coded: new Google users are ALWAYS PATIENT
            user.setSpecialty("Patient Portal");
            user.setStatus("ACTIVE");
            user.setAuthProvider("GOOGLE");
            user.setPatientCode(generatePatientCode());
            user.setAvailabilityStatus("AVAILABLE");
            user.setCreatedBy("GOOGLE_SSO");
            user = userRepository.save(user);
        } else {
            if (!"ACTIVE".equalsIgnoreCase(user.getStatus())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This account has been deactivated. Contact an administrator.");
            }
            // Validate existing role is still active
            CareRole.fromHeader(user.getRole());
        }

        return buildAuthResponse(user, "GOOGLE", picture, true);
    }

    private CareUser requireAuthenticated(HttpServletRequest request) {
        Object attr = request.getAttribute(AuthInterceptor.ATTR_USER);
        if (!(attr instanceof CareUser user)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication required.");
        }
        return user;
    }

    private Map<String, Object> buildAuthResponse(CareUser user, String provider, String picture, boolean includeToken) {
        boolean isAdmin = CareRole.ADMIN.name().equalsIgnoreCase(user.getRole());
        List<CareUser> directoryForRbac = isAdmin
                ? userRepository.findAllByOrderByFullNameAsc()
                : List.of(user);
        Map<String, Object> rbac = CareRbacPolicy.buildRbacSnapshot(user.getRole(), directoryForRbac);

        Map<String, Object> out = new LinkedHashMap<>();
        if (includeToken) {
            out.put("token", jwtTokenService.generateToken(user));
        }
        out.put("user", user);
        out.put("role", user.getRole());
        out.put("authProvider", provider);
        out.put("picture", picture);
        out.put("activePermissions", rbac.get("activePermissions"));
        out.put("rbac", rbac);
        return out;
    }

    private String generatePatientCode() {
        int randomPart = 1000 + new Random().nextInt(9000);
        return "RL-" + randomPart;
    }

    private static String str(Map<String, Object> body, String key) {
        if (body == null || body.get(key) == null) return "";
        return String.valueOf(body.get(key)).trim();
    }
}
