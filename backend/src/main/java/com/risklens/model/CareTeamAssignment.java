package com.risklens.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "patient_assignments")
public class CareTeamAssignment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 40)
    private String patientCode;

    @Column(nullable = false, length = 120)
    private String patientName;

    private Long doctorId;
    @Column(length = 120)
    private String doctorName;

    private Long nurseId;
    @Column(length = 120)
    private String nurseName;

    private Long careManagerId;
    @Column(length = 120)
    private String careManagerName;

    @Column(length = 160)
    private String nextAction;

    @Column(length = 30)
    private String nextActionDate;

    @Column(nullable = false, length = 30)
    private String status; // ACTIVE, REVIEWED, COMPLETED

    @Column(length = 100)
    private String assignedBy;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant updatedAt;

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.createdAt == null) this.createdAt = now;
        if (this.updatedAt == null) this.updatedAt = now;
        if (this.status == null) this.status = "ACTIVE";
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public String getPatientCode() { return patientCode; }
    public void setPatientCode(String patientCode) { this.patientCode = patientCode; }
    public String getPatientName() { return patientName; }
    public void setPatientName(String patientName) { this.patientName = patientName; }
    public Long getDoctorId() { return doctorId; }
    public void setDoctorId(Long doctorId) { this.doctorId = doctorId; }
    public String getDoctorName() { return doctorName; }
    public void setDoctorName(String doctorName) { this.doctorName = doctorName; }
    public Long getNurseId() { return nurseId; }
    public void setNurseId(Long nurseId) { this.nurseId = nurseId; }
    public String getNurseName() { return nurseName; }
    public void setNurseName(String nurseName) { this.nurseName = nurseName; }
    public Long getCareManagerId() { return careManagerId; }
    public void setCareManagerId(Long careManagerId) { this.careManagerId = careManagerId; }
    public String getCareManagerName() { return careManagerName; }
    public void setCareManagerName(String careManagerName) { this.careManagerName = careManagerName; }
    public String getNextAction() { return nextAction; }
    public void setNextAction(String nextAction) { this.nextAction = nextAction; }
    public String getNextActionDate() { return nextActionDate; }
    public void setNextActionDate(String nextActionDate) { this.nextActionDate = nextActionDate; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getAssignedBy() { return assignedBy; }
    public void setAssignedBy(String assignedBy) { this.assignedBy = assignedBy; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
