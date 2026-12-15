package com.risklens.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RecordChatRequest(
        @NotBlank(message = "Question text is required")
        @Size(max = 1200, message = "Question must be under 1200 characters")
        String query,
        String activePatientCode,
        boolean voiceInput,
        String preferredLanguage
) {
}
