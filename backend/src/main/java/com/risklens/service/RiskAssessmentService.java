package com.risklens.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.risklens.dto.*;
import com.risklens.model.CareTeamAssignment;
import com.risklens.model.PatientAssessment;
import com.risklens.model.PatientCareNote;
import com.risklens.model.PatientDocument;
import com.risklens.model.RiskAlert;
import com.risklens.repository.CareTeamAssignmentRepository;
import com.risklens.repository.PatientAssessmentRepository;
import com.risklens.repository.PatientCareNoteRepository;
import com.risklens.repository.PatientDocumentRepository;
import com.risklens.repository.RiskAlertRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

@Service
public class RiskAssessmentService {

    private final PatientAssessmentRepository repository;
    private final PatientCareNoteRepository careNoteRepository;
    private final PatientDocumentRepository documentRepository;
    private final RestClient mlRestClient;
    private final ObjectMapper objectMapper;

    @Autowired(required = false)
    private AlertsCareTeamService alertsCareTeamService;

    @Autowired(required = false)
    private RiskAlertRepository riskAlertRepository;

    @Autowired(required = false)
    private CareTeamAssignmentRepository careTeamAssignmentRepository;

    public RiskAssessmentService(
            PatientAssessmentRepository repository,
            RestClient mlRestClient,
            ObjectMapper objectMapper
    ) {
        this(repository, null, null, mlRestClient, objectMapper);
    }

    @Autowired
    public RiskAssessmentService(
            PatientAssessmentRepository repository,
            PatientCareNoteRepository careNoteRepository,
            PatientDocumentRepository documentRepository,
            RestClient mlRestClient,
            ObjectMapper objectMapper
    ) {
        this.repository = repository;
        this.careNoteRepository = careNoteRepository;
        this.documentRepository = documentRepository;
        this.mlRestClient = mlRestClient;
        this.objectMapper = objectMapper;
    }

    private static final double SUDDEN_DELTA_THRESHOLD = 12.0;
    private static final double SUDDEN_PCT_THRESHOLD = 25.0;
    private static final double SIGNIFICANT_RISE_DELTA = 10.0;
    private static final double SIGNIFICANT_RISE_PCT = 20.0;

    public AssessmentResponse calculateAndSave(AssessmentRequest request) {
        String trimmedName = request.patientName().trim();
        String normalizedGender = request.gender().toUpperCase().startsWith("F") ? "F" : "M";
        String patientCode;
        if (request.patientCode() != null && !request.patientCode().isBlank()) {
            patientCode = request.patientCode().trim().toUpperCase();
        } else {
            patientCode = repository.findFirstByPatientNameIgnoreCaseOrderByCreatedAtDesc(trimmedName)
                    .map(PatientAssessment::getPatientCode)
                    .orElseGet(() -> "RL-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase());
        }

        MlPredictRequest mlRequest = new MlPredictRequest(
                request.age(),
                request.previousVisits(),
                request.previousInpatients(),
                request.conditionCount(),
                request.medicationCount(),
                request.daysSinceLastVisit(),
                normalizedGender
        );

        MlPredictResponse mlResponse;
        try {
            mlResponse = mlRestClient.post()
                    .uri("/predict")
                    .body(mlRequest)
                    .retrieve()
                    .body(MlPredictResponse.class);
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "FastAPI ML inference service is unavailable: " + ex.getMessage(),
                    ex
            );
        }

        if (mlResponse == null) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Empty response from ML service");
        }

        PatientAssessment entity = new PatientAssessment();
        entity.setPatientName(trimmedName);
        entity.setPatientCode(patientCode);
        entity.setAge(request.age());
        entity.setGender(normalizedGender);
        entity.setPreviousVisits(request.previousVisits());
        entity.setPreviousInpatients(request.previousInpatients());
        entity.setConditionCount(request.conditionCount());
        entity.setMedicationCount(request.medicationCount());
        entity.setDaysSinceLastVisit(request.daysSinceLastVisit());
        entity.setRiskScore(mlResponse.riskScore());
        entity.setRiskProbability(mlResponse.riskProbability());
        entity.setPredictedClass(mlResponse.predictedClass());
        entity.setRiskLevel(mlResponse.riskLevel());
        entity.setModelName(mlResponse.modelName());
        entity.setRiskDriversJson(toJson(mlResponse.riskDrivers()));
        entity.setRecommendationsJson(toJson(mlResponse.recommendations()));
        entity.setStructuredRecommendationsJson(toJson(
                mlResponse.structuredRecommendations() != null ? mlResponse.structuredRecommendations() : Collections.emptyList()
        ));
        if (request.assessedAt() != null) {
            entity.setCreatedAt(request.assessedAt());
        }

        PatientAssessment saved = repository.save(entity);
        if (alertsCareTeamService != null) {
            alertsCareTeamService.evaluateAllPatientsInternal();
        }
        return toResponse(saved);
    }

    public List<AssessmentResponse> listAssessments(String query) {
        List<PatientAssessment> items = (query != null && !query.isBlank())
                ? repository.findByPatientNameContainingIgnoreCaseOrPatientCodeContainingIgnoreCaseOrderByCreatedAtDesc(
                        query.trim(), query.trim()
                )
                : repository.findAllByOrderByCreatedAtDesc();

        return items.stream().map(this::toResponse).toList();
    }

    public AssessmentResponse getAssessment(Long id) {
        PatientAssessment entity = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Assessment not found"));
        return toResponse(entity);
    }

    public void deleteAssessment(Long id) {
        if (!repository.existsById(id)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Assessment not found");
        }
        repository.deleteById(id);
    }

    public DashboardStatsResponse getStats() {
        List<PatientAssessment> all = repository.findAll();
        long total = all.size();
        double avgScore = total == 0
                ? 0.0
                : Math.round(all.stream().mapToDouble(PatientAssessment::getRiskScore).average().orElse(0.0) * 100.0) / 100.0;
        long high = all.stream().filter(a -> "HIGH".equalsIgnoreCase(a.getRiskLevel())).count();
        long moderate = all.stream().filter(a -> "MODERATE".equalsIgnoreCase(a.getRiskLevel())).count();
        long low = all.stream().filter(a -> "LOW".equalsIgnoreCase(a.getRiskLevel())).count();

        boolean mlOnline = false;
        Map<String, Object> modelInfo = Collections.emptyMap();
        try {
            modelInfo = mlRestClient.get()
                    .uri("/model-info")
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            mlOnline = modelInfo != null && !modelInfo.isEmpty();
        } catch (Exception ignored) {
            mlOnline = false;
        }

        return new DashboardStatsResponse(total, avgScore, high, moderate, low, mlOnline, modelInfo != null ? modelInfo : Collections.emptyMap());
    }

    public ScenarioSimulationResponse simulateScenario(ScenarioRequest request) {
        PatientAssessment baselineEntity = repository.findById(request.baselineAssessmentId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Baseline assessment not found"));
        AssessmentResponse baseline = toResponse(baselineEntity);

        String normalizedGender = request.gender().toUpperCase().startsWith("F") ? "F" : "M";
        MlPredictRequest mlRequest = new MlPredictRequest(
                request.age(),
                request.previousVisits(),
                request.previousInpatients(),
                request.conditionCount(),
                request.medicationCount(),
                request.daysSinceLastVisit(),
                normalizedGender
        );

        MlPredictResponse scenarioResponse;
        try {
            scenarioResponse = mlRestClient.post()
                    .uri("/predict?use_llm=false")
                    .body(mlRequest)
                    .retrieve()
                    .body(MlPredictResponse.class);
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "FastAPI ML inference service is unavailable: " + ex.getMessage(),
                    ex
            );
        }

        if (scenarioResponse == null) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Empty response from ML service");
        }

        double scoreDiff = round2(scenarioResponse.riskScore() - baseline.riskScore());
        double pctChange = computePercentChange(baseline.riskScore(), scenarioResponse.riskScore());

        Map<String, MlPredictResponse.RiskDriverDto> baseMap = new LinkedHashMap<>();
        for (MlPredictResponse.RiskDriverDto d : baseline.riskDrivers()) {
            baseMap.put(d.feature(), d);
        }

        List<ScenarioSimulationResponse.FactorShiftDto> reducing = new ArrayList<>();
        List<ScenarioSimulationResponse.FactorShiftDto> increasing = new ArrayList<>();

        for (MlPredictResponse.RiskDriverDto scenDriver : scenarioResponse.riskDrivers()) {
            MlPredictResponse.RiskDriverDto baseDriver = baseMap.get(scenDriver.feature());
            double origVal = baseDriver != null ? baseDriver.value() : 0.0;
            double origContrib = baseDriver != null ? baseDriver.contribution() : 0.0;
            double delta = Math.round((scenDriver.contribution() - origContrib) * 10000.0) / 10000.0;

            ScenarioSimulationResponse.FactorShiftDto shift = new ScenarioSimulationResponse.FactorShiftDto(
                    scenDriver.feature(),
                    scenDriver.label(),
                    origVal,
                    scenDriver.value(),
                    origContrib,
                    scenDriver.contribution(),
                    delta
            );
            if (delta < -0.001) {
                reducing.add(shift);
            } else if (delta > 0.001) {
                increasing.add(shift);
            }
        }

        reducing.sort(Comparator.comparingDouble(ScenarioSimulationResponse.FactorShiftDto::contributionDelta));
        increasing.sort(Comparator.comparingDouble(ScenarioSimulationResponse.FactorShiftDto::contributionDelta).reversed());

        String disclaimer = "Note: This is a model-based simulation that shows an estimated change in risk score. "
                + "It is for planning and discussion only, not a clinical treatment recommendation.";

        return new ScenarioSimulationResponse(
                baseline,
                scenarioResponse,
                scoreDiff,
                pctChange,
                reducing,
                increasing,
                disclaimer
        );
    }

    public RiskTrendResponse getPatientTrend(String patientCode, String patientName) {
        List<PatientAssessment> records;
        if (patientCode != null && !patientCode.isBlank()) {
            records = repository.findByPatientCodeIgnoreCaseOrderByCreatedAtAsc(patientCode.trim());
        } else if (patientName != null && !patientName.isBlank()) {
            records = repository.findByPatientNameIgnoreCaseOrderByCreatedAtAsc(patientName.trim());
        } else {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Either patientCode or patientName is required");
        }

        if (records.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No assessments found for patient");
        }

        return buildTrendResponse(records);
    }

    public List<RisingRiskAlertDto> getRisingRiskAlerts() {
        List<PatientAssessment> allAsc = repository.findAllByOrderByCreatedAtAsc();
        Map<String, List<PatientAssessment>> byPatient = new LinkedHashMap<>();
        for (PatientAssessment item : allAsc) {
            String key = item.getPatientCode() != null && !item.getPatientCode().isBlank()
                    ? item.getPatientCode().trim().toUpperCase()
                    : item.getPatientName().trim().toLowerCase();
            byPatient.computeIfAbsent(key, k -> new ArrayList<>()).add(item);
        }

        List<RisingRiskAlertDto> alerts = new ArrayList<>();
        for (List<PatientAssessment> history : byPatient.values()) {
            if (history.size() < 2) {
                continue;
            }
            PatientAssessment prev = history.get(history.size() - 2);
            PatientAssessment latest = history.get(history.size() - 1);
            double delta = round2(latest.getRiskScore() - prev.getRiskScore());
            double pct = computePercentChange(prev.getRiskScore(), latest.getRiskScore());
            boolean escalatedToHigh = !"HIGH".equalsIgnoreCase(prev.getRiskLevel())
                    && "HIGH".equalsIgnoreCase(latest.getRiskLevel());
            boolean significant = delta >= SIGNIFICANT_RISE_DELTA || pct >= SIGNIFICANT_RISE_PCT || escalatedToHigh;
            if (!significant) {
                continue;
            }

            boolean suddenSpike = delta >= SUDDEN_DELTA_THRESHOLD || pct >= SUDDEN_PCT_THRESHOLD
                    || tierRank(latest.getRiskLevel()) > tierRank(prev.getRiskLevel());
            String summary = buildAlertSummary(delta, pct, prev.getRiskLevel(), latest.getRiskLevel(), suddenSpike);

            alerts.add(new RisingRiskAlertDto(
                    latest.getPatientCode(),
                    latest.getPatientName(),
                    history.size(),
                    prev.getRiskScore(),
                    latest.getRiskScore(),
                    prev.getRiskLevel(),
                    latest.getRiskLevel(),
                    delta,
                    pct,
                    suddenSpike,
                    summary,
                    latest.getCreatedAt()
            ));
        }

        alerts.sort(Comparator.comparingDouble(RisingRiskAlertDto::deltaPoints).reversed());
        return alerts;
    }

    /**
     * Intelligent Clinical Patient Prioritization Engine:
     * Orders patients for Physician triage so patients with identical predicted LightGBM
     * risk scores are decisively ranked by acute clinical acuity (inpatient hospitalizations,
     * post-discharge transition window, active conditions, polypharmacy, risk velocity, age,
     * active alerts, and open care tasks).
     */
    public List<PatientPriorityItemDto> getPrioritizedPatientQueue(String mode) {
        List<PatientAssessment> allAsc = repository.findAllByOrderByCreatedAtAsc();
        Map<String, List<PatientAssessment>> byPatient = new LinkedHashMap<>();
        for (PatientAssessment item : allAsc) {
            String key = item.getPatientCode() != null && !item.getPatientCode().isBlank()
                    ? item.getPatientCode().trim().toUpperCase()
                    : item.getPatientName().trim().toLowerCase();
            byPatient.computeIfAbsent(key, k -> new ArrayList<>()).add(item);
        }

        Map<String, Long> activeAlertsByCode = new HashMap<>();
        if (riskAlertRepository != null) {
            for (RiskAlert alert : riskAlertRepository.findAllByOrderByTriggeredAtDesc()) {
                if (!"RESOLVED".equalsIgnoreCase(alert.getStatus()) && alert.getPatientCode() != null) {
                    activeAlertsByCode.merge(alert.getPatientCode().trim().toUpperCase(), 1L, Long::sum);
                }
            }
        }

        Set<String> assignedCodes = new HashSet<>();
        if (careTeamAssignmentRepository != null) {
            for (CareTeamAssignment asgn : careTeamAssignmentRepository.findAllByOrderByUpdatedAtDesc()) {
                if (asgn.getPatientCode() != null) {
                    assignedCodes.add(asgn.getPatientCode().trim().toUpperCase());
                }
            }
        }

        List<PatientPriorityItemDto> items = new ArrayList<>();
        Map<Long, List<PatientPriorityItemDto>> tieGroups = new HashMap<>();

        for (List<PatientAssessment> history : byPatient.values()) {
            PatientAssessment latest = history.get(history.size() - 1);
            PatientAssessment prev = history.size() >= 2 ? history.get(history.size() - 2) : null;
            double delta = prev != null ? round2(latest.getRiskScore() - prev.getRiskScore()) : 0.0;
            String code = latest.getPatientCode() != null ? latest.getPatientCode().trim().toUpperCase() : "";

            int openNotes = 0;
            if (careNoteRepository != null && !code.isBlank()) {
                try {
                    openNotes = (int) careNoteRepository
                            .findByPatientCodeIgnoreCaseOrderByCreatedAtDesc(code)
                            .stream()
                            .filter(n -> !"COMPLETED".equalsIgnoreCase(n.getStatus()))
                            .count();
                } catch (Exception ignored) {
                    openNotes = 0;
                }
            }

            int activeAlerts = activeAlertsByCode.getOrDefault(code, 0L).intValue();
            boolean teamAssigned = assignedCodes.contains(code);

            PatientPriorityItemDto scored = buildPriorityItem(
                    latest, delta, activeAlerts, openNotes, teamAssigned
            );
            items.add(scored);
            long scoreBucket = Math.round(scored.riskScore() * 10.0);
            tieGroups.computeIfAbsent(scoreBucket, k -> new ArrayList<>()).add(scored);
        }

        boolean acuityWeighted = "acuity_weighted".equalsIgnoreCase(mode);
        Comparator<PatientPriorityItemDto> cmp = acuityWeighted
                ? Comparator.comparingDouble(PatientPriorityItemDto::compositePriorityScore).reversed()
                        .thenComparing(Comparator.comparingDouble(PatientPriorityItemDto::clinicalAcuityScore).reversed())
                        .thenComparing(Comparator.comparingDouble(PatientPriorityItemDto::riskScore).reversed())
                : Comparator.comparingLong((PatientPriorityItemDto it) -> Math.round(it.riskScore() * 10.0)).reversed()
                        .thenComparing(Comparator.comparingDouble(PatientPriorityItemDto::clinicalAcuityScore).reversed())
                        .thenComparing(Comparator.comparingInt(PatientPriorityItemDto::previousInpatients).reversed())
                        .thenComparing(Comparator.comparingDouble(PatientPriorityItemDto::latestDelta).reversed())
                        .thenComparing(Comparator.comparingInt(PatientPriorityItemDto::conditionCount).reversed())
                        .thenComparing(Comparator.comparingInt(PatientPriorityItemDto::medicationCount).reversed())
                        .thenComparing(Comparator.comparingDouble(PatientPriorityItemDto::age).reversed());

        items.sort(cmp);

        List<PatientPriorityItemDto> ranked = new ArrayList<>(items.size());
        for (int i = 0; i < items.size(); i++) {
            PatientPriorityItemDto it = items.get(i);
            long bucket = Math.round(it.riskScore() * 10.0);
            List<PatientPriorityItemDto> group = tieGroups.getOrDefault(bucket, List.of(it));
            int groupSize = group.size();
            boolean tied = groupSize > 1;
            String reason = buildTieBreakerExplanation(it, group, i, ranked.size() + 1);
            ranked.add(new PatientPriorityItemDto(
                    i + 1,
                    it.patientCode(),
                    it.patientName(),
                    it.latestAssessmentId(),
                    it.age(),
                    it.gender(),
                    it.riskScore(),
                    it.riskLevel(),
                    it.clinicalAcuityScore(),
                    it.compositePriorityScore(),
                    it.urgencyTier(),
                    it.previousVisits(),
                    it.previousInpatients(),
                    it.conditionCount(),
                    it.medicationCount(),
                    it.daysSinceLastVisit(),
                    it.latestDelta(),
                    it.activeAlertsCount(),
                    it.openCareNotesCount(),
                    it.careTeamAssigned(),
                    tied,
                    groupSize,
                    it.acuityFactors(),
                    reason,
                    it.latestAssessedAt()
            ));
        }
        return ranked;
    }

    private PatientPriorityItemDto buildPriorityItem(
            PatientAssessment latest,
            double delta,
            int activeAlerts,
            int openNotes,
            boolean teamAssigned
    ) {
        double score = round2(latest.getRiskScore());
        int inpatients = latest.getPreviousInpatients();
        int visits = latest.getPreviousVisits();
        int conditions = latest.getConditionCount();
        int meds = latest.getMedicationCount();
        int days = latest.getDaysSinceLastVisit();
        double age = latest.getAge();

        double acuity = 0.0;
        List<String> factors = new ArrayList<>();

        if (inpatients > 0) {
            double pts = Math.min(30.0, inpatients * 10.0);
            acuity += pts;
            factors.add(inpatients + " inpatient stay" + (inpatients > 1 ? "s" : "") + " (+" + Math.round(pts) + ")");
        }
        if (inpatients >= 1 && days <= 14) {
            acuity += 12.0;
            factors.add("Post-discharge acute window (" + days + "d gap, +12)");
        } else if (days >= 90 && conditions >= 3) {
            acuity += 8.0;
            factors.add("Long follow-up gap (" + days + "d, +8)");
        }
        if (conditions > 0) {
            double pts = Math.min(18.0, conditions * 2.0);
            acuity += pts;
            if (conditions >= 3) {
                factors.add(conditions + " active conditions (+" + Math.round(pts) + ")");
            }
        }
        if (meds > 0) {
            double pts = Math.min(16.0, meds >= 10 ? 10.0 + (meds - 10) * 0.8 : meds * 1.0);
            acuity += pts;
            if (meds >= 5) {
                factors.add(meds + " medications" + (meds >= 10 ? " [Polypharmacy]" : "") + " (+" + Math.round(pts) + ")");
            }
        }
        if (delta > 0.0) {
            double pts = Math.min(14.0, delta * 0.65);
            acuity += pts;
            factors.add("Rising trajectory +" + String.format(Locale.US, "%.1f", delta) + " pts (+" + Math.round(pts) + ")");
        } else if (delta <= -5.0) {
            acuity -= 4.0;
            factors.add("Improving trajectory " + String.format(Locale.US, "%.1f", delta) + " pts (-4)");
        }
        if (age >= 65.0) {
            double pts = Math.min(8.0, (age - 60.0) * 0.35);
            acuity += pts;
            factors.add("Senior age " + Math.round(age) + "y (+" + Math.round(pts) + ")");
        }
        if (visits >= 8) {
            double pts = Math.min(6.0, (visits - 6) * 0.6);
            acuity += pts;
            factors.add("High utilization (" + visits + " visits)");
        }
        if (activeAlerts > 0) {
            acuity += Math.min(6.0, activeAlerts * 3.0);
            factors.add(activeAlerts + " active alert" + (activeAlerts > 1 ? "s" : ""));
        }
        if (openNotes > 0) {
            acuity += Math.min(6.0, openNotes * 2.0);
        }
        if (!teamAssigned && score >= 65.0) {
            acuity += 4.0;
            factors.add("No care team assigned (+4)");
        }

        acuity = Math.max(0.0, Math.min(100.0, round2(acuity)));
        double composite = round2(score * 0.65 + acuity * 0.35);

        String urgencyTier;
        if ((score >= 65.0 && acuity >= 45.0) || (inpatients >= 2 && days <= 14) || delta >= 15.0) {
            urgencyTier = "IMMEDIATE";
        } else if (score >= 65.0 || (score >= 35.0 && acuity >= 45.0)) {
            urgencyTier = "URGENT";
        } else if (score >= 35.0) {
            urgencyTier = "ELEVATED";
        } else {
            urgencyTier = "ROUTINE";
        }

        if (factors.isEmpty()) {
            factors.add("Stable baseline clinical profile");
        }

        return new PatientPriorityItemDto(
                0,
                latest.getPatientCode(),
                latest.getPatientName(),
                latest.getId(),
                age,
                latest.getGender(),
                score,
                latest.getRiskLevel(),
                acuity,
                composite,
                urgencyTier,
                visits,
                inpatients,
                conditions,
                meds,
                days,
                delta,
                activeAlerts,
                openNotes,
                teamAssigned,
                false,
                1,
                factors.stream().limit(4).toList(),
                "",
                latest.getCreatedAt()
        );
    }

    private String buildTieBreakerExplanation(
            PatientPriorityItemDto item,
            List<PatientPriorityItemDto> tieGroup,
            int overallIdx,
            int rank
    ) {
        if (tieGroup.size() <= 1) {
            return "Clinical Acuity " + String.format(Locale.US, "%.1f", item.clinicalAcuityScore())
                    + "/100 (" + String.join(", ", item.acuityFactors()) + ").";
        }
        List<PatientPriorityItemDto> sortedGroup = new ArrayList<>(tieGroup);
        sortedGroup.sort(Comparator.comparingDouble(PatientPriorityItemDto::clinicalAcuityScore).reversed()
                .thenComparing(Comparator.comparingInt(PatientPriorityItemDto::previousInpatients).reversed()));
        int posInTie = 1;
        for (int i = 0; i < sortedGroup.size(); i++) {
            if (sortedGroup.get(i).patientCode().equals(item.patientCode())) {
                posInTie = i + 1;
                break;
            }
        }
        if (posInTie == 1) {
            PatientPriorityItemDto peer = sortedGroup.get(1);
            List<String> advantages = new ArrayList<>();
            if (item.previousInpatients() > peer.previousInpatients()) {
                advantages.add(item.previousInpatients() + " vs " + peer.previousInpatients() + " inpatient stays");
            }
            if (item.conditionCount() > peer.conditionCount()) {
                advantages.add(item.conditionCount() + " vs " + peer.conditionCount() + " conditions");
            }
            if (item.medicationCount() > peer.medicationCount()) {
                advantages.add(item.medicationCount() + " vs " + peer.medicationCount() + " meds");
            }
            if (item.latestDelta() > peer.latestDelta() + 1.0) {
                advantages.add("+" + String.format(Locale.US, "%.1f", item.latestDelta()) + " pt trajectory surge");
            }
            if (item.daysSinceLastVisit() < peer.daysSinceLastVisit() && item.previousInpatients() >= 1) {
                advantages.add("more recent post-discharge window (" + item.daysSinceLastVisit() + "d)");
            }
            String detail = advantages.isEmpty()
                    ? String.join(", ", item.acuityFactors())
                    : String.join(", ", advantages);
            return "Score Tie (" + String.format(Locale.US, "%.1f", item.riskScore())
                    + ") across " + tieGroup.size() + " patients — See FIRST (#" + rank
                    + "): Clinical Acuity " + String.format(Locale.US, "%.1f", item.clinicalAcuityScore())
                    + " vs " + String.format(Locale.US, "%.1f", peer.clinicalAcuityScore())
                    + " (" + detail + ").";
        }
        PatientPriorityItemDto leader = sortedGroup.get(0);
        return "Score Tie (" + String.format(Locale.US, "%.1f", item.riskScore())
                + ") — Ranked #" + posInTie + " in tie group (Acuity "
                + String.format(Locale.US, "%.1f", item.clinicalAcuityScore())
                + " vs leader " + leader.patientName() + " at "
                + String.format(Locale.US, "%.1f", leader.clinicalAcuityScore()) + ").";
    }

    private RiskTrendResponse buildTrendResponse(List<PatientAssessment> records) {
        List<RiskTrendResponse.TrendPointDto> timeline = new ArrayList<>();
        boolean anySudden = false;

        for (int i = 0; i < records.size(); i++) {
            PatientAssessment curr = records.get(i);
            double delta = 0.0;
            double pct = 0.0;
            boolean sudden = false;
            String changeType = "NORMAL";

            if (i > 0) {
                PatientAssessment prev = records.get(i - 1);
                delta = round2(curr.getRiskScore() - prev.getRiskScore());
                pct = computePercentChange(prev.getRiskScore(), curr.getRiskScore());
                int tierDiff = tierRank(curr.getRiskLevel()) - tierRank(prev.getRiskLevel());

                if (delta >= SUDDEN_DELTA_THRESHOLD || pct >= SUDDEN_PCT_THRESHOLD || tierDiff > 0) {
                    sudden = true;
                    changeType = "SPIKE";
                } else if (delta <= -SUDDEN_DELTA_THRESHOLD || pct <= -SUDDEN_PCT_THRESHOLD || tierDiff < 0) {
                    sudden = true;
                    changeType = "DROP";
                }
                if (sudden) {
                    anySudden = true;
                }
            }

            timeline.add(new RiskTrendResponse.TrendPointDto(
                    curr.getId(),
                    curr.getCreatedAt(),
                    curr.getRiskScore(),
                    curr.getRiskProbability(),
                    curr.getRiskLevel(),
                    delta,
                    pct,
                    sudden,
                    changeType
            ));
        }

        PatientAssessment baseline = records.get(0);
        PatientAssessment latest = records.get(records.size() - 1);
        PatientAssessment previous = records.size() >= 2 ? records.get(records.size() - 2) : null;

        double deltaPrev = previous != null ? round2(latest.getRiskScore() - previous.getRiskScore()) : 0.0;
        double pctPrev = previous != null ? computePercentChange(previous.getRiskScore(), latest.getRiskScore()) : 0.0;
        double deltaBase = round2(latest.getRiskScore() - baseline.getRiskScore());
        double pctBase = computePercentChange(baseline.getRiskScore(), latest.getRiskScore());

        String direction;
        if (records.size() < 2) {
            direction = "SINGLE_POINT";
        } else if (deltaPrev > 1.0) {
            direction = "RISING";
        } else if (deltaPrev < -1.0) {
            direction = "FALLING";
        } else {
            direction = "STABLE";
        }

        boolean escalated = previous != null && !"HIGH".equalsIgnoreCase(previous.getRiskLevel())
                && "HIGH".equalsIgnoreCase(latest.getRiskLevel());
        boolean significantIncrease = previous != null && (deltaPrev >= SIGNIFICANT_RISE_DELTA
                || pctPrev >= SIGNIFICANT_RISE_PCT || escalated);

        RiskTrendResponse.TrendPointDto latestPoint = timeline.get(timeline.size() - 1);
        String alertReason = previous == null
                ? "Single assessment recorded. Add a follow-up visit to track progression."
                : buildAlertSummary(deltaPrev, pctPrev, previous.getRiskLevel(), latest.getRiskLevel(), latestPoint.suddenChange());

        List<RiskTrendResponse.ShapComparisonDto> shapComparison = previous != null
                ? buildShapComparison(previous, latest)
                : Collections.emptyList();

        return new RiskTrendResponse(
                latest.getPatientCode(),
                latest.getPatientName(),
                records.size(),
                latest.getRiskScore(),
                previous != null ? previous.getRiskScore() : null,
                baseline.getRiskScore(),
                deltaPrev,
                pctPrev,
                deltaBase,
                pctBase,
                direction,
                significantIncrease,
                anySudden,
                alertReason,
                timeline,
                shapComparison
        );
    }

    private List<RiskTrendResponse.ShapComparisonDto> buildShapComparison(
            PatientAssessment previous,
            PatientAssessment latest
    ) {
        List<MlPredictResponse.RiskDriverDto> prevDrivers = fromJson(
                previous.getRiskDriversJson(), new TypeReference<>() {}, Collections.emptyList()
        );
        List<MlPredictResponse.RiskDriverDto> currDrivers = fromJson(
                latest.getRiskDriversJson(), new TypeReference<>() {}, Collections.emptyList()
        );

        Map<String, MlPredictResponse.RiskDriverDto> prevMap = new LinkedHashMap<>();
        for (MlPredictResponse.RiskDriverDto d : prevDrivers) {
            prevMap.put(d.feature(), d);
        }

        List<RiskTrendResponse.ShapComparisonDto> comparisons = new ArrayList<>();
        for (MlPredictResponse.RiskDriverDto curr : currDrivers) {
            MlPredictResponse.RiskDriverDto prev = prevMap.get(curr.feature());
            double prevVal = prev != null ? prev.value() : 0.0;
            double prevContrib = prev != null ? prev.contribution() : 0.0;
            double deltaContrib = Math.round((curr.contribution() - prevContrib) * 10000.0) / 10000.0;
            comparisons.add(new RiskTrendResponse.ShapComparisonDto(
                    curr.feature(),
                    curr.label(),
                    prevVal,
                    curr.value(),
                    prevContrib,
                    curr.contribution(),
                    deltaContrib
            ));
        }

        comparisons.sort(Comparator.comparingDouble(
                (RiskTrendResponse.ShapComparisonDto c) -> Math.abs(c.contributionDelta())
        ).reversed());
        return comparisons;
    }

    private String buildAlertSummary(
            double delta,
            double pct,
            String prevLevel,
            String latestLevel,
            boolean sudden
    ) {
        String sign = delta >= 0 ? "+" : "";
        String pctSign = pct >= 0 ? "+" : "";
        String prefix = sudden
                ? (delta >= 0 ? "Sudden risk spike" : "Sudden risk drop")
                : (delta > 0 ? "Risk increased" : (delta < 0 ? "Risk decreased" : "Risk unchanged"));
        String tierNote = !prevLevel.equalsIgnoreCase(latestLevel)
                ? String.format(" • Tier %s -> %s", prevLevel, latestLevel)
                : "";
        return String.format("%s (%s%.2f pts, %s%.1f%%)%s", prefix, sign, delta, pctSign, pct, tierNote);
    }

    private int tierRank(String level) {
        if ("HIGH".equalsIgnoreCase(level)) return 3;
        if ("MODERATE".equalsIgnoreCase(level)) return 2;
        return 1;
    }

    private double computePercentChange(double previous, double current) {
        if (Math.abs(previous) < 0.0001) {
            return current > 0 ? 100.0 : 0.0;
        }
        return round2(((current - previous) / previous) * 100.0);
    }

    private double round2(double value) {
        return Math.round(value * 100.0) / 100.0;
    }

    public AssessmentResponse reviewRecommendation(
            Long assessmentId,
            String recId,
            RecommendationReviewRequest request
    ) {
        PatientAssessment entity = repository.findById(assessmentId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Assessment not found"));

        List<MlPredictResponse.RiskDriverDto> drivers = fromJson(
                entity.getRiskDriversJson(), new TypeReference<>() {}, Collections.emptyList()
        );
        List<String> legacyRecs = fromJson(
                entity.getRecommendationsJson(), new TypeReference<>() {}, Collections.emptyList()
        );
        List<MlPredictResponse.StructuredRecommendationDto> structured = resolveStructuredRecommendations(
                entity, drivers, legacyRecs
        );

        String targetStatus = request.reviewStatus().trim().toUpperCase();
        String note = request.clinicianNote() != null ? request.clinicianNote().trim() : null;
        String reviewedAt = "PENDING_REVIEW".equals(targetStatus) ? null : Instant.now().toString();

        boolean matched = false;
        List<MlPredictResponse.StructuredRecommendationDto> updated = new ArrayList<>();
        for (MlPredictResponse.StructuredRecommendationDto rec : structured) {
            if (rec.id().equals(recId)) {
                matched = true;
                updated.add(new MlPredictResponse.StructuredRecommendationDto(
                        rec.id(),
                        rec.title(),
                        rec.description(),
                        rec.priority(),
                        rec.category(),
                        rec.triggerFeature(),
                        rec.triggerShap(),
                        rec.rationale(),
                        targetStatus,
                        reviewedAt,
                        note
                ));
            } else {
                updated.add(rec);
            }
        }

        if (!matched) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Recommendation not found: " + recId);
        }

        entity.setStructuredRecommendationsJson(toJson(updated));
        PatientAssessment saved = repository.save(entity);
        if (alertsCareTeamService != null) {
            alertsCareTeamService.evaluateAllPatientsInternal();
        }
        return toResponse(saved);
    }

    public AssessmentResponse regenerateAiRecommendations(Long assessmentId) {
        PatientAssessment entity = repository.findById(assessmentId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Assessment not found: " + assessmentId));

        MlPredictRequest mlRequest = new MlPredictRequest(
                entity.getAge(),
                entity.getPreviousVisits(),
                entity.getPreviousInpatients(),
                entity.getConditionCount(),
                entity.getMedicationCount(),
                entity.getDaysSinceLastVisit(),
                entity.getGender()
        );
        MlPredictResponse mlResponse;
        try {
            mlResponse = mlRestClient.post()
                    .uri("/predict")
                    .body(mlRequest)
                    .retrieve()
                    .body(MlPredictResponse.class);
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "FastAPI ML/AI recommendation service is unavailable: " + ex.getMessage(),
                    ex
            );
        }
        if (mlResponse == null) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Empty response from ML service");
        }
        entity.setRiskScore(mlResponse.riskScore());
        entity.setRiskProbability(mlResponse.riskProbability());
        entity.setPredictedClass(mlResponse.predictedClass());
        entity.setRiskLevel(mlResponse.riskLevel());
        entity.setModelName(mlResponse.modelName());
        entity.setRiskDriversJson(toJson(mlResponse.riskDrivers() != null ? mlResponse.riskDrivers() : Collections.emptyList()));
        entity.setRecommendationsJson(toJson(mlResponse.recommendations() != null ? mlResponse.recommendations() : Collections.emptyList()));
        entity.setStructuredRecommendationsJson(toJson(
                mlResponse.structuredRecommendations() != null ? mlResponse.structuredRecommendations() : Collections.emptyList()
        ));

        PatientAssessment saved = repository.save(entity);
        return toResponse(saved);
    }

    public PatientProfileResponse getPatientProfile(String patientCode) {
        String code = patientCode.trim().toUpperCase();
        List<PatientAssessment> asc = repository.findByPatientCodeIgnoreCaseOrderByCreatedAtAsc(code);
        if (asc.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient profile not found: " + code);
        }

        List<AssessmentResponse> descResponses = new ArrayList<>();
        for (int i = asc.size() - 1; i >= 0; i--) {
            descResponses.add(toResponse(asc.get(i)));
        }
        AssessmentResponse latest = descResponses.get(0);
        RiskTrendResponse trend = buildTrendResponse(asc);

        List<PatientCareNote> noteEntities = careNoteRepository != null
                ? careNoteRepository.findByPatientCodeIgnoreCaseOrderByCreatedAtDesc(code)
                : Collections.emptyList();
        List<PatientProfileResponse.CareNoteDto> careNotes = noteEntities.stream()
                .map(n -> new PatientProfileResponse.CareNoteDto(
                        n.getId(), n.getPatientCode(), n.getNoteType(), n.getTitle(),
                        n.getDetails(), n.getDueDate(), n.getStatus(), n.getCreatedAt()
                ))
                .toList();

        List<PatientDocument> docEntities = documentRepository != null
                ? documentRepository.findByPatientCodeIgnoreCaseOrderByUploadedAtDesc(code)
                : Collections.emptyList();
        List<PatientProfileResponse.PatientDocumentDto> documents = docEntities.stream()
                .map(d -> new PatientProfileResponse.PatientDocumentDto(
                        d.getId(), d.getPatientCode(), d.getDocumentName(), d.getDocumentType(),
                        d.getSummary(), d.getFileSizeLabel(), d.getUploadedAt()
                ))
                .toList();

        List<PatientProfileResponse.ActivityItemDto> activity = new ArrayList<>();
        for (AssessmentResponse a : descResponses) {
            activity.add(new PatientProfileResponse.ActivityItemDto(
                    "assess-" + a.id(),
                    "ASSESSMENT",
                    "Risk assessment completed (Score: " + String.format("%.1f", a.riskScore()) + ")",
                    a.riskLevel() + " risk • " + a.conditionCount() + " conditions • " + a.medicationCount() + " meds",
                    a.createdAt()
            ));
        }
        for (PatientProfileResponse.CareNoteDto n : careNotes) {
            activity.add(new PatientProfileResponse.ActivityItemDto(
                    "note-" + n.id(),
                    n.noteType(),
                    n.title(),
                    "Status: " + n.status() + (n.dueDate() != null && !n.dueDate().isBlank() ? " • Due " + n.dueDate() : ""),
                    n.createdAt()
            ));
        }
        for (PatientProfileResponse.PatientDocumentDto d : documents) {
            activity.add(new PatientProfileResponse.ActivityItemDto(
                    "doc-" + d.id(),
                    "DOCUMENT",
                    "Document added: " + d.documentName(),
                    d.documentType(),
                    d.uploadedAt()
            ));
        }
        activity.sort(Comparator.comparing(PatientProfileResponse.ActivityItemDto::timestamp).reversed());

        return new PatientProfileResponse(
                latest.patientCode(),
                latest.patientName(),
                latest.age(),
                latest.gender(),
                descResponses.size(),
                latest.previousVisits(),
                latest.previousInpatients(),
                latest,
                descResponses,
                trend,
                careNotes,
                documents,
                activity.stream().limit(12).toList()
        );
    }

    public PatientProfileResponse.CareNoteDto addCareNote(String patientCode, CareNoteRequest request) {
        String code = patientCode.trim().toUpperCase();
        PatientCareNote note = new PatientCareNote();
        note.setPatientCode(code);
        note.setNoteType(request.noteType().trim().toUpperCase());
        note.setTitle(request.title().trim());
        note.setDetails(request.details() != null ? request.details().trim() : "");
        note.setDueDate(request.dueDate() != null ? request.dueDate().trim() : "");
        note.setStatus("OPEN");
        PatientCareNote saved = careNoteRepository.save(note);
        return new PatientProfileResponse.CareNoteDto(
                saved.getId(), saved.getPatientCode(), saved.getNoteType(), saved.getTitle(),
                saved.getDetails(), saved.getDueDate(), saved.getStatus(), saved.getCreatedAt()
        );
    }

    public PatientProfileResponse.CareNoteDto toggleCareNoteStatus(String patientCode, Long noteId) {
        PatientCareNote note = careNoteRepository.findById(noteId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Care note not found"));
        if (!note.getPatientCode().equalsIgnoreCase(patientCode.trim())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Care note does not belong to patient");
        }
        note.setStatus("COMPLETED".equalsIgnoreCase(note.getStatus()) ? "OPEN" : "COMPLETED");
        PatientCareNote saved = careNoteRepository.save(note);
        return new PatientProfileResponse.CareNoteDto(
                saved.getId(), saved.getPatientCode(), saved.getNoteType(), saved.getTitle(),
                saved.getDetails(), saved.getDueDate(), saved.getStatus(), saved.getCreatedAt()
        );
    }

    public void deleteCareNote(String patientCode, Long noteId) {
        PatientCareNote note = careNoteRepository.findById(noteId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Care note not found"));
        if (!note.getPatientCode().equalsIgnoreCase(patientCode.trim())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Care note does not belong to patient");
        }
        careNoteRepository.deleteById(noteId);
    }

    public PatientProfileResponse.PatientDocumentDto addDocument(String patientCode, PatientDocumentRequest request) {
        String code = patientCode.trim().toUpperCase();
        PatientDocument doc = new PatientDocument();
        doc.setPatientCode(code);
        doc.setDocumentName(request.documentName().trim());
        doc.setDocumentType(request.documentType().trim());
        doc.setSummary(request.summary() != null ? request.summary().trim() : "");
        doc.setFileSizeLabel(request.fileSizeLabel() != null && !request.fileSizeLabel().isBlank()
                ? request.fileSizeLabel().trim()
                : "Clinical Note");
        PatientDocument saved = documentRepository.save(doc);
        return new PatientProfileResponse.PatientDocumentDto(
                saved.getId(), saved.getPatientCode(), saved.getDocumentName(), saved.getDocumentType(),
                saved.getSummary(), saved.getFileSizeLabel(), saved.getUploadedAt()
        );
    }

    public void deleteDocument(String patientCode, Long docId) {
        PatientDocument doc = documentRepository.findById(docId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Document not found"));
        if (!doc.getPatientCode().equalsIgnoreCase(patientCode.trim())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Document does not belong to patient");
        }
        documentRepository.deleteById(docId);
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> getModelMonitoring() {
        Map<String, Object> mlReport;
        try {
            mlReport = mlRestClient.get()
                    .uri("/model-monitoring")
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "FastAPI ML monitoring service is unavailable: " + ex.getMessage(),
                    ex
            );
        }

        if (mlReport == null) {
            mlReport = new LinkedHashMap<>();
        } else {
            mlReport = new LinkedHashMap<>(mlReport);
        }

        List<PatientAssessment> live = repository.findAll();
        int totalLive = live.size();
        int missingCount = 0;
        int outlierCount = 0;

        for (PatientAssessment p : live) {
            if (p.getAge() == null || p.getGender() == null || p.getPreviousVisits() == null
                    || p.getConditionCount() == null || p.getMedicationCount() == null
                    || p.getDaysSinceLastVisit() == null) {
                missingCount++;
                continue;
            }
            if (p.getAge() < 1 || p.getAge() > 100 || p.getMedicationCount() > 35
                    || p.getConditionCount() > 18 || p.getDaysSinceLastVisit() > 365) {
                outlierCount++;
            }
        }

        double missingPct = totalLive == 0 ? 0.0 : round2((missingCount * 100.0) / totalLive);
        double outlierPct = totalLive == 0 ? 0.0 : round2((outlierCount * 100.0) / totalLive);
        double schemaPct = totalLive == 0 ? 100.0 : round2(((totalLive - missingCount) * 100.0) / totalLive);

        Map<String, Object> baselines = mlReport.get("feature_baselines") instanceof Map<?, ?> m
                ? (Map<String, Object>) m
                : Collections.emptyMap();

        List<Map<String, Object>> driftChecks = new ArrayList<>();
        int driftedCount = 0;
        if (totalLive > 0 && !baselines.isEmpty()) {
            Map<String, Double> liveMeans = new LinkedHashMap<>();
            liveMeans.put("AGE", live.stream().filter(a -> a.getAge() != null).mapToDouble(PatientAssessment::getAge).average().orElse(0.0));
            liveMeans.put("MEDICATION_COUNT", live.stream().filter(a -> a.getMedicationCount() != null).mapToDouble(PatientAssessment::getMedicationCount).average().orElse(0.0));
            liveMeans.put("CONDITION_COUNT", live.stream().filter(a -> a.getConditionCount() != null).mapToDouble(PatientAssessment::getConditionCount).average().orElse(0.0));
            liveMeans.put("PREVIOUS_VISITS", live.stream().filter(a -> a.getPreviousVisits() != null).mapToDouble(PatientAssessment::getPreviousVisits).average().orElse(0.0));
            liveMeans.put("DAYS_SINCE_LAST_VISIT", live.stream().filter(a -> a.getDaysSinceLastVisit() != null).mapToDouble(PatientAssessment::getDaysSinceLastVisit).average().orElse(0.0));

            for (Map.Entry<String, Double> entry : liveMeans.entrySet()) {
                Object baseObj = baselines.get(entry.getKey());
                if (baseObj instanceof Map<?, ?> baseMap) {
                    double trainMean = ((Number) baseMap.get("mean")).doubleValue();
                    double trainStd = ((Number) baseMap.get("std")).doubleValue();
                    double liveMean = round2(entry.getValue());
                    double zShift = round2(Math.abs(liveMean - trainMean) / Math.max(trainStd, 0.001));
                    boolean drifted = totalLive >= 3 && zShift > 1.5;
                    if (drifted) {
                        driftedCount++;
                    }
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("feature", entry.getKey());
                    row.put("trainMean", round2(trainMean));
                    row.put("liveMean", liveMean);
                    row.put("zShift", zShift);
                    row.put("status", drifted ? "DRIFT_DETECTED" : "STABLE");
                    driftChecks.add(row);
                }
            }
        }

        double healthScore = Math.max(0.0, Math.min(100.0,
                round2(100.0 - (missingPct * 2.0) - (outlierPct * 1.5) - (driftedCount * 4.0))));

        Map<String, Object> dataQuality = new LinkedHashMap<>();
        dataQuality.put("healthScore", healthScore);
        dataQuality.put("healthStatus", healthScore >= 85.0 ? "Good" : (healthScore >= 60.0 ? "Fair" : "Attention"));
        dataQuality.put("totalLiveRecords", totalLive);
        dataQuality.put("missingValuesPct", missingPct);
        dataQuality.put("outliersPct", outlierPct);
        dataQuality.put("schemaConsistencyPct", schemaPct);
        dataQuality.put("driftedFeaturesCount", driftedCount);
        dataQuality.put("driftChecks", driftChecks);

        mlReport.put("live_data_quality", dataQuality);
        return mlReport;
    }

    public AssessmentResponse toResponse(PatientAssessment entity) {
        List<MlPredictResponse.RiskDriverDto> drivers = fromJson(
                entity.getRiskDriversJson(),
                new TypeReference<>() {},
                Collections.emptyList()
        );
        List<String> recs = fromJson(
                entity.getRecommendationsJson(),
                new TypeReference<>() {},
                Collections.emptyList()
        );
        List<MlPredictResponse.StructuredRecommendationDto> structured = resolveStructuredRecommendations(
                entity, drivers, recs
        );
        return new AssessmentResponse(
                entity.getId(),
                entity.getPatientName(),
                entity.getPatientCode(),
                entity.getAge(),
                entity.getGender(),
                entity.getPreviousVisits(),
                entity.getPreviousInpatients(),
                entity.getConditionCount(),
                entity.getMedicationCount(),
                entity.getDaysSinceLastVisit(),
                entity.getRiskScore(),
                entity.getRiskProbability(),
                entity.getPredictedClass(),
                entity.getRiskLevel(),
                drivers,
                recs,
                structured,
                entity.getModelName(),
                entity.getCreatedAt()
        );
    }

    private List<MlPredictResponse.StructuredRecommendationDto> resolveStructuredRecommendations(
            PatientAssessment entity,
            List<MlPredictResponse.RiskDriverDto> drivers,
            List<String> legacyRecs
    ) {
        List<MlPredictResponse.StructuredRecommendationDto> stored = fromJson(
                entity.getStructuredRecommendationsJson(),
                new TypeReference<>() {},
                Collections.emptyList()
        );
        if (!stored.isEmpty()) {
            return stored;
        }
        MlPredictResponse.RiskDriverDto topDriver = drivers.isEmpty() ? null : drivers.get(0);
        String topFeat = topDriver != null ? topDriver.feature() : "AGE";
        double topShap = topDriver != null ? topDriver.contribution() : 0.0;
        String defaultPriority = "HIGH".equalsIgnoreCase(entity.getRiskLevel())
                ? "HIGH"
                : ("MODERATE".equalsIgnoreCase(entity.getRiskLevel()) ? "MEDIUM" : "LOW");

        List<MlPredictResponse.StructuredRecommendationDto> synthesized = new ArrayList<>();
        for (int i = 0; i < legacyRecs.size(); i++) {
            String text = legacyRecs.get(i);
            synthesized.add(new MlPredictResponse.StructuredRecommendationDto(
                    "rec-legacy-" + (i + 1),
                    inferLegacyTitle(text),
                    text,
                    i == 0 ? defaultPriority : "MEDIUM",
                    inferLegacyCategory(text),
                    topFeat,
                    topShap,
                    "Mapped from historical assessment drivers.",
                    "PENDING_REVIEW",
                    null,
                    null
            ));
        }
        return synthesized;
    }

    private String inferLegacyTitle(String text) {
        String lower = text.toLowerCase();
        if (lower.contains("medication")) return "Medication Review";
        if (lower.contains("condition")) return "Chronic Condition Management";
        if (lower.contains("inpatient") || lower.contains("admission")) return "Admission & Utilization Review";
        if (lower.contains("gap") || lower.contains("outreach") || lower.contains("check-in")) return "Schedule Follow-up Visit";
        return "Preventive & Lifestyle Guidance";
    }

    private String inferLegacyCategory(String text) {
        String lower = text.toLowerCase();
        if (lower.contains("medication")) return "MEDICATION";
        if (lower.contains("condition")) return "CONDITIONS";
        if (lower.contains("inpatient") || lower.contains("admission")) return "UTILIZATION";
        if (lower.contains("gap") || lower.contains("outreach") || lower.contains("check-in")) return "FOLLOW_UP";
        return "PREVENTIVE";
    }

    public Map<String, Object> extractClinicalNote(String noteText) {
        if (noteText == null || noteText.trim().length() < 10) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Clinical note text must be at least 10 characters.");
        }
        Map<String, Object> payload = Map.of("note_text", noteText.trim());
        try {
            Map<String, Object> resp = mlRestClient.post()
                    .uri("/extract-clinical-note")
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            return resp != null ? resp : Collections.emptyMap();
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "FastAPI AI Clinical Note Extractor unavailable: " + ex.getMessage(),
                    ex
            );
        }
    }

    public Map<String, Object> optimizeCarePath(Long assessmentId, Double targetScore) {
        PatientAssessment baseline = repository.findById(assessmentId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Assessment not found"));

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("age", baseline.getAge());
        payload.put("gender", baseline.getGender());
        payload.put("previous_visits", baseline.getPreviousVisits());
        payload.put("previous_inpatients", baseline.getPreviousInpatients());
        payload.put("condition_count", baseline.getConditionCount());
        payload.put("medication_count", baseline.getMedicationCount());
        payload.put("days_since_last_visit", baseline.getDaysSinceLastVisit());
        payload.put("target_score", targetScore != null ? targetScore : 35.0);

        try {
            Map<String, Object> resp = mlRestClient.post()
                    .uri("/optimize-care-path")
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            return resp != null ? resp : Collections.emptyMap();
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "FastAPI AI Care-Path Optimizer unavailable: " + ex.getMessage(),
                    ex
            );
        }
    }

    public Map<String, Object> generateClinicalHandoff(String patientCode, String language) {
        PatientProfileResponse profile = getPatientProfile(patientCode);
        AssessmentResponse latest = profile.latestAssessment();
        if (latest == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No assessments found for patient");
        }

        Map<String, Object> patientCtx = new LinkedHashMap<>();
        patientCtx.put("patientCode", profile.patientCode());
        patientCtx.put("patientName", profile.patientName());
        patientCtx.put("age", profile.age());
        patientCtx.put("gender", profile.gender());
        patientCtx.put("riskScore", latest.riskScore());
        patientCtx.put("riskLevel", latest.riskLevel());
        patientCtx.put("previousVisits", latest.previousVisits());
        patientCtx.put("previousInpatients", latest.previousInpatients());
        patientCtx.put("conditionCount", latest.conditionCount());
        patientCtx.put("medicationCount", latest.medicationCount());
        patientCtx.put("daysSinceLastVisit", latest.daysSinceLastVisit());
        patientCtx.put("riskDrivers", latest.riskDrivers());
        patientCtx.put("recommendations", latest.recommendations());
        patientCtx.put("careNotes", profile.careNotes());
        patientCtx.put("documents", profile.documents());
        if (profile.trend() != null) {
            patientCtx.put("trendDirection", profile.trend().trendDirection());
            patientCtx.put("latestDelta", profile.trend().deltaFromPrevious());
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("patient", patientCtx);
        payload.put("language", language != null && !language.isBlank() ? language : "en-US");

        try {
            Map<String, Object> resp = mlRestClient.post()
                    .uri("/clinical-handoff")
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            return resp != null ? resp : Collections.emptyMap();
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "FastAPI AI Clinical Handoff service unavailable: " + ex.getMessage(),
                    ex
            );
        }
    }

    public Map<String, Object> analyzeMedSafety(Long assessmentId, String medicationsText) {
        PatientAssessment entity = repository.findById(assessmentId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Assessment not found"));
        Map<String, Object> patient = new LinkedHashMap<>();
        patient.put("patientName", entity.getPatientName());
        patient.put("patientCode", entity.getPatientCode());
        patient.put("age", entity.getAge());
        patient.put("gender", entity.getGender());
        patient.put("medicationCount", entity.getMedicationCount());
        patient.put("conditionCount", entity.getConditionCount());
        patient.put("previousInpatients", entity.getPreviousInpatients());
        patient.put("riskScore", entity.getRiskScore());

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("patient", patient);
        payload.put("medications_text", medicationsText != null ? medicationsText : "");

        try {
            Map<String, Object> resp = mlRestClient.post()
                    .uri("/med-safety-audit")
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            return resp != null ? resp : Collections.emptyMap();
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "FastAPI AI Medication Safety service unavailable: " + ex.getMessage(),
                    ex
            );
        }
    }

    public Map<String, Object> forecastTrajectory(String patientCode) {
        PatientProfileResponse profile = getPatientProfile(patientCode);
        AssessmentResponse latest = profile.latestAssessment();
        if (latest == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No assessments found for patient");
        }
        Map<String, Object> patient = new LinkedHashMap<>();
        patient.put("patientName", profile.patientName());
        patient.put("patientCode", profile.patientCode());
        patient.put("age", profile.age());
        patient.put("gender", profile.gender());
        patient.put("previousVisits", latest.previousVisits());
        patient.put("previousInpatients", latest.previousInpatients());
        patient.put("conditionCount", latest.conditionCount());
        patient.put("medicationCount", latest.medicationCount());
        patient.put("daysSinceLastVisit", latest.daysSinceLastVisit());

        Map<String, Object> payload = Map.of("patient", patient);
        try {
            Map<String, Object> resp = mlRestClient.post()
                    .uri("/trajectory-forecast")
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            return resp != null ? resp : Collections.emptyMap();
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "FastAPI AI Trajectory Forecaster unavailable: " + ex.getMessage(),
                    ex
            );
        }
    }

    public Map<String, Object> rescoreAllAssessments() {
        List<PatientAssessment> all = repository.findAll();
        int updated = 0;
        List<Map<String, Object>> changes = new ArrayList<>();
        String activeModelName = null;

        for (PatientAssessment entity : all) {
            String normalizedGender = entity.getGender() != null && entity.getGender().toUpperCase().startsWith("F") ? "F" : "M";
            MlPredictRequest mlRequest = new MlPredictRequest(
                    entity.getAge(),
                    entity.getPreviousVisits(),
                    entity.getPreviousInpatients(),
                    entity.getConditionCount(),
                    entity.getMedicationCount(),
                    entity.getDaysSinceLastVisit(),
                    normalizedGender
            );

            MlPredictResponse mlResponse;
            try {
                mlResponse = mlRestClient.post()
                        .uri("/predict?use_llm=false")
                        .body(mlRequest)
                        .retrieve()
                        .body(MlPredictResponse.class);
            } catch (Exception ex) {
                throw new ResponseStatusException(
                        HttpStatus.SERVICE_UNAVAILABLE,
                        "FastAPI ML inference service is unavailable during rescore: " + ex.getMessage(),
                        ex
                );
            }
            if (mlResponse == null) {
                continue;
            }
            activeModelName = mlResponse.modelName();
            double previousScore = entity.getRiskScore() != null ? entity.getRiskScore() : 0.0;
            String previousModel = entity.getModelName();

            entity.setRiskScore(mlResponse.riskScore());
            entity.setRiskProbability(mlResponse.riskProbability());
            entity.setPredictedClass(mlResponse.predictedClass());
            entity.setRiskLevel(mlResponse.riskLevel());
            entity.setModelName(mlResponse.modelName());
            entity.setRiskDriversJson(toJson(mlResponse.riskDrivers()));
            if (entity.getRecommendationsJson() == null || entity.getRecommendationsJson().isBlank()) {
                entity.setRecommendationsJson(toJson(mlResponse.recommendations()));
            }
            repository.save(entity);
            updated++;

            if (Math.abs(previousScore - mlResponse.riskScore()) >= 0.05
                    || !Objects.equals(previousModel, mlResponse.modelName())) {
                Map<String, Object> diff = new LinkedHashMap<>();
                diff.put("id", entity.getId());
                diff.put("patientName", entity.getPatientName());
                diff.put("patientCode", entity.getPatientCode());
                diff.put("previousScore", Math.round(previousScore * 100.0) / 100.0);
                diff.put("updatedScore", mlResponse.riskScore());
                diff.put("delta", Math.round((mlResponse.riskScore() - previousScore) * 100.0) / 100.0);
                diff.put("previousModel", previousModel);
                diff.put("updatedModel", mlResponse.modelName());
                changes.add(diff);
            }
        }

        if (alertsCareTeamService != null) {
            alertsCareTeamService.evaluateAllPatientsInternal();
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("rescoredCount", updated);
        result.put("changedCount", changes.size());
        result.put("activeModel", activeModelName != null ? activeModelName : "LightGBM v3.0-monotonic");
        result.put("changes", changes);
        return result;
    }

    public Map<String, Object> verifyConsistency(AssessmentRequest request) {
        String normalizedGender = request.gender().toUpperCase().startsWith("F") ? "F" : "M";
        MlPredictRequest mlRequest = new MlPredictRequest(
                request.age(),
                request.previousVisits(),
                request.previousInpatients(),
                request.conditionCount(),
                request.medicationCount(),
                request.daysSinceLastVisit(),
                normalizedGender
        );
        try {
            Map<String, Object> resp = mlRestClient.post()
                    .uri("/verify-consistency")
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(mlRequest)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            return resp != null ? resp : Collections.emptyMap();
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "FastAPI consistency check unavailable: " + ex.getMessage(),
                    ex
            );
        }
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception e) {
            return "[]";
        }
    }

    private <T> T fromJson(String json, TypeReference<T> typeRef, T fallback) {
        if (json == null || json.isBlank()) {
            return fallback;
        }
        try {
            return objectMapper.readValue(json, typeRef);
        } catch (Exception e) {
            return fallback;
        }
    }
}

