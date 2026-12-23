package com.risklens.security;

import com.risklens.model.CareUser;
import com.risklens.repository.CareUserRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.io.IOException;
import java.util.*;

/**
 * Verifies the Bearer JWT token on protected /api/** endpoints and overrides identity headers
 * (X-User-Role, X-User-Name, X-User-Id, X-Patient-Code) from the verified database user so clients
 * cannot spoof roles.
 */
@Component
public class AuthInterceptor implements HandlerInterceptor {

    public static final String ATTR_USER = "risklens.auth.user";

    private static final Set<String> PUBLIC_PATHS = Set.of(
            "/api/health",
            "/api/auth/config",
            "/api/auth/login",
            "/api/auth/staff-login",
            "/api/auth/register",
            "/api/auth/google"
    );

    private final JwtTokenService jwtTokenService;
    private final CareUserRepository userRepository;

    public AuthInterceptor(JwtTokenService jwtTokenService, CareUserRepository userRepository) {
        this.jwtTokenService = jwtTokenService;
        this.userRepository = userRepository;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws IOException {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        String path = request.getRequestURI();
        if (path == null || !path.startsWith("/api/")) {
            return true;
        }
        if (PUBLIC_PATHS.contains(path)) {
            return true;
        }

        String authHeader = request.getHeader("Authorization");
        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            sendJsonError(response, HttpServletResponse.SC_UNAUTHORIZED, "Authentication required. Please sign in.");
            return false;
        }

        String token = authHeader.substring("Bearer ".length()).trim();
        Map<String, Object> claims = jwtTokenService.verifyAndParse(token);
        if (claims == null) {
            sendJsonError(response, HttpServletResponse.SC_UNAUTHORIZED, "Session expired or invalid token. Please sign in again.");
            return false;
        }

        Long userId;
        try {
            userId = Long.parseLong(String.valueOf(claims.get("sub")));
        } catch (NumberFormatException ex) {
            sendJsonError(response, HttpServletResponse.SC_UNAUTHORIZED, "Invalid authentication token.");
            return false;
        }

        Optional<CareUser> optUser = userRepository.findById(userId);
        if (optUser.isEmpty()) {
            sendJsonError(response, HttpServletResponse.SC_UNAUTHORIZED, "Account no longer exists.");
            return false;
        }

        CareUser user = optUser.get();
        if (!"ACTIVE".equalsIgnoreCase(user.getStatus())) {
            sendJsonError(response, HttpServletResponse.SC_FORBIDDEN, "This account has been deactivated. Contact an administrator.");
            return false;
        }

        // Enforce strictly allowed 3-role policy
        try {
            CareRbacPolicy.CareRole.fromHeader(user.getRole());
        } catch (Exception ex) {
            sendJsonError(response, HttpServletResponse.SC_FORBIDDEN, "Account role is no longer supported. Contact an administrator.");
            return false;
        }

        request.setAttribute(ATTR_USER, user);
        return true;
    }

    private void sendJsonError(HttpServletResponse response, int status, String message) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        String safeMsg = message.replace("\"", "\\\"");
        response.getWriter().write("{\"status\":" + status + ",\"error\":\"" + safeMsg + "\"}");
    }

    /**
     * Request wrapper used by {@link com.risklens.config.WebSecurityConfig}'s filter to replace
     * spoofable identity headers with the verified DB user's fields.
     */
    public static class AuthenticatedHeaderRequestWrapper extends HttpServletRequestWrapper {
        private final Map<String, String> overrides;

        public AuthenticatedHeaderRequestWrapper(HttpServletRequest request, CareUser user) {
            super(request);
            Map<String, String> map = new HashMap<>();
            map.put("x-user-role", user.getRole());
            map.put("x-user-name", user.getFullName() != null ? user.getFullName() : "");
            map.put("x-user-id", String.valueOf(user.getId()));
            map.put("x-patient-code", user.getPatientCode() != null ? user.getPatientCode() : "");
            this.overrides = map;
        }

        @Override
        public String getHeader(String name) {
            if (name != null) {
                String lower = name.toLowerCase(Locale.ROOT);
                if (overrides.containsKey(lower)) {
                    String val = overrides.get(lower);
                    return val.isEmpty() ? null : val;
                }
            }
            return super.getHeader(name);
        }

        @Override
        public Enumeration<String> getHeaders(String name) {
            if (name != null) {
                String lower = name.toLowerCase(Locale.ROOT);
                if (overrides.containsKey(lower)) {
                    String val = overrides.get(lower);
                    if (val.isEmpty()) {
                        return Collections.emptyEnumeration();
                    }
                    return Collections.enumeration(List.of(val));
                }
            }
            return super.getHeaders(name);
        }

        @Override
        public Enumeration<String> getHeaderNames() {
            Set<String> names = new LinkedHashSet<>();
            Enumeration<String> base = super.getHeaderNames();
            while (base != null && base.hasMoreElements()) {
                names.add(base.nextElement());
            }
            names.add("X-User-Role");
            names.add("X-User-Name");
            names.add("X-User-Id");
            if (overrides.get("x-patient-code") != null && !overrides.get("x-patient-code").isEmpty()) {
                names.add("X-Patient-Code");
            }
            return Collections.enumeration(names);
        }
    }
}
