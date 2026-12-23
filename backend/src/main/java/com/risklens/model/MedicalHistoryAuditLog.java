package com.risklens.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "medical_history_audit_logs")
public class MedicalHistoryAuditLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 40)
    private String patientCode;

    @Column(length = 40)
    private String conditionCode;

    @Column(nullable = false, length = 120)
    private String actorName;

    @Column(nullable = false, length = 30)
    private String actorRole;

    @Column(nullable = false, length = 60)
    private String actionType; // VIEW_HISTORY, ADD_DIAGNOSIS, UPDATE_DIAGNOSIS, LOG_EVENT, LOG_NURSING_OBS, LOG_CARE_NOTE, REQUEST_AMENDMENT, REVIEW_AMENDMENT, GRANT_ACCESS, REVOKE_ACCESS, ACCESS_DENIED

    @Column(nullable = false, length = 300)
    private String summary;

    @Column(columnDefinition = "TEXT")
    private String fieldChanges;

    @Column(nullable = false, updatable = false)
    private Instant occurredAt;

    @PrePersist
    protected void onCreate() {
        if (this.occurredAt == null) this.occurredAt = Instant.now();
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public String getPatientCode() { return patientCode; }
    public void setPatientCode(String patientCode) { this.patientCode = patientCode; }
    public String getConditionCode() { return conditionCode; }
    public void setConditionCode(String conditionCode) { this.conditionCode = conditionCode; }
    public String getActorName() { return actorName; }
    public void setActorName(String actorName) { this.actorName = actorName; }
    public String getActorRole() { return actorRole; }
    public void setActorRole(String actorRole) { this.actorRole = actorRole; }
    public String getActionType() { return actionType; }
    public void setActionType(String actionType) { this.actionType = actionType; }
    public String getSummary() { return summary; }
    public void setSummary(String summary) { this.summary = summary; }
    public String getFieldChanges() { return fieldChanges; }
    public void setFieldChanges(String fieldChanges) { this.fieldChanges = fieldChanges; }
    public Instant getOccurredAt() { return occurredAt; }
    public void setOccurredAt(Instant occurredAt) { this.occurredAt = occurredAt; }
}
