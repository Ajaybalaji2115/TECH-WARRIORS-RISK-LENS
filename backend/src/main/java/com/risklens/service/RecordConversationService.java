package com.risklens.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.risklens.dto.AssessmentResponse;
import com.risklens.dto.ConversationHistoryItemDto;
import com.risklens.dto.MlPredictResponse;
import com.risklens.dto.RecordChatRequest;
import com.risklens.model.CareTeamAssignment;
import com.risklens.model.ConversationQuery;
import com.risklens.model.PatientAssessment;
import com.risklens.model.PatientCareNote;
import com.risklens.model.RiskAlert;
import com.risklens.repository.CareTeamAssignmentRepository;
import com.risklens.repository.ConversationQueryRepository;
import com.risklens.repository.PatientAssessmentRepository;
import com.risklens.repository.PatientCareNoteRepository;
import com.risklens.repository.RiskAlertRepository;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

@Service
public class RecordConversationService {

    private final PatientAssessmentRepository assessmentRepository;
    private final RiskAlertRepository alertRepository;
    private final CareTeamAssignmentRepository careTeamRepository;
    private final PatientCareNoteRepository careNoteRepository;
    private final ConversationQueryRepository conversationRepository;
    private final RiskAssessmentService assessmentService;
    private final RestClient mlRestClient;
    private final ObjectMapper objectMapper;

    public RecordConversationService(
            PatientAssessmentRepository assessmentRepository,
            RiskAlertRepository alertRepository,
            CareTeamAssignmentRepository careTeamRepository,
            PatientCareNoteRepository careNoteRepository,
            ConversationQueryRepository conversationRepository,
            RiskAssessmentService assessmentService,
            RestClient mlRestClient,
            ObjectMapper objectMapper
    ) {
        this.assessmentRepository = assessmentRepository;
        this.alertRepository = alertRepository;
        this.careTeamRepository = careTeamRepository;
        this.careNoteRepository = careNoteRepository;
        this.conversationRepository = conversationRepository;
        this.assessmentService = assessmentService;
        this.mlRestClient = mlRestClient;
        this.objectMapper = objectMapper;
    }

    public Map<String, Object> askQuestion(RecordChatRequest request) {
        List<Map<String, Object>> patientContexts = buildPatientCohortContext();

        List<ConversationQuery> recent = conversationRepository.findTop30ByOrderByCreatedAtDesc();
        List<Map<String, String>> recentHistory = new ArrayList<>();
        int start = Math.min(recent.size(), 4);
        for (int i = start - 1; i >= 0; i--) {
            ConversationQuery cq = recent.get(i);
            recentHistory.add(Map.of(
                    "query", cq.getQueryText() != null ? cq.getQueryText() : "",
                    "reply", cq.getReplyText() != null ? cq.getReplyText() : ""
            ));
        }

        Map<String, Object> mlPayload = new LinkedHashMap<>();
        mlPayload.put("query", request.query().trim());
        mlPayload.put("active_patient_code", request.activePatientCode());
        mlPayload.put("preferred_language", request.preferredLanguage());
        mlPayload.put("patients", patientContexts);
        mlPayload.put("recent_history", recentHistory);

        Map<String, Object> mlReply;
        try {
            mlReply = mlRestClient.post()
                    .uri("/chat")
                    .body(mlPayload)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "FastAPI AI conversation service unavailable: " + ex.getMessage(),
                    ex
            );
        }

        if (mlReply == null) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Empty response from FastAPI /chat");
        }

        ConversationQuery saved = new ConversationQuery();
        saved.setQueryText(request.query().trim());
        saved.setVoiceInput(request.voiceInput());
        saved.setIntent(String.valueOf(mlReply.getOrDefault("intent", "GENERAL")));
        saved.setEngineSource(String.valueOf(mlReply.getOrDefault("engine_source", "RULE_BASED")));
        saved.setReplyText(String.valueOf(mlReply.getOrDefault("reply", "")));

        Object patientObj = mlReply.get("patient");
        if (patientObj instanceof Map<?, ?> pMap) {
            saved.setPatientCode(pMap.get("patientCode") != null ? String.valueOf(pMap.get("patientCode")) : null);
            saved.setPatientName(pMap.get("patientName") != null ? String.valueOf(pMap.get("patientName")) : null);
        }

        try {
            saved.setPayloadJson(objectMapper.writeValueAsString(mlReply));
        } catch (Exception ignored) {
            saved.setPayloadJson("{}");
        }

        ConversationQuery persisted = conversationRepository.save(saved);

        Map<String, Object> result = new LinkedHashMap<>(mlReply);
        result.put("historyItem", toHistoryDto(persisted));
        return result;
    }

    public List<ConversationHistoryItemDto> getHistory() {
        return conversationRepository.findTop30ByOrderByCreatedAtDesc()
                .stream()
                .map(this::toHistoryDto)
                .toList();
    }

    public void deleteHistoryItem(Long id) {
        if (!conversationRepository.existsById(id)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Conversation item not found");
        }
        conversationRepository.deleteById(id);
    }

    public void clearHistory() {
        conversationRepository.deleteAll();
    }

    public Map<String, Object> generateCohortBriefing() {
        List<Map<String, Object>> patientContexts = buildPatientCohortContext();
        Map<String, Object> payload = Map.of("patients", patientContexts);
        try {
            Map<String, Object> resp = mlRestClient.post()
                    .uri("/cohort-briefing")
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            return resp != null ? resp : Collections.emptyMap();
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "FastAPI AI Cohort Briefing service unavailable: " + ex.getMessage(),
                    ex
            );
        }
    }

    public Map<String, Object> askPlatformHelp(String question, String userRole, List<Map<String, String>> history) {
        if (question == null || question.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Question is required.");
        }
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("question", question.trim());
        payload.put("user_role", userRole != null ? userRole : "PATIENT");
        payload.put("history", history != null ? history : Collections.emptyList());

        try {
            Map<String, Object> resp = mlRestClient.post()
                    .uri("/platform-help")
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            return resp != null ? resp : Collections.emptyMap();
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "FastAPI Platform Help Chatbot unavailable: " + ex.getMessage(),
                    ex
            );
        }
    }

    private List<Map<String, Object>> buildPatientCohortContext() {
        List<PatientAssessment> allAsc = assessmentRepository.findAllByOrderByCreatedAtAsc();
        Map<String, List<PatientAssessment>> grouped = new LinkedHashMap<>();
        for (PatientAssessment pa : allAsc) {
            String key = (pa.getPatientCode() != null && !pa.getPatientCode().isBlank())
                    ? pa.getPatientCode().toUpperCase()
                    : pa.getPatientName().toUpperCase();
            grouped.computeIfAbsent(key, k -> new ArrayList<>()).add(pa);
        }

        List<RiskAlert> allAlerts = alertRepository.findAllByOrderByTriggeredAtDesc();
        Map<String, Long> activeAlertCountByCode = new HashMap<>();
        for (RiskAlert alert : allAlerts) {
            if (!"RESOLVED".equalsIgnoreCase(alert.getStatus()) && alert.getPatientCode() != null) {
                activeAlertCountByCode.merge(alert.getPatientCode().toUpperCase(), 1L, Long::sum);
            }
        }

        Map<String, String> teamSummaryByCode = new HashMap<>();
        for (CareTeamAssignment c : careTeamRepository.findAllByOrderByUpdatedAtDesc()) {
            List<String> parts = new ArrayList<>();
            if (c.getDoctorName() != null && !c.getDoctorName().isBlank()) parts.add(c.getDoctorName());
            if (c.getNurseName() != null && !c.getNurseName().isBlank()) parts.add("Nurse " + c.getNurseName());
            if (c.getCareManagerName() != null && !c.getCareManagerName().isBlank()) parts.add("CM " + c.getCareManagerName());
            teamSummaryByCode.put(c.getPatientCode().toUpperCase(), String.join(", ", parts));
        }

        List<Map<String, Object>> contexts = new ArrayList<>();
        for (Map.Entry<String, List<PatientAssessment>> entry : grouped.entrySet()) {
            List<PatientAssessment> visits = entry.getValue();
            PatientAssessment latest = visits.get(visits.size() - 1);
            PatientAssessment prev = visits.size() >= 2 ? visits.get(visits.size() - 2) : null;

            AssessmentResponse latestResp = assessmentService.toResponse(latest);

            long openCareNotes = 0;
            try {
                List<PatientCareNote> notes = careNoteRepository.findByPatientCodeIgnoreCaseOrderByCreatedAtDesc(latest.getPatientCode());
                openCareNotes = notes.stream().filter(n -> !"DONE".equalsIgnoreCase(n.getStatus())).count();
            } catch (Exception ignored) {
                openCareNotes = 0;
            }

            long pendingRecs = latestResp.structuredRecommendations() == null ? 0 :
                    latestResp.structuredRecommendations().stream()
                            .filter(r -> "PENDING_REVIEW".equalsIgnoreCase(r.reviewStatus()))
                            .count();

            List<Map<String, Object>> assessmentSummaries = new ArrayList<>();
            for (PatientAssessment v : visits) {
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("id", v.getId());
                row.put("createdAt", v.getCreatedAt() != null ? v.getCreatedAt().toString() : "");
                row.put("riskScore", v.getRiskScore());
                row.put("riskLevel", v.getRiskLevel());
                assessmentSummaries.add(row);
            }

            List<Map<String, Object>> topDrivers = new ArrayList<>();
            if (latestResp.riskDrivers() != null) {
                for (MlPredictResponse.RiskDriverDto d : latestResp.riskDrivers().stream().limit(4).toList()) {
                    topDrivers.add(Map.of(
                            "feature", d.feature(),
                            "label", d.label(),
                            "value", d.value(),
                            "contribution", d.contribution()
                    ));
                }
            }

            Map<String, Object> ctx = new LinkedHashMap<>();
            ctx.put("patientName", latest.getPatientName());
            ctx.put("patientCode", latest.getPatientCode());
            ctx.put("age", latest.getAge());
            ctx.put("gender", latest.getGender());
            ctx.put("previousVisits", latest.getPreviousVisits());
            ctx.put("previousInpatients", latest.getPreviousInpatients());
            ctx.put("conditionCount", latest.getConditionCount());
            ctx.put("medicationCount", latest.getMedicationCount());
            ctx.put("daysSinceLastVisit", latest.getDaysSinceLastVisit());
            ctx.put("latestScore", latest.getRiskScore());
            ctx.put("latestLevel", latest.getRiskLevel());
            ctx.put("previousScore", prev != null ? prev.getRiskScore() : latest.getRiskScore());
            ctx.put("scoreDelta", prev != null ? Math.round((latest.getRiskScore() - prev.getRiskScore()) * 100.0) / 100.0 : 0.0);
            ctx.put("assessments", assessmentSummaries);
            ctx.put("topDrivers", topDrivers);
            ctx.put("topRecommendations", latestResp.recommendations() != null ? latestResp.recommendations() : List.of());
            ctx.put("activeAlertsCount", activeAlertCountByCode.getOrDefault(latest.getPatientCode().toUpperCase(), 0L));
            ctx.put("openCareNotesCount", openCareNotes);
            ctx.put("pendingReviewsCount", pendingRecs);
            ctx.put("careTeamSummary", teamSummaryByCode.getOrDefault(latest.getPatientCode().toUpperCase(), "Unassigned"));
            contexts.add(ctx);
        }

        // Most recently assessed / highest priority first
        contexts.sort((a, b) -> Double.compare(
                ((Number) b.get("latestScore")).doubleValue(),
                ((Number) a.get("latestScore")).doubleValue()
        ));
        return contexts;
    }

    private ConversationHistoryItemDto toHistoryDto(ConversationQuery cq) {
        Map<String, Object> parsed = Collections.emptyMap();
        if (cq.getPayloadJson() != null && !cq.getPayloadJson().isBlank()) {
            try {
                parsed = objectMapper.readValue(cq.getPayloadJson(), new TypeReference<>() {});
            } catch (Exception ignored) {
                parsed = Collections.emptyMap();
            }
        }
        return new ConversationHistoryItemDto(
                cq.getId(),
                cq.getQueryText(),
                cq.getPatientCode(),
                cq.getPatientName(),
                cq.getIntent(),
                cq.getEngineSource(),
                cq.isVoiceInput(),
                cq.getReplyText(),
                parsed,
                cq.getCreatedAt()
        );
    }
}
