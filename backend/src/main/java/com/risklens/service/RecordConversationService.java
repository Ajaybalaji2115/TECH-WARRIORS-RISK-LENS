package com.risklens.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.risklens.dto.AssessmentResponse;
import com.risklens.dto.ConversationHistoryItemDto;
import com.risklens.dto.MlPredictResponse;
import com.risklens.dto.RecordChatRequest;
import com.risklens.model.CareTeamAssignment;
import com.risklens.model.CareUser;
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

    private static final List<String> PATIENT_CROSS_PATIENT_KEYWORDS = List.of(
            "all high risk", "all high-risk", "high risk patient", "high-risk patient",
            "other patient", "all patient", "every patient", "list patient",
            "which patient", "whose risk", "show patient", "show all patient",
            "compare patient", "patients whose", "patients with", "cohort",
            "everyone", "all users", "pending follow-ups", "other people"
    );

    public List<Map<String, Object>> getAuthorizedPatients(CareUser actor) {
        List<Map<String, Object>> scoped = buildPatientCohortContext(resolveAllowedPatientCodes(actor));
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> ctx : scoped) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("patientCode", ctx.get("patientCode"));
            item.put("patientName", ctx.get("patientName"));
            item.put("latestScore", ctx.get("latestScore"));
            item.put("latestLevel", ctx.get("latestLevel"));
            out.add(item);
        }
        return out;
    }

    public Map<String, Object> askQuestion(RecordChatRequest request, CareUser actor) {
        String role = actor != null && actor.getRole() != null
                ? actor.getRole().trim().toUpperCase(Locale.ROOT)
                : "PATIENT";
        String queryRaw = request.query().trim();
        String queryLow = queryRaw.toLowerCase(Locale.ROOT);

        Set<String> allowedCodes = resolveAllowedPatientCodes(actor);
        List<Map<String, Object>> allCohort = buildPatientCohortContext(null);
        List<Map<String, Object>> patientContexts = buildPatientCohortContext(allowedCodes);

        // 1. Strict PATIENT isolation: only their own record, never other patients / cohort lists
        if ("PATIENT".equals(role)) {
            String ownCode = actor != null && actor.getPatientCode() != null
                    ? actor.getPatientCode().trim().toUpperCase(Locale.ROOT)
                    : "";

            if (PATIENT_CROSS_PATIENT_KEYWORDS.stream().anyMatch(queryLow::contains)) {
                return buildRestrictedChatReply(
                        "For privacy and security, I can only share information about your own health record. I cannot list other patients or show high-risk patient cohorts.",
                        "RBAC_PATIENT_SCOPE",
                        ownCode,
                        actor != null ? actor.getFullName() : "Patient"
                );
            }

            // Block mentioning another patient's code or full name
            for (Map<String, Object> p : allCohort) {
                String pCode = String.valueOf(p.getOrDefault("patientCode", "")).trim().toUpperCase(Locale.ROOT);
                String pName = String.valueOf(p.getOrDefault("patientName", "")).trim().toLowerCase(Locale.ROOT);
                if (!pCode.isEmpty() && !pCode.equals(ownCode)) {
                    boolean mentionsCode = queryLow.contains(pCode.toLowerCase(Locale.ROOT));
                    boolean mentionsName = pName.length() >= 4 && queryLow.contains(pName);
                    if (mentionsCode || mentionsName) {
                        return buildRestrictedChatReply(
                                "For privacy and security, you can only ask questions about your own patient record (" + (ownCode.isEmpty() ? "your profile" : ownCode) + ").",
                                "RBAC_PATIENT_SCOPE",
                                ownCode,
                                actor != null ? actor.getFullName() : "Patient"
                        );
                    }
                }
            }

            if (patientContexts.isEmpty()) {
                return buildRestrictedChatReply(
                        "No clinical risk assessment is recorded for your account yet (" + (ownCode.isEmpty() ? "no patient code" : ownCode) + "). Once your Doctor completes an assessment, you will be able to ask questions about your own record here.",
                        "RBAC_PATIENT_SCOPE",
                        ownCode,
                        actor != null ? actor.getFullName() : "Patient"
                );
            }
        }

        // 2. Strict DOCTOR isolation: only patients assigned to this specific doctor
        if ("DOCTOR".equals(role)) {
            if (patientContexts.isEmpty()) {
                return buildRestrictedChatReply(
                        "You currently have no patients assigned to you. Once a patient is assigned to " + (actor != null ? actor.getFullName() : "you") + ", you will be able to view and query only your assigned patients here.",
                        "RBAC_DOCTOR_SCOPE",
                        null,
                        null
                );
            }

            // If doctor explicitly names a patient NOT assigned to them, refuse!
            for (Map<String, Object> p : allCohort) {
                String pCode = String.valueOf(p.getOrDefault("patientCode", "")).trim().toUpperCase(Locale.ROOT);
                String pName = String.valueOf(p.getOrDefault("patientName", "")).trim().toLowerCase(Locale.ROOT);
                if (allowedCodes != null && !allowedCodes.contains(pCode)) {
                    boolean mentionsCode = !pCode.isEmpty() && queryLow.contains(pCode.toLowerCase(Locale.ROOT));
                    boolean mentionsName = pName.length() >= 4 && queryLow.contains(pName);
                    if (mentionsCode || mentionsName) {
                        return buildRestrictedChatReply(
                                "Access denied: That patient is not assigned to you. As a Doctor, you can only query records for your own assigned patients.",
                                "RBAC_DOCTOR_SCOPE",
                                null,
                                null
                        );
                    }
                }
            }
        }

        // Clamp active_patient_code to authorized scope
        String effectiveActiveCode = request.activePatientCode();
        if ("PATIENT".equals(role)) {
            effectiveActiveCode = actor != null ? actor.getPatientCode() : null;
        } else if ("DOCTOR".equals(role) && allowedCodes != null) {
            if (effectiveActiveCode == null || !allowedCodes.contains(effectiveActiveCode.trim().toUpperCase(Locale.ROOT))) {
                effectiveActiveCode = null;
            }
        }

        List<ConversationQuery> recent = getScopedRecentEntities(allowedCodes, role);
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
        mlPayload.put("query", queryRaw);
        mlPayload.put("active_patient_code", effectiveActiveCode);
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
        saved.setQueryText(queryRaw);
        saved.setVoiceInput(request.voiceInput());
        saved.setIntent(String.valueOf(mlReply.getOrDefault("intent", "GENERAL")));
        saved.setEngineSource(String.valueOf(mlReply.getOrDefault("engine_source", "RULE_BASED")));
        saved.setReplyText(String.valueOf(mlReply.getOrDefault("reply", "")));

        Object patientObj = mlReply.get("patient");
        if (patientObj instanceof Map<?, ?> pMap) {
            saved.setPatientCode(pMap.get("patientCode") != null ? String.valueOf(pMap.get("patientCode")) : null);
            saved.setPatientName(pMap.get("patientName") != null ? String.valueOf(pMap.get("patientName")) : null);
        } else if ("PATIENT".equals(role) && actor != null) {
            saved.setPatientCode(actor.getPatientCode());
            saved.setPatientName(actor.getFullName());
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

    public List<ConversationHistoryItemDto> getHistory(CareUser actor) {
        String role = actor != null && actor.getRole() != null
                ? actor.getRole().trim().toUpperCase(Locale.ROOT)
                : "PATIENT";
        Set<String> allowedCodes = resolveAllowedPatientCodes(actor);
        return getScopedRecentEntities(allowedCodes, role)
                .stream()
                .map(this::toHistoryDto)
                .toList();
    }

    private List<ConversationQuery> getScopedRecentEntities(Set<String> allowedCodes, String role) {
        List<ConversationQuery> all = conversationRepository.findTop30ByOrderByCreatedAtDesc();
        if ("ADMIN".equals(role) || allowedCodes == null) {
            return all;
        }
        if (allowedCodes.isEmpty()) {
            return Collections.emptyList();
        }
        return all.stream()
                .filter(cq -> cq.getPatientCode() != null && allowedCodes.contains(cq.getPatientCode().trim().toUpperCase(Locale.ROOT)))
                .toList();
    }

    private Set<String> resolveAllowedPatientCodes(CareUser actor) {
        if (actor == null || actor.getRole() == null) {
            return Collections.emptySet();
        }
        String role = actor.getRole().trim().toUpperCase(Locale.ROOT);
        if ("ADMIN".equals(role)) {
            return null; // unrestricted cohort access
        }
        if ("PATIENT".equals(role)) {
            String code = actor.getPatientCode();
            if (code == null || code.isBlank()) {
                return Collections.emptySet();
            }
            return Set.of(code.trim().toUpperCase(Locale.ROOT));
        }
        if ("DOCTOR".equals(role)) {
            Set<String> assigned = new HashSet<>();
            for (CareTeamAssignment c : careTeamRepository.findAllByOrderByUpdatedAtDesc()) {
                if (c.getPatientCode() == null || c.getPatientCode().isBlank()) continue;
                boolean matchesId = actor.getId() != null && Objects.equals(actor.getId(), c.getDoctorId());
                boolean matchesName = actor.getFullName() != null
                        && c.getDoctorName() != null
                        && actor.getFullName().trim().equalsIgnoreCase(c.getDoctorName().trim());
                if (matchesId || matchesName) {
                    assigned.add(c.getPatientCode().trim().toUpperCase(Locale.ROOT));
                }
            }
            return assigned;
        }
        return Collections.emptySet();
    }

    private Map<String, Object> buildRestrictedChatReply(String message, String source, String pCode, String pName) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("reply", message);
        out.put("intent", "ACCESS_RESTRICTED");
        out.put("engine_source", source);
        out.put("confidence", 1.0);
        out.put("highlights", List.of());
        out.put("recommendations", List.of());
        out.put("follow_up_suggestions", List.of());
        if (pCode != null && !pCode.isBlank()) {
            out.put("patient", Map.of(
                    "patientCode", pCode,
                    "patientName", pName != null ? pName : pCode
            ));
        }
        return out;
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

    public Map<String, Object> generateCohortBriefing(CareUser actor) {
        List<Map<String, Object>> patientContexts = buildPatientCohortContext(resolveAllowedPatientCodes(actor));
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

    private List<Map<String, Object>> buildPatientCohortContext(Set<String> allowedCodes) {
        if (allowedCodes != null && allowedCodes.isEmpty()) {
            return Collections.emptyList();
        }
        List<PatientAssessment> allAsc = assessmentRepository.findAllByOrderByCreatedAtAsc();
        Map<String, List<PatientAssessment>> grouped = new LinkedHashMap<>();
        for (PatientAssessment pa : allAsc) {
            String key = (pa.getPatientCode() != null && !pa.getPatientCode().isBlank())
                    ? pa.getPatientCode().toUpperCase()
                    : pa.getPatientName().toUpperCase();
            if (allowedCodes != null && !allowedCodes.contains(key)) {
                continue;
            }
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
