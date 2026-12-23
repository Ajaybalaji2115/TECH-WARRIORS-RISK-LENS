package com.risklens.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "patient_insurance_policies")
public class PatientInsurancePolicy {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 40)
    private String patientCode;

    @Column(nullable = false, length = 120)
    private String patientName;

    @Column(nullable = false, length = 140)
    private String providerName;

    @Column(nullable = false, length = 80)
    private String policyNumber;

    @Column(length = 120)
    private String planName;

    @Column(length = 40)
    private String coverageType;

    @Column(length = 60)
    private String coverageAmount;

    @Column(length = 120)
    private String policyHolderName;

    @Column(length = 30)
    private String validFrom;

    @Column(length = 30)
    private String validUntil;

    @Column(length = 80)
    private String tpaOrGroupId;

    @Column(length = 500)
    private String notes;

    @Column(nullable = false, length = 30)
    private String status;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant updatedAt;

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.createdAt == null) this.createdAt = now;
        if (this.updatedAt == null) this.updatedAt = now;
        if (this.status == null || this.status.isBlank()) this.status = "ACTIVE";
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
    public String getProviderName() { return providerName; }
    public void setProviderName(String providerName) { this.providerName = providerName; }
    public String getPolicyNumber() { return policyNumber; }
    public void setPolicyNumber(String policyNumber) { this.policyNumber = policyNumber; }
    public String getPlanName() { return planName; }
    public void setPlanName(String planName) { this.planName = planName; }
    public String getCoverageType() { return coverageType; }
    public void setCoverageType(String coverageType) { this.coverageType = coverageType; }
    public String getCoverageAmount() { return coverageAmount; }
    public void setCoverageAmount(String coverageAmount) { this.coverageAmount = coverageAmount; }
    public String getPolicyHolderName() { return policyHolderName; }
    public void setPolicyHolderName(String policyHolderName) { this.policyHolderName = policyHolderName; }
    public String getValidFrom() { return validFrom; }
    public void setValidFrom(String validFrom) { this.validFrom = validFrom; }
    public String getValidUntil() { return validUntil; }
    public void setValidUntil(String validUntil) { this.validUntil = validUntil; }
    public String getTpaOrGroupId() { return tpaOrGroupId; }
    public void setTpaOrGroupId(String tpaOrGroupId) { this.tpaOrGroupId = tpaOrGroupId; }
    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
