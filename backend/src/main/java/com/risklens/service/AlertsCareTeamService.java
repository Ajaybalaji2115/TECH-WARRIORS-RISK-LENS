package com.risklens.service;

import com.risklens.dto.AlertStatusRequest;
import com.risklens.dto.AlertThresholdsRequest;
import com.risklens.dto.AssignCareTeamRequest;
import com.risklens.dto.CareTeamOverviewResponse;
import com.risklens.model.*;
import com.risklens.repository.*;
import com.risklens.security.CareRbacPolicy;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class AlertsCareTeamService {

    private final PatientAssessmentRepository assessmentRepository;
    private final PatientCareNoteRepository careNoteRepository;
    private final CareUserRepository userRepository;
    private final RiskAlertRepository alertRepository;
    private final CareTeamAssignmentRepository assignmentRepository;
    private final AppNotificationRepository notificationRepository;
    private final AssignmentHistoryRepository historyRepository;

    private volatile double highRiskThreshold;
    private volatile double escalationDeltaThreshold;
    private volatile int missedFollowupDays;

    public AlertsCareTeamService(
            PatientAssessmentRepository assessmentRepository,
            PatientCareNoteRepository careNoteRepository,
            CareUserRepository userRepository,
            RiskAlertRepository alertRepository,
            CareTeamAssignmentRepository assignmentRepository,
            AppNotificationRepository notificationRepository,
            AssignmentHistoryRepository historyRepository,
            @Value("${risklens.alerts.high-risk-threshold:65.0}") double highRiskThreshold,
            @Value("${risklens.alerts.escalation-delta-threshold:12.0}") double escalationDeltaThreshold,
            @Value("${risklens.alerts.missed-followup-days:90}") int missedFollowupDays
    ) {
        this.assessmentRepository = assessmentRepository;
        this.careNoteRepository = careNoteRepository;
        this.userRepository = userRepository;
        this.alertRepository = alertRepository;
        this.assignmentRepository = assignmentRepository;
        this.notificationRepository = notificationRepository;
        this.historyRepository = historyRepository;
        this.highRiskThreshold = highRiskThreshold;
        this.escalationDeltaThreshold = escalationDeltaThreshold;
        this.missedFollowupDays = missedFollowupDays;
    }

    @PostConstruct
    public void seedDefaultStaffIfEmpty() {
        if (userRepository.count() == 0) {
            List<CareUser> defaults = List.of(
                    createStaff("Admin Coordinator", "ADMIN", "Clinical Operations", "admin@risklens.health", 12, "AVAILABLE", "Coordinates hospital risk governance, RBAC permissions, and escalation thresholds.", null),
                    createStaff("Dr. Karthik S", "DOCTOR", "Cardiology", "karthik.s@risklens.health", 14, "AVAILABLE", "Senior cardiologist specializing in heart failure readmission prevention and polypharmacy review.", null),
                    createStaff("Dr. Ananya Rao", "DOCTOR", "Internal Medicine", "ananya.rao@risklens.health", 11, "AVAILABLE", "Internal medicine physician managing multi-morbid chronic care and complex discharges.", null),
                    createStaff("Nurse Divya R", "NURSE", "Chronic Care Monitoring", "divya.r@risklens.health", 9, "AVAILABLE", "Lead chronic care nurse coordinator focused on post-discharge vitals, adherence, and early triage.", null),
                    createStaff("Nurse Vikram N", "NURSE", "Outpatient Triage", "vikram.n@risklens.health", 7, "ON_ROUNDS", "Outpatient triage specialist handling high-risk follow-ups and rapid patient outreach.", null),
                    createStaff("Arun P", "CARE_MANAGER", "Care Coordination", "arun.p@risklens.health", 10, "AVAILABLE", "Care manager orchestrating multidisciplinary care plans, social support, and timely visits.", null),
                    createStaff("Sneha M", "CARE_MANAGER", "Discharge Follow-up", "sneha.m@risklens.health", 8, "AVAILABLE", "Transition-of-care coordinator ensuring seamless 7-day post-hospitalization follow-ups.", null),
                    createPatientUser("Aarav Sharma", "aarav.sharma@risklens.health", "RL-1042"),
                    createPatientUser("Meera Nair", "meera.nair@risklens.health", "RL-2088")
            );
            userRepository.saveAll(defaults);
            return;
        }

        // Backfill rich professional metadata on existing seeded users if missing
        List<CareUser> all = userRepository.findAll();
        boolean changed = false;
        for (CareUser u : all) {
            if (u.getExperienceYears() == null) {
                u.setExperienceYears("DOCTOR".equals(u.getRole()) ? 12 : ("NURSE".equals(u.getRole()) ? 8 : 9));
                changed = true;
            }
            if (u.getAvailabilityStatus() == null || u.getAvailabilityStatus().isBlank()) {
                u.setAvailabilityStatus("AVAILABLE");
                changed = true;
            }
            if (u.getBio() == null || u.getBio().isBlank()) {
                u.setBio("RiskLens clinical specialist in " + (u.getSpecialty() != null ? u.getSpecialty() : "Patient Care") + ".");
                changed = true;
            }
        }
        if (changed) {
            userRepository.saveAll(all);
        }

        if (userRepository.findByRoleOrderByFullNameAsc("ADMIN").isEmpty()) {
            userRepository.save(createStaff("Admin Coordinator", "ADMIN", "Clinical Operations", "admin@risklens.health", 12, "AVAILABLE", "Coordinates hospital risk governance and RBAC.", null));
        }
        if (userRepository.findByRoleOrderByFullNameAsc("PATIENT").isEmpty()) {
            userRepository.save(createPatientUser("Aarav Sharma", "aarav.sharma@risklens.health", "RL-1042"));
            userRepository.save(createPatientUser("Meera Nair", "meera.nair@risklens.health", "RL-2088"));
        }
    }

    private CareUser createStaff(String name, String role, String specialty, String email, int expYears, String availability, String bio, String patientCode) {
        CareUser u = new CareUser();
        u.setFullName(name);
        u.setRole(role);
        u.setSpecialty(specialty);
        u.setEmail(email);
        u.setExperienceYears(expYears);
        u.setAvailabilityStatus(availability);
        u.setBio(bio);
        u.setPatientCode(patientCode);
        return u;
    }

    private CareUser createPatientUser(String name, String email, String patientCode) {
        return createStaff(name, "PATIENT", "Patient Portal", email, 0, "AVAILABLE", "Registered RiskLens patient.", patientCode);
    }

    public CareTeamOverviewResponse getOverview() {
        seedDefaultStaffIfEmpty();
        evaluateAllPatientsInternal();

        List<RiskAlert> alerts = alertRepository.findAllByOrderByTriggeredAtDesc();
        List<CareTeamAssignment> assignments = assignmentRepository.findAllByOrderByUpdatedAtDesc();
        List<AppNotification> notifications = notificationRepository.findTop40ByOrderByCreatedAtDesc();
        List<AssignmentHistory> history = historyRepository.findTop50ByOrderByCreatedAtDesc();

        long highRiskAlerts = alerts.stream()
                .filter(a -> !"RESOLVED".equalsIgnoreCase(a.getStatus()))
                .filter(a -> "HIGH".equalsIgnoreCase(a.getSeverity()) || "HIGH_RISK".equalsIgnoreCase(a.getAlertType()))
                .count();
        long activeCarePlans = careNoteRepository.findAll().stream()
                .filter(n -> !"COMPLETED".equalsIgnoreCase(n.getStatus()))
                .count();
        long followUpsDue = careNoteRepository.findAll().stream()
                .filter(n -> !"COMPLETED".equalsIgnoreCase(n.getStatus()))
                .filter(n -> "FOLLOW_UP".equalsIgnoreCase(n.getNoteType()) || "CARE_PLAN".equalsIgnoreCase(n.getNoteType()))
                .count();
        long unreadNotifs = notificationRepository.countByDeliveryStatus("SENT");

        Map<String, Object> kpis = new LinkedHashMap<>();
        kpis.put("highRiskAlertsCount", highRiskAlerts);
        kpis.put("activeAlertsCount", alerts.stream().filter(a -> !"RESOLVED".equalsIgnoreCase(a.getStatus())).count());
        kpis.put("assignedPatientsCount", assignments.size());
        kpis.put("activeCarePlansCount", activeCarePlans);
        kpis.put("followUpsDueCount", followUpsDue);
        kpis.put("unreadNotificationsCount", unreadNotifs);

        Map<String, List<CareUser>> staff = new LinkedHashMap<>();
        staff.put("admins", userRepository.findByRoleOrderByFullNameAsc("ADMIN"));
        staff.put("doctors", userRepository.findByRoleOrderByFullNameAsc("DOCTOR"));
        staff.put("nurses", userRepository.findByRoleOrderByFullNameAsc("NURSE"));
        staff.put("careManagers", userRepository.findByRoleOrderByFullNameAsc("CARE_MANAGER"));

        Map<String, Object> thresholds = Map.of(
                "highRiskThreshold", highRiskThreshold,
                "escalationDeltaThreshold", escalationDeltaThreshold,
                "missedFollowupDays", missedFollowupDays
        );

        return new CareTeamOverviewResponse(kpis, alerts, staff, assignments, notifications, history, thresholds);
    }

    public CareTeamOverviewResponse updateThresholdsAndEvaluate(AlertThresholdsRequest req) {
        this.highRiskThreshold = req.highRiskThreshold();
        this.escalationDeltaThreshold = req.escalationDeltaThreshold();
        this.missedFollowupDays = req.missedFollowupDays();
        evaluateAllPatientsInternal();
        return getOverview();
    }

    public void evaluateAllPatientsInternal() {
        List<PatientAssessment> allAsc = assessmentRepository.findAllByOrderByCreatedAtAsc();
        Map<String, List<PatientAssessment>> byPatient = new LinkedHashMap<>();
        for (PatientAssessment item : allAsc) {
            String code = item.getPatientCode().trim().toUpperCase();
            byPatient.computeIfAbsent(code, k -> new ArrayList<>()).add(item);
        }

        for (Map.Entry<String, List<PatientAssessment>> entry : byPatient.entrySet()) {
            String code = entry.getKey();
            List<PatientAssessment> history = entry.getValue();
            PatientAssessment latest = history.get(history.size() - 1);
            PatientAssessment prev = history.size() >= 2 ? history.get(history.size() - 2) : null;

            // 1. High-risk threshold alert
            if (latest.getRiskScore() >= highRiskThreshold) {
                String reason = prev != null
                        ? String.format("High risk (%.1f >= %.0f) — moved from %.1f to %.1f",
                                latest.getRiskScore(), highRiskThreshold, prev.getRiskScore(), latest.getRiskScore())
                        : String.format("High risk score %.1f (>= %.0f threshold)", latest.getRiskScore(), highRiskThreshold);
                upsertAlert(code, latest.getPatientName(), latest.getId(), latest.getRiskScore(),
                        "HIGH_RISK", "HIGH", reason);
            }

            // 2. Risk escalation alert
            if (prev != null) {
                double delta = latest.getRiskScore() - prev.getRiskScore();
                double pct = prev.getRiskScore() > 0 ? (delta / prev.getRiskScore()) * 100.0 : 0.0;
                if (delta >= escalationDeltaThreshold || pct >= 25.0) {
                    String severity = delta >= 20.0 ? "HIGH" : "MODERATE";
                    String reason = String.format("Risk escalated by +%.1f pts (+%.0f%%)", delta, pct);
                    upsertAlert(code, latest.getPatientName(), latest.getId(), latest.getRiskScore(),
                            "RISK_ESCALATION", severity, reason);
                }
            }

            // 3. Missed follow-up reminder
            long daysElapsed = ChronoUnit.DAYS.between(latest.getCreatedAt(), Instant.now());
            int effectiveGap = (int) Math.max(latest.getDaysSinceLastVisit(), daysElapsed);
            if (effectiveGap >= missedFollowupDays) {
                String reason = String.format("Follow-up overdue (%d days >= %d days threshold)",
                        effectiveGap, missedFollowupDays);
                upsertAlert(code, latest.getPatientName(), latest.getId(), latest.getRiskScore(),
                        "MISSED_FOLLOWUP", "MODERATE", reason);
            }
        }
    }

    private void upsertAlert(
            String patientCode,
            String patientName,
            Long assessmentId,
            Double riskScore,
            String alertType,
            String severity,
            String reason
    ) {
        Optional<RiskAlert> existing = alertRepository
                .findFirstByPatientCodeIgnoreCaseAndAlertTypeAndStatusNotOrderByTriggeredAtDesc(
                        patientCode, alertType, "RESOLVED"
                );
        if (existing.isPresent()) {
            RiskAlert alert = existing.get();
            alert.setRiskScore(riskScore);
            alert.setSeverity(severity);
            alert.setReason(reason);
            alert.setAssessmentId(assessmentId);
            alertRepository.save(alert);
            return;
        }

        RiskAlert alert = new RiskAlert();
        alert.setPatientCode(patientCode);
        alert.setPatientName(patientName);
        alert.setAssessmentId(assessmentId);
        alert.setRiskScore(riskScore);
        alert.setAlertType(alertType);
        alert.setSeverity(severity);
        alert.setReason(reason);
        alert.setStatus("NEW");
        alertRepository.save(alert);

        recordHistory(patientCode, patientName, "ALERT_RAISED", "LightGBM Monitor", reason);
    }

    public CareTeamOverviewResponse assignCareTeam(AssignCareTeamRequest req) {
        CareUser doctor = userRepository.findById(req.doctorId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selected doctor not found"));
        CareUser nurse = req.nurseId() != null
                ? userRepository.findById(req.nurseId()).orElse(null)
                : null;
        CareUser careManager = req.careManagerId() != null
                ? userRepository.findById(req.careManagerId()).orElse(null)
                : null;

        String actor = req.assignedBy() != null && !req.assignedBy().isBlank()
                ? req.assignedBy().trim()
                : "Admin Coordinator";
        String actionText = req.nextAction() != null && !req.nextAction().isBlank()
                ? req.nextAction().trim()
                : "Clinician review & follow-up check";
        String dueDate = req.nextActionDate() != null && !req.nextActionDate().isBlank()
                ? req.nextActionDate().trim()
                : LocalDate.now().plusDays(7).toString();

        for (String rawCode : req.patientCodes()) {
            String code = rawCode.trim().toUpperCase();
            List<PatientAssessment> pRecords = assessmentRepository.findByPatientCodeIgnoreCaseOrderByCreatedAtAsc(code);
            if (pRecords.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient not found: " + code);
            }
            PatientAssessment latest = pRecords.get(pRecords.size() - 1);

            CareTeamAssignment assignment = assignmentRepository.findByPatientCodeIgnoreCase(code)
                    .orElseGet(CareTeamAssignment::new);
            assignment.setPatientCode(code);
            assignment.setPatientName(latest.getPatientName());
            assignment.setDoctorId(doctor.getId());
            assignment.setDoctorName(doctor.getFullName());
            assignment.setNurseId(nurse != null ? nurse.getId() : null);
            assignment.setNurseName(nurse != null ? nurse.getFullName() : null);
            assignment.setCareManagerId(careManager != null ? careManager.getId() : null);
            assignment.setCareManagerName(careManager != null ? careManager.getFullName() : null);
            assignment.setNextAction(actionText);
            assignment.setNextActionDate(dueDate);
            assignment.setStatus("ACTIVE");
            assignment.setAssignedBy(actor);
            assignmentRepository.save(assignment);

            // Transition open alerts for this patient to ASSIGNED
            List<RiskAlert> openAlerts = alertRepository.findByPatientCodeIgnoreCaseAndStatusNot(code, "RESOLVED");
            for (RiskAlert alert : openAlerts) {
                alert.setStatus("ASSIGNED");
                alertRepository.save(alert);
            }

            // Notify each assigned team member (In-app + simulated Email dispatch)
            List<CareUser> recipients = new ArrayList<>();
            recipients.add(doctor);
            if (nurse != null) recipients.add(nurse);
            if (careManager != null) recipients.add(careManager);

            for (CareUser member : recipients) {
                AppNotification notif = new AppNotification();
                notif.setRecipientUserId(member.getId());
                notif.setRecipientName(member.getFullName());
                notif.setRecipientRole(member.getRole());
                notif.setPatientCode(code);
                notif.setPatientName(latest.getPatientName());
                notif.setChannel("IN_APP_AND_EMAIL");
                notif.setMessage(String.format(
                        "Assigned %s (%s, Risk %.1f) for clinician review — %s (Due %s)",
                        latest.getPatientName(), code, latest.getRiskScore(), actionText, dueDate
                ));
                notif.setDeliveryStatus("SENT");
                notificationRepository.save(notif);
            }

            // Audit log entry
            StringBuilder teamSummary = new StringBuilder(doctor.getFullName());
            if (nurse != null) teamSummary.append(", ").append(nurse.getFullName());
            if (careManager != null) teamSummary.append(", ").append(careManager.getFullName());
            recordHistory(code, latest.getPatientName(), "TEAM_ASSIGNED", actor,
                    "Assigned to " + teamSummary + " — pending clinician review");

            // Optional care plan task (requires clinician review, never auto-approved intervention)
            if (req.createCarePlan()) {
                PatientCareNote note = new PatientCareNote();
                note.setPatientCode(code);
                note.setNoteType("CARE_PLAN");
                note.setTitle(actionText);
                note.setDetails("Care team (" + teamSummary + ") assigned for clinical review and prioritization.");
                note.setDueDate(dueDate);
                note.setStatus("OPEN");
                careNoteRepository.save(note);
                recordHistory(code, latest.getPatientName(), "CARE_PLAN_CREATED", actor,
                        "Follow-up task scheduled for " + dueDate + " (" + actionText + ")");
            }
        }

        return getOverview();
    }

    public RiskAlert updateAlertStatus(Long alertId, AlertStatusRequest req) {
        RiskAlert alert = alertRepository.findById(alertId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Alert not found"));
        String nextStatus = req.status().trim().toUpperCase();
        alert.setStatus(nextStatus);
        RiskAlert saved = alertRepository.save(alert);

        String actor = req.actorName() != null && !req.actorName().isBlank()
                ? req.actorName().trim()
                : "Care Team";
        recordHistory(alert.getPatientCode(), alert.getPatientName(), "STATUS_UPDATED", actor,
                "Alert (" + alert.getAlertType() + ") marked " + nextStatus);
        return saved;
    }

    public AppNotification markNotificationRead(Long id) {
        AppNotification notif = notificationRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Notification not found"));
        notif.setDeliveryStatus("READ");
        return notificationRepository.save(notif);
    }

    public void markAllNotificationsRead() {
        List<AppNotification> all = notificationRepository.findTop40ByOrderByCreatedAtDesc();
        for (AppNotification n : all) {
            n.setDeliveryStatus("READ");
        }
        notificationRepository.saveAll(all);
    }

    public Map<String, Object> getRbacInfo(String activeRole) {
        seedDefaultStaffIfEmpty();
        return CareRbacPolicy.buildRbacSnapshot(activeRole, userRepository.findAllByOrderByFullNameAsc());
    }

    public Map<String, Object> updateUserRole(Long userId, String rawRole, String actorName) {
        CareRbacPolicy.CareRole targetRole = CareRbacPolicy.CareRole.fromHeader(rawRole);
        CareUser user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        String oldRole = user.getRole();
        user.setRole(targetRole.name());
        userRepository.save(user);

        String actor = (actorName != null && !actorName.isBlank()) ? actorName.trim() : "Admin Coordinator";
        recordHistory(
                "RBAC",
                user.getFullName(),
                "ROLE_UPDATED",
                actor,
                "RBAC role changed from " + oldRole + " to " + targetRole.name()
        );
        return getRbacInfo("ADMIN");
    }

    private void recordHistory(String code, String name, String actionType, String actor, String summary) {
        AssignmentHistory h = new AssignmentHistory();
        h.setPatientCode(code);
        h.setPatientName(name);
        h.setActionType(actionType);
        h.setActorName(actor);
        h.setSummary(summary);
        historyRepository.save(h);
    }
}
