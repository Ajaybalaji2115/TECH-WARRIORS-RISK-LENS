package com.risklens.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

public record MlPredictRequest(
        double age,
        @JsonProperty("previous_visits") int previousVisits,
        @JsonProperty("previous_inpatients") int previousInpatients,
        @JsonProperty("condition_count") int conditionCount,
        @JsonProperty("medication_count") int medicationCount,
        @JsonProperty("days_since_last_visit") int daysSinceLastVisit,
        String gender
) {
}

