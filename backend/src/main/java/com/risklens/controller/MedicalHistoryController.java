package com.risklens.controller;

import com.risklens.dto.MedicalHistoryDtos.*;
import com.risklens.model.CareTeamAssignment;
import com.risklens.model.MedicalRecordAccessGrant;
import com.risklens.service.MedicalHistoryService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/medical-history")
public class MedicalHistoryController {

    private final MedicalHistoryService service;

    public MedicalHistoryController(MedicalHistoryService service) {
        this.service = service;
    }

    @GetMapping("/accessible-patients")
    public List<AccessiblePatientSummary> listAccessiblePatients(
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "NURSE") String userRole,
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @RequestHeader(value = "X-User-Name", required = false) String userName,
            @RequestHeader(value = "X-Patient-Code", required = false) String patientCode
    ) {
        return service.listAccessiblePatients(userRole, userId, userName, patientCode);
    }

    @GetMapping("/patients/{patientCode}")
    public LongitudinalMedicalHistoryResponse getPatientHistory(
            @PathVariable String patientCode,
            @RequestParam(required = false) Integer year,
            @RequestParam(required = false) String condition,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String q,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "NURSE") String userRole,
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @RequestHeader(value = "X-User-Name", required = false) String userName,
            @RequestHeader(value = "X-Patient-Code", required = false) String actorPatientCode
    ) {
        return service.getPatientMedicalHistory(
                patientCode, year, condition, status, q, userRole, userId, userName, actorPatientCode
        );
    }

    @PostMapping("/patients/{patientCode}/conditions")
    @ResponseStatus(HttpStatus.CREATED)
    public MedicalConditionDto addDiagnosisCondition(
            @PathVariable String patientCode,
            @Valid @RequestBody CreateConditionRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "NURSE") String userRole,
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @RequestHeader(value = "X-User-Name", required = false) String userName,
            @RequestHeader(value = "X-Patient-Code", required = false) String actorPatientCode
    ) {
        return service.addDiagnosisCondition(patientCode, request, userRole, userId, userName, actorPatientCode);
    }

    @PatchMapping("/patients/{patientCode}/conditions/{conditionCode}")
    public MedicalConditionDto updateDiagnosisCondition(
            @PathVariable String patientCode,
            @PathVariable String conditionCode,
            @Valid @RequestBody UpdateConditionRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "NURSE") String userRole,
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @RequestHeader(value = "X-User-Name", required = false) String userName,
            @RequestHeader(value = "X-Patient-Code", required = false) String actorPatientCode
    ) {
        return service.updateDiagnosisCondition(patientCode, conditionCode, request, userRole, userId, userName, actorPatientCode);
    }

    @PostMapping("/patients/{patientCode}/events")
    @ResponseStatus(HttpStatus.CREATED)
    public MedicalEventDto addTimelineEvent(
            @PathVariable String patientCode,
            @Valid @RequestBody CreateEventRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "NURSE") String userRole,
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @RequestHeader(value = "X-User-Name", required = false) String userName,
            @RequestHeader(value = "X-Patient-Code", required = false) String actorPatientCode
    ) {
        return service.addTimelineEvent(patientCode, request, userRole, userId, userName, actorPatientCode);
    }

    @PostMapping("/patients/{patientCode}/amendments")
    @ResponseStatus(HttpStatus.CREATED)
    public AmendmentRequestDto submitAmendment(
            @PathVariable String patientCode,
            @Valid @RequestBody CreateAmendmentRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "NURSE") String userRole,
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @RequestHeader(value = "X-User-Name", required = false) String userName,
            @RequestHeader(value = "X-Patient-Code", required = false) String actorPatientCode
    ) {
        return service.submitAmendmentRequest(patientCode, request, userRole, userId, userName, actorPatientCode);
    }

    @PatchMapping("/amendments/{requestId}/review")
    public AmendmentRequestDto reviewAmendment(
            @PathVariable Long requestId,
            @Valid @RequestBody ReviewAmendmentRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "NURSE") String userRole,
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @RequestHeader(value = "X-User-Name", required = false) String userName,
            @RequestHeader(value = "X-Patient-Code", required = false) String actorPatientCode
    ) {
        return service.reviewAmendmentRequest(requestId, request, userRole, userId, userName, actorPatientCode);
    }

    @GetMapping("/governance/overview")
    public GovernanceOverviewResponse getGovernanceOverview(
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "NURSE") String userRole
    ) {
        return service.getGovernanceOverview(userRole);
    }

    @PostMapping("/governance/grants")
    @ResponseStatus(HttpStatus.CREATED)
    public MedicalRecordAccessGrant createAccessGrant(
            @Valid @RequestBody CreateAccessGrantRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "NURSE") String userRole,
            @RequestHeader(value = "X-User-Name", required = false) String userName
    ) {
        return service.createAccessGrant(request, userRole, userName);
    }

    @PatchMapping("/governance/grants/{grantId}/revoke")
    public MedicalRecordAccessGrant revokeAccessGrant(
            @PathVariable Long grantId,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "NURSE") String userRole,
            @RequestHeader(value = "X-User-Name", required = false) String userName
    ) {
        return service.revokeAccessGrant(grantId, userRole, userName);
    }

    @PostMapping("/governance/associations")
    public CareTeamAssignment updateAssociation(
            @Valid @RequestBody PatientAssociationRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "NURSE") String userRole,
            @RequestHeader(value = "X-User-Name", required = false) String userName
    ) {
        return service.updatePatientAssociation(request, userRole, userName);
    }

    @PostMapping("/patients/{patientCode}/safe-medication-advisor")
    public Map<String, Object> adviseSafeMedications(
            @PathVariable String patientCode,
            @RequestBody Map<String, Object> body,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "PATIENT") String userRole,
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @RequestHeader(value = "X-User-Name", required = false) String userName,
            @RequestHeader(value = "X-Patient-Code", required = false) String actorPatientCode
    ) {
        return service.adviseSafeMedications(patientCode, body, userRole, userId, userName, actorPatientCode);
    }
}
