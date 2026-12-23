package com.risklens.controller;

import com.risklens.dto.AssessmentRequest;
import com.risklens.dto.AssessmentResponse;
import com.risklens.dto.CareNoteRequest;
import com.risklens.dto.DashboardStatsResponse;
import com.risklens.dto.PatientDocumentRequest;
import com.risklens.dto.PatientPriorityItemDto;
import com.risklens.dto.PatientProfileResponse;
import com.risklens.dto.RecommendationReviewRequest;
import com.risklens.dto.RisingRiskAlertDto;
import com.risklens.dto.RiskTrendResponse;
import com.risklens.dto.ScenarioRequest;
import com.risklens.dto.ScenarioSimulationResponse;
import com.risklens.model.CareTeamAssignment;
import com.risklens.model.CareUser;
import com.risklens.repository.CareTeamAssignmentRepository;
import com.risklens.security.AuthInterceptor;
import com.risklens.security.CareRbacPolicy;
import com.risklens.security.CareRbacPolicy.CarePermission;
import com.risklens.service.RiskAssessmentService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

@RestController
@RequestMapping("/api")
public class RiskAssessmentController {

    private final RiskAssessmentService service;
    private CareTeamAssignmentRepository assignmentRepository;

    public RiskAssessmentController(RiskAssessmentService service) {
        this.service = service;
    }

    @Autowired(required = false)
    public void setAssignmentRepository(CareTeamAssignmentRepository assignmentRepository) {
        this.assignmentRepository = assignmentRepository;
    }

    private Set<String> resolveAllowedPatientCodes(HttpServletRequest request) {
        if (request == null) return null;
        Object attr = request.getAttribute(AuthInterceptor.ATTR_USER);
        if (!(attr instanceof CareUser actor) || actor.getRole() == null) {
            return null;
        }
        String role = actor.getRole().trim().toUpperCase(Locale.ROOT);
        if ("ADMIN".equals(role)) {
            return null;
        }
        if ("PATIENT".equals(role)) {
            if (actor.getPatientCode() == null || actor.getPatientCode().isBlank()) {
                return Collections.emptySet();
            }
            return Set.of(actor.getPatientCode().trim().toUpperCase(Locale.ROOT));
        }
        if ("DOCTOR".equals(role)) {
            if (assignmentRepository == null) return Collections.emptySet();
            Set<String> codes = new HashSet<>();
            for (CareTeamAssignment a : assignmentRepository.findAllByOrderByUpdatedAtDesc()) {
                if (a.getPatientCode() == null || a.getPatientCode().isBlank()) continue;
                boolean matchId = actor.getId() != null && Objects.equals(actor.getId(), a.getDoctorId());
                boolean matchName = actor.getFullName() != null
                        && a.getDoctorName() != null
                        && actor.getFullName().trim().equalsIgnoreCase(a.getDoctorName().trim());
                if (matchId || matchName) {
                    codes.add(a.getPatientCode().trim().toUpperCase(Locale.ROOT));
                }
            }
            return codes;
        }
        return Collections.emptySet();
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of("status", "ok", "service", "risklens-backend");
    }

    @PostMapping("/assessments/predict")
    @ResponseStatus(HttpStatus.CREATED)
    public AssessmentResponse predictAndSave(
            @Valid @RequestBody AssessmentRequest request,
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            HttpServletRequest httpRequest
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.ASSESSMENT_CREATE);
        AssessmentRequest effective = request;
        Object attr = httpRequest != null ? httpRequest.getAttribute(AuthInterceptor.ATTR_USER) : null;
        if (attr instanceof CareUser actor && "PATIENT".equalsIgnoreCase(actor.getRole())) {
            effective = new AssessmentRequest(
                    actor.getFullName(),
                    actor.getPatientCode(),
                    request.age(),
                    request.gender(),
                    request.previousVisits(),
                    request.previousInpatients(),
                    request.conditionCount(),
                    request.medicationCount(),
                    request.daysSinceLastVisit(),
                    request.assessedAt()
            );
        }
        return service.calculateAndSave(effective);
    }

    @PostMapping("/assessments/ai-extract")
    public Map<String, Object> extractClinicalNote(
            @RequestBody Map<String, String> body,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.ASSESSMENT_CREATE);
        return service.extractClinicalNote(body != null ? body.get("noteText") : null);
    }

    @GetMapping("/assessments")
    public List<AssessmentResponse> listAssessments(
            @RequestParam(required = false) String q,
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            HttpServletRequest httpRequest
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        List<AssessmentResponse> all = service.listAssessments(q);
        Set<String> allowed = resolveAllowedPatientCodes(httpRequest);
        if (allowed == null) {
            return all;
        }
        if (allowed.isEmpty()) {
            return Collections.emptyList();
        }
        return all.stream()
                .filter(a -> a.patientCode() != null && allowed.contains(a.patientCode().trim().toUpperCase(Locale.ROOT)))
                .toList();
    }

    @GetMapping("/assessments/{id}")
    public AssessmentResponse getAssessment(
            @PathVariable Long id,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        return service.getAssessment(id);
    }

    @DeleteMapping("/assessments/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteAssessment(
            @PathVariable Long id,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.ASSESSMENT_DELETE);
        service.deleteAssessment(id);
    }

    @GetMapping("/stats")
    public DashboardStatsResponse getStats(
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            HttpServletRequest httpRequest
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        Set<String> allowed = resolveAllowedPatientCodes(httpRequest);
        if (allowed == null) {
            return service.getStats();
        }
        List<AssessmentResponse> scoped = service.listAssessments(null).stream()
                .filter(a -> a.patientCode() != null && allowed.contains(a.patientCode().trim().toUpperCase(Locale.ROOT)))
                .toList();
        long total = scoped.size();
        long high = scoped.stream().filter(a -> "HIGH".equalsIgnoreCase(a.riskLevel())).count();
        long mod = scoped.stream().filter(a -> "MODERATE".equalsIgnoreCase(a.riskLevel())).count();
        long low = scoped.stream().filter(a -> "LOW".equalsIgnoreCase(a.riskLevel())).count();
        double avg = total == 0 ? 0.0 : scoped.stream().mapToDouble(AssessmentResponse::riskScore).average().orElse(0.0);
        DashboardStatsResponse base = service.getStats();
        return new DashboardStatsResponse(
                total,
                Math.round(avg * 100.0) / 100.0,
                high,
                mod,
                low,
                base.mlServiceOnline(),
                base.modelInfo()
        );
    }

    @GetMapping("/assessments/trend")
    public RiskTrendResponse getPatientTrend(
            @RequestParam(required = false) String patientCode,
            @RequestParam(required = false) String patientName,
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            HttpServletRequest httpRequest
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        Set<String> allowed = resolveAllowedPatientCodes(httpRequest);
        if (allowed != null && patientCode != null && !patientCode.isBlank()) {
            if (!allowed.contains(patientCode.trim().toUpperCase(Locale.ROOT))) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can only view trends for your assigned patients.");
            }
        }
        return service.getPatientTrend(patientCode, patientName);
    }

    @GetMapping("/assessments/alerts/rising")
    public List<RisingRiskAlertDto> getRisingRiskAlerts(
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            HttpServletRequest httpRequest
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        List<RisingRiskAlertDto> all = service.getRisingRiskAlerts();
        Set<String> allowed = resolveAllowedPatientCodes(httpRequest);
        if (allowed == null) {
            return all;
        }
        if (allowed.isEmpty()) {
            return Collections.emptyList();
        }
        return all.stream()
                .filter(a -> a.patientCode() != null && allowed.contains(a.patientCode().trim().toUpperCase(Locale.ROOT)))
                .toList();
    }

    @GetMapping("/assessments/priority-queue")
    public List<PatientPriorityItemDto> getPriorityQueue(
            @RequestParam(required = false, defaultValue = "tie_break") String mode,
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            HttpServletRequest httpRequest
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        List<PatientPriorityItemDto> all = service.getPrioritizedPatientQueue(mode);
        Set<String> allowed = resolveAllowedPatientCodes(httpRequest);
        if (allowed == null) {
            return all;
        }
        if (allowed.isEmpty()) {
            return Collections.emptyList();
        }
        return all.stream()
                .filter(a -> a.patientCode() != null && allowed.contains(a.patientCode().trim().toUpperCase(Locale.ROOT)))
                .toList();
    }

    @PostMapping("/assessments/simulate")
    public ScenarioSimulationResponse simulateScenario(
            @Valid @RequestBody ScenarioRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.SCENARIO_SIMULATE);
        return service.simulateScenario(request);
    }

    @PostMapping("/assessments/{id}/ai-optimize")
    public Map<String, Object> optimizeCarePath(
            @PathVariable Long id,
            @RequestParam(required = false, defaultValue = "35.0") Double targetScore,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.SCENARIO_SIMULATE);
        return service.optimizeCarePath(id, targetScore);
    }

    @PostMapping("/patients/{patientCode}/ai-handoff")
    public Map<String, Object> generateClinicalHandoff(
            @PathVariable String patientCode,
            @RequestParam(required = false, defaultValue = "en-US") String language,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        return service.generateClinicalHandoff(patientCode, language);
    }

    @PostMapping("/assessments/{id}/ai-med-safety")
    public Map<String, Object> analyzeMedSafety(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, String> body,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        return service.analyzeMedSafety(id, body != null ? body.get("medicationsText") : "");
    }

    @PostMapping("/patients/{patientCode}/ai-forecast")
    public Map<String, Object> forecastTrajectory(
            @PathVariable String patientCode,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        return service.forecastTrajectory(patientCode);
    }

    @PostMapping("/assessments/{id}/recommendations/regenerate-ai")
    public AssessmentResponse regenerateAiRecommendations(
            @PathVariable Long id,
            @RequestHeader(value = "X-User-Role", required = false) String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.RECOMMENDATION_REVIEW);
        return service.regenerateAiRecommendations(id);
    }

    @PatchMapping("/assessments/{id}/recommendations/{recId}/review")
    public AssessmentResponse reviewRecommendation(
            @PathVariable Long id,
            @PathVariable String recId,
            @Valid @RequestBody RecommendationReviewRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.RECOMMENDATION_REVIEW);
        return service.reviewRecommendation(id, recId, request);
    }

    @GetMapping("/patients/{patientCode}/profile")
    public PatientProfileResponse getPatientProfile(
            @PathVariable String patientCode,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        return service.getPatientProfile(patientCode);
    }

    @PostMapping("/patients/{patientCode}/care-notes")
    @ResponseStatus(HttpStatus.CREATED)
    public PatientProfileResponse.CareNoteDto addCareNote(
            @PathVariable String patientCode,
            @Valid @RequestBody CareNoteRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.PATIENT_CARE_WRITE);
        return service.addCareNote(patientCode, request);
    }

    @PatchMapping("/patients/{patientCode}/care-notes/{noteId}/toggle")
    public PatientProfileResponse.CareNoteDto toggleCareNote(
            @PathVariable String patientCode,
            @PathVariable Long noteId,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.PATIENT_CARE_WRITE);
        return service.toggleCareNoteStatus(patientCode, noteId);
    }

    @DeleteMapping("/patients/{patientCode}/care-notes/{noteId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteCareNote(
            @PathVariable String patientCode,
            @PathVariable Long noteId,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.PATIENT_RECORD_DELETE);
        service.deleteCareNote(patientCode, noteId);
    }

    @PostMapping("/patients/{patientCode}/documents")
    @ResponseStatus(HttpStatus.CREATED)
    public PatientProfileResponse.PatientDocumentDto addDocument(
            @PathVariable String patientCode,
            @Valid @RequestBody PatientDocumentRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.PATIENT_CARE_WRITE);
        return service.addDocument(patientCode, request);
    }

    @DeleteMapping("/patients/{patientCode}/documents/{docId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteDocument(
            @PathVariable String patientCode,
            @PathVariable Long docId,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.PATIENT_RECORD_DELETE);
        service.deleteDocument(patientCode, docId);
    }

    @GetMapping("/model/monitoring")
    public Map<String, Object> getModelMonitoring(
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.MODEL_MONITORING_VIEW);
        return service.getModelMonitoring();
    }

    @PostMapping("/assessments/rescore-all")
    public Map<String, Object> rescoreAllAssessments(
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.MODEL_MONITORING_VIEW);
        return service.rescoreAllAssessments();
    }

    @PostMapping("/model/verify-consistency")
    public Map<String, Object> verifyConsistency(
            @Valid @RequestBody AssessmentRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        return service.verifyConsistency(request);
    }
}

