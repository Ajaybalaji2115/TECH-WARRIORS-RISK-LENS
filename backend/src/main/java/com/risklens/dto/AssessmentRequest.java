package com.risklens.dto;

import jakarta.validation.constraints.*;
import java.time.Instant;

public record AssessmentRequest(
        @NotBlank(message = "Patient name is required")
        @Size(max = 120)
        String patientName,

        @Size(max = 40)
        String patientCode,

        @NotNull(message = "Age is required")
        @DecimalMin("0.0")
        @DecimalMax("120.0")
        Double age,

        @NotBlank(message = "Gender is required")
        @Pattern(regexp = "(?i)^(F|M|Female|Male)$", message = "Gender must be F/Female or M/Male")
        String gender,

        @NotNull
        @Min(0)
        @Max(500)
        Integer previousVisits,

        @NotNull
        @Min(0)
        @Max(100)
        Integer previousInpatients,

        @NotNull
        @Min(0)
        @Max(100)
        Integer conditionCount,

        @NotNull
        @Min(0)
        @Max(150)
        Integer medicationCount,

        @NotNull
        @Min(0)
        @Max(3650)
        Integer daysSinceLastVisit,

        Instant assessedAt
) {
    public AssessmentRequest(
            String patientName,
            String patientCode,
            Double age,
            String gender,
            Integer previousVisits,
            Integer previousInpatients,
            Integer conditionCount,
            Integer medicationCount,
            Integer daysSinceLastVisit
    ) {
        this(patientName, patientCode, age, gender, previousVisits, previousInpatients,
                conditionCount, medicationCount, daysSinceLastVisit, null);
    }
}
