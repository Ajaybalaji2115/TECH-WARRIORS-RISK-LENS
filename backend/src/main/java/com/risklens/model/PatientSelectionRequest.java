package com.risklens.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "patient_selection_requests")
public class PatientSelectionRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 40)
    private String patientCode;

    @Column(nullable = false, length = 120)
    private String patientName;

    @Column(length = 120)
    private String patientEmail;

    @Column(length = 40)
    private String patientPhone;

    private Double patientAge;

    @Column(length = 12)
    private String patientGender;

    private Double patientRiskScore;

    @Column(length = 20)
    private String patientRiskLevel;

    @Column(nullable = false)
    private Long professionalId;

    @Column(nullable = false, length = 100)
    private String professionalName;

    @Column(nullable = false, length = 30)
    private String professionalRole; // NURSE, CARE_MANAGER, DOCTOR

    @Column(length = 100)
    private String professionalSpecialty;

    @Column(length = 500)
    private String requestNote;

    @Column(nullable = false, length = 20)
    private String status; // PENDING, ACCEPTED, REJECTED

    @Column(length = 400)
    private String responseNote;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    private Instant respondedAt;

    @PrePersist
    protected void onCreate() {
        if (this.createdAt == null) this.createdAt = Instant.now();
        if (this.status == null) this.status = "PENDING";
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public String getPatientCode() { return patientCode; }
    public void setPatientCode(String patientCode) { this.patientCode = patientCode; }
    public String getPatientName() { return patientName; }
    public void setPatientName(String patientName) { this.patientName = patientName; }
    public String getPatientEmail() { return patientEmail; }
    public void setPatientEmail(String patientEmail) { this.patientEmail = patientEmail; }
    public String getPatientPhone() { return patientPhone; }
    public void setPatientPhone(String patientPhone) { this.patientPhone = patientPhone; }
    public Double getPatientAge() { return patientAge; }
    public void setPatientAge(Double patientAge) { this.patientAge = patientAge; }
    public String getPatientGender() { return patientGender; }
    public void setPatientGender(String patientGender) { this.patientGender = patientGender; }
    public Double getPatientRiskScore() { return patientRiskScore; }
    public void setPatientRiskScore(Double patientRiskScore) { this.patientRiskScore = patientRiskScore; }
    public String getPatientRiskLevel() { return patientRiskLevel; }
    public void setPatientRiskLevel(String patientRiskLevel) { this.patientRiskLevel = patientRiskLevel; }
    public Long getProfessionalId() { return professionalId; }
    public void setProfessionalId(Long professionalId) { this.professionalId = professionalId; }
    public String getProfessionalName() { return professionalName; }
    public void setProfessionalName(String professionalName) { this.professionalName = professionalName; }
    public String getProfessionalRole() { return professionalRole; }
    public void setProfessionalRole(String professionalRole) { this.professionalRole = professionalRole; }
    public String getProfessionalSpecialty() { return professionalSpecialty; }
    public void setProfessionalSpecialty(String professionalSpecialty) { this.professionalSpecialty = professionalSpecialty; }
    public String getRequestNote() { return requestNote; }
    public void setRequestNote(String requestNote) { this.requestNote = requestNote; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getResponseNote() { return responseNote; }
    public void setResponseNote(String responseNote) { this.responseNote = responseNote; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getRespondedAt() { return respondedAt; }
    public void setRespondedAt(Instant respondedAt) { this.respondedAt = respondedAt; }
}
