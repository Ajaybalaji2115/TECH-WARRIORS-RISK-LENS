package com.risklens;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.risklens.controller.AlertsCareTeamController;
import com.risklens.dto.AlertStatusRequest;
import com.risklens.dto.AssignCareTeamRequest;
import com.risklens.dto.CareTeamOverviewResponse;
import com.risklens.model.CareUser;
import com.risklens.model.RiskAlert;
import com.risklens.service.AlertsCareTeamService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.Map;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(AlertsCareTeamController.class)
class AlertsCareTeamControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockBean
    private AlertsCareTeamService service;

    @Test
    void overviewAndAssignEndpointsWork() throws Exception {
        CareUser doc = new CareUser();
        doc.setId(1L);
        doc.setFullName("Dr. Karthik S");
        doc.setRole("DOCTOR");

        CareTeamOverviewResponse overview = new CareTeamOverviewResponse(
                Map.of("highRiskAlertsCount", 1, "assignedPatientsCount", 1),
                List.of(),
                Map.of("doctors", List.of(doc)),
                List.of(),
                List.of(),
                List.of(),
                Map.of("highRiskThreshold", 65.0)
        );

        when(service.getOverview()).thenReturn(overview);
        when(service.assignCareTeam(any(AssignCareTeamRequest.class))).thenReturn(overview);

        mockMvc.perform(get("/api/care-teams/overview"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kpis.highRiskAlertsCount").value(1))
                .andExpect(jsonPath("$.staff.doctors[0].fullName").value("Dr. Karthik S"));

        AssignCareTeamRequest req = new AssignCareTeamRequest(
                List.of("RL-841585"), 1L, 3L, 5L, "Follow-up check", "2026-12-14", true, "Admin"
        );
        mockMvc.perform(post("/api/care-teams/assign")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kpis.assignedPatientsCount").value(1));
    }

    @Test
    void alertStatusUpdateWorks() throws Exception {
        RiskAlert alert = new RiskAlert();
        alert.setId(10L);
        alert.setPatientCode("RL-841585");
        alert.setStatus("ACKNOWLEDGED");

        when(service.updateAlertStatus(eq(10L), any(AlertStatusRequest.class))).thenReturn(alert);

        mockMvc.perform(patch("/api/alerts/10/status")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new AlertStatusRequest("ACKNOWLEDGED", "Admin"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACKNOWLEDGED"));
    }
}
