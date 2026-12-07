package com.risklens.dto;

import java.time.Instant;

public record RisingRiskAlertDto(
        String patientCode,
        String patientName,
        int assessmentCount,
        double previousScore,
        double latestScore,
        String previousLevel,
        String latestLevel,
        double deltaPoints,
        double percentChange,
        boolean suddenSpike,
        String alertSummary,
        Instant latestAssessedAt
) {
}
