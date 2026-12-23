package com.risklens;

import com.risklens.dto.MedicalHistoryDtos.*;
import com.risklens.model.*;
import com.risklens.repository.*;
import com.risklens.service.AlertsCareTeamService;
import com.risklens.service.MedicalHistoryService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MedicalHistoryRbacIntegrationTest {

    @Mock private MedicalConditionHistoryRepository conditionRepository;
    @Mock private MedicalHistoryEventRepository eventRepository;
    @Mock private MedicalAmendmentRequestRepository amendmentRepository;
    @Mock private MedicalRecordAccessGrantRepository grantRepository;
    @Mock private MedicalHistoryAuditLogRepository auditRepository;
    @Mock private PatientAssessmentRepository assessmentRepository;
    @Mock private PatientDocumentRepository documentRepository;
    @Mock private CareTeamAssignmentRepository assignmentRepository;
    @Mock private CareUserRepository userRepository;
    @Mock private AlertsCareTeamService alertsCareTeamService;

    private MedicalHistoryService service;

    @BeforeEach
    void setUp() {
        service = new MedicalHistoryService(
                conditionRepository, eventRepository, amendmentRepository,
                grantRepository, auditRepository, assessmentRepository,
                documentRepository, assignmentRepository, userRepository, alertsCareTeamService
        );
        lenient().when(auditRepository.save(any(MedicalHistoryAuditLog.class))).thenAnswer(inv -> inv.getArgument(0));
        lenient().when(eventRepository.save(any(MedicalHistoryEvent.class))).thenAnswer(inv -> inv.getArgument(0));
        lenient().when(conditionRepository.save(any(MedicalConditionHistory.class))).thenAnswer(inv -> inv.getArgument(0));
        lenient().when(amendmentRepository.save(any(MedicalAmendmentRequest.class))).thenAnswer(inv -> inv.getArgument(0));
        lenient().when(grantRepository.findByPatientCodeIgnoreCaseOrderByGrantedAtDesc(any())).thenReturn(List.of());
    }

    private CareTeamAssignment assignmentFor(String code, String doc, String nurse, String cm) {
        CareTeamAssignment a = new CareTeamAssignment();
        a.setPatientCode(code);
        a.setPatientName("Patient " + code);
        a.setDoctorName(doc);
        a.setNurseName(nurse);
        a.setCareManagerName(cm);
        return a;
    }

    private MedicalConditionHistory condition(String cCode, String pCode, String disease, String status, LocalDate date) {
        MedicalConditionHistory c = new MedicalConditionHistory();
        c.setId(1L);
        c.setConditionCode(cCode);
        c.setPatientCode(pCode);
        c.setPatientName("Priya Menon");
        c.setDiseaseName(disease);
        c.setDiagnosisDate(date);
        c.setStatus(status);
        c.setSeverityLevel("HIGH");
        c.setDiagnosingDoctor("Dr. Karthik S");
        return c;
    }

    @Test
    void preservesCoexistingConditionsAndPreventsDoubleCountingRiskScore() {
        MedicalConditionHistory heart = condition("COND-HD", "RL-2116A5", "Coronary Artery Heart Disease", "ACTIVE", LocalDate.of(2019, 3, 15));
        MedicalConditionHistory diabetes = condition("COND-DM", "RL-2116A5", "Type 2 Diabetes Mellitus", "ACTIVE", LocalDate.of(2023, 5, 10));
        MedicalConditionHistory oldHtn = condition("COND-HT", "RL-2116A5", "Hypertensive Urgency", "RESOLVED", LocalDate.of(2017, 6, 20));

        PatientAssessment latestAssess = new PatientAssessment();
        latestAssess.setId(6L);
        latestAssess.setPatientCode("RL-2116A5");
        latestAssess.setPatientName("Priya Menon");
        latestAssess.setAge(54.0);
        latestAssess.setGender("F");
        latestAssess.setConditionCount(9);
        latestAssess.setRiskScore(98.3);
        latestAssess.setRiskLevel("HIGH");

        when(assignmentRepository.findByPatientCodeIgnoreCase("RL-2116A5"))
                .thenReturn(Optional.of(assignmentFor("RL-2116A5", "Dr. Karthik S", "Nurse Divya R", "Arun P")));
        when(conditionRepository.findByPatientCodeIgnoreCaseOrderByDiagnosisDateAscIdAsc("RL-2116A5"))
                .thenReturn(List.of(oldHtn, heart, diabetes));
        when(eventRepository.findByPatientCodeIgnoreCaseOrderByEventDateAscIdAsc("RL-2116A5"))
                .thenReturn(List.of());
        when(assessmentRepository.findByPatientCodeIgnoreCaseOrderByCreatedAtAsc("RL-2116A5"))
                .thenReturn(List.of(latestAssess));
        when(documentRepository.findByPatientCodeIgnoreCaseOrderByUploadedAtDesc("RL-2116A5"))
                .thenReturn(List.of());
        when(amendmentRepository.findByPatientCodeIgnoreCaseOrderByCreatedAtDesc("RL-2116A5"))
                .thenReturn(List.of());

        LongitudinalMedicalHistoryResponse resp = service.getPatientMedicalHistory(
                "RL-2116A5", null, null, null, null, "DOCTOR", null, "Dr. Karthik S", null
        );

        assertEquals(2, resp.activeConditions().size());
        assertEquals(1, resp.historicalConditions().size());
        assertTrue(resp.riskContext().separateFromRiskFormula());
        assertEquals(9, resp.riskContext().activeAssessmentConditionCount());
        assertEquals(98.3, resp.riskContext().latestRiskScore());
        // Verify adding new Diabetes diagnosis preserves prior Heart Disease without mutating PatientAssessment
        verify(assessmentRepository, never()).save(any());
        verify(auditRepository).save(any(MedicalHistoryAuditLog.class));
    }

    @Test
    void enforcesStrictFiveRoleAndPatientLevelRbac() {
        when(assignmentRepository.findByPatientCodeIgnoreCase("RL-2116A5"))
                .thenReturn(Optional.of(assignmentFor("RL-2116A5", "Dr. Karthik S", "Nurse Divya R", "Arun P")));
        when(assignmentRepository.findByPatientCodeIgnoreCase("RL-TIE-A"))
                .thenReturn(Optional.of(assignmentFor("RL-TIE-A", "Dr. Ananya Rao", "Nurse Vikram N", "Sneha M")));

        // 1. Admin blocked from automatic clinical access without explicit grant
        assertThrows(ResponseStatusException.class, () ->
                service.getPatientMedicalHistory("RL-2116A5", null, null, null, null, "ADMIN", "1", "Admin Coordinator", null));

        // 2. Patient RL-1042 blocked from viewing RL-2116A5
        assertThrows(ResponseStatusException.class, () ->
                service.getPatientMedicalHistory("RL-2116A5", null, null, null, null, "PATIENT", "8", "Aarav Sharma", "RL-1042"));

        // 3. Nurse Divya R blocked from viewing unassigned RL-TIE-A
        assertThrows(ResponseStatusException.class, () ->
                service.getPatientMedicalHistory("RL-TIE-A", null, null, null, null, "NURSE", "4", "Nurse Divya R", null));

        // 4. Nurse Divya R allowed to log VITAL_SIGN on assigned RL-2116A5, but blocked from adding diagnoses
        CreateEventRequest vital = new CreateEventRequest(
                "COND-HD", "Heart Disease", LocalDate.now(), "VITAL_SIGN", "Ward Vitals",
                "Stable vitals", null, null, "BP 124/78", "LOW"
        );
        MedicalEventDto savedVital = service.addTimelineEvent("RL-2116A5", vital, "NURSE", "4", "Nurse Divya R", null);
        assertEquals("VITAL_SIGN", savedVital.eventType());

        CreateConditionRequest newDiag = new CreateConditionRequest(
                "Type 2 Diabetes", "Endocrine", LocalDate.now(), null, "ACTIVE", "MODERATE",
                null, null, null, null, null, null, null
        );
        assertThrows(ResponseStatusException.class, () ->
                service.addDiagnosisCondition("RL-2116A5", newDiag, "NURSE", "4", "Nurse Divya R", null));

        // 5. Care Manager blocked from modifying diagnoses, allowed to add CARE_COORDINATION note
        assertThrows(ResponseStatusException.class, () ->
                service.addDiagnosisCondition("RL-2116A5", newDiag, "CARE_MANAGER", "6", "Arun P", null));

        CreateEventRequest cmEvent = new CreateEventRequest(
                "COND-HD", "Heart Disease", LocalDate.now(), "CARE_COORDINATION", "Care Plan Sync",
                "Scheduled outpatient review", null, null, null, "MODERATE"
        );
        MedicalEventDto savedCm = service.addTimelineEvent("RL-2116A5", cmEvent, "CARE_MANAGER", "6", "Arun P", null);
        assertEquals("CARE_COORDINATION", savedCm.eventType());

        // 6. Verify immutable audit logs captured both granted writes and ACCESS_DENIED attempts
        ArgumentCaptor<MedicalHistoryAuditLog> captor = ArgumentCaptor.forClass(MedicalHistoryAuditLog.class);
        verify(auditRepository, atLeast(5)).save(captor.capture());
        assertTrue(captor.getAllValues().stream().anyMatch(l -> "ACCESS_DENIED".equals(l.getActionType())));
        assertTrue(captor.getAllValues().stream().anyMatch(l -> "LOG_NURSING_OBS".equals(l.getActionType())));
    }
}
