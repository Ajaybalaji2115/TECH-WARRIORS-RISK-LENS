package com.risklens;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.risklens.controller.RiskAssessmentController;
import com.risklens.dto.AssessmentRequest;
import com.risklens.dto.AssessmentResponse;
import com.risklens.dto.DashboardStatsResponse;
import com.risklens.dto.MlPredictResponse;
import com.risklens.service.RiskAssessmentService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(RiskAssessmentController.class)
class RiskAssessmentControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockBean
    private RiskAssessmentService service;

    @Test
    void predictAndSaveReturnsCreatedAssessment() throws Exception {
        AssessmentResponse mockResponse = new AssessmentResponse(
                1L,
                "Ramesh Iyer",
                "RL-3195",
                72.0,
                "M",
                16,
                3,
                10,
                18,
                7,
                73.8,
                0.738,
                1,
                "HIGH",
                List.of(new MlPredictResponse.RiskDriverDto("MEDICATION_COUNT", "Active Medications", 18.0, 0.59, 35, "INCREASES_RISK")),
                List.of("Schedule proactive care-team outreach."),
                "LightGBM (risklens_model.pkl)",
                Instant.now()
        );

        when(service.calculateAndSave(any(AssessmentRequest.class))).thenReturn(mockResponse);

        AssessmentRequest req = new AssessmentRequest("Ramesh Iyer", "RL-3195", 72.0, "M", 16, 3, 10, 18, 7);

        mockMvc.perform(post("/api/assessments/predict")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.patientName").value("Ramesh Iyer"))
                .andExpect(jsonPath("$.riskScore").value(73.8))
                .andExpect(jsonPath("$.riskLevel").value("HIGH"));
    }

    @Test
    void statsEndpointReturnsSummary() throws Exception {
        when(service.getStats()).thenReturn(new DashboardStatsResponse(1, 73.8, 1, 0, 0, true, Map.of("model_type", "LGBMClassifier")));

        mockMvc.perform(get("/api/stats"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalAssessments").value(1))
                .andExpect(jsonPath("$.mlServiceOnline").value(true));
    }
}

