package com.risklens.controller;

import com.risklens.dto.AlertStatusRequest;
import com.risklens.dto.AlertThresholdsRequest;
import com.risklens.dto.AssignCareTeamRequest;
import com.risklens.dto.CareTeamOverviewResponse;
import com.risklens.dto.UpdateUserRoleRequest;
import com.risklens.model.AppNotification;
import com.risklens.model.CareUser;
import com.risklens.model.RiskAlert;
import com.risklens.security.AuthInterceptor;
import com.risklens.security.CareRbacPolicy;
import com.risklens.security.CareRbacPolicy.CarePermission;
import com.risklens.security.CareRbacPolicy.CareRole;
import com.risklens.service.AlertsCareTeamService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api")
public class AlertsCareTeamController {

    private final AlertsCareTeamService service;

    public AlertsCareTeamController(AlertsCareTeamService service) {
        this.service = service;
    }

    @GetMapping("/care-teams/rbac")
    public Map<String, Object> getRbacMatrix(
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        return service.getRbacInfo(userRole);
    }

    @PatchMapping("/care-teams/users/{userId}/role")
    public Map<String, Object> updateUserRole(
            @PathVariable Long userId,
            @Valid @RequestBody UpdateUserRoleRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole,
            @RequestHeader(value = "X-User-Name", required = false) String userName
    ) {
        CareRole actorRole = CareRbacPolicy.requirePermission(userRole, CarePermission.ROLE_MANAGE);
        String actor = formatActor(userName, actorRole);
        return service.updateUserRole(userId, request.role(), actor);
    }

    @GetMapping("/care-teams/overview")
    public CareTeamOverviewResponse getOverview(
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            HttpServletRequest httpRequest
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        CareUser actor = extractActor(httpRequest);
        return service.getOverview(actor);
    }

    @PostMapping("/care-teams/evaluate")
    public CareTeamOverviewResponse evaluateWithThresholds(
            @Valid @RequestBody AlertThresholdsRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.ALERT_THRESHOLDS);
        return service.updateThresholdsAndEvaluate(request);
    }

    @PostMapping("/care-teams/assign")
    public CareTeamOverviewResponse assignCareTeam(
            @Valid @RequestBody AssignCareTeamRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole,
            @RequestHeader(value = "X-User-Name", required = false) String userName
    ) {
        CareRole actorRole = CareRbacPolicy.requirePermission(userRole, CarePermission.CARE_TEAM_ASSIGN);
        AssignCareTeamRequest attributed = new AssignCareTeamRequest(
                request.patientCodes(),
                request.doctorId(),
                request.nurseId(),
                request.careManagerId(),
                request.nextAction(),
                request.nextActionDate(),
                request.createCarePlan(),
                userName != null && !userName.isBlank()
                        ? formatActor(userName, actorRole)
                        : request.assignedBy()
        );
        return service.assignCareTeam(attributed);
    }

    @PatchMapping("/alerts/{alertId}/status")
    public RiskAlert updateAlertStatus(
            @PathVariable Long alertId,
            @Valid @RequestBody AlertStatusRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole,
            @RequestHeader(value = "X-User-Name", required = false) String userName
    ) {
        String targetStatus = request.status() != null ? request.status().trim().toUpperCase() : "";
        CarePermission needed = "RESOLVED".equals(targetStatus)
                ? CarePermission.ALERT_RESOLVE
                : CarePermission.ALERT_ACKNOWLEDGE;
        CareRole actorRole = CareRbacPolicy.requirePermission(userRole, needed);
        AlertStatusRequest attributed = new AlertStatusRequest(
                request.status(),
                userName != null && !userName.isBlank()
                        ? formatActor(userName, actorRole)
                        : request.actorName()
        );
        return service.updateAlertStatus(alertId, attributed);
    }

    @GetMapping("/notifications/recipients")
    public java.util.List<Map<String, Object>> getNotificationRecipients(
            @RequestHeader(value = "X-User-Role", required = false) String userRole
    ) {
        CareRole actorRole = CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        if (actorRole != CareRole.ADMIN && actorRole != CareRole.DOCTOR) {
            throw new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Only ADMIN or DOCTOR can list notification recipients."
            );
        }
        return service.listActiveNotificationRecipients();
    }

    @PostMapping("/notifications/send")
    @ResponseStatus(HttpStatus.CREATED)
    public AppNotification sendNotification(
            @RequestBody Map<String, Object> body,
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            HttpServletRequest httpRequest
    ) {
        CareRole actorRole = CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        if (actorRole != CareRole.ADMIN && actorRole != CareRole.DOCTOR) {
            throw new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Only ADMIN or DOCTOR can send notifications."
            );
        }
        CareUser actor = extractActor(httpRequest);
        return service.sendCustomNotification(actor, body);
    }

    @PatchMapping("/notifications/{id}/read")
    public AppNotification markNotificationRead(
            @PathVariable Long id,
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            HttpServletRequest httpRequest
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.NOTIFICATION_READ);
        CareUser actor = extractActor(httpRequest);
        return service.markNotificationRead(id, actor);
    }

    @PostMapping("/notifications/read-all")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markAllRead(
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            HttpServletRequest httpRequest
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.NOTIFICATION_READ);
        CareUser actor = extractActor(httpRequest);
        service.markAllNotificationsRead(actor);
    }

    private CareUser extractActor(HttpServletRequest request) {
        Object attr = request.getAttribute(AuthInterceptor.ATTR_USER);
        return attr instanceof CareUser u ? u : null;
    }

    private String formatActor(String userName, CareRole role) {
        if (userName == null || userName.isBlank()) {
            return role.name();
        }
        return userName.trim() + " (" + role.name() + ")";
    }
}
