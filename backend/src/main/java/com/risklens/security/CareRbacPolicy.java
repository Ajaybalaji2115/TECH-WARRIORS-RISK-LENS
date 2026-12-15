package com.risklens.security;

import com.risklens.model.CareUser;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

public final class CareRbacPolicy {

    private CareRbacPolicy() {
    }

    public enum CareRole {
        ADMIN,
        DOCTOR,
        CARE_MANAGER,
        NURSE;

        public static CareRole fromHeader(String raw) {
            if (raw == null || raw.isBlank()) {
                return ADMIN;
            }
            try {
                return CareRole.valueOf(raw.trim().toUpperCase());
            } catch (IllegalArgumentException ex) {
                throw new ResponseStatusException(
                        HttpStatus.FORBIDDEN,
                        "RBAC Access Denied: Unknown role '" + raw + "'."
                );
            }
        }
    }

    public enum CarePermission {
        VIEW_OVERVIEW("View Alerts, Care Teams & Audit Trail"),
        ALERT_ACKNOWLEDGE("Acknowledge Active Alerts"),
        ALERT_RESOLVE("Resolve Clinical Alerts"),
        CARE_TEAM_ASSIGN("Assign Care Teams & Create Care Plans"),
        ALERT_THRESHOLDS("Configure Early Warning Thresholds"),
        NOTIFICATION_READ("Manage Notifications"),
        ROLE_MANAGE("Manage Staff Roles & Permissions");

        private final String description;

        CarePermission(String description) {
            this.description = description;
        }

        public String getDescription() {
            return description;
        }
    }

    private static final Map<CareRole, Set<CarePermission>> ROLE_PERMISSIONS = Map.of(
            CareRole.ADMIN, EnumSet.allOf(CarePermission.class),
            CareRole.CARE_MANAGER, EnumSet.of(
                    CarePermission.VIEW_OVERVIEW,
                    CarePermission.ALERT_ACKNOWLEDGE,
                    CarePermission.CARE_TEAM_ASSIGN,
                    CarePermission.NOTIFICATION_READ
            ),
            CareRole.DOCTOR, EnumSet.of(
                    CarePermission.VIEW_OVERVIEW,
                    CarePermission.ALERT_ACKNOWLEDGE,
                    CarePermission.ALERT_RESOLVE,
                    CarePermission.NOTIFICATION_READ
            ),
            CareRole.NURSE, EnumSet.of(
                    CarePermission.VIEW_OVERVIEW,
                    CarePermission.ALERT_ACKNOWLEDGE,
                    CarePermission.NOTIFICATION_READ
            )
    );

    public static boolean hasPermission(CareRole role, CarePermission permission) {
        return ROLE_PERMISSIONS.getOrDefault(role, Collections.emptySet()).contains(permission);
    }

    public static CareRole requirePermission(String rawRole, CarePermission permission) {
        CareRole role = CareRole.fromHeader(rawRole);
        if (!hasPermission(role, permission)) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "RBAC Access Denied: Role " + role.name() + " lacks '"
                            + permission.getDescription() + "' (" + permission.name() + ") permission."
            );
        }
        return role;
    }

    public static Map<String, Object> buildRbacSnapshot(String rawRole, List<CareUser> users) {
        CareRole active = CareRole.fromHeader(rawRole);

        Map<String, Boolean> currentPerms = new LinkedHashMap<>();
        for (CarePermission p : CarePermission.values()) {
            currentPerms.put(p.name(), hasPermission(active, p));
        }

        List<Map<String, Object>> matrix = new ArrayList<>();
        for (CareRole r : List.of(CareRole.ADMIN, CareRole.CARE_MANAGER, CareRole.DOCTOR, CareRole.NURSE)) {
            Map<String, Boolean> perms = new LinkedHashMap<>();
            for (CarePermission p : CarePermission.values()) {
                perms.put(p.name(), hasPermission(r, p));
            }
            matrix.add(Map.of(
                    "role", r.name(),
                    "label", formatRoleLabel(r),
                    "permissions", perms
            ));
        }

        List<Map<String, String>> permissionCatalog = new ArrayList<>();
        for (CarePermission p : CarePermission.values()) {
            permissionCatalog.add(Map.of(
                    "key", p.name(),
                    "description", p.getDescription()
            ));
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("activeRole", active.name());
        out.put("activePermissions", currentPerms);
        out.put("permissionCatalog", permissionCatalog);
        out.put("roleMatrix", matrix);
        out.put("users", users);
        return out;
    }

    private static String formatRoleLabel(CareRole role) {
        return switch (role) {
            case ADMIN -> "Admin Coordinator";
            case CARE_MANAGER -> "Care Manager";
            case DOCTOR -> "Doctor / Physician";
            case NURSE -> "Nurse / Monitoring";
        };
    }
}
