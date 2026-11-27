package com.risklens.controller;

import com.risklens.dto.AssessmentRequest;
import com.risklens.dto.AssessmentResponse;
import com.risklens.dto.DashboardStatsResponse;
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
}

