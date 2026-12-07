package com.risklens.controller;

import com.risklens.dto.AlertStatusRequest;
import com.risklens.dto.AlertThresholdsRequest;
import com.risklens.dto.AssignCareTeamRequest;
import com.risklens.dto.CareTeamOverviewResponse;
import com.risklens.model.AppNotification;
import com.risklens.model.RiskAlert;
import com.risklens.service.AlertsCareTeamService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class AlertsCareTeamController {

    private final AlertsCareTeamService service;

    public AlertsCareTeamController(AlertsCareTeamService service) {
        this.service = service;
    }

    @GetMapping("/care-teams/overview")
    public CareTeamOverviewResponse getOverview() {
        return service.getOverview();
    }

    @PostMapping("/care-teams/evaluate")
    public CareTeamOverviewResponse evaluateWithThresholds(@Valid @RequestBody AlertThresholdsRequest request) {
        return service.updateThresholdsAndEvaluate(request);
    }

    @PostMapping("/care-teams/assign")
    public CareTeamOverviewResponse assignCareTeam(@Valid @RequestBody AssignCareTeamRequest request) {
        return service.assignCareTeam(request);
    }

    @PatchMapping("/alerts/{alertId}/status")
    public RiskAlert updateAlertStatus(
            @PathVariable Long alertId,
            @Valid @RequestBody AlertStatusRequest request
    ) {
        return service.updateAlertStatus(alertId, request);
    }

    @PatchMapping("/notifications/{id}/read")
    public AppNotification markNotificationRead(@PathVariable Long id) {
        return service.markNotificationRead(id);
    }

    @PostMapping("/notifications/read-all")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markAllRead() {
        service.markAllNotificationsRead();
    }
}
