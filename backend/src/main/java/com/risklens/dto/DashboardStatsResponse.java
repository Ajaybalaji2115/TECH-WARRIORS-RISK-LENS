package com.risklens.dto;

import java.util.Map;

public record DashboardStatsResponse(
        long totalAssessments,
        double averageRiskScore,
        long highRiskCount,
        long moderateRiskCount,
        long lowRiskCount,
        boolean mlServiceOnline,
        Map<String, Object> modelInfo
) {
}

