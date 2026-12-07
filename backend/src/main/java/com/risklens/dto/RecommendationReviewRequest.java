package com.risklens.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record RecommendationReviewRequest(
        @NotBlank(message = "Review status is required")
        @Pattern(regexp = "(?i)^(APPROVED|DEFERRED|PENDING_REVIEW)$",
                message = "Review status must be APPROVED, DEFERRED, or PENDING_REVIEW")
        String reviewStatus,

        @Size(max = 500)
        String clinicianNote
) {
}
