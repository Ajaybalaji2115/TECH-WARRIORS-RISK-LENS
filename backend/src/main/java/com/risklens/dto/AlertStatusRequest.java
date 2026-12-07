package com.risklens.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record AlertStatusRequest(
        @NotBlank(message = "Status is required")
        @Pattern(regexp = "(?i)^(NEW|ACKNOWLEDGED|ASSIGNED|RESOLVED)$",
                message = "Status must be NEW, ACKNOWLEDGED, ASSIGNED, or RESOLVED")
        String status,

        String actorName
) {
}
