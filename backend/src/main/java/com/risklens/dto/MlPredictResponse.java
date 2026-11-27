package com.risklens.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;

public record MlPredictResponse(
        @JsonProperty("risk_score") double riskScore,
        @JsonProperty("risk_probability") double riskProbability,
        @JsonProperty("predicted_class") int predictedClass,
        @JsonProperty("risk_level") String riskLevel,
        @JsonProperty("risk_drivers") List<RiskDriverDto> riskDrivers,
        List<String> recommendations,
        @JsonProperty("model_name") String modelName,
        @JsonProperty("features_used") List<String> featuresUsed
) {
    public record RiskDriverDto(
            String feature,
            String label,
            double value,
            double contribution,
            int importance,
            String direction
    ) {
    }
}

