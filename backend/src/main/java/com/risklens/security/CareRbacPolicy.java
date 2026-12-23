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
        PATIENT;

        public static CareRole fromHeader(String raw) {
            if (raw == null || raw.isBlank()) {
                throw new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED,
                        "Authentication required: missing user role."
                );
            }
            String normalized = raw.trim().toUpperCase();
            try {
                return CareRole.valueOf(normalized);
            } catch (IllegalArgumentException ex) {
                throw new ResponseStatusException(
                        HttpStatus.FORBIDDEN,
                        "RBAC Access Denied: Role '" + raw + "' is not supported. Allowed roles: ADMIN, DOCTOR, PATIENT."
                );
            }
        }
    }

    public enum CarePermission {
        VIEW_OVERVIEW("View Clinical Dashboard, Patients & Alerts"),
        ASSESSMENT_CREATE("Score & Save Patient Assessments"),
        ASSESSMENT_DELETE("Delete Patient Assessment Records"),
        SCENARIO_SIMULATE("Run What-If Risk Simulations"),
        RECOMMENDATION_REVIEW("Approve, Defer & Reset Clinical Recommendations"),
        PATIENT_CARE_WRITE("Add/Toggle Care Notes & Upload Patient Documents"),
        PATIENT_RECORD_DELETE("Delete Care Notes & Patient Documents"),
        MODEL_MONITORING_VIEW("View Model Performance, Fairness & Drift"),
        CHAT_QUERY("Use AI Patient Record & Voice Conversation"),
        CHAT_HISTORY_MANAGE("Delete or Clear AI Conversation History"),
        ALERT_ACKNOWLEDGE("Acknowledge Active Alerts"),
        ALERT_RESOLVE("Resolve Clinical Alerts"),
        CARE_TEAM_ASSIGN("Assign Doctors & Create Care Plans"),
        ALERT_THRESHOLDS("Configure Early Warning Thresholds"),
        NOTIFICATION_READ("Manage Notifications"),
        ROLE_MANAGE("Create & Manage Admin and Doctor Accounts"),
        PATIENT_SELECTION_CREATE("Browse & Select a Doctor"),
        SELECTION_RESPOND("Accept or Reject Incoming Patient Selection Requests"),
        MEDICAL_HISTORY_VIEW("View Authorized Longitudinal Medical History"),
        MEDICAL_DIAGNOSIS_WRITE("Create & Update Medical Diagnoses and Complications"),
        MEDICAL_COORDINATION_WRITE("Add Care Coordination & Follow-up History Notes"),
        NURSING_OBSERVATION_WRITE("Record Observations & Vital Signs"),
        MEDICAL_AMENDMENT_REQUEST("Submit Medical Record Correction Requests"),
        MEDICAL_GOVERNANCE_MANAGE("Manage Patient Record Access Grants & Audit Logs");

        private final String description;

        CarePermission(String description) {
            this.description = description;
        }

        public String getDescription() {
            return description;
        }
    }

    private static final Map<CareRole, Set<CarePermission>> ROLE_PERMISSIONS = Map.of(
            CareRole.ADMIN, EnumSet.of(
                    CarePermission.VIEW_OVERVIEW,
                    CarePermission.ASSESSMENT_CREATE,
                    CarePermission.ASSESSMENT_DELETE,
                    CarePermission.SCENARIO_SIMULATE,
                    CarePermission.RECOMMENDATION_REVIEW,
                    CarePermission.PATIENT_CARE_WRITE,
                    CarePermission.PATIENT_RECORD_DELETE,
                    CarePermission.MODEL_MONITORING_VIEW,
                    CarePermission.CHAT_QUERY,
                    CarePermission.CHAT_HISTORY_MANAGE,
                    CarePermission.ALERT_ACKNOWLEDGE,
                    CarePermission.ALERT_RESOLVE,
                    CarePermission.CARE_TEAM_ASSIGN,
                    CarePermission.ALERT_THRESHOLDS,
                    CarePermission.NOTIFICATION_READ,
                    CarePermission.ROLE_MANAGE,
                    CarePermission.PATIENT_SELECTION_CREATE,
                    CarePermission.SELECTION_RESPOND,
                    CarePermission.MEDICAL_GOVERNANCE_MANAGE
            ),
            CareRole.DOCTOR, EnumSet.of(
                    CarePermission.VIEW_OVERVIEW,
                    CarePermission.ASSESSMENT_CREATE,
                    CarePermission.SCENARIO_SIMULATE,
                    CarePermission.RECOMMENDATION_REVIEW,
                    CarePermission.PATIENT_CARE_WRITE,
                    CarePermission.PATIENT_RECORD_DELETE,
                    CarePermission.MODEL_MONITORING_VIEW,
                    CarePermission.CHAT_QUERY,
                    CarePermission.CHAT_HISTORY_MANAGE,
                    CarePermission.ALERT_ACKNOWLEDGE,
                    CarePermission.ALERT_RESOLVE,
                    CarePermission.NOTIFICATION_READ,
                    CarePermission.SELECTION_RESPOND,
                    CarePermission.MEDICAL_HISTORY_VIEW,
                    CarePermission.MEDICAL_DIAGNOSIS_WRITE,
                    CarePermission.MEDICAL_COORDINATION_WRITE,
                    CarePermission.NURSING_OBSERVATION_WRITE,
                    CarePermission.MEDICAL_AMENDMENT_REQUEST
            ),
            CareRole.PATIENT, EnumSet.of(
                    CarePermission.VIEW_OVERVIEW,
                    CarePermission.ASSESSMENT_CREATE,
                    CarePermission.CHAT_QUERY,
                    CarePermission.NOTIFICATION_READ,
                    CarePermission.PATIENT_SELECTION_CREATE,
                    CarePermission.MEDICAL_HISTORY_VIEW,
                    CarePermission.MEDICAL_AMENDMENT_REQUEST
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
        for (CareRole r : List.of(CareRole.ADMIN, CareRole.DOCTOR, CareRole.PATIENT)) {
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
            case DOCTOR -> "Doctor / Physician";
            case PATIENT -> "Patient Portal";
        };
    }
}
