package com.risklens.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "medical_history_events")
public class MedicalHistoryEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 40)
    private String patientCode;

    @Column(length = 40)
    private String conditionCode;

    @Column(length = 160)
    private String conditionName;

    @Column(nullable = false)
    private LocalDate eventDate;

    @Column(nullable = false)
    private Integer eventYear;

    @Column(nullable = false, length = 40)
    private String eventType; // DIAGNOSIS, TREATMENT_CHANGE, MEDICATION_CHANGE, HOSPITALIZATION, COMPLICATION, CLINICAL_NOTE, NURSING_OBSERVATION, VITAL_SIGN, CARE_COORDINATION, FOLLOW_UP, STATUS_CHANGE

    @Column(nullable = false, length = 200)
    private String title;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(length = 240)
    private String medicationDelta;

    @Column(length = 200)
    private String hospitalizationFacility;

    @Column(length = 240)
    private String vitalsSnapshot;

    @Column(length = 20)
    private String severityLevel;

    @Column(length = 120)
    private String recordedBy;

    @Column(length = 30)
    private String recordedRole;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    protected void onCreate() {
        if (this.createdAt == null) this.createdAt = Instant.now();
        if (this.eventDate == null) this.eventDate = LocalDate.now();
        if (this.eventYear == null) this.eventYear = this.eventDate.getYear();
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public String getPatientCode() { return patientCode; }
    public void setPatientCode(String patientCode) { this.patientCode = patientCode; }
    public String getConditionCode() { return conditionCode; }
    public void setConditionCode(String conditionCode) { this.conditionCode = conditionCode; }
    public String getConditionName() { return conditionName; }
    public void setConditionName(String conditionName) { this.conditionName = conditionName; }
    public LocalDate getEventDate() { return eventDate; }
    public void setEventDate(LocalDate eventDate) {
        this.eventDate = eventDate;
        if (eventDate != null) this.eventYear = eventDate.getYear();
    }
    public Integer getEventYear() { return eventYear; }
    public void setEventYear(Integer eventYear) { this.eventYear = eventYear; }
    public String getEventType() { return eventType; }
    public void setEventType(String eventType) { this.eventType = eventType; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getMedicationDelta() { return medicationDelta; }
    public void setMedicationDelta(String medicationDelta) { this.medicationDelta = medicationDelta; }
    public String getHospitalizationFacility() { return hospitalizationFacility; }
    public void setHospitalizationFacility(String hospitalizationFacility) { this.hospitalizationFacility = hospitalizationFacility; }
    public String getVitalsSnapshot() { return vitalsSnapshot; }
    public void setVitalsSnapshot(String vitalsSnapshot) { this.vitalsSnapshot = vitalsSnapshot; }
    public String getSeverityLevel() { return severityLevel; }
    public void setSeverityLevel(String severityLevel) { this.severityLevel = severityLevel; }
    public String getRecordedBy() { return recordedBy; }
    public void setRecordedBy(String recordedBy) { this.recordedBy = recordedBy; }
    public String getRecordedRole() { return recordedRole; }
    public void setRecordedRole(String recordedRole) { this.recordedRole = recordedRole; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
