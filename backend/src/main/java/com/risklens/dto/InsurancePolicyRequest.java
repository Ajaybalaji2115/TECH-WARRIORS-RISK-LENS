package com.risklens.dto;

import jakarta.validation.constraints.NotBlank;

public record InsurancePolicyRequest(
        String patientCode,
        String patientName,
        @NotBlank(message = "Insurance provider name is required")
        String providerName,
        @NotBlank(message = "Policy number is required")
        String policyNumber,
        String planName,
        String coverageType,
        String coverageAmount,
        String policyHolderName,
        String validFrom,
        String validUntil,
        String tpaOrGroupId,
        String notes
) {
}
