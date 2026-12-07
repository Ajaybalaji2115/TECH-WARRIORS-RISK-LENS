package com.risklens.dto;

import java.time.Instant;
import java.util.List;

public record AssessmentResponse(
        Long id,
        String patientName,
        String patientCode,
        Double age,
        String gender,
        Integer previousVisits,
        Integer previousInpatients,
        Integer conditionCount,
        Integer medicationCount,
        Integer daysSinceLastVisit,
        Double riskScore,
        Double riskProbability,
        Integer predictedClass,
        String riskLevel,
        List<MlPredictResponse.RiskDriverDto> riskDrivers,
        List<String> recommendations,
        List<MlPredictResponse.StructuredRecommendationDto> structuredRecommendations,
        String modelName,
        Instant createdAt
) {
    public AssessmentResponse(
            Long id,
            String patientName,
            String patientCode,
            Double age,
            String gender,
            Integer previousVisits,
            Integer previousInpatients,
            Integer conditionCount,
            Integer medicationCount,
            Integer daysSinceLastVisit,
            Double riskScore,
            Double riskProbability,
            Integer predictedClass,
            String riskLevel,
            List<MlPredictResponse.RiskDriverDto> riskDrivers,
            List<String> recommendations,
            String modelName,
            Instant createdAt
    ) {
        this(id, patientName, patientCode, age, gender, previousVisits, previousInpatients,
                conditionCount, medicationCount, daysSinceLastVisit, riskScore, riskProbability,
                predictedClass, riskLevel, riskDrivers, recommendations, List.of(), modelName, createdAt);
    }
}
