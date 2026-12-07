package com.risklens.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record PatientDocumentRequest(
        @NotBlank(message = "Document name is required")
        @Size(max = 180)
        String documentName,

        @NotBlank(message = "Document type is required")
        @Size(max = 60)
        String documentType,

        @Size(max = 2000)
        String summary,

        @Size(max = 40)
        String fileSizeLabel
) {
}
