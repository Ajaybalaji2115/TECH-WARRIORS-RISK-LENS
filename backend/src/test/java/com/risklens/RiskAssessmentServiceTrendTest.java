package com.risklens;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.risklens.dto.MlPredictResponse;
import com.risklens.dto.PatientPriorityItemDto;
import com.risklens.dto.RisingRiskAlertDto;
import com.risklens.dto.RiskTrendResponse;
import com.risklens.model.PatientAssessment;
import com.risklens.repository.PatientAssessmentRepository;
import com.risklens.service.RiskAssessmentService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RiskAssessmentServiceTrendTest {

    @Mock
    private PatientAssessmentRepository repository;

    @Mock
    private RestClient mlRestClient;

    private RiskAssessmentService service;
    private final ObjectMapper objectMapper = new ObjectMapper();

    @BeforeEach
    void setUp() {
        service = new RiskAssessmentService(repository, mlRestClient, objectMapper);
    }

    @Test
    void buildsTrendWithPercentageChangeSuddenSpikeAndShapComparison() throws Exception {
        PatientAssessment a1 = assessment(1L, "RL-1001", "Meera Nair", 28.0, "LOW", "2026-11-01T10:00:00Z", 0.05, -0.20);
        PatientAssessment a2 = assessment(2L, "RL-1001", "Meera Nair", 49.0, "MODERATE", "2026-11-30T10:00:00Z", 0.18, 0.10);
        PatientAssessment a3 = assessment(3L, "RL-1001", "Meera Nair", 72.0, "HIGH", "2026-12-07T10:00:00Z", 0.62, 0.45);

        when(repository.findByPatientCodeIgnoreCaseOrderByCreatedAtAsc("RL-1001"))
                .thenReturn(List.of(a1, a2, a3));

        RiskTrendResponse trend = service.getPatientTrend("RL-1001", null);

        assertEquals(3, trend.totalAssessments());
        assertEquals(72.0, trend.latestScore());
        assertEquals(49.0, trend.previousScore());
        assertEquals(23.0, trend.deltaFromPrevious());
        assertEquals(46.94, trend.percentChangeFromPrevious());
        assertEquals("RISING", trend.trendDirection());
        assertTrue(trend.significantIncrease());
        assertTrue(trend.suddenChangeDetected());
        assertEquals("SPIKE", trend.timeline().get(2).changeType());

        assertFalse(trend.shapComparison().isEmpty());
        RiskTrendResponse.ShapComparisonDto topShift = trend.shapComparison().get(0);
        assertEquals("MEDICATION_COUNT", topShift.feature());
        assertEquals(0.44, topShift.contributionDelta());
    }

    @Test
    void detectsRisingRiskPatientsAcrossPortfolio() throws Exception {
        PatientAssessment stable1 = assessment(1L, "RL-2001", "Stable Patient", 30.0, "LOW", "2026-11-01T10:00:00Z", 0.0, 0.0);
        PatientAssessment stable2 = assessment(2L, "RL-2001", "Stable Patient", 31.0, "LOW", "2026-12-01T10:00:00Z", 0.0, 0.0);

        PatientAssessment rising1 = assessment(3L, "RL-2002", "Rising Patient", 35.0, "MODERATE", "2026-11-15T10:00:00Z", 0.1, 0.1);
        PatientAssessment rising2 = assessment(4L, "RL-2002", "Rising Patient", 72.0, "HIGH", "2026-12-07T10:00:00Z", 0.6, 0.4);

        when(repository.findAllByOrderByCreatedAtAsc()).thenReturn(List.of(stable1, stable2, rising1, rising2));

        List<RisingRiskAlertDto> alerts = service.getRisingRiskAlerts();
        assertEquals(1, alerts.size());
        assertEquals("RL-2002", alerts.get(0).patientCode());
        assertEquals(37.0, alerts.get(0).deltaPoints());
        assertTrue(alerts.get(0).suddenSpike());
    }

    @Test
    void tieBreaksIdenticalRiskScoresByClinicalAcuity() throws Exception {
        // Patient B: Predicted score 74.0, zero inpatient stays, mild chronic burden, stable
        PatientAssessment patientB = assessment(10L, "RL-B", "Stable Chronic", 74.0, "HIGH", "2026-12-07T10:00:00Z", 0.3, 0.2);
        patientB.setPreviousInpatients(0);
        patientB.setConditionCount(2);
        patientB.setMedicationCount(3);
        patientB.setDaysSinceLastVisit(120);
        patientB.setAge(55.0);

        // Patient A: Exact same 74.0 score, BUT 3 inpatient stays, 8 conditions, 14 meds, 5 days post-discharge, +24 surge
        PatientAssessment patientA_prev = assessment(11L, "RL-A", "Acute Surge Patient", 50.0, "MODERATE", "2026-11-20T10:00:00Z", 0.2, 0.1);
        PatientAssessment patientA_curr = assessment(12L, "RL-A", "Acute Surge Patient", 74.0, "HIGH", "2026-12-07T10:00:00Z", 0.6, 0.3);
        patientA_curr.setPreviousInpatients(3);
        patientA_curr.setConditionCount(8);
        patientA_curr.setMedicationCount(14);
        patientA_curr.setDaysSinceLastVisit(5);
        patientA_curr.setAge(73.0);

        when(repository.findAllByOrderByCreatedAtAsc()).thenReturn(List.of(patientB, patientA_prev, patientA_curr));

        List<PatientPriorityItemDto> queue = service.getPrioritizedPatientQueue("tie_break");
        assertEquals(2, queue.size());

        // Patient A must be ranked #1 ahead of Patient B despite identical 74.0 predicted score
        PatientPriorityItemDto first = queue.get(0);
        PatientPriorityItemDto second = queue.get(1);
        assertEquals("RL-A", first.patientCode());
        assertEquals(1, first.priorityRank());
        assertEquals("IMMEDIATE", first.urgencyTier());
        assertTrue(first.hasSameScoreTie());
        assertEquals(2, first.tieGroupSize());
        assertTrue(first.clinicalAcuityScore() > second.clinicalAcuityScore());
        assertTrue(first.tieBreakerReason().contains("See FIRST"));
        assertEquals("RL-B", second.patientCode());
        assertEquals(2, second.priorityRank());
    }

    private PatientAssessment assessment(
            Long id,
            String code,
            String name,
            double score,
            String level,
            String ts,
            double medContrib,
            double ageContrib
    ) throws Exception {
        PatientAssessment a = new PatientAssessment();
        a.setId(id);
        a.setPatientCode(code);
        a.setPatientName(name);
        a.setAge(65.0);
        a.setGender("F");
        a.setPreviousVisits(5);
        a.setPreviousInpatients(1);
        a.setConditionCount(4);
        a.setMedicationCount(12);
        a.setDaysSinceLastVisit(14);
        a.setRiskScore(score);
        a.setRiskProbability(score / 100.0);
        a.setPredictedClass(score >= 50 ? 1 : 0);
        a.setRiskLevel(level);
        a.setCreatedAt(Instant.parse(ts));
        List<MlPredictResponse.RiskDriverDto> drivers = List.of(
                new MlPredictResponse.RiskDriverDto("MEDICATION_COUNT", "Active Medications", 12.0, medContrib, 35, "INCREASES_RISK"),
                new MlPredictResponse.RiskDriverDto("AGE", "Patient Age (yrs)", 65.0, ageContrib, 43, "INCREASES_RISK")
        );
        a.setRiskDriversJson(objectMapper.writeValueAsString(drivers));
        a.setRecommendationsJson("[]");
        return a;
    }
}
