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

    public Map<String, Object> listAuthorizedProfessionals() {
        alertsCareTeamService.seedDefaultStaffIfEmpty();
        List<CareUser> nurses = new ArrayList<>();
        nurses.addAll(userRepository.findByRoleOrderByFullNameAsc("NURSE"));
        nurses.addAll(userRepository.findByRoleOrderByFullNameAsc("CARE_MANAGER"));
        List<CareUser> doctors = userRepository.findByRoleOrderByFullNameAsc("DOCTOR");

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("nurseCareManagers", nurses);
        out.put("doctors", doctors);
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
        if (nurseId == null || doctorId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Both a Nurse Care Manager and a Doctor must be selected.");
        }
        String patientCode = (patientCodeRaw != null && !patientCodeRaw.isBlank())
                ? patientCodeRaw.trim().toUpperCase()
                : "RL-1042";

        CareUser nurse = userRepository.findById(nurseId)
                .filter(u -> "NURSE".equalsIgnoreCase(u.getRole()) || "CARE_MANAGER".equalsIgnoreCase(u.getRole()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selected Nurse Care Manager not found."));

        CareUser doctor = userRepository.findById(doctorId)
                .filter(u -> "DOCTOR".equalsIgnoreCase(u.getRole()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selected Doctor not found."));

        List<String> activeStatuses = List.of("PENDING", "ACCEPTED");
        if (selectionRepository.findFirstByPatientCodeIgnoreCaseAndProfessionalIdAndStatusIn(
                patientCode, nurse.getId(), activeStatuses).isPresent()) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "An active assignment request already exists for " + nurse.getFullName() + "."
            );
        }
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

        PatientSelectionRequest nurseReq = createRequestEntity(
                patientCode, patientName, patientEmail, patientPhone, latest, nurse, note
        );
        PatientSelectionRequest doctorReq = createRequestEntity(
                patientCode, patientName, patientEmail, patientPhone, latest, doctor, note
        );

        nurseReq = selectionRepository.save(nurseReq);
        doctorReq = selectionRepository.save(doctorReq);

        recordHistory(patientCode, patientName, "SELECTION_REQUESTED", patientName + " (PATIENT)",
                "Submitted independent care team requests to " + nurse.getFullName() + " (" + nurse.getRole() + ") and " + doctor.getFullName() + " (DOCTOR).");

        // Multi-channel notifications (In-App + Email + SMS) to Nurse Care Manager & Doctor
        notifyProfessionalNewRequest(nurse, nurseReq);
        notifyProfessionalNewRequest(doctor, doctorReq);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("nurseRequest", nurseReq);
        out.put("doctorRequest", doctorReq);
        out.put("message", "Submitted independent assignment requests to " + nurse.getFullName() + " and " + doctor.getFullName() + ".");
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
                    .filter(n -> "PATIENT".equalsIgnoreCase(n.getRecipientRole())
                            && (n.getPatientCode().equalsIgnoreCase(targetCode)
                                || (userName != null && n.getRecipientName().equalsIgnoreCase(userName.trim()))))
                    .toList();
            Optional<CareTeamAssignment> team = assignmentRepository.findByPatientCodeIgnoreCase(targetCode);

            Map<String, Object> out = new LinkedHashMap<>();
            out.put("patientCode", targetCode);
            out.put("requests", mine);
            out.put("selectedTeam", team.orElse(null));
            out.put("notifications", myNotifs);
            out.put("unreadCount", myNotifs.stream().filter(n -> "SENT".equalsIgnoreCase(n.getDeliveryStatus())).count());
            return out;
        }

        if (role == CareRole.NURSE || role == CareRole.CARE_MANAGER || role == CareRole.DOCTOR) {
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
                    .filter(n -> (staffUser != null && Objects.equals(n.getRecipientUserId(), staffUser.getId()))
                            || (userName != null && n.getRecipientName().equalsIgnoreCase(userName.trim())))
                    .toList();

            Map<String, Object> out = new LinkedHashMap<>();
            out.put("incomingRequests", incomingPending);
            out.put("assignedPatients", assignedPatients);
            out.put("allMyRequests", mine);
            out.put("notifications", myNotifs);
            out.put("unreadCount", myNotifs.stream().filter(n -> "SENT".equalsIgnoreCase(n.getDeliveryStatus())).count());
            return out;
        }

        // ADMIN view
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("incomingRequests", allRequests.stream().filter(r -> "PENDING".equalsIgnoreCase(r.getStatus())).toList());
        out.put("assignedPatients", allRequests.stream().filter(r -> "ACCEPTED".equalsIgnoreCase(r.getStatus())).toList());
        out.put("allMyRequests", allRequests);
        out.put("notifications", allNotifs);
        out.put("unreadCount", allNotifs.stream().filter(n -> "SENT".equalsIgnoreCase(n.getDeliveryStatus())).count());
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

        req.setStatus(decision);
        req.setResponseNote(responseNote != null && !responseNote.isBlank()
                ? responseNote.trim()
                : ("ACCEPTED".equals(decision) ? "Accepted into care panel." : "Unable to accept at this time."));
        req.setRespondedAt(Instant.now());
        PatientSelectionRequest saved = selectionRepository.save(req);

        // If ACCEPTED, sync CareTeamAssignment for the patient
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
        dispatcher.dispatchAllChannels(
                pro.getId(),
                pro.getFullName(),
                pro.getRole(),
                pro.getEmail(),
                pro.getPhoneNumber(),
                req.getPatientCode(),
                req.getPatientName(),
                "New patient selection request from " + req.getPatientName() + " (" + req.getPatientCode() + ").",
                "RiskLens Assignment Request: " + req.getPatientName(),
                "Hello " + pro.getFullName() + ",\n\n"
                        + req.getPatientName() + " (" + req.getPatientCode() + ") has selected you for their care team.\n"
                        + "Message: " + req.getRequestNote() + "\nPlease sign in to Accept or Reject.",
                "RiskLens Alert: You have a new patient care assignment request waiting in your dashboard."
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
