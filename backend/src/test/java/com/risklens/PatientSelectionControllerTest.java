package com.risklens;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.risklens.controller.PatientSelectionController;
import com.risklens.model.AppNotification;
import com.risklens.model.CareUser;
import com.risklens.model.PatientSelectionRequest;
import com.risklens.security.CareRbacPolicy.CareRole;
import com.risklens.service.NotificationDispatcherService;
import com.risklens.service.PatientSelectionService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(PatientSelectionController.class)
class PatientSelectionControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockBean
    private PatientSelectionService selectionService;

    @MockBean
    private NotificationDispatcherService notificationDispatcher;

    @Test
    void patientCanBrowseProfessionalsAndSubmitRequests() throws Exception {
        CareUser nurse = new CareUser();
        nurse.setId(3L);
        nurse.setFullName("Nurse Divya R");
        nurse.setRole("NURSE");

        CareUser doctor = new CareUser();
        doctor.setId(2L);
        doctor.setFullName("Dr. Karthik S");
        doctor.setRole("DOCTOR");

        when(selectionService.listAuthorizedProfessionals()).thenReturn(Map.of(
                "nurseCareManagers", List.of(nurse),
                "doctors", List.of(doctor)
        ));

        mockMvc.perform(get("/api/selection/professionals")
                        .header("X-User-Role", "PATIENT"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nurseCareManagers[0].fullName").value("Nurse Divya R"))
                .andExpect(jsonPath("$.doctors[0].fullName").value("Dr. Karthik S"));

        PatientSelectionRequest nReq = new PatientSelectionRequest();
        nReq.setId(101L);
        nReq.setPatientCode("RL-1042");
        nReq.setProfessionalRole("NURSE");
        nReq.setStatus("PENDING");

        PatientSelectionRequest dReq = new PatientSelectionRequest();
        dReq.setId(102L);
        dReq.setPatientCode("RL-1042");
        dReq.setProfessionalRole("DOCTOR");
        dReq.setStatus("PENDING");

        when(selectionService.submitSelectionRequests(
                eq("RL-1042"), anyString(), any(), any(), eq(3L), eq(2L), anyString()
        )).thenReturn(Map.of(
                "nurseRequest", nReq,
                "doctorRequest", dReq,
                "message", "Requests sent"
        ));

        mockMvc.perform(post("/api/selection/requests")
                        .header("X-User-Role", "PATIENT")
                        .header("X-User-Name", "Aarav Sharma")
                        .header("X-Patient-Code", "RL-1042")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "patientCode", "RL-1042",
                                "patientName", "Aarav Sharma",
                                "nurseId", 3,
                                "doctorId", 2,
                                "requestNote", "Morning follow-up preferred"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.nurseRequest.status").value("PENDING"))
                .andExpect(jsonPath("$.doctorRequest.status").value("PENDING"));
    }

    @Test
    void rbacAndDuplicateGuardsAreEnforced() throws Exception {
        mockMvc.perform(post("/api/selection/requests")
                        .header("X-User-Role", "NURSE")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "patientCode", "RL-1042",
                                "nurseId", 3,
                                "doctorId", 2
                        ))))
                .andExpect(status().isForbidden());

        when(selectionService.submitSelectionRequests(
                eq("RL-1042"), any(), any(), any(), eq(3L), eq(2L), any()
        )).thenThrow(new ResponseStatusException(HttpStatus.CONFLICT, "Duplicate request"));

        mockMvc.perform(post("/api/selection/requests")
                        .header("X-User-Role", "PATIENT")
                        .header("X-Patient-Code", "RL-1042")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "patientCode", "RL-1042",
                                "nurseId", 3,
                                "doctorId", 2
                        ))))
                .andExpect(status().isConflict());
    }

    @Test
    void cliniciansRespondAndPatientCannotRespond() throws Exception {
        PatientSelectionRequest accepted = new PatientSelectionRequest();
        accepted.setId(101L);
        accepted.setStatus("ACCEPTED");

        when(selectionService.respondToRequest(
                eq(101L), eq("ACCEPTED"), any(), eq(CareRole.NURSE), eq(3L), eq("Nurse Divya R")
        )).thenReturn(accepted);

        mockMvc.perform(patch("/api/selection/requests/101/respond")
                        .header("X-User-Role", "NURSE")
                        .header("X-User-Name", "Nurse Divya R")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "decision", "ACCEPTED",
                                "responseNote", "Welcoming patient to shift queue"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACCEPTED"));

        mockMvc.perform(patch("/api/selection/requests/101/respond")
                        .header("X-User-Role", "PATIENT")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("decision", "ACCEPTED"))))
                .andExpect(status().isForbidden());

        when(selectionService.respondToRequest(
                eq(102L), eq("REJECTED"), any(), eq(CareRole.DOCTOR), eq(99L), eq("Other Doc")
        )).thenThrow(new ResponseStatusException(HttpStatus.FORBIDDEN, "Not assigned to you"));

        mockMvc.perform(patch("/api/selection/requests/102/respond")
                        .header("X-User-Role", "DOCTOR")
                        .header("X-User-Name", "Other Doc")
                        .header("X-User-Id", "99")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("decision", "REJECTED"))))
                .andExpect(status().isForbidden());
    }

    @Test
    void smsGatewayStatusAndTestEndpointsWork() throws Exception {
        when(notificationDispatcher.getSmsGatewayStatus()).thenReturn(Map.of(
                "provider", "TEXTBEE",
                "configured", true,
                "ready", true,
                "activeDeviceId", "dev_123"
        ));

        mockMvc.perform(get("/api/selection/sms-status")
                        .header("X-User-Role", "PATIENT"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("TEXTBEE"))
                .andExpect(jsonPath("$.ready").value(true));

        AppNotification smsLog = new AppNotification();
        smsLog.setId(501L);
        smsLog.setChannel("SMS");
        smsLog.setDeliveryStatus("DELIVERED");
        smsLog.setRecipientPhone("+919876543210");

        when(notificationDispatcher.sendTestSms(
                eq("+919876543210"), anyString(), any(), eq("PATIENT"), any()
        )).thenReturn(smsLog);

        mockMvc.perform(post("/api/selection/sms-test")
                        .header("X-User-Role", "PATIENT")
                        .header("X-User-Name", "Aarav Sharma")
                        .header("X-Patient-Code", "RL-1042")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "phoneNumber", "+919876543210",
                                "message", "RiskLens SMS verification"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.channel").value("SMS"))
                .andExpect(jsonPath("$.deliveryStatus").value("DELIVERED"));
    }
}
