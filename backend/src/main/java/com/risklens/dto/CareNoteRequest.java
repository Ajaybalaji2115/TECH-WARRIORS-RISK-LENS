package com.risklens.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record CareNoteRequest(
        @NotBlank(message = "Note type is required")
        @Pattern(regexp = "(?i)^(FOLLOW_UP|CARE_PLAN|CONDITION|MEDICATION)$",
                message = "Note type must be FOLLOW_UP, CARE_PLAN, CONDITION, or MEDICATION")
        String noteType,

        @NotBlank(message = "Title is required")
        @Size(max = 160)
        String title,

        @Size(max = 2000)
        String details,

        @Size(max = 30)
        String dueDate
) {
}
