package com.risklens.service;

import com.risklens.model.*;
import com.risklens.repository.*;
import com.risklens.security.CareRbacPolicy.CareRole;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class EmergencyAssignmentTest {

    @Mock private PatientAssessmentRepository assessmentRepository;
    @Mock private PatientCareNoteRepository careNoteRepository;
    @Mock private RiskAlertRepository alertRepository;
    @Mock private CareTeamAssignmentRepository assignmentRepository;
    @Mock private CareUserRepository userRepository;
    @Mock private AppNotificationRepository notificationRepository;
    @Mock private AssignmentHistoryRepository historyRepository;
    @Mock private PatientSelectionRequestRepository selectionRepository;
    @Mock private NotificationDispatcherService dispatcher;

    @Test
    void emergencyPatientAbove95AssignedToDoctorWithZeroOrMinimumEmergencyCases() {
        AlertsCareTeamService service = new AlertsCareTeamService(
                assessmentRepository, careNoteRepository, userRepository,
                alertRepository, assignmentRepository, notificationRepository,
                historyRepository, 65.0, 15.0, 60
        );

        CareUser doc1 = new CareUser();
        doc1.setId(1L);
        doc1.setFullName("Dr. Karthik S");
        doc1.setRole("DOCTOR");
        doc1.setStatus("ACTIVE");
        doc1.setAvailabilityStatus("AVAILABLE");

        CareUser doc2 = new CareUser();
        doc2.setId(2L);
        doc2.setFullName("Dr. Ananya Rao");
        doc2.setRole("DOCTOR");
        doc2.setStatus("ACTIVE");
        doc2.setAvailabilityStatus("AVAILABLE");

        PatientAssessment existingEmergency = new PatientAssessment();
        existingEmergency.setId(10L);
        existingEmergency.setPatientCode("RL-EMG1");
        existingEmergency.setPatientName("Existing Emergency");
        existingEmergency.setRiskScore(97.0);
        existingEmergency.setDaysSinceLastVisit(1);
        existingEmergency.setCreatedAt(Instant.now());

        PatientAssessment newEmergency = new PatientAssessment();
        newEmergency.setId(11L);
        newEmergency.setPatientCode("RL-EMG2");
        newEmergency.setPatientName("New Critical Patient");
        newEmergency.setRiskScore(98.5);
        newEmergency.setDaysSinceLastVisit(1);
        newEmergency.setCreatedAt(Instant.now());

        CareTeamAssignment doc1Existing = new CareTeamAssignment();
        doc1Existing.setPatientCode("RL-EMG1");
        doc1Existing.setPatientName("Existing Emergency");
        doc1Existing.setDoctorId(1L);
        doc1Existing.setDoctorName("Dr. Karthik S");

        when(assessmentRepository.findAllByOrderByCreatedAtAsc())
                .thenReturn(List.of(existingEmergency, newEmergency));
        when(assignmentRepository.findByPatientCodeIgnoreCase("RL-EMG1"))
                .thenReturn(Optional.of(doc1Existing));
        when(assignmentRepository.findByPatientCodeIgnoreCase("RL-EMG2"))
                .thenReturn(Optional.empty());
        when(userRepository.findByRoleOrderByFullNameAsc("DOCTOR"))
                .thenReturn(List.of(doc1, doc2));
        when(assignmentRepository.findAllByOrderByUpdatedAtDesc())
                .thenReturn(List.of(doc1Existing));
        when(alertRepository.findFirstByPatientCodeIgnoreCaseAndAlertTypeAndStatusNotOrderByTriggeredAtDesc(any(), any(), any()))
                .thenReturn(Optional.empty());

        service.evaluateAllPatientsInternal();

        ArgumentCaptor<CareTeamAssignment> captor = ArgumentCaptor.forClass(CareTeamAssignment.class);
        verify(assignmentRepository, atLeastOnce()).save(captor.capture());
        CareTeamAssignment saved = captor.getValue();
        assertEquals("RL-EMG2", saved.getPatientCode());
        assertEquals(2L, saved.getDoctorId());
        assertEquals("Dr. Ananya Rao", saved.getDoctorName());
    }

    @Test
    void regularPatientBlockedWhenDoctorHas15Patients() {
        AlertsCareTeamService alertsService = mock(AlertsCareTeamService.class);
        PatientSelectionService selectionService = new PatientSelectionService(
                userRepository, assessmentRepository, selectionRepository,
                assignmentRepository, notificationRepository, historyRepository,
                dispatcher, alertsService
        );

        CareUser doc = new CareUser();
        doc.setId(1L);
        doc.setFullName("Dr. Karthik S");
        doc.setRole("DOCTOR");

        List<CareTeamAssignment> fifteen = new ArrayList<>();
        for (int i = 1; i <= 15; i++) {
            CareTeamAssignment a = new CareTeamAssignment();
            a.setPatientCode("RL-P" + i);
            a.setDoctorId(1L);
            a.setDoctorName("Dr. Karthik S");
            fifteen.add(a);
        }

        PatientSelectionRequest req = new PatientSelectionRequest();
        req.setId(99L);
        req.setPatientCode("RL-16");
        req.setPatientName("Regular Patient");
        req.setPatientRiskScore(62.0);
        req.setProfessionalId(1L);
        req.setProfessionalName("Dr. Karthik S");
        req.setProfessionalRole("DOCTOR");
        req.setStatus("PENDING");

        when(selectionRepository.findById(99L)).thenReturn(Optional.of(req));
        when(userRepository.findById(1L)).thenReturn(Optional.of(doc));
        when(assignmentRepository.findAllByOrderByUpdatedAtDesc()).thenReturn(fifteen);

        assertThrows(ResponseStatusException.class, () ->
                selectionService.respondToRequest(99L, "ACCEPTED", "Welcome", CareRole.DOCTOR, 1L, "Dr. Karthik S")
        );
    }
}
