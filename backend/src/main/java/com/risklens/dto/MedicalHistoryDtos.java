package com.risklens.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public final class MedicalHistoryDtos {

    private MedicalHistoryDtos() {
    }

    public record MedicalConditionDto(
            Long id,
            String conditionCode,
            String patientCode,
            String patientName,
            String diseaseName,
            String icdCategory,
            LocalDate diagnosisDate,
            LocalDate endDate,
            String diseaseDuration,
            String status,
            String severityLevel,
            String diagnosingDoctor,
            String treatmentHistory,
            String medicationHistory,
            String previousComplications,
            String hospitalizationDetails,
            String clinicalNotes,
            String allergies,
            boolean verifiedRecord,
            String createdBy,
            String createdRole,
            String updatedBy,
            String updatedRole,
            Instant createdAt,
            Instant lastUpdatedAt
    ) {
    }

    public record MedicalEventDto(
            Long id,
            String patientCode,
            String conditionCode,
            String conditionName,
            LocalDate eventDate,
            Integer eventYear,
            String eventType,
            String title,
            String description,
            String medicationDelta,
            String hospitalizationFacility,
            String vitalsSnapshot,
            String severityLevel,
            String recordedBy,
            String recordedRole,
            Instant createdAt
    ) {
    }

    public record AmendmentRequestDto(
            Long id,
            String patientCode,
            String conditionCode,
            String targetField,
            String requestedChange,
            String reason,
            String status,
            String requestedBy,
            String reviewedBy,
            String reviewNote,
            Instant createdAt,
            Instant reviewedAt
    ) {
    }

    public record RiskContextSummary(
            Double latestRiskScore,
            String latestRiskLevel,
            Integer activeAssessmentConditionCount,
            int activeHistoryConditionCount,
            int historicalOrResolvedCount,
            int inRemissionCount,
            int totalHospitalizationEvents,
            int totalComplicationCount,
            String longestDiseaseDuration,
            boolean separateFromRiskFormula,
            String doubleCountGuardNote
    ) {
    }

    public record AccessiblePatientSummary(
            String patientCode,
            String patientName,
            Double latestRiskScore,
            String latestRiskLevel,
            String assignedDoctor,
            String assignedNurse,
            String assignedCareManager,
            int totalConditions,
            int activeConditions,
            boolean accessGranted
    ) {
    }

    public record LongitudinalMedicalHistoryResponse(
            String patientCode,
            String patientName,
            Double age,
            String gender,
            String allergiesSummary,
            RiskContextSummary riskContext,
            Map<String, Object> summary,
            List<MedicalConditionDto> activeConditions,
            List<MedicalConditionDto> historicalConditions,
            List<MedicalConditionDto> allConditions,
            List<MedicalEventDto> timeline,
            List<PatientProfileResponse.PatientDocumentDto> reports,
            List<AmendmentRequestDto> amendmentRequests,
            Map<String, Boolean> roleCapabilities,
            List<Integer> availableYears,
            List<String> availableConditionNames
    ) {
    }

    public record CreateConditionRequest(
            @NotBlank String diseaseName,
            String icdCategory,
            @NotNull LocalDate diagnosisDate,
            LocalDate endDate,
            String status,
            String severityLevel,
            String diagnosingDoctor,
            String treatmentHistory,
            String medicationHistory,
            String previousComplications,
            String hospitalizationDetails,
            String clinicalNotes,
            String allergies
    ) {
    }

    public record UpdateConditionRequest(
            String status,
            LocalDate endDate,
            String severityLevel,
            String treatmentHistory,
            String medicationHistory,
            String previousComplications,
            String hospitalizationDetails,
            String clinicalNotes,
            String allergies
    ) {
    }

    public record CreateEventRequest(
            String conditionCode,
            String conditionName,
            LocalDate eventDate,
            @NotBlank String eventType,
            @NotBlank String title,
            String description,
            String medicationDelta,
            String hospitalizationFacility,
            String vitalsSnapshot,
            String severityLevel
    ) {
    }

    public record CreateAmendmentRequest(
            String conditionCode,
            @NotBlank String targetField,
            @NotBlank String requestedChange,
            String reason
    ) {
    }

    public record ReviewAmendmentRequest(
            @NotBlank String status,
            String reviewNote
    ) {
    }

    public record CreateAccessGrantRequest(
            @NotBlank String patientCode,
            Long userId,
            @NotBlank String userName,
            @NotBlank String userRole,
            String accessScope,
            String grantReason
    ) {
    }

    public record PatientAssociationRequest(
            @NotBlank String patientCode,
            @NotBlank String patientName,
            Long doctorId,
            Long nurseId,
            Long careManagerId,
            String nextAction
    ) {
    }

    public record GovernanceOverviewResponse(
            Map<String, Object> stats,
            List<com.risklens.model.MedicalRecordAccessGrant> accessGrants,
            List<com.risklens.model.MedicalHistoryAuditLog> auditLogs,
            List<AmendmentRequestDto> pendingAmendments,
            List<AccessiblePatientSummary> allPatients,
            List<com.risklens.model.CareUser> users
    ) {
    }
}
