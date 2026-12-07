package com.risklens.dto;

import java.time.Instant;
import java.util.List;

public record PatientProfileResponse(
        String patientCode,
        String patientName,
        Double age,
        String gender,
        int totalAssessments,
        int totalVisitsReported,
        int totalInpatientStaysReported,
        AssessmentResponse latestAssessment,
        List<AssessmentResponse> assessments,
        RiskTrendResponse trend,
        List<CareNoteDto> careNotes,
        List<PatientDocumentDto> documents,
        List<ActivityItemDto> recentActivity
) {
    public record CareNoteDto(
            Long id,
            String patientCode,
            String noteType,
            String title,
            String details,
            String dueDate,
            String status,
            Instant createdAt
    ) {
    }

    public record PatientDocumentDto(
            Long id,
            String patientCode,
            String documentName,
            String documentType,
            String summary,
            String fileSizeLabel,
            Instant uploadedAt
    ) {
    }

    public record ActivityItemDto(
            String id,
            String type,
            String title,
            String description,
            Instant timestamp
    ) {
    }
}
