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

    @Test
    void rbacEnforcesRolePermissionsAcrossEndpoints() throws Exception {
        RiskAlert acked = new RiskAlert();
        acked.setId(11L);
        acked.setPatientCode("RL-2116A5");
        acked.setStatus("ACKNOWLEDGED");

        RiskAlert resolved = new RiskAlert();
        resolved.setId(11L);
        resolved.setPatientCode("RL-2116A5");
        resolved.setStatus("RESOLVED");

        CareTeamOverviewResponse overview = new CareTeamOverviewResponse(
                Map.of("highRiskAlertsCount", 1),
                List.of(),
                Map.of(),
                List.of(),
                List.of(),
                List.of(),
                Map.of("highRiskThreshold", 65.0)
        );

        when(service.updateAlertStatus(eq(11L), any(AlertStatusRequest.class))).thenReturn(acked, resolved);
        when(service.assignCareTeam(any(AssignCareTeamRequest.class))).thenReturn(overview);
        when(service.getRbacInfo("NURSE")).thenReturn(Map.of("activeRole", "NURSE"));

        // 1. NURSE can acknowledge alert & view RBAC matrix
        mockMvc.perform(get("/api/care-teams/rbac").header("X-User-Role", "NURSE"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.activeRole").value("NURSE"));

        mockMvc.perform(patch("/api/alerts/11/status")
                        .header("X-User-Role", "NURSE")
                        .header("X-User-Name", "Nurse Divya R")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new AlertStatusRequest("ACKNOWLEDGED", "Nurse Divya R"))))
                .andExpect(status().isOk());

        // 2. NURSE is denied (403) resolving alerts, assigning care teams, or changing thresholds
        mockMvc.perform(patch("/api/alerts/11/status")
                        .header("X-User-Role", "NURSE")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new AlertStatusRequest("RESOLVED", "Nurse Divya R"))))
                .andExpect(status().isForbidden());

        AssignCareTeamRequest assignReq = new AssignCareTeamRequest(
                List.of("RL-2116A5"), 1L, 3L, null, "Review", "2026-12-20", true, "Nurse"
        );
        mockMvc.perform(post("/api/care-teams/assign")
                        .header("X-User-Role", "NURSE")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(assignReq)))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/care-teams/evaluate")
                        .header("X-User-Role", "DOCTOR")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"highRiskThreshold\":70,\"escalationDeltaThreshold\":15,\"missedFollowupDays\":90}"))
                .andExpect(status().isForbidden());

        // 3. CARE_MANAGER can assign care team, but cannot resolve alerts
        mockMvc.perform(post("/api/care-teams/assign")
                        .header("X-User-Role", "CARE_MANAGER")
                        .header("X-User-Name", "Arun P")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(assignReq)))
                .andExpect(status().isOk());

        // 4. DOCTOR can resolve alerts
        mockMvc.perform(patch("/api/alerts/11/status")
                        .header("X-User-Role", "DOCTOR")
                        .header("X-User-Name", "Dr. Karthik S")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new AlertStatusRequest("RESOLVED", "Dr. Karthik S"))))
                .andExpect(status().isOk());

        // 5. Unknown role is denied (403)
        mockMvc.perform(get("/api/care-teams/overview").header("X-User-Role", "GUEST"))
                .andExpect(status().isForbidden());
    }
}
