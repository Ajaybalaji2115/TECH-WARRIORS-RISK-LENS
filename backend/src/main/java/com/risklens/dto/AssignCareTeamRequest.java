package com.risklens.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

public record AssignCareTeamRequest(
        @NotEmpty(message = "Select at least one patient")
        List<String> patientCodes,

        @NotNull(message = "Doctor assignment is required")
        Long doctorId,

        Long nurseId,

        Long careManagerId,

        @Size(max = 160)
        String nextAction,

        @Size(max = 30)
        String nextActionDate,

        boolean createCarePlan,

        @Size(max = 100)
        String assignedBy
) {
}
