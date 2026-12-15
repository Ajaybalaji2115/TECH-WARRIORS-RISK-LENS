package com.risklens.controller;

import com.risklens.model.AppNotification;
import com.risklens.model.PatientSelectionRequest;
import com.risklens.security.CareRbacPolicy;
import com.risklens.security.CareRbacPolicy.CarePermission;
import com.risklens.security.CareRbacPolicy.CareRole;
import com.risklens.service.NotificationDispatcherService;
import com.risklens.service.PatientSelectionService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

@RestController
@RequestMapping("/api/selection")
public class PatientSelectionController {

    private final PatientSelectionService selectionService;
    private final NotificationDispatcherService notificationDispatcher;

    public PatientSelectionController(
            PatientSelectionService selectionService,
            NotificationDispatcherService notificationDispatcher
    ) {
        this.selectionService = selectionService;
        this.notificationDispatcher = notificationDispatcher;
    }

    @GetMapping("/professionals")
    public Map<String, Object> listProfessionals(
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "PATIENT") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        return selectionService.listAuthorizedProfessionals();
    }

    @PostMapping("/requests")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> createSelectionRequests(
            @RequestBody Map<String, Object> body,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "PATIENT") String userRole,
            @RequestHeader(value = "X-User-Name", required = false) String userName,
            @RequestHeader(value = "X-Patient-Code", required = false) String patientCodeHeader
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.PATIENT_SELECTION_CREATE);
        String pCode = body.get("patientCode") != null ? String.valueOf(body.get("patientCode")) : patientCodeHeader;
        String pName = body.get("patientName") != null ? String.valueOf(body.get("patientName")) : userName;
        String pEmail = body.get("patientEmail") != null ? String.valueOf(body.get("patientEmail")) : null;
        String pPhone = body.get("patientPhone") != null ? String.valueOf(body.get("patientPhone")) : null;
        Long nurseId = body.get("nurseId") != null ? Long.valueOf(String.valueOf(body.get("nurseId"))) : null;
        Long doctorId = body.get("doctorId") != null ? Long.valueOf(String.valueOf(body.get("doctorId"))) : null;
        String note = body.get("requestNote") != null ? String.valueOf(body.get("requestNote")) : "";
        return selectionService.submitSelectionRequests(pCode, pName, pEmail, pPhone, nurseId, doctorId, note);
    }

    @GetMapping("/requests")
    public Map<String, Object> getScopedRequests(
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole,
            @RequestHeader(value = "X-User-Name", required = false) String userName,
            @RequestHeader(value = "X-User-Id", required = false) Long userId,
            @RequestHeader(value = "X-Patient-Code", required = false) String patientCodeHeader
    ) {
        CareRole role = CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        return selectionService.getScopedDashboardData(role, userName, userId, patientCodeHeader);
    }

    @PatchMapping("/requests/{id}/respond")
    public PatientSelectionRequest respondToRequest(
            @PathVariable Long id,
            @RequestBody Map<String, String> body,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole,
            @RequestHeader(value = "X-User-Name", required = false) String userName,
            @RequestHeader(value = "X-User-Id", required = false) Long userId
    ) {
        CareRole role = CareRbacPolicy.requirePermission(userRole, CarePermission.SELECTION_RESPOND);
        String decision = body != null ? body.get("decision") : null;
        String note = body != null ? body.get("responseNote") : null;
        return selectionService.respondToRequest(id, decision, note, role, userId, userName);
    }

    @GetMapping("/sms-status")
    public Map<String, Object> getSmsGatewayStatus(
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "PATIENT") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        return notificationDispatcher.getSmsGatewayStatus();
    }

    @PostMapping("/sms-test")
    public AppNotification sendTestSms(
            @RequestBody Map<String, String> body,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "PATIENT") String userRole,
            @RequestHeader(value = "X-User-Name", required = false) String userName,
            @RequestHeader(value = "X-Patient-Code", required = false) String patientCodeHeader
    ) {
        CareRole role = CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        String phone = body != null ? body.get("phoneNumber") : null;
        if (phone == null || phone.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "phoneNumber is required (e.g., +919876543210).");
        }
        String message = body != null ? body.get("message") : null;
        return notificationDispatcher.sendTestSms(phone, message, userName, role.name(), patientCodeHeader);
    }
}
