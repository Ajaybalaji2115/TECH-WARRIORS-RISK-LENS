package com.risklens.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "medical_condition_history")
public class MedicalConditionHistory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 40)
    private String conditionCode;

    @Column(nullable = false, length = 40)
    private String patientCode;

    @Column(nullable = false, length = 120)
    private String patientName;

    @Column(nullable = false, length = 160)
    private String diseaseName;

    @Column(length = 80)
    private String icdCategory;

    @Column(nullable = false)
    private LocalDate diagnosisDate;

    private LocalDate endDate;

    @Column(nullable = false, length = 30)
    private String status; // ACTIVE, RESOLVED, IN_REMISSION, HISTORICAL

    @Column(nullable = false, length = 20)
    private String severityLevel; // LOW, MODERATE, HIGH, CRITICAL

    @Column(length = 120)
    private String diagnosingDoctor;

    @Column(columnDefinition = "TEXT")
    private String treatmentHistory;

    @Column(columnDefinition = "TEXT")
    private String medicationHistory;

    @Column(columnDefinition = "TEXT")
    private String previousComplications;

    @Column(columnDefinition = "TEXT")
    private String hospitalizationDetails;

    @Column(columnDefinition = "TEXT")
    private String clinicalNotes;

    @Column(length = 400)
    private String allergies;

    @Column(nullable = false)
    private boolean verifiedRecord = true;

    @Column(length = 120)
    private String createdBy;

    @Column(length = 30)
    private String createdRole;

    @Column(length = 120)
    private String updatedBy;

    @Column(length = 30)
    private String updatedRole;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant lastUpdatedAt;

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.createdAt == null) this.createdAt = now;
        if (this.lastUpdatedAt == null) this.lastUpdatedAt = now;
        if (this.status == null || this.status.isBlank()) this.status = "ACTIVE";
        if (this.severityLevel == null || this.severityLevel.isBlank()) this.severityLevel = "MODERATE";
    }

    @PreUpdate
    protected void onUpdate() {
        this.lastUpdatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public String getConditionCode() { return conditionCode; }
    public void setConditionCode(String conditionCode) { this.conditionCode = conditionCode; }
    public String getPatientCode() { return patientCode; }
    public void setPatientCode(String patientCode) { this.patientCode = patientCode; }
    public String getPatientName() { return patientName; }
    public void setPatientName(String patientName) { this.patientName = patientName; }
    public String getDiseaseName() { return diseaseName; }
    public void setDiseaseName(String diseaseName) { this.diseaseName = diseaseName; }
    public String getIcdCategory() { return icdCategory; }
    public void setIcdCategory(String icdCategory) { this.icdCategory = icdCategory; }
    public LocalDate getDiagnosisDate() { return diagnosisDate; }
    public void setDiagnosisDate(LocalDate diagnosisDate) { this.diagnosisDate = diagnosisDate; }
    public LocalDate getEndDate() { return endDate; }
    public void setEndDate(LocalDate endDate) { this.endDate = endDate; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getSeverityLevel() { return severityLevel; }
    public void setSeverityLevel(String severityLevel) { this.severityLevel = severityLevel; }
    public String getDiagnosingDoctor() { return diagnosingDoctor; }
    public void setDiagnosingDoctor(String diagnosingDoctor) { this.diagnosingDoctor = diagnosingDoctor; }
    public String getTreatmentHistory() { return treatmentHistory; }
    public void setTreatmentHistory(String treatmentHistory) { this.treatmentHistory = treatmentHistory; }
    public String getMedicationHistory() { return medicationHistory; }
    public void setMedicationHistory(String medicationHistory) { this.medicationHistory = medicationHistory; }
    public String getPreviousComplications() { return previousComplications; }
    public void setPreviousComplications(String previousComplications) { this.previousComplications = previousComplications; }
    public String getHospitalizationDetails() { return hospitalizationDetails; }
    public void setHospitalizationDetails(String hospitalizationDetails) { this.hospitalizationDetails = hospitalizationDetails; }
    public String getClinicalNotes() { return clinicalNotes; }
    public void setClinicalNotes(String clinicalNotes) { this.clinicalNotes = clinicalNotes; }
    public String getAllergies() { return allergies; }
    public void setAllergies(String allergies) { this.allergies = allergies; }
    public boolean isVerifiedRecord() { return verifiedRecord; }
    public void setVerifiedRecord(boolean verifiedRecord) { this.verifiedRecord = verifiedRecord; }
    public String getCreatedBy() { return createdBy; }
    public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }
    public String getCreatedRole() { return createdRole; }
    public void setCreatedRole(String createdRole) { this.createdRole = createdRole; }
    public String getUpdatedBy() { return updatedBy; }
    public void setUpdatedBy(String updatedBy) { this.updatedBy = updatedBy; }
    public String getUpdatedRole() { return updatedRole; }
    public void setUpdatedRole(String updatedRole) { this.updatedRole = updatedRole; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getLastUpdatedAt() { return lastUpdatedAt; }
    public void setLastUpdatedAt(Instant lastUpdatedAt) { this.lastUpdatedAt = lastUpdatedAt; }
}
