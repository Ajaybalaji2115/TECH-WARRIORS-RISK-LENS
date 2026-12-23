package com.risklens.service;

import com.risklens.model.*;
import com.risklens.repository.*;
import com.risklens.security.CareRbacPolicy.CareRole;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

@Service
public class PatientSelectionService {

    private final CareUserRepository userRepository;
    private final PatientAssessmentRepository assessmentRepository;
    private final PatientSelectionRequestRepository selectionRepository;
    private final CareTeamAssignmentRepository assignmentRepository;
    private final AppNotificationRepository notificationRepository;
    private final AssignmentHistoryRepository historyRepository;
    private final NotificationDispatcherService dispatcher;
    private final AlertsCareTeamService alertsCareTeamService;

    public PatientSelectionService(
            CareUserRepository userRepository,
            PatientAssessmentRepository assessmentRepository,
            PatientSelectionRequestRepository selectionRepository,
            CareTeamAssignmentRepository assignmentRepository,
            AppNotificationRepository notificationRepository,
            AssignmentHistoryRepository historyRepository,
            NotificationDispatcherService dispatcher,
            AlertsCareTeamService alertsCareTeamService
    ) {
        this.userRepository = userRepository;
        this.assessmentRepository = assessmentRepository;
        this.selectionRepository = selectionRepository;
        this.assignmentRepository = assignmentRepository;
        this.notificationRepository = notificationRepository;
        this.historyRepository = historyRepository;
        this.dispatcher = dispatcher;
        this.alertsCareTeamService = alertsCareTeamService;
    }

    public static final int MAX_PATIENTS_PER_DOCTOR = 15;

    private Set<String> getAssignedPatientCodesForDoctor(CareUser doctor) {
        if (doctor == null) return Collections.emptySet();
        Set<String> codes = new HashSet<>();
        for (CareTeamAssignment a : assignmentRepository.findAllByOrderByUpdatedAtDesc()) {
            if (a.getPatientCode() == null || a.getPatientCode().isBlank()) continue;
            boolean matchId = doctor.getId() != null && Objects.equals(doctor.getId(), a.getDoctorId());
            boolean matchName = doctor.getFullName() != null
                    && a.getDoctorName() != null
                    && doctor.getFullName().trim().equalsIgnoreCase(a.getDoctorName().trim());
            if (matchId || matchName) {
                codes.add(a.getPatientCode().trim().toUpperCase(Locale.ROOT));
            }
        }
        return codes;
    }

    private int countAssignedPatientsForDoctor(CareUser doctor) {
        return getAssignedPatientCodesForDoctor(doctor).size();
    }

    private int countEmergencyCasesForDoctor(CareUser doctor) {
        int count = 0;
        for (String code : getAssignedPatientCodesForDoctor(doctor)) {
            List<PatientAssessment> list = assessmentRepository.findByPatientCodeIgnoreCaseOrderByCreatedAtAsc(code);
            if (!list.isEmpty()) {
                Double score = list.get(list.size() - 1).getRiskScore();
                if (score != null && score > AlertsCareTeamService.EMERGENCY_RISK_THRESHOLD) {
                    count++;
                }
            }
        }
        return count;
    }

    private Map<String, Object> toDoctorDirectoryEntry(CareUser doctor) {
        int assignedCount = countAssignedPatientsForDoctor(doctor);
        int emergencyCount = countEmergencyCasesForDoctor(doctor);
        boolean active = "ACTIVE".equalsIgnoreCase(doctor.getStatus());
        String availStatus = doctor.getAvailabilityStatus() != null && !doctor.getAvailabilityStatus().isBlank()
                ? doctor.getAvailabilityStatus().trim().toUpperCase(Locale.ROOT)
                : "AVAILABLE";
        boolean markedAvailable = "AVAILABLE".equals(availStatus);
        boolean hasCapacity = assignedCount < MAX_PATIENTS_PER_DOCTOR;
        boolean available = active && markedAvailable && hasCapacity;

        String unavailableReason = null;
        if (!active) {
            unavailableReason = "Doctor account is inactive.";
        } else if (!markedAvailable) {
            unavailableReason = "Currently not available (" + availStatus.replace('_', ' ') + ").";
        } else if (!hasCapacity) {
            unavailableReason = "At full capacity (" + assignedCount + "/" + MAX_PATIENTS_PER_DOCTOR + " patients).";
        }

        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", doctor.getId());
        map.put("fullName", doctor.getFullName());
        map.put("role", doctor.getRole());
        map.put("specialty", doctor.getSpecialty());
        map.put("email", doctor.getEmail());
        map.put("experienceYears", doctor.getExperienceYears());
        map.put("availabilityStatus", availStatus);
        map.put("bio", doctor.getBio());
        map.put("phoneNumber", doctor.getPhoneNumber());
        map.put("assignedPatientsCount", assignedCount);
        map.put("emergencyCasesCount", emergencyCount);
        map.put("maxPatients", MAX_PATIENTS_PER_DOCTOR);
        map.put("remainingSlots", Math.max(0, MAX_PATIENTS_PER_DOCTOR - assignedCount));
        map.put("available", available);
        map.put("unavailableReason", unavailableReason);
        return map;
    }

    public Map<String, Object> listAuthorizedProfessionals() {
        alertsCareTeamService.seedDefaultStaffIfEmpty();
        List<Map<String, Object>> allDoctors = userRepository.findByRoleOrderByFullNameAsc("DOCTOR").stream()
                .map(this::toDoctorDirectoryEntry)
                .toList();
        List<Map<String, Object>> availableDoctors = allDoctors.stream()
                .filter(d -> Boolean.TRUE.equals(d.get("available")))
                .toList();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("nurseCareManagers", Collections.emptyList());
        out.put("doctors", availableDoctors);
        out.put("allDoctors", allDoctors);
        out.put("maxPatientsPerDoctor", MAX_PATIENTS_PER_DOCTOR);
        return out;
    }

    public Map<String, Object> submitSelectionRequests(
            String patientCodeRaw,
            String patientNameRaw,
            String patientEmailRaw,
            String patientPhoneRaw,
            Long nurseId,
            Long doctorId,
            String requestNote
    ) {
        if (doctorId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A Doctor must be selected.");
        }
        String patientCode = (patientCodeRaw != null && !patientCodeRaw.isBlank())
                ? patientCodeRaw.trim().toUpperCase()
                : "RL-1042";

        CareUser doctor = userRepository.findById(doctorId)
                .filter(u -> "DOCTOR".equalsIgnoreCase(u.getRole()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selected Doctor not found."));

        Map<String, Object> info = toDoctorDirectoryEntry(doctor);
        if (!Boolean.TRUE.equals(info.get("available"))) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    doctor.getFullName() + " is not available. " + String.valueOf(info.getOrDefault("unavailableReason", ""))
            );
        }

        List<String> activeStatuses = List.of("PENDING", "ACCEPTED");
        if (selectionRepository.findFirstByPatientCodeIgnoreCaseAndProfessionalIdAndStatusIn(
                patientCode, doctor.getId(), activeStatuses).isPresent()) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "An active assignment request already exists for " + doctor.getFullName() + "."
            );
        }

        List<PatientAssessment> assessments = assessmentRepository.findByPatientCodeIgnoreCaseOrderByCreatedAtAsc(patientCode);
        PatientAssessment latest = assessments.isEmpty() ? null : assessments.get(assessments.size() - 1);

        String patientName = (patientNameRaw != null && !patientNameRaw.isBlank())
                ? patientNameRaw.trim()
                : (latest != null ? latest.getPatientName() : "Patient " + patientCode);
        String patientEmail = (patientEmailRaw != null && !patientEmailRaw.isBlank())
                ? patientEmailRaw.trim()
                : userRepository.findByRoleOrderByFullNameAsc("PATIENT").stream()
                        .filter(p -> patientCode.equalsIgnoreCase(p.getPatientCode()))
                        .map(CareUser::getEmail)
                        .findFirst()
                        .orElse("patient@risklens.health");

        String patientPhone = (patientPhoneRaw != null && !patientPhoneRaw.isBlank())
                ? patientPhoneRaw.trim()
                : userRepository.findByRoleOrderByFullNameAsc("PATIENT").stream()
                        .filter(p -> patientCode.equalsIgnoreCase(p.getPatientCode()))
                        .map(CareUser::getPhoneNumber)
                        .filter(ph -> ph != null && !ph.isBlank())
                        .findFirst()
                        .orElse(null);

        if (patientPhone != null) {
            userRepository.findByRoleOrderByFullNameAsc("PATIENT").stream()
                    .filter(p -> patientCode.equalsIgnoreCase(p.getPatientCode()))
                    .findFirst()
                    .ifPresent(p -> {
                        if (!patientPhone.equals(p.getPhoneNumber())) {
                            p.setPhoneNumber(patientPhone);
                            userRepository.save(p);
                        }
                    });
        }

        String note = requestNote != null && !requestNote.isBlank()
                ? requestNote.trim()
                : "Patient requested primary care team onboarding.";

        PatientSelectionRequest doctorReq = createRequestEntity(
                patientCode, patientName, patientEmail, patientPhone, latest, doctor, note
        );
        doctorReq = selectionRepository.save(doctorReq);

        recordHistory(patientCode, patientName, "SELECTION_REQUESTED", patientName + " (PATIENT)",
                "Submitted assignment request to " + doctor.getFullName() + " (DOCTOR).");

        // Multi-channel notifications (In-App + Email + SMS) to Doctor
        notifyProfessionalNewRequest(doctor, doctorReq);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("doctorRequest", doctorReq);
        out.put("message", "Submitted assignment request to " + doctor.getFullName() + ".");
        return out;
    }

    public Map<String, Object> getScopedDashboardData(
            CareRole role,
            String userName,
            Long userId,
            String patientCodeHeader
    ) {
        alertsCareTeamService.seedDefaultStaffIfEmpty();
        List<PatientSelectionRequest> allRequests = selectionRepository.findAllByOrderByCreatedAtDesc();
        List<AppNotification> allNotifs = notificationRepository.findTop40ByOrderByCreatedAtDesc();

        if (role == CareRole.PATIENT) {
            String targetCode = resolvePatientCode(patientCodeHeader, userName);
            List<PatientSelectionRequest> mine = allRequests.stream()
                    .filter(r -> r.getPatientCode().equalsIgnoreCase(targetCode))
                    .toList();
            List<AppNotification> myNotifs = allNotifs.stream()
                    .filter(n -> "ALL".equalsIgnoreCase(n.getRecipientRole())
                            || "BROADCAST".equalsIgnoreCase(n.getRecipientRole())
                            || ("PATIENT".equalsIgnoreCase(n.getRecipientRole())
                                && (n.getPatientCode().equalsIgnoreCase(targetCode)
                                    || (userId != null && Objects.equals(n.getRecipientUserId(), userId))
                                    || (userName != null && n.getRecipientName().equalsIgnoreCase(userName.trim())))))
                    .toList();
            Optional<CareTeamAssignment> team = assignmentRepository.findByPatientCodeIgnoreCase(targetCode);

            Map<String, Object> out = new LinkedHashMap<>();
            out.put("patientCode", targetCode);
            out.put("requests", mine);
            out.put("selectedTeam", team.orElse(null));
            out.put("notifications", myNotifs);
            out.put("unreadCount", myNotifs.stream().filter(n -> !"READ".equalsIgnoreCase(n.getDeliveryStatus())).count());
            return out;
        }

        if (role == CareRole.DOCTOR) {
            CareUser staffUser = resolveStaffUser(userId, userName);
            List<PatientSelectionRequest> mine = allRequests.stream()
                    .filter(r -> (staffUser != null && Objects.equals(r.getProfessionalId(), staffUser.getId()))
                            || (userName != null && r.getProfessionalName().equalsIgnoreCase(userName.trim())))
                    .toList();
            List<PatientSelectionRequest> incomingPending = mine.stream()
                    .filter(r -> "PENDING".equalsIgnoreCase(r.getStatus()))
                    .toList();
            List<PatientSelectionRequest> assignedPatients = mine.stream()
                    .filter(r -> "ACCEPTED".equalsIgnoreCase(r.getStatus()))
                    .toList();
            List<AppNotification> myNotifs = allNotifs.stream()
                    .filter(n -> "ALL".equalsIgnoreCase(n.getRecipientRole())
                            || "BROADCAST".equalsIgnoreCase(n.getRecipientRole())
                            || (staffUser != null && Objects.equals(n.getRecipientUserId(), staffUser.getId()))
                            || (userName != null && n.getRecipientName().equalsIgnoreCase(userName.trim())))
                    .toList();

            Map<String, Object> out = new LinkedHashMap<>();
            out.put("incomingRequests", incomingPending);
            out.put("assignedPatients", assignedPatients);
            out.put("allMyRequests", mine);
            out.put("notifications", myNotifs);
            out.put("unreadCount", myNotifs.stream().filter(n -> !"READ".equalsIgnoreCase(n.getDeliveryStatus())).count());
            return out;
        }

        // ADMIN view: only notifications addressed to this Admin or common broadcasts
        CareUser adminUser = resolveStaffUser(userId, userName);
        List<AppNotification> adminNotifs = allNotifs.stream()
                .filter(n -> "ALL".equalsIgnoreCase(n.getRecipientRole())
                        || "BROADCAST".equalsIgnoreCase(n.getRecipientRole())
                        || (adminUser != null && Objects.equals(n.getRecipientUserId(), adminUser.getId()))
                        || ("ADMIN".equalsIgnoreCase(n.getRecipientRole())
                            && userName != null && n.getRecipientName().equalsIgnoreCase(userName.trim())))
                .toList();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("incomingRequests", allRequests.stream().filter(r -> "PENDING".equalsIgnoreCase(r.getStatus())).toList());
        out.put("assignedPatients", allRequests.stream().filter(r -> "ACCEPTED".equalsIgnoreCase(r.getStatus())).toList());
        out.put("allMyRequests", allRequests);
        out.put("notifications", adminNotifs);
        out.put("unreadCount", adminNotifs.stream().filter(n -> !"READ".equalsIgnoreCase(n.getDeliveryStatus())).count());
        return out;
    }

    public PatientSelectionRequest respondToRequest(
            Long requestId,
            String decisionRaw,
            String responseNote,
            CareRole actorRole,
            Long actorUserId,
            String actorName
    ) {
        PatientSelectionRequest req = selectionRepository.findById(requestId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Selection request not found."));

        if (actorRole != CareRole.ADMIN) {
            CareUser staffUser = resolveStaffUser(actorUserId, actorName);
            boolean ownsById = staffUser != null && Objects.equals(req.getProfessionalId(), staffUser.getId());
            boolean ownsByName = actorName != null && req.getProfessionalName().equalsIgnoreCase(actorName.trim());
            if (!ownsById && !ownsByName) {
                throw new ResponseStatusException(
                        HttpStatus.FORBIDDEN,
                        "RBAC Access Denied: You may only respond to patient requests assigned directly to you."
                );
            }
        }

        if (!"PENDING".equalsIgnoreCase(req.getStatus())) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "This request has already been " + req.getStatus() + "."
            );
        }

        String decision = decisionRaw != null ? decisionRaw.trim().toUpperCase() : "";
        if (!"ACCEPTED".equals(decision) && !"REJECTED".equals(decision)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Decision must be ACCEPTED or REJECTED.");
        }

        // Enforce 15-patient maximum before accepting (emergency cases > 95 bypass the regular cap)
        boolean isEmergencyCase = req.getPatientRiskScore() != null
                && req.getPatientRiskScore() > AlertsCareTeamService.EMERGENCY_RISK_THRESHOLD;
        if ("ACCEPTED".equals(decision) && "DOCTOR".equalsIgnoreCase(req.getProfessionalRole()) && !isEmergencyCase) {
            CareUser doc = userRepository.findById(req.getProfessionalId()).orElse(null);
            if (doc != null && countAssignedPatientsForDoctor(doc) >= MAX_PATIENTS_PER_DOCTOR) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT,
                        "Cannot accept patient: " + doc.getFullName() + " has already reached the maximum limit of "
                                + MAX_PATIENTS_PER_DOCTOR + " patients."
                );
            }
        }

        req.setStatus(decision);
        req.setResponseNote(responseNote != null && !responseNote.isBlank()
                ? responseNote.trim()
                : ("ACCEPTED".equals(decision) ? "Accepted into care panel." : "Unable to accept at this time."));
        req.setRespondedAt(Instant.now());
        PatientSelectionRequest saved = selectionRepository.save(req);

        // ONLY after ACCEPTED is the patient assigned to that doctor
        if ("ACCEPTED".equals(decision)) {
            CareTeamAssignment assignment = assignmentRepository.findByPatientCodeIgnoreCase(req.getPatientCode())
                    .orElseGet(CareTeamAssignment::new);
            assignment.setPatientCode(req.getPatientCode());
            assignment.setPatientName(req.getPatientName());
            if ("DOCTOR".equalsIgnoreCase(req.getProfessionalRole())) {
                assignment.setDoctorId(req.getProfessionalId());
                assignment.setDoctorName(req.getProfessionalName());
            } else if ("CARE_MANAGER".equalsIgnoreCase(req.getProfessionalRole())) {
                assignment.setCareManagerId(req.getProfessionalId());
                assignment.setCareManagerName(req.getProfessionalName());
            } else {
                assignment.setNurseId(req.getProfessionalId());
                assignment.setNurseName(req.getProfessionalName());
            }
            if (assignment.getDoctorName() == null) assignment.setDoctorName("Pending Doctor");
            if (assignment.getAssignedBy() == null) assignment.setAssignedBy("Patient Selection Portal");
            if (assignment.getNextAction() == null) assignment.setNextAction("Initial clinical review");
            assignmentRepository.save(assignment);
        }

        recordHistory(
                req.getPatientCode(),
                req.getPatientName(),
                "SELECTION_" + decision,
                req.getProfessionalName() + " (" + req.getProfessionalRole() + ")",
                req.getProfessionalName() + " " + decision.toLowerCase() + " patient care selection request."
        );

        // Notify Patient across In-App, Email, and SMS (PHI-free SMS)
        CareUser patientUser = userRepository.findByRoleOrderByFullNameAsc("PATIENT").stream()
                .filter(p -> req.getPatientCode().equalsIgnoreCase(p.getPatientCode()))
                .findFirst()
                .orElse(null);

        String statusVerb = "ACCEPTED".equals(decision) ? "accepted" : "declined";
        String targetPhone = (req.getPatientPhone() != null && !req.getPatientPhone().isBlank())
                ? req.getPatientPhone()
                : (patientUser != null ? patientUser.getPhoneNumber() : null);

        dispatcher.dispatchAllChannels(
                patientUser != null ? patientUser.getId() : null,
                req.getPatientName(),
                "PATIENT",
                req.getPatientEmail(),
                targetPhone,
                req.getPatientCode(),
                req.getPatientName(),
                req.getProfessionalName() + " (" + req.getProfessionalRole() + ") " + statusVerb + " your care request.",
                "RiskLens Care Team Update: Request " + decision,
                "Hello " + req.getPatientName() + ",\n\n"
                        + req.getProfessionalName() + " (" + req.getProfessionalRole() + ") has " + statusVerb
                        + " your care team selection request.\nNote: " + saved.getResponseNote(),
                "RiskLens Update: A healthcare professional responded to your care team request (" + decision + "). Check your RiskLens portal."
        );

        return saved;
    }

    private PatientSelectionRequest createRequestEntity(
            String patientCode,
            String patientName,
            String patientEmail,
            String patientPhone,
            PatientAssessment latest,
            CareUser professional,
            String note
    ) {
        PatientSelectionRequest r = new PatientSelectionRequest();
        r.setPatientCode(patientCode);
        r.setPatientName(patientName);
        r.setPatientEmail(patientEmail);
        r.setPatientPhone(patientPhone);
        if (latest != null) {
            r.setPatientAge(latest.getAge());
            r.setPatientGender(latest.getGender());
            r.setPatientRiskScore(latest.getRiskScore());
            r.setPatientRiskLevel(latest.getRiskLevel());
        }
        r.setProfessionalId(professional.getId());
        r.setProfessionalName(professional.getFullName());
        r.setProfessionalRole(professional.getRole());
        r.setProfessionalSpecialty(professional.getSpecialty());
        r.setRequestNote(note);
        r.setStatus("PENDING");
        return r;
    }

    private void notifyProfessionalNewRequest(CareUser pro, PatientSelectionRequest req) {
        StringBuilder details = new StringBuilder();
        details.append("Hello ").append(pro.getFullName()).append(",\n\n");
        details.append("A new patient has requested you as their Doctor on RiskLens:\n\n");
        details.append("Patient Details:\n");
        details.append("- Name: ").append(req.getPatientName()).append("\n");
        details.append("- Patient Code: ").append(req.getPatientCode()).append("\n");
        if (req.getPatientEmail() != null && !req.getPatientEmail().isBlank()) {
            details.append("- Email: ").append(req.getPatientEmail()).append("\n");
        }
        if (req.getPatientPhone() != null && !req.getPatientPhone().isBlank()) {
            details.append("- Phone: ").append(req.getPatientPhone()).append("\n");
        }
        if (req.getPatientAge() != null) {
            details.append("- Age: ").append(req.getPatientAge()).append("\n");
        }
        if (req.getPatientGender() != null && !req.getPatientGender().isBlank()) {
            details.append("- Gender: ").append(req.getPatientGender()).append("\n");
        }
        if (req.getPatientRiskScore() != null) {
            details.append("- Latest Risk Score: ")
                    .append(String.format("%.1f", req.getPatientRiskScore()))
                    .append(" (").append(req.getPatientRiskLevel() != null ? req.getPatientRiskLevel() : "N/A").append(")\n");
        }
        details.append("- Message: ").append(req.getRequestNote()).append("\n\n");
        details.append("Please sign in to your RiskLens Doctor dashboard to Accept or Reject this request.");

        String riskSummary = req.getPatientRiskScore() != null
                ? " | Risk " + String.format("%.1f", req.getPatientRiskScore()) + " (" + req.getPatientRiskLevel() + ")"
                : "";
        dispatcher.dispatchAllChannels(
                pro.getId(),
                pro.getFullName(),
                pro.getRole(),
                pro.getEmail(),
                pro.getPhoneNumber(),
                req.getPatientCode(),
                req.getPatientName(),
                "New patient request from " + req.getPatientName() + " (" + req.getPatientCode() + riskSummary + "). Open dashboard to Accept or Reject.",
                "RiskLens Patient Request: " + req.getPatientName() + " (" + req.getPatientCode() + ")",
                details.toString(),
                "RiskLens Alert: New patient request (" + req.getPatientCode() + ") waiting in your dashboard."
        );
    }

    private CareUser resolveStaffUser(Long userId, String userName) {
        if (userId != null && userId > 0) {
            Optional<CareUser> byId = userRepository.findById(userId);
            if (byId.isPresent()) return byId.get();
        }
        if (userName != null && !userName.isBlank()) {
            return userRepository.findAll().stream()
                    .filter(u -> u.getFullName().equalsIgnoreCase(userName.trim()))
                    .findFirst()
                    .orElse(null);
        }
        return null;
    }

    private String resolvePatientCode(String patientCodeHeader, String userName) {
        if (patientCodeHeader != null && !patientCodeHeader.isBlank()) {
            return patientCodeHeader.trim().toUpperCase();
        }
        if (userName != null && !userName.isBlank()) {
            Optional<String> fromUser = userRepository.findByRoleOrderByFullNameAsc("PATIENT").stream()
                    .filter(p -> p.getFullName().equalsIgnoreCase(userName.trim()) && p.getPatientCode() != null)
                    .map(CareUser::getPatientCode)
                    .findFirst();
            if (fromUser.isPresent()) return fromUser.get().toUpperCase();
        }
        return "RL-1042";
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
