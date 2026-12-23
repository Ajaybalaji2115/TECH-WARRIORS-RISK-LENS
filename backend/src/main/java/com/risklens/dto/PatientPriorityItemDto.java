package com.risklens.dto;

import java.time.Instant;
import java.util.List;

public record PatientPriorityItemDto(
        int priorityRank,
        String patientCode,
        String patientName,
        Long latestAssessmentId,
        double age,
        String gender,
        double riskScore,
        String riskLevel,
        double clinicalAcuityScore,
        double compositePriorityScore,
        String urgencyTier,
        int previousVisits,
        int previousInpatients,
        int conditionCount,
        int medicationCount,
        int daysSinceLastVisit,
        double latestDelta,
        int activeAlertsCount,
        int openCareNotesCount,
        boolean careTeamAssigned,
        boolean hasSameScoreTie,
        int tieGroupSize,
        List<String> acuityFactors,
        String tieBreakerReason,
        Instant latestAssessedAt
) {
}
