package com.risklens;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.risklens.controller.RiskAssessmentController;
import com.risklens.dto.AssessmentRequest;
import com.risklens.dto.AssessmentResponse;
import com.risklens.dto.DashboardStatsResponse;
import com.risklens.dto.MlPredictResponse;
import com.risklens.dto.PatientPriorityItemDto;
import com.risklens.dto.PatientProfileResponse;
import com.risklens.dto.RecommendationReviewRequest;
import com.risklens.dto.RisingRiskAlertDto;
import com.risklens.dto.RiskTrendResponse;
import com.risklens.dto.ScenarioRequest;
import com.risklens.dto.ScenarioSimulationResponse;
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
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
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

    @Test
    void trendAndRisingAlertsEndpointsReturnData() throws Exception {
        RiskTrendResponse trend = new RiskTrendResponse(
                "RL-1001", "Meera Nair", 2, 72.0, 49.0, 49.0, 23.0, 46.94, 23.0, 46.94,
                "RISING", true, true, "Sudden risk spike (+23.00 pts, +46.9%)",
                List.of(
                        new RiskTrendResponse.TrendPointDto(1L, Instant.parse("2026-11-30T10:00:00Z"), 49.0, 0.49, "MODERATE", 0.0, 0.0, false, "NORMAL"),
                        new RiskTrendResponse.TrendPointDto(2L, Instant.parse("2026-12-07T10:00:00Z"), 72.0, 0.72, "HIGH", 23.0, 46.94, true, "SPIKE")
                ),
                List.of(new RiskTrendResponse.ShapComparisonDto("MEDICATION_COUNT", "Active Medications", 4.0, 18.0, 0.12, 0.59, 0.47))
        );
        when(service.getPatientTrend("RL-1001", null)).thenReturn(trend);
        when(service.getRisingRiskAlerts()).thenReturn(List.of(
                new RisingRiskAlertDto("RL-1001", "Meera Nair", 2, 49.0, 72.0, "MODERATE", "HIGH", 23.0, 46.94, true, "Sudden risk spike", Instant.now())
        ));

        mockMvc.perform(get("/api/assessments/trend").param("patientCode", "RL-1001"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.patientCode").value("RL-1001"))
                .andExpect(jsonPath("$.suddenChangeDetected").value(true))
                .andExpect(jsonPath("$.shapComparison[0].feature").value("MEDICATION_COUNT"));

        mockMvc.perform(get("/api/assessments/alerts/rising"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].patientCode").value("RL-1001"))
                .andExpect(jsonPath("$[0].suddenSpike").value(true));
    }

    @Test
    void simulateScenarioEndpointReturnsComparison() throws Exception {
        AssessmentResponse baseline = new AssessmentResponse(
                1L, "Ajay Balaji", "RL-841585", 54.0, "M", 4, 0, 3, 5, 45,
                49.0, 0.49, 0, "MODERATE", List.of(), List.of(), "LightGBM", Instant.now()
        );
        MlPredictResponse scenario = new MlPredictResponse(
                36.2, 0.362, 0, "MODERATE", List.of(), List.of(), "LightGBM", List.of()
        );
        ScenarioSimulationResponse sim = new ScenarioSimulationResponse(
                baseline,
                scenario,
                -12.8,
                -26.12,
                List.of(new ScenarioSimulationResponse.FactorShiftDto("MEDICATION_COUNT", "Active Medications", 5.0, 2.0, 0.15, -0.10, -0.25)),
                List.of(),
                "Note: This is a model-based simulation that shows an estimated change in risk score. It is for planning and discussion only, not a clinical treatment recommendation."
        );
        when(service.simulateScenario(any(ScenarioRequest.class))).thenReturn(sim);

        ScenarioRequest req = new ScenarioRequest(1L, 54.0, "M", 2, 0, 2, 2, 45);
        mockMvc.perform(post("/api/assessments/simulate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.baseline.riskScore").value(49.0))
                .andExpect(jsonPath("$.scenario.risk_score").value(36.2))
                .andExpect(jsonPath("$.scoreDifference").value(-12.8))
                .andExpect(jsonPath("$.factorsReducingRisk[0].feature").value("MEDICATION_COUNT"));
    }

    @Test
    void reviewRecommendationUpdatesStatus() throws Exception {
        MlPredictResponse.StructuredRecommendationDto approvedRec =
                new MlPredictResponse.StructuredRecommendationDto(
                        "rec-medication-review",
                        "Medication Review",
                        "Review current medications.",
                        "HIGH",
                        "MEDICATION",
                        "MEDICATION_COUNT",
                        0.59,
                        "Active Medications contributed +0.590 SHAP.",
                        "APPROVED",
                        "2026-12-07T06:00:00Z",
                        "Confirmed with pharmacist"
                );
        AssessmentResponse updated = new AssessmentResponse(
                1L, "Ajay Balaji", "RL-841585", 54.0, "M", 4, 0, 3, 5, 45,
                49.0, 0.49, 0, "MODERATE", List.of(), List.of(), List.of(approvedRec),
                "LightGBM", Instant.now()
        );
        when(service.reviewRecommendation(eq(1L), eq("rec-medication-review"), any(RecommendationReviewRequest.class)))
                .thenReturn(updated);

        RecommendationReviewRequest req = new RecommendationReviewRequest("APPROVED", "Confirmed with pharmacist");
        mockMvc.perform(patch("/api/assessments/1/recommendations/rec-medication-review/review")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.structuredRecommendations[0].review_status").value("APPROVED"))
                .andExpect(jsonPath("$.structuredRecommendations[0].clinician_note").value("Confirmed with pharmacist"));
    }

    @Test
    void patientProfileEndpointReturns360View() throws Exception {
        AssessmentResponse latest = new AssessmentResponse(
                1L, "Ajay Balaji", "RL-841585", 54.0, "M", 4, 0, 3, 5, 45,
                49.0, 0.49, 0, "MODERATE", List.of(), List.of(), List.of(), "LightGBM", Instant.now()
        );
        PatientProfileResponse profile = new PatientProfileResponse(
                "RL-841585", "Ajay Balaji", 54.0, "M", 1, 4, 0,
                latest, List.of(latest), null, List.of(), List.of(), List.of()
        );
        when(service.getPatientProfile("RL-841585")).thenReturn(profile);

        mockMvc.perform(get("/api/patients/RL-841585/profile"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.patientCode").value("RL-841585"))
                .andExpect(jsonPath("$.patientName").value("Ajay Balaji"))
                .andExpect(jsonPath("$.latestAssessment.riskScore").value(49.0));
    }

    @Test
    void modelMonitoringEndpointReturnsMetricsAndDataQuality() throws Exception {
        Map<String, Object> mockReport = Map.of(
                "metrics", Map.of("accuracy", 0.959, "roc_auc", 0.9943, "pr_auc", 0.9972),
                "live_data_quality", Map.of("healthScore", 100.0, "healthStatus", "Good")
        );
        when(service.getModelMonitoring()).thenReturn(mockReport);

        mockMvc.perform(get("/api/model/monitoring"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.metrics.accuracy").value(0.959))
                .andExpect(jsonPath("$.live_data_quality.healthStatus").value("Good"));
    }

    @Test
    void rbacEnforcesPermissionsAcrossAssessmentsRecommendationsNotesAndMonitoring() throws Exception {
        RecommendationReviewRequest reviewReq = new RecommendationReviewRequest("APPROVED", "Doctor approved");

        // NURSE & CARE_MANAGER & DOCTOR cannot delete assessments (ADMIN only)
        mockMvc.perform(delete("/api/assessments/1").header("X-User-Role", "DOCTOR"))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/assessments/1").header("X-User-Role", "NURSE"))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/assessments/1").header("X-User-Role", "ADMIN"))
                .andExpect(status().isNoContent());

        // NURSE & CARE_MANAGER cannot review recommendations or view model monitoring
        mockMvc.perform(patch("/api/assessments/1/recommendations/rec-1/review")
                        .header("X-User-Role", "NURSE")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(reviewReq)))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/assessments/1/recommendations/rec-1/review")
                        .header("X-User-Role", "CARE_MANAGER")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(reviewReq)))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/model/monitoring").header("X-User-Role", "CARE_MANAGER"))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/model/monitoring").header("X-User-Role", "NURSE"))
                .andExpect(status().isForbidden());

        // DOCTOR can review recommendations, view monitoring, and delete notes/documents
        when(service.getModelMonitoring()).thenReturn(Map.of("metrics", Map.of("accuracy", 0.96)));
        mockMvc.perform(get("/api/model/monitoring").header("X-User-Role", "DOCTOR"))
                .andExpect(status().isOk());

        mockMvc.perform(delete("/api/patients/RL-1001/care-notes/5").header("X-User-Role", "NURSE"))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/patients/RL-1001/care-notes/5").header("X-User-Role", "DOCTOR"))
                .andExpect(status().isNoContent());

        // Unknown role rejected
        mockMvc.perform(get("/api/stats").header("X-User-Role", "GUEST"))
                .andExpect(status().isForbidden());
    }

    @Test
    void aiOptimizeAndClinicalHandoffEndpointsWorkWithRbac() throws Exception {
        when(service.optimizeCarePath(1L, 35.0)).thenReturn(Map.of(
                "baseline_score", 73.8,
                "options", List.of(Map.of("strategy_name", "Quick Win Intervention", "projected_score", 52.0))
        ));
        when(service.generateClinicalHandoff("RL-3195", "en-US")).thenReturn(Map.of(
                "situation", "Ramesh Iyer presents at HIGH risk.",
                "engine_source", "NVIDIA_NIM"
        ));

        mockMvc.perform(post("/api/assessments/1/ai-optimize")
                        .param("targetScore", "35.0")
                        .header("X-User-Role", "NURSE"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.baseline_score").value(73.8));

        mockMvc.perform(post("/api/patients/RL-3195/ai-handoff")
                        .param("language", "en-US")
                        .header("X-User-Role", "DOCTOR"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.situation").value("Ramesh Iyer presents at HIGH risk."));

        mockMvc.perform(post("/api/assessments/1/ai-optimize")
                        .header("X-User-Role", "GUEST"))
                .andExpect(status().isForbidden());

        when(service.extractClinicalNote("66yo female with 11 meds and 2 inpatient stays"))
                .thenReturn(Map.of("age", 66.0, "gender", "F", "medication_count", 11));
        mockMvc.perform(post("/api/assessments/ai-extract")
                        .header("X-User-Role", "NURSE")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"noteText\":\"66yo female with 11 meds and 2 inpatient stays\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.age").value(66.0));

        when(service.analyzeMedSafety(1L, "Furosemide, Lisinopril"))
                .thenReturn(Map.of("polypharmacy_grade", "HIGH"));
        when(service.forecastTrajectory("RL-3195"))
                .thenReturn(Map.of("baseline_score", 73.8, "status_quo_day90", 81.2));

        mockMvc.perform(post("/api/assessments/1/ai-med-safety")
                        .header("X-User-Role", "CARE_MANAGER")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"medicationsText\":\"Furosemide, Lisinopril\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.polypharmacy_grade").value("HIGH"));

        mockMvc.perform(post("/api/patients/RL-3195/ai-forecast")
                        .header("X-User-Role", "DOCTOR"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status_quo_day90").value(81.2));

        PatientPriorityItemDto pItem = new PatientPriorityItemDto(
                1, "RL-3195", "Ramesh Iyer", 1L, 72.0, "M",
                73.8, "HIGH", 82.0, 76.7, "IMMEDIATE",
                16, 3, 10, 18, 7, 15.0, 2, 1, true, true, 2,
                List.of("3 inpatient stays (+30)"), "Score Tie (73.8) — See FIRST", Instant.now()
        );
        when(service.getPrioritizedPatientQueue("tie_break")).thenReturn(List.of(pItem));
        mockMvc.perform(get("/api/assessments/priority-queue")
                        .param("mode", "tie_break")
                        .header("X-User-Role", "DOCTOR"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].priorityRank").value(1))
                .andExpect(jsonPath("$[0].urgencyTier").value("IMMEDIATE"))
                .andExpect(jsonPath("$[0].hasSameScoreTie").value(true));
    }
}

