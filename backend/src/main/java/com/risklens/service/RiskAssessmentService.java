package com.risklens.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.risklens.dto.*;
import com.risklens.model.PatientAssessment;
import com.risklens.repository.PatientAssessmentRepository;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class RiskAssessmentService {

    private final PatientAssessmentRepository repository;
    private final RestClient mlRestClient;
    private final ObjectMapper objectMapper;

    public RiskAssessmentService(
            PatientAssessmentRepository repository,
            RestClient mlRestClient,
            ObjectMapper objectMapper
    ) {
        this.repository = repository;
        this.mlRestClient = mlRestClient;
        this.objectMapper = objectMapper;
    }

    public AssessmentResponse calculateAndSave(AssessmentRequest request) {
        String normalizedGender = request.gender().toUpperCase().startsWith("F") ? "F" : "M";
        String patientCode = (request.patientCode() != null && !request.patientCode().isBlank())
                ? request.patientCode().trim().toUpperCase()
                : "RL-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase();

        MlPredictRequest mlRequest = new MlPredictRequest(
                request.age(),
                request.previousVisits(),
                request.previousInpatients(),
                request.conditionCount(),
                request.medicationCount(),
                request.daysSinceLastVisit(),
                normalizedGender
        );

        MlPredictResponse mlResponse;
        try {
            mlResponse = mlRestClient.post()
                    .uri("/predict")
                    .body(mlRequest)
                    .retrieve()
                    .body(MlPredictResponse.class);
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "FastAPI ML inference service is unavailable: " + ex.getMessage(),
                    ex
            );
        }

        if (mlResponse == null) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Empty response from ML service");
        }

        PatientAssessment entity = new PatientAssessment();
        entity.setPatientName(request.patientName().trim());
        entity.setPatientCode(patientCode);
        entity.setAge(request.age());
        entity.setGender(normalizedGender);
        entity.setPreviousVisits(request.previousVisits());
        entity.setPreviousInpatients(request.previousInpatients());
        entity.setConditionCount(request.conditionCount());
        entity.setMedicationCount(request.medicationCount());
        entity.setDaysSinceLastVisit(request.daysSinceLastVisit());
        entity.setRiskScore(mlResponse.riskScore());
        entity.setRiskProbability(mlResponse.riskProbability());
        entity.setPredictedClass(mlResponse.predictedClass());
        entity.setRiskLevel(mlResponse.riskLevel());
        entity.setModelName(mlResponse.modelName());
        entity.setRiskDriversJson(toJson(mlResponse.riskDrivers()));
        entity.setRecommendationsJson(toJson(mlResponse.recommendations()));

        PatientAssessment saved = repository.save(entity);
        return toResponse(saved);
    }

    public List<AssessmentResponse> listAssessments(String query) {
        List<PatientAssessment> items = (query != null && !query.isBlank())
                ? repository.findByPatientNameContainingIgnoreCaseOrPatientCodeContainingIgnoreCaseOrderByCreatedAtDesc(
                        query.trim(), query.trim()
                )
                : repository.findAllByOrderByCreatedAtDesc();

        return items.stream().map(this::toResponse).toList();
    }

    public AssessmentResponse getAssessment(Long id) {
        PatientAssessment entity = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Assessment not found"));
        return toResponse(entity);
    }

    public void deleteAssessment(Long id) {
        if (!repository.existsById(id)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Assessment not found");
        }
        repository.deleteById(id);
    }

    public DashboardStatsResponse getStats() {
        List<PatientAssessment> all = repository.findAll();
        long total = all.size();
        double avgScore = total == 0
                ? 0.0
                : Math.round(all.stream().mapToDouble(PatientAssessment::getRiskScore).average().orElse(0.0) * 100.0) / 100.0;
        long high = all.stream().filter(a -> "HIGH".equalsIgnoreCase(a.getRiskLevel())).count();
        long moderate = all.stream().filter(a -> "MODERATE".equalsIgnoreCase(a.getRiskLevel())).count();
        long low = all.stream().filter(a -> "LOW".equalsIgnoreCase(a.getRiskLevel())).count();

        boolean mlOnline = false;
        Map<String, Object> modelInfo = Collections.emptyMap();
        try {
            modelInfo = mlRestClient.get()
                    .uri("/model-info")
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            mlOnline = modelInfo != null && !modelInfo.isEmpty();
        } catch (Exception ignored) {
            mlOnline = false;
        }

        return new DashboardStatsResponse(total, avgScore, high, moderate, low, mlOnline, modelInfo != null ? modelInfo : Collections.emptyMap());
    }

    private AssessmentResponse toResponse(PatientAssessment entity) {
        List<MlPredictResponse.RiskDriverDto> drivers = fromJson(
                entity.getRiskDriversJson(),
                new TypeReference<>() {},
                Collections.emptyList()
        );
        List<String> recs = fromJson(
                entity.getRecommendationsJson(),
                new TypeReference<>() {},
                Collections.emptyList()
        );
        return new AssessmentResponse(
                entity.getId(),
                entity.getPatientName(),
                entity.getPatientCode(),
                entity.getAge(),
                entity.getGender(),
                entity.getPreviousVisits(),
                entity.getPreviousInpatients(),
                entity.getConditionCount(),
                entity.getMedicationCount(),
                entity.getDaysSinceLastVisit(),
                entity.getRiskScore(),
                entity.getRiskProbability(),
                entity.getPredictedClass(),
                entity.getRiskLevel(),
                drivers,
                recs,
                entity.getModelName(),
                entity.getCreatedAt()
        );
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception e) {
            return "[]";
        }
    }

    private <T> T fromJson(String json, TypeReference<T> typeRef, T fallback) {
        if (json == null || json.isBlank()) {
            return fallback;
        }
        try {
            return objectMapper.readValue(json, typeRef);
        } catch (Exception e) {
            return fallback;
        }
    }
}

