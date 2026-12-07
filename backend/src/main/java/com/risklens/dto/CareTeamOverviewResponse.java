package com.risklens.dto;

import com.risklens.model.*;
import java.util.List;
import java.util.Map;

public record CareTeamOverviewResponse(
        Map<String, Object> kpis,
        List<RiskAlert> alerts,
        Map<String, List<CareUser>> staff,
        List<CareTeamAssignment> assignments,
        List<AppNotification> notifications,
        List<AssignmentHistory> history,
        Map<String, Object> thresholds
) {
}
