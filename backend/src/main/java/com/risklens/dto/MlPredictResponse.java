package com.risklens.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;

@JsonIgnoreProperties(ignoreUnknown = true)
public record MlPredictResponse(
        @JsonProperty("risk_score") double riskScore,
        @JsonProperty("risk_probability") double riskProbability,
        @JsonProperty("predicted_class") int predictedClass,
        @JsonProperty("risk_level") String riskLevel,
        @JsonProperty("risk_drivers") List<RiskDriverDto> riskDrivers,
        List<String> recommendations,
        @JsonProperty("structured_recommendations") List<StructuredRecommendationDto> structuredRecommendations,
        @JsonProperty("model_name") String modelName,
        @JsonProperty("features_used") List<String> featuresUsed
) {
    public MlPredictResponse(
            double riskScore,
            double riskProbability,
            int predictedClass,
            String riskLevel,
            List<RiskDriverDto> riskDrivers,
            List<String> recommendations,
            String modelName,
            List<String> featuresUsed
    ) {
        this(riskScore, riskProbability, predictedClass, riskLevel, riskDrivers, recommendations, List.of(), modelName, featuresUsed);
    }

    public record RiskDriverDto(
            String feature,
            String label,
            double value,
            double contribution,
            int importance,
            String direction
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record StructuredRecommendationDto(
            String id,
            String title,
            String description,
            String priority,
            String category,
            @JsonProperty("trigger_feature") String triggerFeature,
            @JsonProperty("trigger_shap") double triggerShap,
            String rationale,
            @JsonProperty("review_status") String reviewStatus,
            @JsonProperty("reviewed_at") String reviewedAt,
            @JsonProperty("clinician_note") String clinicianNote
    ) {
    }
}
