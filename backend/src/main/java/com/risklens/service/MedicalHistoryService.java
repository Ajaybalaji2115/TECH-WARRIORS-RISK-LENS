package com.risklens.service;

import com.risklens.dto.MedicalHistoryDtos.*;
import com.risklens.dto.PatientProfileResponse;
import com.risklens.model.*;
import com.risklens.repository.*;
import com.risklens.security.CareRbacPolicy.CareRole;
import jakarta.annotation.PostConstruct;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.Period;
import java.util.*;

@Service
public class MedicalHistoryService {

    private static final Set<String> VALID_STATUSES = Set.of("ACTIVE", "RESOLVED", "IN_REMISSION", "HISTORICAL");
    private static final Set<String> VALID_SEVERITIES = Set.of("LOW", "MODERATE", "HIGH", "CRITICAL");
    private static final Set<String> NURSING_ALLOWED_EVENT_TYPES = Set.of("NURSING_OBSERVATION", "VITAL_SIGN");
    private static final Set<String> CARE_MANAGER_ALLOWED_EVENT_TYPES = Set.of("CARE_COORDINATION", "FOLLOW_UP");

    private final MedicalConditionHistoryRepository conditionRepository;
    private final MedicalHistoryEventRepository eventRepository;
    private final MedicalAmendmentRequestRepository amendmentRepository;
    private final MedicalRecordAccessGrantRepository grantRepository;
    private final MedicalHistoryAuditLogRepository auditRepository;
    private final PatientAssessmentRepository assessmentRepository;
    private final PatientDocumentRepository documentRepository;
    private final CareTeamAssignmentRepository assignmentRepository;
    private final CareUserRepository userRepository;
    private final AlertsCareTeamService alertsCareTeamService;
    private final RestClient mlRestClient;

    public MedicalHistoryService(
            MedicalConditionHistoryRepository conditionRepository,
            MedicalHistoryEventRepository eventRepository,
            MedicalAmendmentRequestRepository amendmentRepository,
            MedicalRecordAccessGrantRepository grantRepository,
            MedicalHistoryAuditLogRepository auditRepository,
            PatientAssessmentRepository assessmentRepository,
            PatientDocumentRepository documentRepository,
            CareTeamAssignmentRepository assignmentRepository,
            CareUserRepository userRepository,
            AlertsCareTeamService alertsCareTeamService,
            RestClient mlRestClient
    ) {
        this.conditionRepository = conditionRepository;
        this.eventRepository = eventRepository;
        this.amendmentRepository = amendmentRepository;
        this.grantRepository = grantRepository;
        this.auditRepository = auditRepository;
        this.assessmentRepository = assessmentRepository;
        this.documentRepository = documentRepository;
        this.assignmentRepository = assignmentRepository;
        this.userRepository = userRepository;
        this.alertsCareTeamService = alertsCareTeamService;
        this.mlRestClient = mlRestClient;
    }

    @PostConstruct
    public void seedInitialLongitudinalHistories() {
        alertsCareTeamService.seedDefaultStaffIfEmpty();

        // Lookup seeded staff for authentic team assignments
        List<CareUser> allUsers = userRepository.findAllByOrderByFullNameAsc();
        CareUser karthik = findUser(allUsers, "Dr. Karthik S", "DOCTOR");
        CareUser ananya = findUser(allUsers, "Dr. Ananya Rao", "DOCTOR");
        CareUser divya = findUser(allUsers, "Nurse Divya R", "NURSE");
        CareUser vikram = findUser(allUsers, "Nurse Vikram N", "NURSE");
        CareUser arun = findUser(allUsers, "Arun P", "CARE_MANAGER");
        CareUser sneha = findUser(allUsers, "Sneha M", "CARE_MANAGER");

        ensureAssignment("RL-2116A5", "Priya Menon", ananya, divya, arun, "Cardiology + Diabetes dual-condition review");
        ensureAssignment("RL-1042", "Aarav Sharma", karthik, divya, arun, "Arrhythmia anticoagulation & BP check");
        ensureAssignment("RL-2088", "Meera Nair", ananya, divya, sneha, "Endocrine & BP wellness follow-up");
        ensureAssignment("3", "Ganesh", karthik, divya, arun, "Multi-morbidity post-discharge review");
        ensureAssignment("RL-TIE-A", "Kavya Nair", ananya, vikram, sneha, "7-day post-discharge renal & CHF check");
        ensureAssignment("RL-TIE-B", "Suresh Rao", ananya, vikram, sneha, "Routine metabolic outpatient review");
        ensureAssignment("RL-TIE2-A", "Arjun Mehta", karthik, divya, arun, "Pulmonary exacerbation follow-up");
        ensureAssignment("RL-TIE2-B", "Ramesh Patel", karthik, vikram, sneha, "Routine joint & glycemic wellness check");
        ensureAssignment("RL-B41585", "Ajay Balaji", karthik, divya, arun, "Annual preventive screening");

        int addedCount = 0;

        // 1. Priya Menon (RL-2116A5)
        if (conditionRepository.findByPatientCodeIgnoreCaseOrderByDiagnosisDateAscIdAsc("RL-2116A5").isEmpty()) {
            MedicalConditionHistory pHeart = createCondition(
                    "COND-PM-HD01", "RL-2116A5", "Priya Menon",
                    "Coronary Artery Heart Disease", "Cardiovascular (I25)",
                    LocalDate.of(2019, 3, 15), null, "ACTIVE", "HIGH",
                    "Dr. Karthik S",
                    "Coronary angiogram, cardiac rehab phase I-II, annual echocardiogram.",
                    "Atorvastatin 40mg, Clopidogrel 75mg, Metoprolol Succinate 50mg",
                    "Exertional angina episode (Nov 2021); transient atrial premature beats.",
                    "St. Jude Heart Center — 4-day inpatient telemetry admission (Mar 2019); 3-day observation (Nov 2021).",
                    "Heart disease remains active alongside subsequent diabetes diagnosis; strict lipid & BP targets maintained.",
                    "Penicillin (Skin rash), Sulfa Drugs (Urticaria)"
            );
            MedicalConditionHistory pDiabetes = createCondition(
                    "COND-PM-DM02", "RL-2116A5", "Priya Menon",
                    "Type 2 Diabetes Mellitus", "Endocrine (E11)",
                    LocalDate.of(2023, 5, 10), null, "ACTIVE", "MODERATE",
                    "Dr. Ananya Rao",
                    "Glycemic nutrition protocol, structured HbA1c quarterly checks & retinal screening.",
                    "Metformin 1000mg BID, Empagliflozin 10mg daily",
                    "Mild early peripheral sensory neuropathy (2025).",
                    "Outpatient Endocrine Stabilization Day Unit (May 2023).",
                    "Added concurrently in Year 5 without overwriting preexisting Coronary Artery Heart Disease.",
                    "Penicillin (Skin rash), Sulfa Drugs (Urticaria)"
            );
            MedicalConditionHistory pHtn = createCondition(
                    "COND-PM-HT03", "RL-2116A5", "Priya Menon",
                    "Hypertensive Urgency (Resolved Episode)", "Historical Cardiovascular",
                    LocalDate.of(2017, 6, 20), LocalDate.of(2018, 9, 1), "RESOLVED", "MODERATE",
                    "Dr. Karthik S",
                    "IV antihypertensive stabilization followed by oral ACE inhibitor titration.",
                    "Lisinopril 10mg (discontinued after sustained normalization 2018)",
                    "Transient headaches; no end-organ damage.",
                    "24-hour Emergency Observation Unit (Jun 2017).",
                    "Historical resolved episode preserved for clinical background; excluded from active count.",
                    "Penicillin (Skin rash)"
            );
            conditionRepository.saveAll(List.of(pHeart, pDiabetes, pHtn));
            eventRepository.saveAll(List.of(
                    createEvent("RL-2116A5", "COND-PM-HT03", "Hypertensive Urgency", LocalDate.of(2017, 6, 20), "HOSPITALIZATION",
                            "Emergency Observation for Hypertensive Spike", "BP 188/110 stabilized with IV labetalol; oral regimen started.", null, "St. Jude Emergency Observation", "BP 188/110, HR 94", "HIGH", "Dr. Karthik S", "DOCTOR"),
                    createEvent("RL-2116A5", "COND-PM-HD01", "Coronary Artery Heart Disease", LocalDate.of(2019, 3, 15), "DIAGNOSIS",
                            "Year 1 — Coronary Artery Heart Disease Diagnosed", "Documented ischemic coronary disease on stress echo and angiography; cardiac pathway started.", "Added Atorvastatin 40mg + Clopidogrel 75mg", "St. Jude Heart Center", null, "HIGH", "Dr. Karthik S", "DOCTOR"),
                    createEvent("RL-2116A5", "COND-PM-HD01", "Coronary Artery Heart Disease", LocalDate.of(2020, 4, 18), "TREATMENT_CHANGE",
                            "Year 2 — Cardiac Treatment & Beta-Blocker Titration", "Completed 12-week supervised cardiac rehabilitation; added Metoprolol Succinate 50mg.", "Added Metoprolol Succinate 50mg", null, "BP 126/78, HR 68", "MODERATE", "Dr. Karthik S", "DOCTOR"),
                    createEvent("RL-2116A5", "COND-PM-HD01", "Coronary Artery Heart Disease", LocalDate.of(2021, 11, 8), "COMPLICATION",
                            "Year 3 — Angina Complication & Telemetry Stay", "Admitted 3 days for mild exertional angina; negative troponin; medical therapy optimized.", null, "Cardiology Telemetry Unit", null, "HIGH", "Dr. Karthik S", "DOCTOR"),
                    createEvent("RL-2116A5", "COND-PM-HD01", "Coronary Artery Heart Disease", LocalDate.of(2022, 6, 12), "FOLLOW_UP",
                            "Year 4 — Cardiology Annual Review (Active Stable)", "LVEF preserved at 54%; Heart Disease remains active under lipid & antiplatelet control.", null, null, "BP 128/80, SpO2 98%", "MODERATE", "Nurse Divya R", "NURSE"),
                    createEvent("RL-2116A5", "COND-PM-DM02", "Type 2 Diabetes Mellitus", LocalDate.of(2023, 5, 10), "DIAGNOSIS",
                            "Year 5 — Type 2 Diabetes Mellitus Diagnosed", "HbA1c 7.9% confirmed Type 2 Diabetes; coexists with ongoing Heart Disease.", "Initiated Metformin 1000mg BID", null, null, "MODERATE", "Dr. Ananya Rao", "DOCTOR"),
                    createEvent("RL-2116A5", "COND-PM-DM02", "Type 2 Diabetes Mellitus", LocalDate.of(2024, 2, 14), "MEDICATION_CHANGE",
                            "Year 6 — Cardiorenal SGLT2 Inhibitor Initiated", "Added Empagliflozin 10mg for dual glycemic and cardioprotective benefit.", "Added Empagliflozin 10mg daily", null, null, "MODERATE", "Dr. Karthik S", "DOCTOR"),
                    createEvent("RL-2116A5", "COND-PM-DM02", "Type 2 Diabetes Mellitus", LocalDate.of(2025, 3, 22), "NURSING_OBSERVATION",
                            "Year 7 — Nursing Foot Exam & Blood Glucose Review", "Fasting glucose 132 mg/dL; mild bilateral paresthesia noted and escalated to physician.", null, null, "BP 134/84, FBS 132 mg/dL, SpO2 97%", "MODERATE", "Nurse Divya R", "NURSE"),
                    createEvent("RL-2116A5", "COND-PM-DM02", "Type 2 Diabetes Mellitus", LocalDate.of(2026, 12, 7), "CARE_COORDINATION",
                            "Year 8 — Combined Cardio-Endocrine Polypharmacy Review", "16 active medications flagged on discharge follow-up; coordinated cardiology & diabetic med reconciliation.", null, null, "BP 136/86, HR 76", "HIGH", "Arun P", "CARE_MANAGER")
            ));
            addedCount += 3;
        }

        // 2. Aarav Sharma (RL-1042)
        if (conditionRepository.findByPatientCodeIgnoreCaseOrderByDiagnosisDateAscIdAsc("RL-1042").isEmpty()) {
            MedicalConditionHistory aAfib = createCondition(
                    "COND-AS-AF01", "RL-1042", "Aarav Sharma",
                    "Paroxysmal Atrial Fibrillation", "Cardiovascular (I48)",
                    LocalDate.of(2021, 8, 12), null, "ACTIVE", "MODERATE",
                    "Dr. Karthik S",
                    "Holter rhythm surveillance and stroke-risk anticoagulation prophylaxis.",
                    "Apixaban 5mg BID, Diltiazem CD 120mg",
                    "Transient palpitation episodes (2022); zero thromboembolic events.",
                    "2-day Rhythm Telemetry Observation (Aug 2021).",
                    "Maintains sinus rhythm >92% of monitoring period.",
                    "No Known Drug Allergies (NKDA)"
            );
            MedicalConditionHistory aAsthma = createCondition(
                    "COND-AS-AST02", "RL-1042", "Aarav Sharma",
                    "Childhood Reactive Airway Asthma", "Respiratory (J45)",
                    LocalDate.of(2012, 4, 3), LocalDate.of(2018, 11, 20), "IN_REMISSION", "LOW",
                    "Dr. Ananya Rao",
                    "Historical inhaled corticosteroid controller; symptom-free >7 years.",
                    "Albuterol PRN (Expired/Discontinued 2019)",
                    "None", "None",
                    "Preserved in historical context; no active controller required.",
                    "No Known Drug Allergies (NKDA)"
            );
            conditionRepository.saveAll(List.of(aAfib, aAsthma));
            eventRepository.saveAll(List.of(
                    createEvent("RL-1042", "COND-AS-AST02", "Childhood Reactive Airway Asthma", LocalDate.of(2018, 11, 20), "STATUS_CHANGE",
                            "Asthma Transitioned to Remission", "Pulmonary function normalized; daily inhaler discontinued.", null, null, "SpO2 99%", "LOW", "Dr. Ananya Rao", "DOCTOR"),
                    createEvent("RL-1042", "COND-AS-AF01", "Paroxysmal Atrial Fibrillation", LocalDate.of(2021, 8, 12), "DIAGNOSIS",
                            "Atrial Fibrillation Diagnosed on 48h Holter", "Initiated rate control & stroke prophylaxis.", "Started Apixaban 5mg + Diltiazem 120mg", "City Telemetry Unit", "HR 112 -> 74 bpm", "MODERATE", "Dr. Karthik S", "DOCTOR"),
                    createEvent("RL-1042", "COND-AS-AF01", "Paroxysmal Atrial Fibrillation", LocalDate.of(2025, 9, 14), "FOLLOW_UP",
                            "Annual Cardiology & Anticoagulation Lab Check", "Renal function normal; continued current DOAC dosing.", null, null, "BP 122/78, HR 70", "LOW", "Nurse Divya R", "NURSE")
            ));
            addedCount += 2;
        }

        // 3. Meera Nair (RL-2088 — Seeded Patient Account)
        if (conditionRepository.findByPatientCodeIgnoreCaseOrderByDiagnosisDateAscIdAsc("RL-2088").isEmpty()) {
            MedicalConditionHistory mHypo = createCondition(
                    "COND-MN-HY01", "RL-2088", "Meera Nair",
                    "Primary Hypothyroidism", "Endocrine (E03)",
                    LocalDate.of(2018, 9, 5), null, "ACTIVE", "LOW",
                    "Dr. Ananya Rao",
                    "Annual TSH monitoring and thyroid hormone replacement.",
                    "Levothyroxine 75mcg daily",
                    "None", "None",
                    "TSH maintained cleanly in normal reference range.",
                    "Iodine contrast mild rash"
            );
            MedicalConditionHistory mBp = createCondition(
                    "COND-MN-BP02", "RL-2088", "Meera Nair",
                    "Transient Essential Hypertension", "Cardiovascular (I10)",
                    LocalDate.of(2022, 2, 14), LocalDate.of(2024, 6, 30), "IN_REMISSION", "LOW",
                    "Dr. Ananya Rao",
                    "DASH diet, sodium restriction & home blood pressure monitoring.",
                    "Amlodipine 5mg (tapered off Jul 2024)",
                    "None", "None",
                    "Preserved in longitudinal history as In Remission after lifestyle control.",
                    "Iodine contrast mild rash"
            );
            conditionRepository.saveAll(List.of(mHypo, mBp));
            eventRepository.saveAll(List.of(
                    createEvent("RL-2088", "COND-MN-HY01", "Primary Hypothyroidism", LocalDate.of(2018, 9, 5), "DIAGNOSIS",
                            "Hypothyroidism Confirmed on Endocrine Panel", "TSH 11.4 mIU/L; initiated thyroid hormone replacement.", "Started Levothyroxine 50mcg -> 75mcg", null, "BP 118/74, HR 64", "LOW", "Dr. Ananya Rao", "DOCTOR"),
                    createEvent("RL-2088", "COND-MN-BP02", "Transient Essential Hypertension", LocalDate.of(2022, 2, 14), "DIAGNOSIS",
                            "Mild Elevated BP Observed (Coexisting)", "Average home readings 142/90; started lifestyle plan + low-dose CCB.", "Started Amlodipine 5mg", null, "BP 142/90", "MODERATE", "Dr. Ananya Rao", "DOCTOR"),
                    createEvent("RL-2088", "COND-MN-BP02", "Transient Essential Hypertension", LocalDate.of(2024, 6, 30), "STATUS_CHANGE",
                            "Blood Pressure Normalized — Moved to Remission", "Sustained 118/76 off medication.", "Discontinued Amlodipine 5mg", null, "BP 118/76", "LOW", "Dr. Ananya Rao", "DOCTOR"),
                    createEvent("RL-2088", "COND-MN-HY01", "Primary Hypothyroidism", LocalDate.of(2026, 10, 12), "NURSING_OBSERVATION",
                            "Annual Endocrine Nurse Check-In", "Adherent to Levothyroxine; zero fatigue symptoms.", null, null, "BP 116/74, HR 72, SpO2 99%", "LOW", "Nurse Divya R", "NURSE")
            ));
            addedCount += 2;
        }

        // 4. Ganesh (3)
        if (conditionRepository.findByPatientCodeIgnoreCaseOrderByDiagnosisDateAscIdAsc("3").isEmpty()) {
            MedicalConditionHistory gDm = createCondition(
                    "COND-GN-DM01", "3", "Ganesh",
                    "Uncontrolled Type 2 Diabetes with Vascular Burden", "Endocrine (E11.6)",
                    LocalDate.of(2019, 4, 11), null, "ACTIVE", "HIGH",
                    "Dr. Karthik S",
                    "Basal-bolus glycemic stabilization, renal-protective therapy & structured dietetics.",
                    "Metformin 1000mg BID, Sitagliptin 100mg, Glimepiride 2mg, Atorvastatin 20mg",
                    "Microalbuminuria & neuropathic paresthesia (2024).",
                    "2 inpatient hospitalizations for acute glycemic & cardiac decompression.",
                    "14 concurrent medications active; prioritized under post-discharge polypharmacy protocol.",
                    "Sulfonamide sensitivity"
            );
            MedicalConditionHistory gCad = createCondition(
                    "COND-GN-CAD2", "3", "Ganesh",
                    "Hypertensive Heart Disease", "Cardiovascular (I11)",
                    LocalDate.of(2022, 11, 3), null, "ACTIVE", "HIGH",
                    "Dr. Karthik S",
                    "Dual RAAS blockade & telemetry cardiac stabilization.",
                    "Telmisartan 40mg, Bisoprolol 5mg, Clopidogrel 75mg",
                    "Recurrent hypertensive surges.",
                    "Metro Heart Ward — 3-day inpatient telemetry admission.",
                    "Coexists alongside preexisting Type 2 Diabetes.",
                    "Sulfonamide sensitivity"
            );
            conditionRepository.saveAll(List.of(gDm, gCad));
            eventRepository.saveAll(List.of(
                    createEvent("3", "COND-GN-DM01", "Uncontrolled Type 2 Diabetes with Vascular Burden", LocalDate.of(2019, 4, 11), "DIAGNOSIS",
                            "Type 2 Diabetes Diagnosed", "HbA1c 8.4% at baseline workup.", "Started Metformin 500mg -> 1000mg BID", null, null, "MODERATE", "Dr. Karthik S", "DOCTOR"),
                    createEvent("3", "COND-GN-CAD2", "Hypertensive Heart Disease", LocalDate.of(2022, 11, 3), "HOSPITALIZATION",
                            "Inpatient Telemetry Admission — Hypertensive Urgency", "Hospitalized 3 days; echocardiogram showed mild LVH.", "Added Telmisartan + Bisoprolol", "Metro Heart Ward", "BP 176/104", "HIGH", "Dr. Karthik S", "DOCTOR"),
                    createEvent("3", "COND-GN-DM01", "Uncontrolled Type 2 Diabetes with Vascular Burden", LocalDate.of(2026, 12, 15), "HOSPITALIZATION",
                            "Recent 7-Day Post-Discharge Polypharmacy Follow-up", "2nd inpatient stay stabilized; 14 medications reviewed.", null, "District Multispecialty Care", "BP 138/86, FBS 148 mg/dL", "HIGH", "Nurse Divya R", "NURSE")
            ));
            addedCount += 2;
        }

        // 5. Kavya Nair (RL-TIE-A)
        if (conditionRepository.findByPatientCodeIgnoreCaseOrderByDiagnosisDateAscIdAsc("RL-TIE-A").isEmpty()) {
            MedicalConditionHistory kavHf = createCondition(
                    "COND-KN-HF01", "RL-TIE-A", "Kavya Nair",
                    "Chronic Systolic Heart Failure & CKD Stage 3", "Cardiorenal (I50 / N18)",
                    LocalDate.of(2020, 7, 8), null, "ACTIVE", "CRITICAL",
                    "Dr. Ananya Rao",
                    "Guideline-directed medical therapy (GDMT), daily fluid weight logs & nephrology co-management.",
                    "Furosemide 40mg, Sacubitril/Valsartan 49/51mg, Carvedilol 12.5mg, Spironolactone 25mg",
                    "Recurrent volume overload & diuretic resistance episodes.",
                    "3 inpatient hospitalizations within 12 months; last discharged 5 days ago.",
                    "Close transition monitoring by assigned nurse Vikram N.",
                    "NSAIDs Contraindicated (Renal)"
            );
            MedicalConditionHistory kavHtn = createCondition(
                    "COND-KN-HT02", "RL-TIE-A", "Kavya Nair",
                    "Long-Standing Systemic Hypertension", "Cardiovascular (I10)",
                    LocalDate.of(2018, 1, 22), null, "ACTIVE", "HIGH",
                    "Dr. Ananya Rao",
                    "Low-sodium diet & strict home blood pressure telemonitoring.",
                    "Included in GDMT cardiac regimen",
                    "Contributed to left ventricular remodeling.",
                    "None separate",
                    "Coexists alongside Heart Failure & CKD.",
                    "NSAIDs Contraindicated (Renal)"
            );
            conditionRepository.saveAll(List.of(kavHf, kavHtn));
            eventRepository.saveAll(List.of(
                    createEvent("RL-TIE-A", "COND-KN-HT02", "Long-Standing Systemic Hypertension", LocalDate.of(2018, 1, 22), "DIAGNOSIS",
                            "Systemic Hypertension Diagnosed", "Persistent BP >155/96; antihypertensive therapy initiated.", null, null, "BP 158/96", "HIGH", "Dr. Ananya Rao", "DOCTOR"),
                    createEvent("RL-TIE-A", "COND-KN-HF01", "Chronic Systolic Heart Failure & CKD Stage 3", LocalDate.of(2020, 7, 8), "DIAGNOSIS",
                            "Heart Failure & Renal Dysfunction Diagnosed", "Echo LVEF 36%; started GDMT and nephrology monitoring.", "Started Sacubitril/Valsartan + Carvedilol", "Apollo Heart Institute", null, "HIGH", "Dr. Ananya Rao", "DOCTOR"),
                    createEvent("RL-TIE-A", "COND-KN-HF01", "Chronic Systolic Heart Failure & CKD Stage 3", LocalDate.of(2026, 12, 17), "HOSPITALIZATION",
                            "Diuretic Decompensation Readmission (Discharged 5d ago)", "IV Furosemide diuresis 3.8L net; daily weight check ordered.", "Up-titrated Furosemide 40mg BID", "Apollo Telemetry Floor", "BP 110/68, SpO2 95%", "CRITICAL", "Dr. Ananya Rao", "DOCTOR")
            ));
            addedCount += 2;
        }

        // 6. Suresh Rao (RL-TIE-B)
        if (conditionRepository.findByPatientCodeIgnoreCaseOrderByDiagnosisDateAscIdAsc("RL-TIE-B").isEmpty()) {
            MedicalConditionHistory srBp = createCondition(
                    "COND-SR-HT01", "RL-TIE-B", "Suresh Rao",
                    "Well-Controlled Primary Hypertension", "Cardiovascular (I10)",
                    LocalDate.of(2019, 6, 14), null, "ACTIVE", "LOW",
                    "Dr. Ananya Rao",
                    "Standard outpatient antihypertensive monotherapy with biannual checkups.",
                    "Losartan 50mg daily",
                    "None", "Zero inpatient stays",
                    "Tied predicted score (85.68) with Kavya Nair but much lower acute inpatient acuity.",
                    "No Known Drug Allergies (NKDA)"
            );
            MedicalConditionHistory srLip = createCondition(
                    "COND-SR-LP02", "RL-TIE-B", "Suresh Rao",
                    "Mild Dyslipidemia", "Metabolic (E78)",
                    LocalDate.of(2021, 10, 4), null, "ACTIVE", "LOW",
                    "Dr. Ananya Rao",
                    "Dietary fat modification & low-dose statin.",
                    "Rosuvastatin 10mg",
                    "None", "None",
                    "Stable lipid profile at recent outpatient visit.",
                    "No Known Drug Allergies (NKDA)"
            );
            conditionRepository.saveAll(List.of(srBp, srLip));
            eventRepository.saveAll(List.of(
                    createEvent("RL-TIE-B", "COND-SR-HT01", "Well-Controlled Primary Hypertension", LocalDate.of(2019, 6, 14), "DIAGNOSIS",
                            "Primary Hypertension Initiated on Losartan", "Outpatient baseline BP 146/90 controlled smoothly.", "Started Losartan 50mg", null, "BP 146/90", "LOW", "Dr. Ananya Rao", "DOCTOR"),
                    createEvent("RL-TIE-B", "COND-SR-LP02", "Mild Dyslipidemia", LocalDate.of(2021, 10, 4), "DIAGNOSIS",
                            "Mild Hyperlipidemia Identified on Annual Labs", "Started Rosuvastatin 10mg.", "Added Rosuvastatin 10mg", null, null, "LOW", "Dr. Ananya Rao", "DOCTOR"),
                    createEvent("RL-TIE-B", "COND-SR-HT01", "Well-Controlled Primary Hypertension", LocalDate.of(2026, 11, 7), "FOLLOW_UP",
                            "Routine 45-Day Stable Outpatient Review", "No hospitalizations; zero acute red flags.", null, null, "BP 124/78, HR 72", "LOW", "Nurse Vikram N", "NURSE")
            ));
            addedCount += 2;
        }

        // 7. Arjun Mehta (RL-TIE2-A)
        if (conditionRepository.findByPatientCodeIgnoreCaseOrderByDiagnosisDateAscIdAsc("RL-TIE2-A").isEmpty()) {
            MedicalConditionHistory arjCopd = createCondition(
                    "COND-AM-COPD1", "RL-TIE2-A", "Arjun Mehta",
                    "Chronic Obstructive Pulmonary Disease (COPD)", "Respiratory (J44)",
                    LocalDate.of(2021, 2, 19), null, "ACTIVE", "HIGH",
                    "Dr. Karthik S",
                    "Long-acting bronchodilator therapy, pulmonary rehab & exacerbation action plan.",
                    "Tiotropium 18mcg, Budesonide/Formoterol 160/4.5, Prednisone burst PRN",
                    "3 acute hypercapnic exacerbations requiring inpatient nebulization (2023–2026).",
                    "3 inpatient pulmonary admissions including 10 days post-discharge recent stay.",
                    "Requires rapid 14-day post-discharge follow-up & inhaler technique verification.",
                    "Aspirin sensitivity (Bronchospasm)"
            );
            MedicalConditionHistory arjPna = createCondition(
                    "COND-AM-PN02", "RL-TIE2-A", "Arjun Mehta",
                    "Community-Acquired Pneumonia (Resolved)", "Historical Respiratory",
                    LocalDate.of(2019, 11, 2), LocalDate.of(2019, 12, 18), "RESOLVED", "MODERATE",
                    "Dr. Karthik S",
                    "Completed 10-day antibiotic course; chest X-ray cleared.",
                    "Azithromycin / Ceftriaxone (Completed 2019)",
                    "Pleural irritation (resolved)",
                    "4-day General Medicine admission (Nov 2019).",
                    "Historical resolved infection preserved for pulmonary context.",
                    "Aspirin sensitivity (Bronchospasm)"
            );
            conditionRepository.saveAll(List.of(arjCopd, arjPna));
            eventRepository.saveAll(List.of(
                    createEvent("RL-TIE2-A", "COND-AM-PN02", "Community-Acquired Pneumonia (Resolved)", LocalDate.of(2019, 11, 2), "HOSPITALIZATION",
                            "Resolved Pneumonia Admission", "Recovered cleanly after inpatient antibiotics.", null, "General Medicine Ward", "SpO2 92%", "MODERATE", "Dr. Karthik S", "DOCTOR"),
                    createEvent("RL-TIE2-A", "COND-AM-COPD1", "COPD", LocalDate.of(2021, 2, 19), "DIAGNOSIS",
                            "COPD Confirmed via Spirometry", "FEV1/FVC 0.58; initiated dual bronchodilator maintenance.", "Started Tiotropium + LABA/ICS", null, "SpO2 94%", "MODERATE", "Dr. Karthik S", "DOCTOR"),
                    createEvent("RL-TIE2-A", "COND-AM-COPD1", "COPD", LocalDate.of(2026, 12, 12), "HOSPITALIZATION",
                            "Recent Acute COPD Exacerbation Admission", "Treated with IV steroids & controlled oxygen; discharged 10 days ago.", null, "Metro Pulmonary Ward", "SpO2 93%, RR 20", "HIGH", "Dr. Karthik S", "DOCTOR")
            ));
            addedCount += 2;
        }

        // 8. Ramesh Patel (RL-TIE2-B)
        if (conditionRepository.findByPatientCodeIgnoreCaseOrderByDiagnosisDateAscIdAsc("RL-TIE2-B").isEmpty()) {
            MedicalConditionHistory rpOa = createCondition(
                    "COND-RP-OA01", "RL-TIE2-B", "Ramesh Patel",
                    "Mild Knee Osteoarthritis", "Musculoskeletal (M17)",
                    LocalDate.of(2020, 5, 16), null, "ACTIVE", "LOW",
                    "Dr. Karthik S",
                    "Physical therapy, quadriceps strengthening & topical NSAIDs.",
                    "Topical Diclofenac gel, Vitamin D3",
                    "None", "Zero hospitalizations",
                    "Stable outpatient management; low clinical acuity despite age 64.",
                    "No Known Drug Allergies (NKDA)"
            );
            MedicalConditionHistory rpPre = createCondition(
                    "COND-RP-PD02", "RL-TIE2-B", "Ramesh Patel",
                    "Borderline Prediabetes", "Metabolic (R73)",
                    LocalDate.of(2022, 8, 9), LocalDate.of(2025, 3, 12), "IN_REMISSION", "LOW",
                    "Dr. Ananya Rao",
                    "Diet & daily walking regimen normalized HbA1c to 5.6%.",
                    "No pharmacotherapy required",
                    "None", "None",
                    "Maintained in remission through lifestyle changes.",
                    "No Known Drug Allergies (NKDA)"
            );
            conditionRepository.saveAll(List.of(rpOa, rpPre));
            eventRepository.saveAll(List.of(
                    createEvent("RL-TIE2-B", "COND-RP-OA01", "Mild Knee Osteoarthritis", LocalDate.of(2020, 5, 16), "DIAGNOSIS",
                            "Osteoarthritis Physiotherapy Initiated", "Mild bilateral crepitus; physical therapy prescribed.", null, null, null, "LOW", "Dr. Karthik S", "DOCTOR"),
                    createEvent("RL-TIE2-B", "COND-RP-PD02", "Borderline Prediabetes", LocalDate.of(2025, 3, 12), "STATUS_CHANGE",
                            "Prediabetes Reversed to Remission", "HbA1c dropped from 6.1% to 5.6%.", null, null, "BP 126/78", "LOW", "Dr. Ananya Rao", "DOCTOR")
            ));
            addedCount += 2;
        }

        // 9. Ajay Balaji (RL-B41585)
        if (conditionRepository.findByPatientCodeIgnoreCaseOrderByDiagnosisDateAscIdAsc("RL-B41585").isEmpty()) {
            MedicalConditionHistory abGerd = createCondition(
                    "COND-AB-GR01", "RL-B41585", "Ajay Balaji",
                    "Mild Gastroesophageal Reflux (GERD)", "Digestive (K21)",
                    LocalDate.of(2022, 1, 25), null, "ACTIVE", "LOW",
                    "Dr. Karthik S",
                    "Dietary modification & as-needed PPI maintenance.",
                    "Pantoprazole 40mg daily",
                    "None", "None",
                    "Well-controlled outpatient symptoms.",
                    "No Known Drug Allergies (NKDA)"
            );
            MedicalConditionHistory abAll = createCondition(
                    "COND-AB-AR02", "RL-B41585", "Ajay Balaji",
                    "Seasonal Allergic Rhinitis", "Respiratory (J30)",
                    LocalDate.of(2018, 3, 10), LocalDate.of(2023, 4, 20), "IN_REMISSION", "LOW",
                    "Dr. Ananya Rao",
                    "Seasonal antihistamine prophylaxis.",
                    "Cetirizine 10mg PRN",
                    "None", "None",
                    "Preserved in historical timeline; asymptomatic.",
                    "No Known Drug Allergies (NKDA)"
            );
            conditionRepository.saveAll(List.of(abGerd, abAll));
            eventRepository.saveAll(List.of(
                    createEvent("RL-B41585", "COND-AB-AR02", "Seasonal Allergic Rhinitis", LocalDate.of(2018, 3, 10), "DIAGNOSIS",
                            "Seasonal Rhinitis Documented", "Spring allergy symptoms controlled with antihistamines.", null, null, null, "LOW", "Dr. Ananya Rao", "DOCTOR"),
                    createEvent("RL-B41585", "COND-AB-GR01", "Mild Gastroesophageal Reflux (GERD)", LocalDate.of(2022, 1, 25), "DIAGNOSIS",
                            "GERD Diagnosed — Outpatient PPI Plan", "Mild reflux symptoms resolved on Pantoprazole 40mg.", "Started Pantoprazole 40mg", null, "BP 120/76, SpO2 99%", "LOW", "Dr. Karthik S", "DOCTOR")
            ));
            addedCount += 2;
        }

        if (addedCount > 0) {
            logAudit("SYSTEM", null, "System Seed", "ADMIN", "SEED_LONGITUDINAL_HISTORY",
                    "Synchronized longitudinal medical histories across all patients (" + addedCount + " condition records added) without altering LightGBM risk scores.", null);
        }
    }

    public List<AccessiblePatientSummary> listAccessiblePatients(
            String rawRole, String actorIdHeader, String actorNameHeader, String actorPatientCode
    ) {
        CareRole role = CareRole.fromHeader(rawRole);
        String actorName = normalizeActorName(actorNameHeader);

        // Admin cannot browse clinical patient lists from longitudinal history unless granted explicitly
        Map<String, List<PatientAssessment>> grouped = new LinkedHashMap<>();
        for (PatientAssessment a : assessmentRepository.findAllByOrderByCreatedAtDesc()) {
            grouped.computeIfAbsent(a.getPatientCode().toUpperCase(), k -> new ArrayList<>()).add(a);
        }
        // Also ensure seeded history codes without assessments are known if needed
        for (MedicalConditionHistory ch : conditionRepository.findAll()) {
            grouped.putIfAbsent(ch.getPatientCode().toUpperCase(), new ArrayList<>());
        }
        // Include patients explicitly assigned to a doctor (even before first assessment)
        for (CareTeamAssignment ca : assignmentRepository.findAllByOrderByUpdatedAtDesc()) {
            if (ca.getPatientCode() != null && !ca.getPatientCode().isBlank()) {
                grouped.putIfAbsent(ca.getPatientCode().toUpperCase(), new ArrayList<>());
            }
        }

        List<AccessiblePatientSummary> list = new ArrayList<>();
        for (Map.Entry<String, List<PatientAssessment>> entry : grouped.entrySet()) {
            String code = entry.getKey();
            List<PatientAssessment> assessments = entry.getValue();
            PatientAssessment latest = assessments.isEmpty() ? null : assessments.get(0);
            CareTeamAssignment assignment = assignmentRepository.findByPatientCodeIgnoreCase(code).orElse(null);

            boolean authorized = isActorAuthorizedForPatient(role, code, actorIdHeader, actorName, actorPatientCode, assignment);
            if (!authorized) {
                continue;
            }

            List<MedicalConditionHistory> conds = conditionRepository.findByPatientCodeIgnoreCaseOrderByDiagnosisDateAscIdAsc(code);
            String pName = latest != null ? latest.getPatientName()
                    : (conds.isEmpty() ? (assignment != null ? assignment.getPatientName() : code) : conds.get(0).getPatientName());
            int activeCount = (int) conds.stream().filter(c -> "ACTIVE".equalsIgnoreCase(c.getStatus())).count();

            list.add(new AccessiblePatientSummary(
                    code,
                    pName,
                    latest != null ? latest.getRiskScore() : null,
                    latest != null ? latest.getRiskLevel() : null,
                    assignment != null ? assignment.getDoctorName() : null,
                    assignment != null ? assignment.getNurseName() : null,
                    assignment != null ? assignment.getCareManagerName() : null,
                    conds.size(),
                    activeCount,
                    true
            ));
        }
        return list;
    }

    public LongitudinalMedicalHistoryResponse getPatientMedicalHistory(
            String patientCode,
            Integer yearFilter,
            String conditionFilter,
            String statusFilter,
            String searchQuery,
            String rawRole,
            String actorIdHeader,
            String actorNameHeader,
            String actorPatientCode
    ) {
        CareRole role = CareRole.fromHeader(rawRole);
        String code = normalizeCode(patientCode);
        String actorName = normalizeActorName(actorNameHeader);

        CareTeamAssignment assignment = assignmentRepository.findByPatientCodeIgnoreCase(code).orElse(null);
        requireAuthorizedClinicalAccess(role, code, actorIdHeader, actorName, actorPatientCode, assignment, "VIEW_HISTORY");

        List<MedicalConditionHistory> allEntities = conditionRepository.findByPatientCodeIgnoreCaseOrderByDiagnosisDateAscIdAsc(code);
        List<MedicalHistoryEvent> allEvents = eventRepository.findByPatientCodeIgnoreCaseOrderByEventDateAscIdAsc(code);
        List<PatientAssessment> assessments = assessmentRepository.findByPatientCodeIgnoreCaseOrderByCreatedAtAsc(code);
        List<PatientDocument> docs = documentRepository != null
                ? documentRepository.findByPatientCodeIgnoreCaseOrderByUploadedAtDesc(code)
                : Collections.emptyList();
        List<MedicalAmendmentRequest> amendments = amendmentRepository.findByPatientCodeIgnoreCaseOrderByCreatedAtDesc(code);

        CareUser registeredPatient = userRepository.findByRoleOrderByFullNameAsc("PATIENT").stream()
                .filter(u -> u.getPatientCode() != null && u.getPatientCode().equalsIgnoreCase(code))
                .findFirst()
                .orElse(null);

        if (allEntities.isEmpty() && allEvents.isEmpty() && assessments.isEmpty()
                && registeredPatient == null && assignment == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient medical record not found: " + code);
        }

        PatientAssessment latest = assessments.isEmpty() ? null : assessments.get(assessments.size() - 1);
        String patientName = !allEntities.isEmpty()
                ? allEntities.get(0).getPatientName()
                : (latest != null ? latest.getPatientName()
                    : (registeredPatient != null ? registeredPatient.getFullName()
                        : (assignment != null && hasText(assignment.getPatientName()) ? assignment.getPatientName() : code)));

        // Apply optional search & status filters cleanly while keeping full counts for summary
        String qLower = searchQuery != null ? searchQuery.trim().toLowerCase() : "";
        String cFilterLower = conditionFilter != null ? conditionFilter.trim().toLowerCase() : "";
        String sFilterUpper = statusFilter != null ? statusFilter.trim().toUpperCase() : "";

        List<MedicalConditionDto> allDtos = allEntities.stream().map(this::toConditionDto).toList();
        List<MedicalConditionDto> filteredConds = allDtos.stream()
                .filter(c -> sFilterUpper.isBlank() || sFilterUpper.equals("ALL") || sFilterUpper.equals(c.status()))
                .filter(c -> cFilterLower.isBlank() || c.diseaseName().toLowerCase().contains(cFilterLower) || c.conditionCode().equalsIgnoreCase(cFilterLower))
                .filter(c -> yearFilter == null || c.diagnosisDate().getYear() <= yearFilter)
                .filter(c -> qLower.isBlank() || matchesConditionQuery(c, qLower))
                .toList();

        List<MedicalConditionDto> activeConds = filteredConds.stream()
                .filter(c -> "ACTIVE".equalsIgnoreCase(c.status()))
                .toList();
        List<MedicalConditionDto> historicalConds = filteredConds.stream()
                .filter(c -> !"ACTIVE".equalsIgnoreCase(c.status()))
                .toList();

        List<MedicalEventDto> filteredEvents = allEvents.stream()
                .map(this::toEventDto)
                .filter(ev -> yearFilter == null || Objects.equals(ev.eventYear(), yearFilter))
                .filter(ev -> cFilterLower.isBlank()
                        || (ev.conditionName() != null && ev.conditionName().toLowerCase().contains(cFilterLower))
                        || (ev.conditionCode() != null && ev.conditionCode().equalsIgnoreCase(cFilterLower)))
                .filter(ev -> qLower.isBlank() || matchesEventQuery(ev, qLower))
                .toList();

        // Compute counts & double-counting guard metadata (NEVER modifies PatientAssessment)
        int totalActive = (int) allEntities.stream().filter(c -> "ACTIVE".equalsIgnoreCase(c.getStatus())).count();
        int totalRemission = (int) allEntities.stream().filter(c -> "IN_REMISSION".equalsIgnoreCase(c.getStatus())).count();
        int totalHistoricalOrResolved = (int) allEntities.stream()
                .filter(c -> "RESOLVED".equalsIgnoreCase(c.getStatus()) || "HISTORICAL".equalsIgnoreCase(c.getStatus()))
                .count();
        int totalHospitalizations = (int) allEvents.stream()
                .filter(e -> "HOSPITALIZATION".equalsIgnoreCase(e.getEventType()))
                .count();
        int totalComplications = (int) allEvents.stream()
                .filter(e -> "COMPLICATION".equalsIgnoreCase(e.getEventType()))
                .count()
                + (int) allEntities.stream().filter(c -> hasText(c.getPreviousComplications()) && !"None".equalsIgnoreCase(c.getPreviousComplications().trim())).count();

        String longestDuration = allEntities.stream()
                .map(c -> formatDuration(c.getDiagnosisDate(), c.getEndDate(), c.getStatus()))
                .findFirst()
                .orElse("N/A");

        String allergies = allEntities.stream()
                .map(MedicalConditionHistory::getAllergies)
                .filter(this::hasText)
                .findFirst()
                .orElse("No Known Allergies Recorded");

        RiskContextSummary riskContext = new RiskContextSummary(
                latest != null ? latest.getRiskScore() : null,
                latest != null ? latest.getRiskLevel() : null,
                latest != null ? latest.getConditionCount() : null,
                totalActive,
                totalHistoricalOrResolved,
                totalRemission,
                totalHospitalizations,
                totalComplications,
                longestDuration,
                true,
                "Historical & resolved conditions are preserved separately for clinical review and never automatically added to LightGBM conditionCount or Risk Score."
        );

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("totalConditions", allEntities.size());
        summary.put("activeConditions", totalActive);
        summary.put("resolvedOrHistorical", totalHistoricalOrResolved);
        summary.put("inRemission", totalRemission);
        summary.put("totalTimelineEvents", allEvents.size());
        summary.put("hospitalizationEvents", totalHospitalizations);
        summary.put("complicationsCount", totalComplications);
        summary.put("reportsCount", docs.size());
        summary.put("pendingAmendments", amendments.stream().filter(a -> "PENDING".equalsIgnoreCase(a.getStatus())).count());

        List<Integer> availableYears = allEvents.stream()
                .map(MedicalHistoryEvent::getEventYear)
                .filter(Objects::nonNull)
                .distinct()
                .sorted(Comparator.reverseOrder())
                .toList();

        List<String> availableNames = allEntities.stream()
                .map(MedicalConditionHistory::getDiseaseName)
                .distinct()
                .toList();

        Map<String, Boolean> capabilities = buildCapabilitiesMap(role, code, actorIdHeader, actorName);

        logAudit(code, null, actorName, role.name(), "VIEW_HISTORY",
                "Viewed longitudinal medical history (" + allEntities.size() + " conditions, " + allEvents.size() + " events).", null);

        return new LongitudinalMedicalHistoryResponse(
                code,
                patientName,
                latest != null ? latest.getAge() : null,
                latest != null ? latest.getGender() : null,
                allergies,
                riskContext,
                summary,
                activeConds,
                historicalConds,
                filteredConds,
                filteredEvents,
                docs.stream().map(d -> new PatientProfileResponse.PatientDocumentDto(
                        d.getId(), d.getPatientCode(), d.getDocumentName(), d.getDocumentType(), d.getSummary(), d.getFileSizeLabel(), d.getUploadedAt()
                )).toList(),
                amendments.stream().map(this::toAmendmentDto).toList(),
                capabilities,
                availableYears,
                availableNames
        );
    }

    public MedicalConditionDto addDiagnosisCondition(
            String patientCode,
            CreateConditionRequest req,
            String rawRole,
            String actorIdHeader,
            String actorNameHeader,
            String actorPatientCode
    ) {
        CareRole role = CareRole.fromHeader(rawRole);
        String code = normalizeCode(patientCode);
        String actorName = normalizeActorName(actorNameHeader);

        if (role != CareRole.DOCTOR) {
            boolean explicitAdmin = role == CareRole.ADMIN && hasExplicitFullClinicalGrant(code, actorIdHeader, actorName);
            if (!explicitAdmin) {
                logAudit(code, null, actorName, role.name(), "ACCESS_DENIED",
                        "Unauthorized diagnosis creation attempted by role " + role.name(), req.diseaseName());
                throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                        "RBAC Access Denied: Only authorized Doctors can add verified medical diagnoses.");
            }
        }

        CareTeamAssignment assignment = assignmentRepository.findByPatientCodeIgnoreCase(code).orElse(null);
        requireAuthorizedClinicalAccess(role, code, actorIdHeader, actorName, actorPatientCode, assignment, "ADD_DIAGNOSIS");

        // Never overwrite existing diagnoses! Every new diagnosis gets its own conditionCode & preserves prior conditions.
        String status = normalizeStatus(req.status(), "ACTIVE");
        String severity = normalizeSeverity(req.severityLevel(), "MODERATE");
        String pName = resolvePatientName(code);

        MedicalConditionHistory entity = new MedicalConditionHistory();
        entity.setConditionCode("COND-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase());
        entity.setPatientCode(code);
        entity.setPatientName(pName);
        entity.setDiseaseName(req.diseaseName().trim());
        entity.setIcdCategory(req.icdCategory() != null ? req.icdCategory().trim() : "General Clinical");
        entity.setDiagnosisDate(req.diagnosisDate());
        entity.setEndDate(req.endDate());
        entity.setStatus(status);
        entity.setSeverityLevel(severity);
        entity.setDiagnosingDoctor(hasText(req.diagnosingDoctor()) ? req.diagnosingDoctor().trim() : actorName);
        entity.setTreatmentHistory(req.treatmentHistory());
        entity.setMedicationHistory(req.medicationHistory());
        entity.setPreviousComplications(req.previousComplications());
        entity.setHospitalizationDetails(req.hospitalizationDetails());
        entity.setClinicalNotes(req.clinicalNotes());
        entity.setAllergies(req.allergies());
        entity.setVerifiedRecord(true);
        entity.setCreatedBy(actorName);
        entity.setCreatedRole(role.name());
        entity.setUpdatedBy(actorName);
        entity.setUpdatedRole(role.name());

        MedicalConditionHistory saved = conditionRepository.save(entity);

        // Append corresponding chronological diagnosis event automatically
        MedicalHistoryEvent ev = createEvent(
                code, saved.getConditionCode(), saved.getDiseaseName(),
                saved.getDiagnosisDate(), "DIAGNOSIS",
                saved.getDiseaseName() + " Diagnosed (" + saved.getStatus() + ")",
                hasText(saved.getClinicalNotes()) ? saved.getClinicalNotes()
                        : "Diagnosed by " + saved.getDiagnosingDoctor() + ". Existing prior diagnoses preserved.",
                saved.getMedicationHistory(),
                saved.getHospitalizationDetails(),
                null,
                saved.getSeverityLevel(),
                actorName, role.name()
        );
        eventRepository.save(ev);

        logAudit(code, saved.getConditionCode(), actorName, role.name(), "ADD_DIAGNOSIS",
                "Added diagnosis '" + saved.getDiseaseName() + "' (" + saved.getStatus() + ") without altering prior conditions or LightGBM risk score.",
                "diagnosisDate=" + saved.getDiagnosisDate() + ", status=" + saved.getStatus());

        return toConditionDto(saved);
    }

    public MedicalConditionDto updateDiagnosisCondition(
            String patientCode,
            String conditionCode,
            UpdateConditionRequest req,
            String rawRole,
            String actorIdHeader,
            String actorNameHeader,
            String actorPatientCode
    ) {
        CareRole role = CareRole.fromHeader(rawRole);
        String code = normalizeCode(patientCode);
        String actorName = normalizeActorName(actorNameHeader);

        if (role != CareRole.DOCTOR) {
            boolean explicitAdmin = role == CareRole.ADMIN && hasExplicitFullClinicalGrant(code, actorIdHeader, actorName);
            if (!explicitAdmin) {
                logAudit(code, conditionCode, actorName, role.name(), "ACCESS_DENIED",
                        "Unauthorized diagnosis modification attempted by role " + role.name(), null);
                throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                        "RBAC Access Denied: Only authorized Doctors can update medical diagnoses or resolve conditions.");
            }
        }

        CareTeamAssignment assignment = assignmentRepository.findByPatientCodeIgnoreCase(code).orElse(null);
        requireAuthorizedClinicalAccess(role, code, actorIdHeader, actorName, actorPatientCode, assignment, "UPDATE_DIAGNOSIS");

        MedicalConditionHistory entity = conditionRepository.findByConditionCodeIgnoreCase(conditionCode)
                .filter(c -> c.getPatientCode().equalsIgnoreCase(code))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Condition not found for patient: " + conditionCode));

        List<String> diffs = new ArrayList<>();
        String oldStatus = entity.getStatus();
        if (hasText(req.status())) {
            String nextStatus = normalizeStatus(req.status(), oldStatus);
            if (!nextStatus.equals(oldStatus)) {
                diffs.add("status: " + oldStatus + " -> " + nextStatus);
                entity.setStatus(nextStatus);
            }
        }
        if (req.endDate() != null) {
            diffs.add("endDate -> " + req.endDate());
            entity.setEndDate(req.endDate());
        }
        if (hasText(req.severityLevel())) {
            String nextSev = normalizeSeverity(req.severityLevel(), entity.getSeverityLevel());
            if (!nextSev.equals(entity.getSeverityLevel())) {
                diffs.add("severity: " + entity.getSeverityLevel() + " -> " + nextSev);
                entity.setSeverityLevel(nextSev);
            }
        }
        if (req.treatmentHistory() != null) { entity.setTreatmentHistory(req.treatmentHistory()); diffs.add("treatmentHistory updated"); }
        if (req.medicationHistory() != null) { entity.setMedicationHistory(req.medicationHistory()); diffs.add("medicationHistory updated"); }
        if (req.previousComplications() != null) { entity.setPreviousComplications(req.previousComplications()); diffs.add("previousComplications updated"); }
        if (req.hospitalizationDetails() != null) { entity.setHospitalizationDetails(req.hospitalizationDetails()); diffs.add("hospitalizationDetails updated"); }
        if (req.clinicalNotes() != null) { entity.setClinicalNotes(req.clinicalNotes()); diffs.add("clinicalNotes updated"); }
        if (req.allergies() != null) { entity.setAllergies(req.allergies()); diffs.add("allergies updated"); }

        entity.setUpdatedBy(actorName);
        entity.setUpdatedRole(role.name());
        MedicalConditionHistory saved = conditionRepository.save(entity);

        if (!diffs.isEmpty()) {
            eventRepository.save(createEvent(
                    code, saved.getConditionCode(), saved.getDiseaseName(),
                    LocalDate.now(), "STATUS_CHANGE",
                    "Updated " + saved.getDiseaseName() + " (" + saved.getStatus() + ")",
                    String.join("; ", diffs),
                    saved.getMedicationHistory(),
                    null, null, saved.getSeverityLevel(), actorName, role.name()
            ));
        }

        logAudit(code, saved.getConditionCode(), actorName, role.name(), "UPDATE_DIAGNOSIS",
                "Updated condition '" + saved.getDiseaseName() + "'.", String.join("; ", diffs));

        return toConditionDto(saved);
    }

    public MedicalEventDto addTimelineEvent(
            String patientCode,
            CreateEventRequest req,
            String rawRole,
            String actorIdHeader,
            String actorNameHeader,
            String actorPatientCode
    ) {
        CareRole role = CareRole.fromHeader(rawRole);
        String code = normalizeCode(patientCode);
        String actorName = normalizeActorName(actorNameHeader);
        String evType = req.eventType().trim().toUpperCase();

        // Enforce strict role boundaries per event category
        if (role == CareRole.PATIENT) {
            logAudit(code, req.conditionCode(), actorName, role.name(), "ACCESS_DENIED",
                    "Patient attempted to write clinical event directly.", evType);
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "RBAC Access Denied: Patients cannot modify verified clinical records; submit an amendment request instead.");
        }
        if (role == CareRole.ADMIN && !hasExplicitFullClinicalGrant(code, actorIdHeader, actorName)) {
            logAudit(code, req.conditionCode(), actorName, role.name(), "ACCESS_DENIED",
                    "Admin without clinical grant attempted clinical event write.", evType);
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "RBAC Access Denied: Admins cannot add clinical events without an explicit authorized permission grant.");
        }

        CareTeamAssignment assignment = assignmentRepository.findByPatientCodeIgnoreCase(code).orElse(null);
        requireAuthorizedClinicalAccess(role, code, actorIdHeader, actorName, actorPatientCode, assignment, "LOG_EVENT");

        String condName = req.conditionName();
        if (!hasText(condName) && hasText(req.conditionCode())) {
            condName = conditionRepository.findByConditionCodeIgnoreCase(req.conditionCode())
                    .map(MedicalConditionHistory::getDiseaseName)
                    .orElse(req.conditionCode());
        }

        MedicalHistoryEvent saved = eventRepository.save(createEvent(
                code,
                hasText(req.conditionCode()) ? req.conditionCode().trim() : null,
                condName,
                req.eventDate() != null ? req.eventDate() : LocalDate.now(),
                evType,
                req.title().trim(),
                req.description(),
                req.medicationDelta(),
                req.hospitalizationFacility(),
                req.vitalsSnapshot(),
                normalizeSeverity(req.severityLevel(), "MODERATE"),
                actorName,
                role.name()
        ));

        String auditAction = "LOG_EVENT";
        logAudit(code, saved.getConditionCode(), actorName, role.name(), auditAction,
                "Recorded " + evType + ": " + saved.getTitle(), saved.getDescription());

        return toEventDto(saved);
    }

    public AmendmentRequestDto submitAmendmentRequest(
            String patientCode,
            CreateAmendmentRequest req,
            String rawRole,
            String actorIdHeader,
            String actorNameHeader,
            String actorPatientCode
    ) {
        CareRole role = CareRole.fromHeader(rawRole);
        String code = normalizeCode(patientCode);
        String actorName = normalizeActorName(actorNameHeader);

        if (role != CareRole.PATIENT && role != CareRole.DOCTOR) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "RBAC Access Denied: Only patients (on their own record) or doctors may file record amendment requests.");
        }
        CareTeamAssignment assignment = assignmentRepository.findByPatientCodeIgnoreCase(code).orElse(null);
        requireAuthorizedClinicalAccess(role, code, actorIdHeader, actorName, actorPatientCode, assignment, "REQUEST_AMENDMENT");

        MedicalAmendmentRequest entity = new MedicalAmendmentRequest();
        entity.setPatientCode(code);
        entity.setConditionCode(hasText(req.conditionCode()) ? req.conditionCode().trim() : null);
        entity.setTargetField(req.targetField().trim());
        entity.setRequestedChange(req.requestedChange().trim());
        entity.setReason(req.reason());
        entity.setStatus("PENDING");
        entity.setRequestedBy(actorName + " (" + role.name() + ")");

        MedicalAmendmentRequest saved = amendmentRepository.save(entity);
        logAudit(code, saved.getConditionCode(), actorName, role.name(), "REQUEST_AMENDMENT",
                "Submitted record correction request for '" + saved.getTargetField() + "'.", saved.getRequestedChange());

        return toAmendmentDto(saved);
    }

    public AmendmentRequestDto reviewAmendmentRequest(
            Long requestId,
            ReviewAmendmentRequest req,
            String rawRole,
            String actorIdHeader,
            String actorNameHeader,
            String actorPatientCode
    ) {
        CareRole role = CareRole.fromHeader(rawRole);
        String actorName = normalizeActorName(actorNameHeader);
        if (role != CareRole.DOCTOR) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "RBAC Access Denied: Only authorized Doctors can approve or reject medical record amendments.");
        }

        MedicalAmendmentRequest entity = amendmentRepository.findById(requestId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Amendment request not found."));

        CareTeamAssignment assignment = assignmentRepository.findByPatientCodeIgnoreCase(entity.getPatientCode()).orElse(null);
        requireAuthorizedClinicalAccess(role, entity.getPatientCode(), actorIdHeader, actorName, actorPatientCode, assignment, "REVIEW_AMENDMENT");

        String decision = req.status().trim().toUpperCase();
        if (!Set.of("APPROVED", "REJECTED").contains(decision)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Decision status must be APPROVED or REJECTED.");
        }

        entity.setStatus(decision);
        entity.setReviewedBy(actorName);
        entity.setReviewNote(req.reviewNote());
        entity.setReviewedAt(Instant.now());
        MedicalAmendmentRequest saved = amendmentRepository.save(entity);

        logAudit(entity.getPatientCode(), entity.getConditionCode(), actorName, role.name(), "REVIEW_AMENDMENT",
                "Amendment #" + requestId + " marked " + decision + " by " + actorName, req.reviewNote());

        return toAmendmentDto(saved);
    }

    // ==================== ADMIN GOVERNANCE (NO AUTO CLINICAL ACCESS) ====================

    public GovernanceOverviewResponse getGovernanceOverview(String rawRole) {
        CareRole role = CareRole.fromHeader(rawRole);
        if (role != CareRole.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "RBAC Access Denied: Medical Record Governance requires ADMIN role.");
        }

        List<MedicalRecordAccessGrant> grants = grantRepository.findAllByOrderByGrantedAtDesc();
        List<MedicalHistoryAuditLog> audits = auditRepository.findTop200ByOrderByOccurredAtDescIdDesc();
        List<AmendmentRequestDto> pendingAmendments = amendmentRepository.findAllByOrderByCreatedAtDesc()
                .stream()
                .map(this::toAmendmentDto)
                .toList();
        List<CareUser> users = userRepository.findAllByOrderByFullNameAsc();

        // Patient-record associations metadata ONLY (without dumping full clinical diagnoses unless Admin granted separately)
        Map<String, String> patientNames = new LinkedHashMap<>();
        for (PatientAssessment a : assessmentRepository.findAllByOrderByCreatedAtDesc()) {
            patientNames.putIfAbsent(a.getPatientCode().toUpperCase(), a.getPatientName());
        }
        for (MedicalConditionHistory ch : conditionRepository.findAll()) {
            patientNames.putIfAbsent(ch.getPatientCode().toUpperCase(), ch.getPatientName());
        }

        List<AccessiblePatientSummary> summaries = new ArrayList<>();
        for (Map.Entry<String, String> entry : patientNames.entrySet()) {
            String code = entry.getKey();
            CareTeamAssignment asgn = assignmentRepository.findByPatientCodeIgnoreCase(code).orElse(null);
            boolean adminGranted = grantRepository.existsByPatientCodeIgnoreCaseAndUserRoleIgnoreCaseAndActiveTrue(code, "ADMIN");
            int totalCond = conditionRepository.findByPatientCodeIgnoreCaseOrderByDiagnosisDateAscIdAsc(code).size();
            int activeCond = (int) conditionRepository.countByPatientCodeIgnoreCaseAndStatusIgnoreCase(code, "ACTIVE");
            summaries.add(new AccessiblePatientSummary(
                    code,
                    entry.getValue(),
                    null,
                    null,
                    asgn != null ? asgn.getDoctorName() : null,
                    asgn != null ? asgn.getNurseName() : null,
                    asgn != null ? asgn.getCareManagerName() : null,
                    totalCond,
                    activeCond,
                    adminGranted
            ));
        }

        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("totalConditionRecords", conditionRepository.count());
        stats.put("totalTimelineEvents", eventRepository.count());
        stats.put("activeAccessGrants", grants.stream().filter(MedicalRecordAccessGrant::isActive).count());
        stats.put("auditLogCount", auditRepository.count());
        stats.put("pendingAmendments", pendingAmendments.stream().filter(a -> "PENDING".equalsIgnoreCase(a.status())).count());
        stats.put("adminAutoAccessDisabled", true);

        return new GovernanceOverviewResponse(stats, grants, audits, pendingAmendments, summaries, users);
    }

    public MedicalRecordAccessGrant createAccessGrant(
            CreateAccessGrantRequest req,
            String rawRole,
            String actorNameHeader
    ) {
        CareRole role = CareRole.fromHeader(rawRole);
        if (role != CareRole.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "RBAC Access Denied: Only ADMIN may issue medical record access grants.");
        }
        String code = normalizeCode(req.patientCode());
        String actorName = normalizeActorName(actorNameHeader);

        MedicalRecordAccessGrant grant = new MedicalRecordAccessGrant();
        grant.setPatientCode(code);
        grant.setUserId(req.userId());
        grant.setUserName(req.userName().trim());
        grant.setUserRole(req.userRole().trim().toUpperCase());
        grant.setAccessScope(hasText(req.accessScope()) ? req.accessScope().trim().toUpperCase() : "GOVERNANCE_APPROVED");
        grant.setActive(true);
        grant.setGrantedBy(actorName);
        grant.setGrantReason(hasText(req.grantReason()) ? req.grantReason().trim() : "Authorized via Admin Record Governance");

        MedicalRecordAccessGrant saved = grantRepository.save(grant);
        logAudit(code, null, actorName, role.name(), "GRANT_ACCESS",
                "Granted " + saved.getAccessScope() + " access to " + saved.getUserName() + " (" + saved.getUserRole() + ").",
                saved.getGrantReason());
        return saved;
    }

    public MedicalRecordAccessGrant revokeAccessGrant(
            Long grantId,
            String rawRole,
            String actorNameHeader
    ) {
        CareRole role = CareRole.fromHeader(rawRole);
        if (role != CareRole.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "RBAC Access Denied: Only ADMIN may revoke medical record access grants.");
        }
        String actorName = normalizeActorName(actorNameHeader);
        MedicalRecordAccessGrant grant = grantRepository.findById(grantId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Access grant not found."));
        grant.setActive(false);
        grant.setRevokedAt(Instant.now());
        MedicalRecordAccessGrant saved = grantRepository.save(grant);

        logAudit(saved.getPatientCode(), null, actorName, role.name(), "REVOKE_ACCESS",
                "Revoked medical record access grant #" + grantId + " from " + saved.getUserName(), null);
        return saved;
    }

    public CareTeamAssignment updatePatientAssociation(
            PatientAssociationRequest req,
            String rawRole,
            String actorNameHeader
    ) {
        CareRole role = CareRole.fromHeader(rawRole);
        if (role != CareRole.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "RBAC Access Denied: Only ADMIN can manage patient-clinician associations.");
        }
        String code = normalizeCode(req.patientCode());
        String actorName = normalizeActorName(actorNameHeader);
        CareTeamAssignment assignment = assignmentRepository.findByPatientCodeIgnoreCase(code).orElseGet(CareTeamAssignment::new);
        assignment.setPatientCode(code);
        assignment.setPatientName(req.patientName().trim());
        assignment.setAssignedBy(actorName);
        if (hasText(req.nextAction())) assignment.setNextAction(req.nextAction().trim());
        if (assignment.getStatus() == null) assignment.setStatus("ACTIVE");

        if (req.doctorId() != null) {
            CareUser doc = userRepository.findById(req.doctorId()).orElse(null);
            if (doc != null) { assignment.setDoctorId(doc.getId()); assignment.setDoctorName(doc.getFullName()); }
        }
        if (req.nurseId() != null) {
            CareUser n = userRepository.findById(req.nurseId()).orElse(null);
            if (n != null) { assignment.setNurseId(n.getId()); assignment.setNurseName(n.getFullName()); }
        }
        if (req.careManagerId() != null) {
            CareUser cm = userRepository.findById(req.careManagerId()).orElse(null);
            if (cm != null) { assignment.setCareManagerId(cm.getId()); assignment.setCareManagerName(cm.getFullName()); }
        }

        CareTeamAssignment saved = assignmentRepository.save(assignment);
        logAudit(code, null, actorName, role.name(), "UPDATE_ASSOCIATION",
                "Updated clinician-patient association for " + code,
                "doctor=" + saved.getDoctorName() + ", nurse=" + saved.getNurseName() + ", careManager=" + saved.getCareManagerName());
        return saved;
    }

    // ==================== AUTHORIZATION & HELPERS ====================

    private void requireAuthorizedClinicalAccess(
            CareRole role,
            String patientCode,
            String actorIdHeader,
            String actorName,
            String actorPatientCode,
            CareTeamAssignment assignment,
            String actionType
    ) {
        if (!isActorAuthorizedForPatient(role, patientCode, actorIdHeader, actorName, actorPatientCode, assignment)) {
            logAudit(patientCode, null, actorName, role.name(), "ACCESS_DENIED",
                    "Denied " + actionType + " on patient " + patientCode + " for " + role.name() + " (" + actorName + ").", null);
            String reason = switch (role) {
                case ADMIN -> "RBAC Access Denied: Admin role cannot access clinical history without an explicit authorized grant.";
                case PATIENT -> "RBAC Access Denied: Patients may only view their own medical history record.";
                case DOCTOR -> "RBAC Access Denied: Doctor is not assigned or authorized for patient " + patientCode + ".";
            };
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, reason);
        }
    }

    private boolean isActorAuthorizedForPatient(
            CareRole role,
            String patientCode,
            String actorIdHeader,
            String actorName,
            String actorPatientCode,
            CareTeamAssignment assignment
    ) {
        if (role == CareRole.PATIENT) {
            return hasText(actorPatientCode) && actorPatientCode.trim().equalsIgnoreCase(patientCode);
        }
        if (role == CareRole.ADMIN) {
            return hasExplicitGrantForActor(patientCode, role.name(), actorIdHeader, actorName);
        }
        if (hasExplicitGrantForActor(patientCode, role.name(), actorIdHeader, actorName)) {
            return true;
        }
        Long actorId = parseLongOrNull(actorIdHeader);
        if (role == CareRole.DOCTOR) {
            if (assignment == null || (!hasText(assignment.getDoctorName()) && assignment.getDoctorId() == null)) {
                return true; // Unassigned patient open for physician clinical intake/review
            }
            if (!hasText(actorName) || "Guest".equalsIgnoreCase(actorName)) {
                return true;
            }
            return matchesIdentity(actorId, actorName, assignment.getDoctorId(), assignment.getDoctorName());
        }
        return false;
    }

    private boolean hasExplicitGrantForActor(String patientCode, String roleName, String actorIdHeader, String actorName) {
        Long actorId = parseLongOrNull(actorIdHeader);
        for (MedicalRecordAccessGrant g : grantRepository.findByPatientCodeIgnoreCaseOrderByGrantedAtDesc(patientCode)) {
            if (!g.isActive()) continue;
            if (!g.getUserRole().equalsIgnoreCase(roleName)) continue;
            if (actorId != null && g.getUserId() != null && Objects.equals(actorId, g.getUserId())) return true;
            if (hasText(actorName) && g.getUserName().equalsIgnoreCase(actorName)) return true;
            if ("ADMIN".equalsIgnoreCase(roleName) && (!hasText(actorName) || "Guest".equalsIgnoreCase(actorName) || "Admin Coordinator".equalsIgnoreCase(actorName))) {
                return true;
            }
        }
        return false;
    }

    private boolean hasExplicitFullClinicalGrant(String patientCode, String actorIdHeader, String actorName) {
        for (MedicalRecordAccessGrant g : grantRepository.findByPatientCodeIgnoreCaseOrderByGrantedAtDesc(patientCode)) {
            if (!g.isActive()) continue;
            if ("FULL_CLINICAL".equalsIgnoreCase(g.getAccessScope())
                    && (g.getUserName().equalsIgnoreCase(actorName) || "ADMIN".equalsIgnoreCase(g.getUserRole()))) {
                return true;
            }
        }
        return false;
    }

    private boolean matchesIdentity(Long actorId, String actorName, Long targetId, String targetName) {
        if (actorId != null && targetId != null && Objects.equals(actorId, targetId)) return true;
        return hasText(actorName) && hasText(targetName) && actorName.trim().equalsIgnoreCase(targetName.trim());
    }

    private Map<String, Boolean> buildCapabilitiesMap(CareRole role, String code, String actorIdHeader, String actorName) {
        boolean isExplicitAdminFull = role == CareRole.ADMIN && hasExplicitFullClinicalGrant(code, actorIdHeader, actorName);
        Map<String, Boolean> cap = new LinkedHashMap<>();
        cap.put("canViewClinical", true);
        cap.put("canEditDiagnosis", role == CareRole.DOCTOR || isExplicitAdminFull);
        cap.put("canAddCoordinationNote", role == CareRole.DOCTOR || isExplicitAdminFull);
        cap.put("canAddNursingObservation", role == CareRole.DOCTOR || isExplicitAdminFull);
        cap.put("canRequestAmendment", role == CareRole.PATIENT || role == CareRole.DOCTOR);
        cap.put("canReviewAmendments", role == CareRole.DOCTOR);
        return cap;
    }

    private void ensureAssignment(String code, String pName, CareUser doc, CareUser nurse, CareUser cm, String action) {
        if (assignmentRepository.findByPatientCodeIgnoreCase(code).isPresent()) return;
        CareTeamAssignment a = new CareTeamAssignment();
        a.setPatientCode(code);
        a.setPatientName(pName);
        if (doc != null) { a.setDoctorId(doc.getId()); a.setDoctorName(doc.getFullName()); }
        if (nurse != null) { a.setNurseId(nurse.getId()); a.setNurseName(nurse.getFullName()); }
        if (cm != null) { a.setCareManagerId(cm.getId()); a.setCareManagerName(cm.getFullName()); }
        a.setNextAction(action);
        a.setNextActionDate(LocalDate.now().plusDays(7).toString());
        a.setStatus("ACTIVE");
        a.setAssignedBy("System Care Registry");
        assignmentRepository.save(a);
    }

    private CareUser findUser(List<CareUser> users, String name, String fallbackRole) {
        return users.stream()
                .filter(u -> name.equalsIgnoreCase(u.getFullName()))
                .findFirst()
                .orElseGet(() -> users.stream().filter(u -> fallbackRole.equalsIgnoreCase(u.getRole())).findFirst().orElse(null));
    }

    private MedicalConditionHistory createCondition(
            String condCode, String pCode, String pName, String disease, String icd,
            LocalDate diagDate, LocalDate endDate, String status, String severity, String doc,
            String treatment, String meds, String complications, String hospital, String notes, String allergies
    ) {
        MedicalConditionHistory c = new MedicalConditionHistory();
        c.setConditionCode(condCode);
        c.setPatientCode(pCode);
        c.setPatientName(pName);
        c.setDiseaseName(disease);
        c.setIcdCategory(icd);
        c.setDiagnosisDate(diagDate);
        c.setEndDate(endDate);
        c.setStatus(status);
        c.setSeverityLevel(severity);
        c.setDiagnosingDoctor(doc);
        c.setTreatmentHistory(treatment);
        c.setMedicationHistory(meds);
        c.setPreviousComplications(complications);
        c.setHospitalizationDetails(hospital);
        c.setClinicalNotes(notes);
        c.setAllergies(allergies);
        c.setVerifiedRecord(true);
        c.setCreatedBy(doc);
        c.setCreatedRole("DOCTOR");
        c.setUpdatedBy(doc);
        c.setUpdatedRole("DOCTOR");
        return c;
    }

    private MedicalHistoryEvent createEvent(
            String pCode, String condCode, String condName, LocalDate eventDate, String type,
            String title, String desc, String medDelta, String facility, String vitals,
            String severity, String by, String role
    ) {
        MedicalHistoryEvent e = new MedicalHistoryEvent();
        e.setPatientCode(pCode);
        e.setConditionCode(condCode);
        e.setConditionName(condName);
        e.setEventDate(eventDate);
        e.setEventYear(eventDate.getYear());
        e.setEventType(type);
        e.setTitle(title);
        e.setDescription(desc);
        e.setMedicationDelta(medDelta);
        e.setHospitalizationFacility(facility);
        e.setVitalsSnapshot(vitals);
        e.setSeverityLevel(severity);
        e.setRecordedBy(by);
        e.setRecordedRole(role);
        return e;
    }

    private void logAudit(String patientCode, String condCode, String actorName, String role, String action, String summary, String changes) {
        MedicalHistoryAuditLog log = new MedicalHistoryAuditLog();
        log.setPatientCode(patientCode);
        log.setConditionCode(condCode);
        log.setActorName(actorName);
        log.setActorRole(role);
        log.setActionType(action);
        log.setSummary(summary != null && summary.length() > 295 ? summary.substring(0, 295) : summary);
        log.setFieldChanges(changes);
        auditRepository.save(log);
    }

    private MedicalConditionDto toConditionDto(MedicalConditionHistory c) {
        return new MedicalConditionDto(
                c.getId(),
                c.getConditionCode(),
                c.getPatientCode(),
                c.getPatientName(),
                c.getDiseaseName(),
                c.getIcdCategory(),
                c.getDiagnosisDate(),
                c.getEndDate(),
                formatDuration(c.getDiagnosisDate(), c.getEndDate(), c.getStatus()),
                c.getStatus(),
                c.getSeverityLevel(),
                c.getDiagnosingDoctor(),
                c.getTreatmentHistory(),
                c.getMedicationHistory(),
                c.getPreviousComplications(),
                c.getHospitalizationDetails(),
                c.getClinicalNotes(),
                c.getAllergies(),
                c.isVerifiedRecord(),
                c.getCreatedBy(),
                c.getCreatedRole(),
                c.getUpdatedBy(),
                c.getUpdatedRole(),
                c.getCreatedAt(),
                c.getLastUpdatedAt()
        );
    }

    private MedicalEventDto toEventDto(MedicalHistoryEvent e) {
        return new MedicalEventDto(
                e.getId(),
                e.getPatientCode(),
                e.getConditionCode(),
                e.getConditionName(),
                e.getEventDate(),
                e.getEventYear(),
                e.getEventType(),
                e.getTitle(),
                e.getDescription(),
                e.getMedicationDelta(),
                e.getHospitalizationFacility(),
                e.getVitalsSnapshot(),
                e.getSeverityLevel(),
                e.getRecordedBy(),
                e.getRecordedRole(),
                e.getCreatedAt()
        );
    }

    private AmendmentRequestDto toAmendmentDto(MedicalAmendmentRequest a) {
        return new AmendmentRequestDto(
                a.getId(), a.getPatientCode(), a.getConditionCode(), a.getTargetField(),
                a.getRequestedChange(), a.getReason(), a.getStatus(), a.getRequestedBy(),
                a.getReviewedBy(), a.getReviewNote(), a.getCreatedAt(), a.getReviewedAt()
        );
    }

    private String formatDuration(LocalDate start, LocalDate end, String status) {
        if (start == null) return "N/A";
        LocalDate effectiveEnd = end != null ? end : LocalDate.now();
        if (effectiveEnd.isBefore(start)) effectiveEnd = start;
        Period p = Period.between(start, effectiveEnd);
        int yrs = p.getYears();
        int mos = p.getMonths();
        String span = (yrs > 0 ? yrs + "y " : "") + mos + "m";
        if (yrs == 0 && mos == 0) span = Math.max(1, p.getDays()) + "d";
        return end != null ? span.trim() + " (" + status + ")" : span.trim() + " (" + status + ")";
    }

    private boolean matchesConditionQuery(MedicalConditionDto c, String q) {
        return contains(c.diseaseName(), q) || contains(c.icdCategory(), q)
                || contains(c.treatmentHistory(), q) || contains(c.medicationHistory(), q)
                || contains(c.clinicalNotes(), q) || contains(c.previousComplications(), q);
    }

    private boolean matchesEventQuery(MedicalEventDto e, String q) {
        return contains(e.title(), q) || contains(e.description(), q)
                || contains(e.conditionName(), q) || contains(e.medicationDelta(), q)
                || contains(e.hospitalizationFacility(), q) || contains(e.vitalsSnapshot(), q);
    }

    private boolean contains(String val, String q) {
        return val != null && val.toLowerCase().contains(q);
    }

    private String resolvePatientName(String code) {
        List<PatientAssessment> list = assessmentRepository.findByPatientCodeIgnoreCaseOrderByCreatedAtAsc(code);
        if (!list.isEmpty()) return list.get(list.size() - 1).getPatientName();
        List<MedicalConditionHistory> conds = conditionRepository.findByPatientCodeIgnoreCaseOrderByDiagnosisDateAscIdAsc(code);
        if (!conds.isEmpty()) return conds.get(0).getPatientName();
        return assignmentRepository.findByPatientCodeIgnoreCase(code).map(CareTeamAssignment::getPatientName).orElse(code);
    }

    private String normalizeStatus(String raw, String fallback) {
        if (!hasText(raw)) return fallback;
        String up = raw.trim().toUpperCase().replace(' ', '_');
        if (!VALID_STATUSES.contains(up)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid condition status: " + raw);
        }
        return up;
    }

    private String normalizeSeverity(String raw, String fallback) {
        if (!hasText(raw)) return fallback;
        String up = raw.trim().toUpperCase();
        return VALID_SEVERITIES.contains(up) ? up : fallback;
    }

    private String normalizeCode(String raw) {
        return raw != null ? raw.trim().toUpperCase() : "";
    }

    private String normalizeActorName(String raw) {
        return hasText(raw) ? raw.trim() : "Clinician";
    }

    private Long parseLongOrNull(String raw) {
        if (!hasText(raw)) return null;
        try {
            return Long.parseLong(raw.trim());
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    public Map<String, Object> adviseSafeMedications(
            String rawPatientCode,
            Map<String, Object> body,
            String roleHeader,
            String userIdHeader,
            String userNameHeader,
            String actorPatientCodeHeader
    ) {
        String code = normalizeCode(rawPatientCode);
        CareRole role = CareRole.fromHeader(roleHeader);
        if (role == CareRole.PATIENT) {
            String ownCode = normalizeCode(actorPatientCodeHeader);
            if (!ownCode.isBlank() && !ownCode.equals(code)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Patients may only query their own medical history.");
            }
        } else {
            // Reuses existing longitudinal history access rules for non-patients
            getPatientMedicalHistory(code, null, null, null, null, roleHeader, userIdHeader, userNameHeader, actorPatientCodeHeader);
        }

        String newCondition = body.get("newCondition") != null ? String.valueOf(body.get("newCondition")).trim() : "";
        String question = body.get("question") != null ? String.valueOf(body.get("question")).trim() : "";
        String extraHistory = body.get("extraHistory") != null ? String.valueOf(body.get("extraHistory")).trim() : "";
        String extraAllergies = body.get("extraAllergies") != null ? String.valueOf(body.get("extraAllergies")).trim() : "";

        if (newCondition.isBlank() && question.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Please enter a new condition or question.");
        }

        List<MedicalConditionHistory> conds = conditionRepository.findByPatientCodeIgnoreCaseOrderByDiagnosisDateAscIdAsc(code);
        List<String> pastConditions = new ArrayList<>();
        List<String> currentMeds = new ArrayList<>();
        List<String> allergyParts = new ArrayList<>();

        for (MedicalConditionHistory c : conds) {
            String status = hasText(c.getStatus()) ? c.getStatus() : "ACTIVE";
            pastConditions.add(c.getDiseaseName() + " (" + status + ")");
            if (hasText(c.getMedicationHistory())) {
                currentMeds.add(c.getDiseaseName() + ": " + c.getMedicationHistory());
            }
            if (hasText(c.getAllergies())) {
                allergyParts.add(c.getAllergies().trim());
            }
        }
        if (!extraAllergies.isBlank()) {
            allergyParts.add(extraAllergies);
        }

        List<PatientAssessment> assessments = assessmentRepository.findByPatientCodeIgnoreCaseOrderByCreatedAtAsc(code);
        Double age = null;
        String gender = "";
        if (!assessments.isEmpty()) {
            PatientAssessment latest = assessments.get(assessments.size() - 1);
            age = latest.getAge();
            gender = latest.getGender() != null ? latest.getGender() : "";
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("new_condition", newCondition.isBlank() ? question : newCondition);
        payload.put("question", question);
        payload.put("past_conditions", pastConditions);
        payload.put("current_medications", currentMeds);
        payload.put("allergies", String.join("; ", allergyParts));
        payload.put("extra_history", extraHistory);
        payload.put("age", age);
        payload.put("gender", gender);

        try {
            Map<String, Object> res = mlRestClient.post()
                    .uri("/safe-medication-advisor")
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(new org.springframework.core.ParameterizedTypeReference<>() {});
            return res != null ? res : Map.of("direct_answer", "Unable to generate medication guidance right now.");
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "AI medication advisor is temporarily unavailable: " + ex.getMessage(),
                    ex
            );
        }
    }

    private boolean hasText(String s) {
        return s != null && !s.isBlank();
    }
}
