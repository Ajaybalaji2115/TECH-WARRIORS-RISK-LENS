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
    public AssessmentResponse predictAndSave(@Valid @RequestBody AssessmentRequest request) {
        return service.calculateAndSave(request);
    }

    @GetMapping("/assessments")
    public List<AssessmentResponse> listAssessments(@RequestParam(required = false) String q) {
        return service.listAssessments(q);
    }

    @GetMapping("/assessments/{id}")
    public AssessmentResponse getAssessment(@PathVariable Long id) {
        return service.getAssessment(id);
    }

    @DeleteMapping("/assessments/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteAssessment(@PathVariable Long id) {
        service.deleteAssessment(id);
    }

    @GetMapping("/stats")
    public DashboardStatsResponse getStats() {
        return service.getStats();
    }

    @GetMapping("/assessments/trend")
    public RiskTrendResponse getPatientTrend(
            @RequestParam(required = false) String patientCode,
            @RequestParam(required = false) String patientName
    ) {
        return service.getPatientTrend(patientCode, patientName);
    }

    @GetMapping("/assessments/alerts/rising")
    public List<RisingRiskAlertDto> getRisingRiskAlerts() {
        return service.getRisingRiskAlerts();
    }

    @PostMapping("/assessments/simulate")
    public ScenarioSimulationResponse simulateScenario(@Valid @RequestBody ScenarioRequest request) {
        return service.simulateScenario(request);
    }

    @PatchMapping("/assessments/{id}/recommendations/{recId}/review")
    public AssessmentResponse reviewRecommendation(
            @PathVariable Long id,
            @PathVariable String recId,
            @Valid @RequestBody RecommendationReviewRequest request
    ) {
        return service.reviewRecommendation(id, recId, request);
    }

    @GetMapping("/patients/{patientCode}/profile")
    public PatientProfileResponse getPatientProfile(@PathVariable String patientCode) {
        return service.getPatientProfile(patientCode);
    }

    @PostMapping("/patients/{patientCode}/care-notes")
    @ResponseStatus(HttpStatus.CREATED)
    public PatientProfileResponse.CareNoteDto addCareNote(
            @PathVariable String patientCode,
            @Valid @RequestBody CareNoteRequest request
    ) {
        return service.addCareNote(patientCode, request);
    }

    @PatchMapping("/patients/{patientCode}/care-notes/{noteId}/toggle")
    public PatientProfileResponse.CareNoteDto toggleCareNote(
            @PathVariable String patientCode,
            @PathVariable Long noteId
    ) {
        return service.toggleCareNoteStatus(patientCode, noteId);
    }

    @DeleteMapping("/patients/{patientCode}/care-notes/{noteId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteCareNote(
            @PathVariable String patientCode,
            @PathVariable Long noteId
    ) {
        service.deleteCareNote(patientCode, noteId);
    }

    @PostMapping("/patients/{patientCode}/documents")
    @ResponseStatus(HttpStatus.CREATED)
    public PatientProfileResponse.PatientDocumentDto addDocument(
            @PathVariable String patientCode,
            @Valid @RequestBody PatientDocumentRequest request
    ) {
        return service.addDocument(patientCode, request);
    }

    @DeleteMapping("/patients/{patientCode}/documents/{docId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteDocument(
            @PathVariable String patientCode,
            @PathVariable Long docId
    ) {
        service.deleteDocument(patientCode, docId);
    }

    @GetMapping("/model/monitoring")
    public Map<String, Object> getModelMonitoring() {
        return service.getModelMonitoring();
    }
}

