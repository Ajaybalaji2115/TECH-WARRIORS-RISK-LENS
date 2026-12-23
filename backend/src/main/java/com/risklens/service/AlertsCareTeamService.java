package com.risklens.service;

import com.risklens.dto.AlertStatusRequest;
import com.risklens.dto.AlertThresholdsRequest;
import com.risklens.dto.AssignCareTeamRequest;
import com.risklens.dto.CareTeamOverviewResponse;
import com.risklens.model.*;
import com.risklens.repository.*;
import com.risklens.security.CareRbacPolicy;
import com.risklens.security.PasswordUtil;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Autowired;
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

    private NotificationDispatcherService notificationDispatcher;

    @Autowired(required = false)
    public void setNotificationDispatcher(NotificationDispatcherService notificationDispatcher) {
        this.notificationDispatcher = notificationDispatcher;
    }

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

    public static final String DEFAULT_DEV_PASSWORD = "RiskLens@2026";

    @PostConstruct
    public void seedDefaultStaffIfEmpty() {
        String defaultHash = PasswordUtil.hash(DEFAULT_DEV_PASSWORD);

        if (userRepository.count() == 0) {
            List<CareUser> defaults = List.of(
                    createStaff("Admin Coordinator", "ADMIN", "Clinical Operations", "admin@risklens.health", 12, "AVAILABLE", "Coordinates hospital risk governance, RBAC permissions, and escalation thresholds.", null, defaultHash),
                    createStaff("Dr. Karthik S", "DOCTOR", "Cardiology", "karthik.s@risklens.health", 14, "AVAILABLE", "Senior cardiologist specializing in heart failure readmission prevention and polypharmacy review.", null, defaultHash),
                    createStaff("Dr. Ananya Rao", "DOCTOR", "Internal Medicine", "ananya.rao@risklens.health", 11, "AVAILABLE", "Internal medicine physician managing multi-morbid chronic care and complex discharges.", null, defaultHash),
                    createPatientUser("Aarav Sharma", "aarav.sharma@risklens.health", "RL-1042", defaultHash),
                    createPatientUser("Meera Nair", "meera.nair@risklens.health", "RL-2088", defaultHash)
            );
            userRepository.saveAll(defaults);
            ensureDefaultAccount("ganeshsaravanan1905@gmail.com", "Ganesh Saravanan", "ADMIN", "Clinical Operations", 8, "Primary RiskLens system administrator.", null, defaultHash);
            ensureDefaultAccount("727723eucs059@skcet.ac.in", "Dr. Ganesh S", "DOCTOR", "Internal Medicine", 6, "Primary RiskLens physician.", null, defaultHash);
            ensureDefaultAccount("selvaraj06061974@gmail.com", "Selvaraj", "PATIENT", "Patient Portal", 0, "Registered RiskLens patient.", "RL-3001", defaultHash);
            String ajayHash = PasswordUtil.hash("Ajay1234$");
            ensureAccountWithPassword("ajaybalaji197@gmail.com", "Dr. Ajay Balaji", "DOCTOR", "General Medicine", 5, "RiskLens physician.", null, ajayHash);
            ensureAccountWithPassword("ajaybalaji2115@gmail.com", "Ajay Balaji", "ADMIN", "Clinical Operations", 5, "RiskLens system administrator.", null, ajayHash);
            return;
        }

        // Backfill metadata, passwordHash, status, and deactivate deprecated NURSE/CARE_MANAGER accounts
        List<CareUser> all = userRepository.findAll();
        boolean changed = false;
        for (CareUser u : all) {
            if (u.getExperienceYears() == null) {
                u.setExperienceYears("DOCTOR".equals(u.getRole()) ? 12 : 9);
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
            if (u.getStatus() == null || u.getStatus().isBlank()) {
                u.setStatus("ACTIVE");
                changed = true;
            }
            if (u.getAuthProvider() == null || u.getAuthProvider().isBlank()) {
                u.setAuthProvider("LOCAL");
                changed = true;
            }
            if ((u.getPasswordHash() == null || u.getPasswordHash().isBlank()) && !"GOOGLE".equalsIgnoreCase(u.getAuthProvider())) {
                u.setPasswordHash(defaultHash);
                changed = true;
            }
            if ("NURSE".equalsIgnoreCase(u.getRole()) || "CARE_MANAGER".equalsIgnoreCase(u.getRole())) {
                if (!"DISABLED".equalsIgnoreCase(u.getStatus())) {
                    u.setStatus("DISABLED");
                    changed = true;
                }
            }
        }
        if (changed) {
            userRepository.saveAll(all);
        }

        if (userRepository.findByRoleOrderByFullNameAsc("ADMIN").stream().noneMatch(u -> "ACTIVE".equalsIgnoreCase(u.getStatus()))) {
            userRepository.save(createStaff("Admin Coordinator", "ADMIN", "Clinical Operations", "admin@risklens.health", 12, "AVAILABLE", "Coordinates hospital risk governance and RBAC.", null, defaultHash));
        }
        if (userRepository.findByRoleOrderByFullNameAsc("PATIENT").isEmpty()) {
            userRepository.save(createPatientUser("Aarav Sharma", "aarav.sharma@risklens.health", "RL-1042", defaultHash));
            userRepository.save(createPatientUser("Meera Nair", "meera.nair@risklens.health", "RL-2088", defaultHash));
        }

        ensureDefaultAccount("ganeshsaravanan1905@gmail.com", "Ganesh Saravanan", "ADMIN", "Clinical Operations", 8, "Primary RiskLens system administrator.", null, defaultHash);
        ensureDefaultAccount("727723eucs059@skcet.ac.in", "Dr. Ganesh S", "DOCTOR", "Internal Medicine", 6, "Primary RiskLens physician.", null, defaultHash);
        ensureDefaultAccount("selvaraj06061974@gmail.com", "Selvaraj", "PATIENT", "Patient Portal", 0, "Registered RiskLens patient.", "RL-3001", defaultHash);
        String ajayHash = PasswordUtil.hash("Ajay1234$");
        ensureAccountWithPassword("ajaybalaji197@gmail.com", "Dr. Ajay Balaji", "DOCTOR", "General Medicine", 5, "RiskLens physician.", null, ajayHash);
        ensureAccountWithPassword("ajaybalaji2115@gmail.com", "Ajay Balaji", "ADMIN", "Clinical Operations", 5, "RiskLens system administrator.", null, ajayHash);
    }

    private void ensureAccountWithPassword(
            String email,
            String fullName,
            String role,
            String specialty,
            int expYears,
            String bio,
            String patientCode,
            String passwordHash
    ) {
        CareUser existing = userRepository.findByEmailIgnoreCase(email).orElse(null);
        if (existing == null) {
            userRepository.save(createStaff(fullName, role, specialty, email.toLowerCase(Locale.ROOT), expYears, "AVAILABLE", bio, patientCode, passwordHash));
            return;
        }
        existing.setRole(role);
        existing.setStatus("ACTIVE");
        existing.setAuthProvider("LOCAL");
        existing.setPasswordHash(passwordHash);
        userRepository.save(existing);
    }

    private void ensureDefaultAccount(
            String email,
            String fullName,
            String role,
            String specialty,
            int expYears,
            String bio,
            String patientCode,
            String defaultHash
    ) {
        CareUser existing = userRepository.findByEmailIgnoreCase(email).orElse(null);
        if (existing == null) {
            userRepository.save(createStaff(fullName, role, specialty, email.toLowerCase(Locale.ROOT), expYears, "AVAILABLE", bio, patientCode, defaultHash));
            return;
        }
        boolean dirty = false;
        if (!role.equalsIgnoreCase(existing.getRole())) {
            existing.setRole(role);
            dirty = true;
        }
        if (!"ACTIVE".equalsIgnoreCase(existing.getStatus())) {
            existing.setStatus("ACTIVE");
            dirty = true;
        }
        if (existing.getPasswordHash() == null || existing.getPasswordHash().isBlank()) {
            existing.setPasswordHash(defaultHash);
            dirty = true;
        }
        if ("PATIENT".equalsIgnoreCase(role) && (existing.getPatientCode() == null || existing.getPatientCode().isBlank())) {
            existing.setPatientCode(patientCode);
            dirty = true;
        }
        if (dirty) {
            userRepository.save(existing);
        }
    }

    private CareUser createStaff(String name, String role, String specialty, String email, int expYears, String availability, String bio, String patientCode, String passwordHash) {
        CareUser u = new CareUser();
        u.setFullName(name);
        u.setRole(role);
        u.setSpecialty(specialty);
        u.setEmail(email);
        u.setPasswordHash(passwordHash);
        u.setStatus("ACTIVE");
        u.setAuthProvider("LOCAL");
        u.setCreatedBy("SYSTEM_SEED");
        u.setExperienceYears(expYears);
        u.setAvailabilityStatus(availability);
        u.setBio(bio);
        u.setPatientCode(patientCode);
        return u;
    }

    private CareUser createPatientUser(String name, String email, String patientCode, String passwordHash) {
        return createStaff(name, "PATIENT", "Patient Portal", email, 0, "AVAILABLE", "Registered RiskLens patient.", patientCode, passwordHash);
    }

    public CareTeamOverviewResponse getOverview() {
        return getOverview(null);
    }

    public CareTeamOverviewResponse getOverview(CareUser actor) {
        seedDefaultStaffIfEmpty();
        evaluateAllPatientsInternal();

        List<RiskAlert> alerts = alertRepository.findAllByOrderByTriggeredAtDesc();
        List<CareTeamAssignment> assignments = assignmentRepository.findAllByOrderByUpdatedAtDesc();
        List<AppNotification> allNotifications = notificationRepository.findTop40ByOrderByCreatedAtDesc();
        List<AppNotification> notifications = actor == null
                ? Collections.emptyList()
                : allNotifications.stream()
                        .filter(n -> isNotificationVisibleToUser(n, actor))
                        .toList();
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
        long unreadNotifs = notifications.stream()
                .filter(n -> !"READ".equalsIgnoreCase(n.getDeliveryStatus()))
                .count();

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
        staff.put("nurses", Collections.emptyList());
        staff.put("careManagers", Collections.emptyList());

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

    public static final double EMERGENCY_RISK_THRESHOLD = 95.0;

    public void evaluateAllPatientsInternal() {
        List<PatientAssessment> allAsc = assessmentRepository.findAllByOrderByCreatedAtAsc();
        Map<String, List<PatientAssessment>> byPatient = new LinkedHashMap<>();
        for (PatientAssessment item : allAsc) {
            String code = item.getPatientCode().trim().toUpperCase();
            byPatient.computeIfAbsent(code, k -> new ArrayList<>()).add(item);
        }

        Map<String, Double> latestRiskByPatient = new HashMap<>();
        for (Map.Entry<String, List<PatientAssessment>> entry : byPatient.entrySet()) {
            List<PatientAssessment> history = entry.getValue();
            PatientAssessment latest = history.get(history.size() - 1);
            if (latest.getRiskScore() != null) {
                latestRiskByPatient.put(entry.getKey(), latest.getRiskScore());
            }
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

            // 1b. Emergency case (> 95) auto-assignment to doctor with 0 or minimum emergency cases
            if (latest.getRiskScore() != null && latest.getRiskScore() > EMERGENCY_RISK_THRESHOLD) {
                autoAssignEmergencyPatientIfNeeded(code, latest, latestRiskByPatient);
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

    private void autoAssignEmergencyPatientIfNeeded(
            String patientCode,
            PatientAssessment latest,
            Map<String, Double> latestRiskByPatient
    ) {
        CareTeamAssignment existing = assignmentRepository.findByPatientCodeIgnoreCase(patientCode).orElse(null);
        boolean alreadyHasDoctor = existing != null
                && existing.getDoctorId() != null
                && existing.getDoctorName() != null
                && !existing.getDoctorName().isBlank()
                && !"Pending Doctor".equalsIgnoreCase(existing.getDoctorName().trim());
        if (alreadyHasDoctor) {
            return;
        }

        List<CareUser> allDoctors = userRepository.findByRoleOrderByFullNameAsc("DOCTOR");
        if (allDoctors.isEmpty()) {
            return;
        }

        List<CareUser> activeDoctors = allDoctors.stream()
                .filter(d -> "ACTIVE".equalsIgnoreCase(d.getStatus()))
                .toList();
        if (activeDoctors.isEmpty()) {
            return;
        }

        List<CareUser> availableDoctors = activeDoctors.stream()
                .filter(d -> d.getAvailabilityStatus() == null || d.getAvailabilityStatus().isBlank()
                        || "AVAILABLE".equalsIgnoreCase(d.getAvailabilityStatus().trim()))
                .toList();
        List<CareUser> candidates = availableDoctors.isEmpty() ? activeDoctors : availableDoctors;

        List<CareTeamAssignment> allAssignments = assignmentRepository.findAllByOrderByUpdatedAtDesc();
        CareUser chosenDoctor = pickDoctorWithMinimumEmergencyCases(candidates, allAssignments, latestRiskByPatient);
        if (chosenDoctor == null) {
            return;
        }

        CareTeamAssignment assignment = existing != null ? existing : new CareTeamAssignment();
        assignment.setPatientCode(patientCode);
        assignment.setPatientName(latest.getPatientName());
        assignment.setDoctorId(chosenDoctor.getId());
        assignment.setDoctorName(chosenDoctor.getFullName());
        assignment.setNextAction("URGENT: Emergency clinical review (Risk > 95)");
        assignment.setNextActionDate(LocalDate.now().toString());
        assignment.setStatus("ACTIVE");
        assignment.setAssignedBy("Emergency Auto-Triage (Risk > 95)");
        assignmentRepository.save(assignment);

        String reason = String.format(
                "Emergency case (risk %.1f > %.0f) auto-assigned to %s (minimum emergency caseload).",
                latest.getRiskScore(), EMERGENCY_RISK_THRESHOLD, chosenDoctor.getFullName()
        );
        upsertAlert(patientCode, latest.getPatientName(), latest.getId(), latest.getRiskScore(),
                "EMERGENCY_TRIAGE", "CRITICAL", reason);
        recordHistory(patientCode, latest.getPatientName(), "EMERGENCY_AUTO_ASSIGNED",
                "Emergency Triage System", reason);

        if (notificationDispatcher != null) {
            notificationDispatcher.dispatchAllChannels(
                    chosenDoctor.getId(),
                    chosenDoctor.getFullName(),
                    chosenDoctor.getRole(),
                    chosenDoctor.getEmail(),
                    chosenDoctor.getPhoneNumber(),
                    patientCode,
                    latest.getPatientName(),
                    reason,
                    "URGENT RiskLens Emergency Assignment: " + latest.getPatientName() + " (" + patientCode + ")",
                    "Hello " + chosenDoctor.getFullName() + ",\n\n"
                            + "An emergency patient (" + latest.getPatientName() + ", " + patientCode
                            + ") with Risk Score " + String.format("%.1f", latest.getRiskScore())
                            + " (> 95) has been automatically assigned to you as you have the fewest emergency cases.\n\n"
                            + "Please review immediately in RiskLens.",
                    "URGENT RiskLens Emergency: " + patientCode + " (Risk " + String.format("%.1f", latest.getRiskScore()) + ") assigned to you."
            );
        }
    }

    private CareUser pickDoctorWithMinimumEmergencyCases(
            List<CareUser> candidates,
            List<CareTeamAssignment> allAssignments,
            Map<String, Double> latestRiskByPatient
    ) {
        CareUser best = null;
        int minEmergency = Integer.MAX_VALUE;
        int minTotal = Integer.MAX_VALUE;

        for (CareUser doc : candidates) {
            Set<String> assignedCodes = new HashSet<>();
            for (CareTeamAssignment a : allAssignments) {
                if (a.getPatientCode() == null || a.getPatientCode().isBlank()) continue;
                boolean matchId = doc.getId() != null && Objects.equals(doc.getId(), a.getDoctorId());
                boolean matchName = doc.getFullName() != null
                        && a.getDoctorName() != null
                        && doc.getFullName().trim().equalsIgnoreCase(a.getDoctorName().trim());
                if (matchId || matchName) {
                    assignedCodes.add(a.getPatientCode().trim().toUpperCase(Locale.ROOT));
                }
            }

            int emergencyCount = 0;
            for (String code : assignedCodes) {
                Double score = latestRiskByPatient.get(code);
                if (score != null && score > EMERGENCY_RISK_THRESHOLD) {
                    emergencyCount++;
                }
            }
            int totalCount = assignedCodes.size();

            if (emergencyCount < minEmergency
                    || (emergencyCount == minEmergency && totalCount < minTotal)) {
                minEmergency = emergencyCount;
                minTotal = totalCount;
                best = doc;
            }
        }
        return best;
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

    public List<Map<String, Object>> listActiveNotificationRecipients() {
        return userRepository.findAllByOrderByFullNameAsc().stream()
                .filter(u -> "ACTIVE".equalsIgnoreCase(u.getStatus()))
                .map(u -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", u.getId());
                    m.put("fullName", u.getFullName());
                    m.put("email", u.getEmail());
                    m.put("role", u.getRole());
                    m.put("specialty", u.getSpecialty());
                    m.put("patientCode", u.getPatientCode());
                    return m;
                })
                .toList();
    }

    public AppNotification sendCustomNotification(CareUser sender, Map<String, Object> body) {
        String message = body != null && body.get("message") != null ? String.valueOf(body.get("message")).trim() : "";
        if (message.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Notification message is required.");
        }
        String targetMode = body.get("target") != null ? String.valueOf(body.get("target")).trim().toUpperCase(Locale.ROOT) : "USER";
        String senderLabel = sender != null ? (sender.getFullName() + " (" + sender.getRole() + "): ") : "";

        AppNotification n = new AppNotification();
        n.setChannel("IN_APP");
        n.setDeliveryStatus("SENT");
        n.setMessage(senderLabel + message);
        n.setPatientCode(body.get("patientCode") != null ? String.valueOf(body.get("patientCode")).trim() : "COMMON");
        n.setPatientName(body.get("patientName") != null ? String.valueOf(body.get("patientName")).trim() : "Announcement");

        if ("ALL".equals(targetMode) || "BROADCAST".equals(targetMode)) {
            n.setRecipientUserId(null);
            n.setRecipientName("All Users");
            n.setRecipientRole("ALL");
            AppNotification saved = notificationRepository.save(n);
            if (notificationDispatcher != null) {
                for (CareUser u : userRepository.findAllByOrderByFullNameAsc()) {
                    if (!"ACTIVE".equalsIgnoreCase(u.getStatus())) continue;
                    if (sender != null && Objects.equals(sender.getId(), u.getId())) continue;
                    if (u.getEmail() == null || u.getEmail().isBlank() || u.getEmail().endsWith("@risklens.health")) continue;
                    notificationDispatcher.sendEmailWithRetry(
                            u.getId(),
                            u.getFullName(),
                            u.getRole(),
                            u.getEmail(),
                            "COMMON",
                            "Announcement",
                            "RiskLens Announcement from " + (sender != null ? sender.getFullName() : "RiskLens"),
                            "Hello " + u.getFullName() + ",\n\n" + senderLabel + message + "\n\nSign in to RiskLens: http://localhost:5173"
                    );
                }
            }
            return saved;
        }

        Object rawId = body.get("recipientUserId");
        String recipientEmail = body.get("recipientEmail") != null ? String.valueOf(body.get("recipientEmail")).trim() : "";
        CareUser recipient = null;
        if (rawId != null && !String.valueOf(rawId).isBlank()) {
            try {
                recipient = userRepository.findById(Long.parseLong(String.valueOf(rawId))).orElse(null);
            } catch (NumberFormatException ignored) {
                recipient = null;
            }
        }
        if (recipient == null && !recipientEmail.isBlank()) {
            recipient = userRepository.findByEmailIgnoreCase(recipientEmail).orElse(null);
        }
        if (recipient == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Recipient user not found.");
        }
        n.setRecipientUserId(recipient.getId());
        n.setRecipientName(recipient.getFullName());
        n.setRecipientRole(recipient.getRole());
        n.setRecipientEmail(recipient.getEmail());
        if (recipient.getPatientCode() != null && !recipient.getPatientCode().isBlank()) {
            n.setPatientCode(recipient.getPatientCode());
            n.setPatientName(recipient.getFullName());
        }
        AppNotification saved = notificationRepository.save(n);
        if (notificationDispatcher != null && recipient.getEmail() != null && !recipient.getEmail().isBlank()
                && !recipient.getEmail().endsWith("@risklens.health")) {
            notificationDispatcher.sendEmailWithRetry(
                    recipient.getId(),
                    recipient.getFullName(),
                    recipient.getRole(),
                    recipient.getEmail(),
                    n.getPatientCode(),
                    n.getPatientName(),
                    "RiskLens Notification from " + (sender != null ? sender.getFullName() : "RiskLens"),
                    "Hello " + recipient.getFullName() + ",\n\n" + senderLabel + message + "\n\nSign in to RiskLens: http://localhost:5173"
            );
        }
        return saved;
    }

    public boolean isNotificationVisibleToUser(AppNotification n, CareUser actor) {
        if (n == null || actor == null) return false;
        String rRole = n.getRecipientRole() != null ? n.getRecipientRole().trim().toUpperCase(Locale.ROOT) : "";
        // Common broadcast notification sent to all users
        if ("ALL".equals(rRole) || "BROADCAST".equals(rRole)) {
            return true;
        }
        // Directly targeted by user ID
        if (n.getRecipientUserId() != null && actor.getId() != null && Objects.equals(n.getRecipientUserId(), actor.getId())) {
            return true;
        }
        // Directly targeted by email
        if (n.getRecipientEmail() != null && !n.getRecipientEmail().isBlank()
                && actor.getEmail() != null && n.getRecipientEmail().trim().equalsIgnoreCase(actor.getEmail().trim())) {
            return true;
        }
        // Directly targeted by exact name + matching role
        if (n.getRecipientName() != null && !n.getRecipientName().isBlank()
                && actor.getFullName() != null
                && n.getRecipientName().trim().equalsIgnoreCase(actor.getFullName().trim())
                && actor.getRole() != null
                && rRole.equalsIgnoreCase(actor.getRole().trim())) {
            return true;
        }
        // Patient-scoped notification targeting their patientCode
        if ("PATIENT".equalsIgnoreCase(actor.getRole())
                && "PATIENT".equals(rRole)
                && actor.getPatientCode() != null && !actor.getPatientCode().isBlank()
                && n.getPatientCode() != null && n.getPatientCode().trim().equalsIgnoreCase(actor.getPatientCode().trim())) {
            return true;
        }
        return false;
    }

    public AppNotification markNotificationRead(Long id, CareUser actor) {
        AppNotification notif = notificationRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Notification not found"));
        if (actor != null && !isNotificationVisibleToUser(notif, actor)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You cannot modify another user's notification.");
        }
        notif.setDeliveryStatus("READ");
        return notificationRepository.save(notif);
    }

    public void markAllNotificationsRead(CareUser actor) {
        if (actor == null) return;
        List<AppNotification> mine = notificationRepository.findTop40ByOrderByCreatedAtDesc().stream()
                .filter(n -> isNotificationVisibleToUser(n, actor))
                .filter(n -> !"READ".equalsIgnoreCase(n.getDeliveryStatus()))
                .toList();
        for (AppNotification n : mine) {
            n.setDeliveryStatus("READ");
        }
        if (!mine.isEmpty()) {
            notificationRepository.saveAll(mine);
        }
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
