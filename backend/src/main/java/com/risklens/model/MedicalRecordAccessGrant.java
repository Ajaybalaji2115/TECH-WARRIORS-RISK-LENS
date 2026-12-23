package com.risklens.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "medical_record_access_grants")
public class MedicalRecordAccessGrant {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 40)
    private String patientCode;

    private Long userId;

    @Column(nullable = false, length = 120)
    private String userName;

    @Column(nullable = false, length = 30)
    private String userRole;

    @Column(nullable = false, length = 40)
    private String accessScope; // FULL_CLINICAL, CARE_COORDINATION, NURSING_ASSIGNED, GOVERNANCE_APPROVED

    @Column(nullable = false)
    private boolean active = true;

    @Column(length = 120)
    private String grantedBy;

    @Column(length = 260)
    private String grantReason;

    @Column(nullable = false, updatable = false)
    private Instant grantedAt;

    private Instant revokedAt;

    @PrePersist
    protected void onCreate() {
        if (this.grantedAt == null) this.grantedAt = Instant.now();
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public String getPatientCode() { return patientCode; }
    public void setPatientCode(String patientCode) { this.patientCode = patientCode; }
    public Long getUserId() { return userId; }
    public void setUserId(Long userId) { this.userId = userId; }
    public String getUserName() { return userName; }
    public void setUserName(String userName) { this.userName = userName; }
    public String getUserRole() { return userRole; }
    public void setUserRole(String userRole) { this.userRole = userRole; }
    public String getAccessScope() { return accessScope; }
    public void setAccessScope(String accessScope) { this.accessScope = accessScope; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public String getGrantedBy() { return grantedBy; }
    public void setGrantedBy(String grantedBy) { this.grantedBy = grantedBy; }
    public String getGrantReason() { return grantReason; }
    public void setGrantReason(String grantReason) { this.grantReason = grantReason; }
    public Instant getGrantedAt() { return grantedAt; }
    public void setGrantedAt(Instant grantedAt) { this.grantedAt = grantedAt; }
    public Instant getRevokedAt() { return revokedAt; }
    public void setRevokedAt(Instant revokedAt) { this.revokedAt = revokedAt; }
}
