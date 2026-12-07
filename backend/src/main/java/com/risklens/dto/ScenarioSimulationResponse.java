package com.risklens.dto;

import java.util.List;

public record ScenarioSimulationResponse(
        AssessmentResponse baseline,
        MlPredictResponse scenario,
        double scoreDifference,
        double percentChange,
        List<FactorShiftDto> factorsReducingRisk,
        List<FactorShiftDto> factorsIncreasingRisk,
        String disclaimer
) {
    public record FactorShiftDto(
            String feature,
            String label,
            double originalValue,
            double scenarioValue,
            double originalContribution,
            double scenarioContribution,
            double contributionDelta
    ) {
    }
}
