package com.risklens.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

public record AlertThresholdsRequest(
        @DecimalMin("10.0")
        @DecimalMax("99.0")
        double highRiskThreshold,

        @DecimalMin("5.0")
        @DecimalMax("80.0")
        double escalationDeltaThreshold,

        @Min(7)
        @Max(730)
        int missedFollowupDays
) {
}
