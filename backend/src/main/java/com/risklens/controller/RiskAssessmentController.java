package com.risklens.controller;

import com.risklens.dto.AssessmentRequest;
import com.risklens.dto.AssessmentResponse;
import com.risklens.dto.CareNoteRequest;
import com.risklens.dto.DashboardStatsResponse;
import com.risklens.dto.PatientDocumentRequest;
import com.risklens.dto.PatientProfileResponse;
import com.risklens.dto.RecommendationReviewRequest;
import com.risklens.dto.RisingRiskAlertDto;
import com.risklens.dto.RiskTrendResponse;
import com.risklens.dto.ScenarioRequest;
import com.risklens.dto.ScenarioSimulationResponse;
import com.risklens.security.CareRbacPolicy;
import com.risklens.security.CareRbacPolicy.CarePermission;
import com.risklens.service.RiskAssessmentService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class RiskAssessmentController {

    private final RiskAssessmentService service;

    public RiskAssessmentController(RiskAssessmentService service) {
        this.service = service;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of("status", "ok", "service", "risklens-backend");
    }

    @PostMapping("/assessments/predict")
    @ResponseStatus(HttpStatus.CREATED)
    public AssessmentResponse predictAndSave(
            @Valid @RequestBody AssessmentRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.ASSESSMENT_CREATE);
        return service.calculateAndSave(request);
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
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        return service.listAssessments(q);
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
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        return service.getStats();
    }

    @GetMapping("/assessments/trend")
    public RiskTrendResponse getPatientTrend(
            @RequestParam(required = false) String patientCode,
            @RequestParam(required = false) String patientName,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        return service.getPatientTrend(patientCode, patientName);
    }

    @GetMapping("/assessments/alerts/rising")
    public List<RisingRiskAlertDto> getRisingRiskAlerts(
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        return service.getRisingRiskAlerts();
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
}

