package com.risklens.dto;

import java.time.Instant;
import java.util.List;

public record RiskTrendResponse(
        String patientCode,
        String patientName,
        int totalAssessments,
        double latestScore,
        Double previousScore,
        double baselineScore,
        double deltaFromPrevious,
        double percentChangeFromPrevious,
        double deltaFromBaseline,
        double percentChangeFromBaseline,
        String trendDirection,
        boolean significantIncrease,
        boolean suddenChangeDetected,
        String alertReason,
        List<TrendPointDto> timeline,
        List<ShapComparisonDto> shapComparison
) {
    public record TrendPointDto(
            Long id,
            Instant assessedAt,
            double riskScore,
            double riskProbability,
            String riskLevel,
            double deltaPoints,
            double percentChange,
            boolean suddenChange,
            String changeType
    ) {
    }

    public record ShapComparisonDto(
            String feature,
            String label,
            double previousValue,
            double currentValue,
            double previousContribution,
            double currentContribution,
            double contributionDelta
    ) {
    }
}
