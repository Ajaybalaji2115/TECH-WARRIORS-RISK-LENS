package com.risklens.controller;

import com.risklens.model.CareUser;
import com.risklens.repository.CareUserRepository;
import com.risklens.security.AuthInterceptor;
import com.risklens.security.CareRbacPolicy;
import com.risklens.security.CareRbacPolicy.CarePermission;
import com.risklens.security.CareRbacPolicy.CareRole;
import com.risklens.security.PasswordUtil;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

/**
 * Admin-only user management API:
 * - Only ADMIN can create ADMIN or DOCTOR accounts.
 * - Nobody can self-register as ADMIN or DOCTOR.
 * - Prevents disabling or demoting the last active ADMIN.
 */
@RestController
@RequestMapping("/api/admin/users")
public class AdminUserController {

    private final CareUserRepository userRepository;

    public AdminUserController(CareUserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @GetMapping
    public List<CareUser> listUsers(HttpServletRequest request) {
        requireAdmin(request);
        return userRepository.findAllByOrderByFullNameAsc();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CareUser createStaffUser(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request
    ) {
        CareUser actor = requireAdmin(request);

        String fullName = str(body, "fullName");
        String email = str(body, "email").toLowerCase(Locale.ROOT);
        String roleRaw = str(body, "role").toUpperCase(Locale.ROOT);
        String password = str(body, "password");
        String specialty = str(body, "specialty");
        String phoneNumber = str(body, "phoneNumber");
        String bio = str(body, "bio");

        if (fullName.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Full name is required.");
        }
        if (email.isBlank() || !email.contains("@")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A valid email address is required.");
        }
        if (!"ADMIN".equals(roleRaw) && !"DOCTOR".equals(roleRaw)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Admin can only create ADMIN or DOCTOR accounts. Patients register themselves."
            );
        }
        if (password.length() < 6) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password must be at least 6 characters.");
        }
        if (userRepository.findByEmailIgnoreCase(email).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists.");
        }

        CareUser user = new CareUser();
        user.setFullName(fullName);
        user.setEmail(email);
        user.setRole(roleRaw);
        user.setPasswordHash(PasswordUtil.hash(password));
        user.setStatus("ACTIVE");
        user.setAuthProvider("LOCAL");
        user.setSpecialty(specialty.isBlank() ? ("ADMIN".equals(roleRaw) ? "Clinical Operations" : "General Medicine") : specialty);
        if (!phoneNumber.isBlank()) {
            user.setPhoneNumber(phoneNumber);
        }
        if (!bio.isBlank()) {
            user.setBio(bio);
        }
        user.setExperienceYears(parseIntOrDefault(body.get("experienceYears"), "DOCTOR".equals(roleRaw) ? 5 : 4));
        user.setAvailabilityStatus("AVAILABLE");
        user.setCreatedBy(actor.getEmail());

        return userRepository.save(user);
    }

    @PutMapping("/{userId}")
    public CareUser updateUserDetails(
            @PathVariable Long userId,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request
    ) {
        requireAdmin(request);
        CareUser user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found."));

        String fullName = str(body, "fullName");
        if (!fullName.isBlank()) {
            user.setFullName(fullName);
        }

        String email = str(body, "email").toLowerCase(Locale.ROOT);
        if (!email.isBlank() && !email.equalsIgnoreCase(user.getEmail())) {
            if (!email.contains("@")) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A valid email address is required.");
            }
            Optional<CareUser> existing = userRepository.findByEmailIgnoreCase(email);
            if (existing.isPresent() && !Objects.equals(existing.get().getId(), user.getId())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Another account already uses this email.");
            }
            user.setEmail(email);
        }

        if (body != null && body.containsKey("specialty")) {
            user.setSpecialty(str(body, "specialty"));
        }
        if (body != null && body.containsKey("phoneNumber")) {
            String phone = str(body, "phoneNumber");
            user.setPhoneNumber(phone.isBlank() ? null : phone);
        }
        if (body != null && body.containsKey("bio")) {
            String bio = str(body, "bio");
            user.setBio(bio.isBlank() ? null : bio);
        }
        if (body != null && body.containsKey("experienceYears")) {
            user.setExperienceYears(parseIntOrDefault(body.get("experienceYears"), user.getExperienceYears() != null ? user.getExperienceYears() : 0));
        }

        String roleRaw = str(body, "role").toUpperCase(Locale.ROOT);
        if (!roleRaw.isBlank() && !roleRaw.equalsIgnoreCase(user.getRole())) {
            if ("PATIENT".equalsIgnoreCase(user.getRole())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cannot change a patient's role directly.");
            }
            if (!"ADMIN".equals(roleRaw) && !"DOCTOR".equals(roleRaw)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Role must be ADMIN or DOCTOR.");
            }
            if ("ADMIN".equalsIgnoreCase(user.getRole()) && !"ADMIN".equals(roleRaw)) {
                ensureNotLastActiveAdmin(user.getId());
            }
            user.setRole(roleRaw);
        }

        return userRepository.save(user);
    }

    @DeleteMapping("/{userId}")
    public Map<String, Object> deleteUser(
            @PathVariable Long userId,
            HttpServletRequest request
    ) {
        CareUser actor = requireAdmin(request);
        CareUser user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found."));

        if (Objects.equals(actor.getId(), user.getId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "You cannot delete your own admin account.");
        }
        if ("ADMIN".equalsIgnoreCase(user.getRole()) && "ACTIVE".equalsIgnoreCase(user.getStatus())) {
            ensureNotLastActiveAdmin(user.getId());
        }

        userRepository.delete(user);
        return Map.of(
                "message", "User deleted successfully.",
                "userId", userId,
                "email", user.getEmail()
        );
    }

    @PatchMapping("/{userId}/role")
    public CareUser updateUserRole(
            @PathVariable Long userId,
            @RequestBody Map<String, String> body,
            HttpServletRequest request
    ) {
        requireAdmin(request);
        String targetRoleRaw = body != null && body.get("role") != null
                ? body.get("role").trim().toUpperCase(Locale.ROOT)
                : "";
        if (!"ADMIN".equals(targetRoleRaw) && !"DOCTOR".equals(targetRoleRaw)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Role must be ADMIN or DOCTOR."
            );
        }

        CareUser user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found."));

        if ("PATIENT".equalsIgnoreCase(user.getRole())) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Cannot promote a patient account directly. Create a dedicated staff account instead."
            );
        }
        if ("ADMIN".equalsIgnoreCase(user.getRole()) && !"ADMIN".equals(targetRoleRaw)) {
            ensureNotLastActiveAdmin(user.getId());
        }

        user.setRole(targetRoleRaw);
        return userRepository.save(user);
    }

    @PatchMapping("/{userId}/status")
    public CareUser updateUserStatus(
            @PathVariable Long userId,
            @RequestBody Map<String, String> body,
            HttpServletRequest request
    ) {
        CareUser actor = requireAdmin(request);
        String status = body != null && body.get("status") != null
                ? body.get("status").trim().toUpperCase(Locale.ROOT)
                : "";
        if (!"ACTIVE".equals(status) && !"DISABLED".equals(status)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Status must be ACTIVE or DISABLED.");
        }

        CareUser user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found."));

        if ("DISABLED".equals(status)) {
            if (Objects.equals(actor.getId(), user.getId())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "You cannot deactivate your own admin account.");
            }
            if ("ADMIN".equalsIgnoreCase(user.getRole())) {
                ensureNotLastActiveAdmin(user.getId());
            }
        }

        user.setStatus(status);
        return userRepository.save(user);
    }

    @PostMapping("/{userId}/reset-password")
    public Map<String, Object> resetPassword(
            @PathVariable Long userId,
            @RequestBody Map<String, String> body,
            HttpServletRequest request
    ) {
        requireAdmin(request);
        String newPassword = body != null && body.get("password") != null ? body.get("password").trim() : "";
        if (newPassword.length() < 6) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "New password must be at least 6 characters.");
        }
        CareUser user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found."));
        user.setPasswordHash(PasswordUtil.hash(newPassword));
        userRepository.save(user);
        return Map.of("message", "Password reset successfully.", "userId", user.getId());
    }

    private CareUser requireAdmin(HttpServletRequest request) {
        Object attr = request.getAttribute(AuthInterceptor.ATTR_USER);
        if (!(attr instanceof CareUser user)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication required.");
        }
        CareRbacPolicy.requirePermission(user.getRole(), CarePermission.ROLE_MANAGE);
        if (CareRole.fromHeader(user.getRole()) != CareRole.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Admin access required.");
        }
        return user;
    }

    private void ensureNotLastActiveAdmin(Long userIdToRemove) {
        long otherActiveAdmins = userRepository.findByRoleOrderByFullNameAsc("ADMIN").stream()
                .filter(u -> "ACTIVE".equalsIgnoreCase(u.getStatus()))
                .filter(u -> !Objects.equals(u.getId(), userIdToRemove))
                .count();
        if (otherActiveAdmins == 0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "At least one active ADMIN account must remain."
            );
        }
    }

    private static String str(Map<String, Object> body, String key) {
        if (body == null || body.get(key) == null) return "";
        return String.valueOf(body.get(key)).trim();
    }

    private static int parseIntOrDefault(Object raw, int fallback) {
        if (raw == null) return fallback;
        try {
            return Integer.parseInt(String.valueOf(raw).trim());
        } catch (NumberFormatException ex) {
            return fallback;
        }
    }
}
